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
    paginas(saida, repo)
    return meta


def paginas(saida: Path, repo: str = "") -> None:
    """Grava só as páginas (HTML/JS/CSS); os dados ficam em saida/dados."""
    saida = Path(saida)
    sb_url, sb_anon = os.environ.get("SUPABASE_URL", "").strip(), os.environ.get("SUPABASE_ANON", "").strip()
    contas = bool(sb_url and sb_anon)
    if contas:
        repo = ""
    # páginas: mesmo front-end do site local + camada que responde a "API" no próprio navegador
    for arq in ("app.js", "estilo.css", "api_local.js", "auth.js"):
        shutil.copy2(WEB / arq, saida / arq)
    contato = os.environ.get("SITE_CONTATO", "").strip() or "use a opção Excluir minha conta, em Minha conta"
    for arq in ("termos.html", "privacidade.html"):
        txt = (WEB / arq).read_text(encoding="utf-8")
        txt = txt.replace("{{DATA}}", datetime.now().strftime("%d/%m/%Y")).replace("{{CONTATO}}", contato)
        (saida / arq).write_text(txt, encoding="utf-8")
    cfg = {"MODO_ESTATICO": True, "REPO": repo}
    parceiros = _parceiros()
    if parceiros:
        cfg["PARCEIROS"] = parceiros
    scripts = ""
    if contas:  # a anon key é pública por natureza; a segurança vem do RLS (supabase/schema.sql)
        cfg.update(SUPABASE_URL=sb_url, SUPABASE_ANON=sb_anon, SUPABASE_GOOGLE=os.environ.get("SUPABASE_GOOGLE") == "1")
        scripts = ('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>\n'
                   '<script src="auth.js"></script>\n')
    html = (WEB / "index.html").read_text(encoding="utf-8")
    html = html.replace('href="/static/estilo.css"', 'href="estilo.css"')
    html = html.replace('<script src="/static/app.js"></script>',
                        "<script>" + " ".join(f"window.{k} = {json.dumps(v)};" for k, v in cfg.items()).replace("</", "<\\/") + "</script>\n"
                        + scripts + '<script src="api_local.js"></script>\n<script src="app.js"></script>')
    (saida / "index.html").write_text(html, encoding="utf-8")
    (saida / ".nojekyll").write_text("", encoding="utf-8")


def site_sem_coleta(url_site: str, saida: Path, repo: str = "") -> dict:
    """Atualiza só as páginas: baixa os dados já publicados (lista, meta e os 256 pedaços de detalhe) do site
    no ar e grava o front-end atual por cima. Usado quando o código do site muda entre uma coleta e outra."""
    import requests
    from concurrent.futures import ThreadPoolExecutor

    saida = Path(saida)
    if saida.exists():
        shutil.rmtree(saida)
    (saida / "dados" / "det").mkdir(parents=True)
    base = url_site.rstrip("/") + "/dados/"
    ses = requests.Session()

    def baixar(rel: str, obrigatorio: bool = True):
        r = ses.get(base + rel, timeout=120)
        if r.status_code == 404 and not obrigatorio:
            return
        r.raise_for_status()
        (saida / "dados" / rel).write_bytes(r.content)

    baixar("lista.json")
    baixar("meta.json")
    with ThreadPoolExecutor(8) as ex:  # pedaço sem nenhum lote não existe: 404 é normal
        list(ex.map(lambda i: baixar(f"det/{i:02x}.json", False), range(256)))
    meta = json.loads((saida / "dados" / "meta.json").read_text(encoding="utf-8"))
    lista = json.loads((saida / "dados" / "lista.json").read_text(encoding="utf-8"))
    if not lista.get("rows"):
        raise RuntimeError("o site no ar não tem lotes — rode a coleta")
    paginas(saida, meta.get("repo") or repo)
    return meta


def _parceiros() -> list:
    """Links de afiliados (variável SITE_PARCEIROS, JSON): [{"rotulo": "...", "url": "https://...", "onde": "lote|calc|ambos"}].
    Na url, {marca}, {modelo}, {ano} e {placa} (final da placa) são trocados pelos dados do lote. Inválido = ignorado."""
    bruto = os.environ.get("SITE_PARCEIROS", "").strip()
    if not bruto:
        return []
    try:
        itens = json.loads(bruto)
    except ValueError as e:
        print(f"SITE_PARCEIROS ignorada (JSON inválido): {e}")
        return []
    ok = []
    for p in itens if isinstance(itens, list) else []:
        if not isinstance(p, dict):
            continue
        rot, url = str(p.get("rotulo", "")).strip(), str(p.get("url", "")).strip()
        onde = str(p.get("onde", "ambos")).strip() or "ambos"
        if rot and url.startswith(("https://", "http://")) and onde in ("lote", "calc", "ambos"):
            ok.append({"rotulo": rot[:60], "url": url, "onde": onde})
        else:
            print(f"SITE_PARCEIROS: item ignorado {p!r}")
    return ok[:4]


def _grava(caminho: Path, obj):
    caminho.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":"), default=str), encoding="utf-8")
