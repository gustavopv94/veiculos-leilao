"""Cidade/UF: limpeza e validação contra a lista oficial de municípios do IBGE (municipios.json)."""
from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

UFS = frozenset("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split())
# textos que as fontes põem no lugar da cidade quando não sabem
_PLACEHOLDER = re.compile(r"^(sem informa\w*|nao informa\w*|n/?[ai]|-+|a definir|diversos|online|externo|ver edital)$")


def chave(s: str) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return " ".join(re.sub(r"[^a-z0-9]+", " ", s).split())


@lru_cache(maxsize=1)
def _ibge() -> tuple[dict, dict]:
    """(chave, UF) -> nome oficial  e  chave -> {UFs}"""
    dados = json.loads((Path(__file__).with_name("municipios.json")).read_text(encoding="utf-8"))
    por_par, por_nome = {}, {}
    for uf, nomes in dados.items():
        for n in nomes:
            k = chave(n)
            por_par[(k, uf)] = n
            por_nome.setdefault(k, set()).add(uf)
    return por_par, por_nome


def valida(cidade: str, uf: str) -> bool:
    """True se cidade/UF é um município real (no DF aceita as regiões administrativas, que não são municípios)."""
    if not cidade or uf not in UFS:
        return False
    return uf == "DF" or (chave(cidade), uf) in _ibge()[0]


@lru_cache(maxsize=8192)
def limpa(cidade: str, uf: str) -> tuple[str, str]:
    """Normaliza o par cidade/UF vindo das fontes. Só troca a UF quando a cidade não existe na UF informada
    e o nome aponta para um único município do país; caso contrário mantém o que veio."""
    cidade = re.sub(r"\s+", " ", (cidade or "").strip())
    uf = (uf or "").strip().upper()
    uf = uf if uf in UFS else ""
    # "Joinville - SC" / "Joinville/SC"
    if m := re.match(r"^(.+?)\s*(?:-|/)\s*([A-Za-z]{2})$", cidade):
        if m[2].upper() in UFS:
            cidade, uf = m[1], uf or m[2].upper()
    if _PLACEHOLDER.match(chave(cidade)):
        cidade = ""
    if not cidade:
        return "", uf
    if uf == "DF":
        return cidade, uf
    por_par, por_nome = _ibge()
    # variantes cada vez mais limpas; "Pedro II" (PI) é município, "Guarulhos I" é nome de pátio
    sem_par = re.sub(r"\s*\([^)]*\)\s*", " ", cidade).strip()             # "Goiânia (polo Industrial)"
    sem_rom = re.sub(r"\s+(?:I{1,3}|IV|V|VI{1,3})$", "", sem_par)          # "Guarulhos III"
    for v in dict.fromkeys((cidade, sem_par, sem_rom)):
        if (chave(v), uf) in por_par:
            return por_par[(chave(v), uf)], uf
    variantes = list(dict.fromkeys(chave(v) for v in (cidade, sem_par, sem_rom)))
    if uf:  # nome abreviado dentro da UF certa: "Pirapora" (SP) -> "Pirapora do Bom Jesus"
        for k in variantes:
            cand = [n for (kk, u), n in por_par.items() if u == uf and kk.startswith(k + " ")]
            if len(cand) == 1:
                return cand[0], uf
    for k in variantes:  # município único no país: corrige/preenche a UF
        ufs = por_nome.get(k, set())
        if len(ufs) == 1:
            u = next(iter(ufs))
            return por_par[(k, u)], u
    return sem_rom, uf
