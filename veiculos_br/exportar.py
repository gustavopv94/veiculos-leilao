"""Exporta o banco para um site estático (GitHub Pages): lista enxuta + detalhes em 256 pedaços + páginas."""
from __future__ import annotations

import json
import os
import shutil
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import banco

WEB = Path(__file__).resolve().parent / "web"
CAMPOS_LISTA = ["id", "fonte", "titulo", "link", "marca", "modelo", "ano_fab", "ano_modelo", "km", "condicao", "tipo",
                "origem", "uf", "cidade", "preco_ref", "valor_avaliacao", "lance_atual", "desconto", "data_ref",
                "data_encerramento", "status", "foto", "combustivel", "cambio", "modalidade"]
CAMPOS_DET = ["descricao", "detalhes", "fotos", "pracas", "documentos", "endereco", "comitente", "leiloeiro",
              "modalidade_original", "valor_minimo", "cor", "final_placa", "selos", "visto_em"]
JSON_COLS = {"detalhes", "fotos", "pracas", "documentos", "selos"}


def pedaco(id_: str) -> str:
    """Hash djb2 (o mesmo do api_local.js) → '00'..'ff'."""
    h = 5381
    for ch in id_.encode("utf-8"):
        h = ((h * 33) ^ ch) & 0xFFFFFFFF
    return f"{h & 0xFF:02x}"


def exportar(caminho_banco, saida: Path, repo: str = "") -> dict:
    saida = Path(saida)
    if saida.exists():
        shutil.rmtree(saida)
    (saida / "dados" / "det").mkdir(parents=True)
    con = banco.conectar(caminho_banco)
    # leilões de dias anteriores não vão para o site (horário de Brasília: o Actions roda em UTC)
    hoje = datetime.now(timezone(timedelta(hours=-3))).strftime("%Y-%m-%d")
    rows = con.execute("SELECT * FROM lotes WHERE ativo=1 AND (COALESCE(data_ref,'')='' OR data_ref >= ?) ORDER BY id",
                       (hoje,)).fetchall()
    lista = [[r[c] for c in CAMPOS_LISTA] for r in rows]
    _grava(saida / "dados" / "lista.json", {"cols": CAMPOS_LISTA, "rows": lista})
    pedacos: dict[str, dict] = {}
    for r in rows:
        d = {}
        for c in CAMPOS_DET:
            v = r[c]
            if c in JSON_COLS and isinstance(v, str):
                try:
                    v = json.loads(v)
                except ValueError:
                    pass
            if v not in (None, "", [], {}):
                d[c] = v
        pedacos.setdefault(pedaco(r["id"]), {})[r["id"]] = d
    for p, conteudo in pedacos.items():
        _grava(saida / "dados" / "det" / f"{p}.json", conteudo)
    st = banco.status(con)
    # Com contas de usuário (Supabase), o nome do repositório não vai para o site: ele só serve ao modo antigo
    # (favoritos.json gravado com token do GitHub).
    sb_url, sb_anon = os.environ.get("SUPABASE_URL", "").strip(), os.environ.get("SUPABASE_ANON", "").strip()
    contas = bool(sb_url and sb_anon)
    if contas:
        repo = ""
    meta = {"gerado_em": datetime.now().isoformat(timespec="seconds"), "ativos": len(rows),
            "fontes": st["fontes"], "repo": repo}
    _grava(saida / "dados" / "meta.json", meta)
    # páginas: mesmo front-end do site local + camada que responde a "API" no próprio navegador
    for arq in ("app.js", "estilo.css", "api_local.js", "auth.js"):
        shutil.copy2(WEB / arq, saida / arq)
    contato = os.environ.get("SITE_CONTATO", "").strip() or "use a opção Excluir minha conta, em Minha conta"
    for arq in ("termos.html", "privacidade.html"):
        txt = (WEB / arq).read_text(encoding="utf-8")
        txt = txt.replace("{{DATA}}", datetime.now().strftime("%d/%m/%Y")).replace("{{CONTATO}}", contato)
        (saida / arq).write_text(txt, encoding="utf-8")
    cfg = {"MODO_ESTATICO": True, "REPO": repo}
    scripts = ""
    if contas:  # a anon key é pública por natureza; a segurança vem do RLS (supabase/schema.sql)
        cfg.update(SUPABASE_URL=sb_url, SUPABASE_ANON=sb_anon, SUPABASE_GOOGLE=os.environ.get("SUPABASE_GOOGLE") == "1")
        scripts = ('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>\n'
                   '<script src="auth.js"></script>\n')
    html = (WEB / "index.html").read_text(encoding="utf-8")
    html = html.replace('href="/static/estilo.css"', 'href="estilo.css"')
    html = html.replace('<script src="/static/app.js"></script>',
                        "<script>" + " ".join(f"window.{k} = {json.dumps(v)};" for k, v in cfg.items()) + "</script>\n"
                        + scripts + '<script src="api_local.js"></script>\n<script src="app.js"></script>')
    (saida / "index.html").write_text(html, encoding="utf-8")
    (saida / ".nojekyll").write_text("", encoding="utf-8")
    return meta


def _grava(caminho: Path, obj):
    caminho.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":"), default=str), encoding="utf-8")
