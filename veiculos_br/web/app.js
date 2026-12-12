(() => {
"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = v => v == null ? "" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const num = v => v == null ? "" : Number(v).toLocaleString("pt-BR");

const MULTI = ["condicao", "uf", "tipo", "origem", "combustivel", "cambio", "fonte"];  // vários valores, separados por |
const SIMPLES = ["q", "cidade", "marca", "modelo", "preco_min", "preco_max", "ano_min", "ano_max", "km_min", "km_max", "dias", "data", "ordem"];
const BOOL = { sem_km: "1", so_foto: "", fav: "" };  // valor padrão
const ORDEM_COND = ["Sucata", "Grande monta", "Média monta", "Pequena monta", "Sinistrado", "Conservado", "Não informado"];
const CLASSE_COND = { "Sucata": "sucata", "Grande monta": "grande", "Média monta": "media", "Pequena monta": "pequena",
  "Sinistrado": "sinistrado", "Conservado": "conservado", "Não informado": "ni" };
const ROTULO_COND = { "Sinistrado": "Sinistrado (sem classif.)" };
const POR_PAGINA = 48;

let estado = {};
let pagina = 1, total = 0, carregando = false, geracao = 0;

// ---------------------------------------------------------------- estado <-> URL
function lerURL() {
  const p = new URLSearchParams(location.search);
  estado = {};
  for (const k of MULTI) estado[k] = (p.get(k) || "").split("|").filter(Boolean);
  for (const k of SIMPLES) estado[k] = p.get(k) || "";
  for (const [k, def] of Object.entries(BOOL)) estado[k] = p.has(k) ? p.get(k) : def;
  if (!estado.ordem) estado.ordem = "encerra";
}
function params(extra = {}) {
  const p = new URLSearchParams();
  for (const k of MULTI) if (estado[k].length) p.set(k, estado[k].join("|"));
  for (const k of SIMPLES) if (estado[k] && !(k === "ordem" && estado[k] === "encerra")) p.set(k, estado[k]);
  for (const [k, def] of Object.entries(BOOL)) if (estado[k] !== def) p.set(k, estado[k]);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p;
}
function gravarURL() {
  const qs = params().toString();
  history.replaceState(null, "", qs ? "?" + qs : location.pathname);
}

// ---------------------------------------------------------------- controles
function opcoesAno() {
  const ate = new Date().getFullYear() + 1, anos = [];
  for (let a = ate; a >= 1970; a--) anos.push(a);
  $("#ano_min").innerHTML = `<option value="">De</option>` + anos.map(a => `<option>${a}</option>`).join("");
  $("#ano_max").innerHTML = `<option value="">Até</option>` + anos.map(a => `<option>${a}</option>`).join("");
}
function sincronizarControles() {
  if (!$("#ano_min").options.length) opcoesAno();
  for (const k of ["q", "modelo", "preco_min", "preco_max", "ano_min", "ano_max", "km_min", "km_max", "ordem"]) $("#" + k).value = estado[k];
  $("#f-data").value = estado.data;
  $("#sem_km").checked = estado.sem_km === "1";
  $("#so_foto").checked = estado.so_foto === "1";
  if (document.activeElement !== $("#qTopo")) $("#qTopo").value = estado.q;
  if ($("#ordemMob").options.length) $("#ordemMob").value = estado.ordem;
}

let tDigita;
function limparTudo() { history.replaceState(null, "", location.pathname); lerURL(); sincronizarControles(); recarregar(); }
function ligar() {
  const muda = () => { gravarURL(); recarregar(); };
  const texto = (id) => $("#" + id).addEventListener("input", e => {
    clearTimeout(tDigita);
    tDigita = setTimeout(() => { estado[id] = e.target.value.trim(); muda(); }, 350);
  });
  ["q", "modelo", "preco_min", "preco_max", "km_min", "km_max"].forEach(texto);
  ["ano_min", "ano_max"].forEach(id => $("#" + id).addEventListener("change", e => { estado[id] = e.target.value; muda(); }));
  $("#qTopo").addEventListener("input", e => {  // a busca do topo e a da lateral são a mesma
    $("#q").value = e.target.value;
    clearTimeout(tDigita);
    tDigita = setTimeout(() => { estado.q = e.target.value.trim(); muda(); }, 350);
  });
  $("#q").addEventListener("input", e => { $("#qTopo").value = e.target.value; });
  document.addEventListener("keydown", e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector("dialog[open]")) {
      e.preventDefault();
      const alvo = mqPC.matches ? $("#qTopo") : $("#q");
      alvo.focus(); alvo.select();
    }
  });
  $("#p24").addEventListener("click", () => { estado.dias = estado.dias === "1" ? "" : "1"; sincronizarControles(); muda(); });
  $("#pDesc").addEventListener("click", () => { estado.ordem = "desconto"; sincronizarControles(); muda(); });
  const vista = (lista) => {
    $("#grade").classList.toggle("lista", lista);
    $("#vLista").classList.toggle("on", lista);
    $("#vGrade").classList.toggle("on", !lista);
    localStorage.setItem("vista", lista ? "lista" : "grade");
  };
  $("#vGrade").addEventListener("click", () => vista(false));
  $("#vLista").addEventListener("click", () => vista(true));
  vista(localStorage.getItem("vista") === "lista");
  $("#f-data").addEventListener("change", e => { estado.data = e.target.value; muda(); });
  $("#ordem").addEventListener("change", e => { estado.ordem = e.target.value; $("#ordemMob").value = estado.ordem; muda(); });
  $("#sem_km").addEventListener("change", e => { estado.sem_km = e.target.checked ? "1" : "0"; muda(); });
  $("#so_foto").addEventListener("change", e => { estado.so_foto = e.target.checked ? "1" : ""; muda(); });
  $("#f-uf").addEventListener("change", e => {
    estado.uf = [...e.target.selectedOptions].map(o => o.value).filter(Boolean);
    estado.cidade = "";
    muda();
  });
  $("#f-cidade").addEventListener("change", e => { estado.cidade = e.target.value; muda(); });
  $("#f-marca").addEventListener("change", e => { estado.marca = e.target.value; muda(); });
  document.querySelectorAll("[data-limpar]").forEach(b => b.addEventListener("click", limparTudo));
  const painel = (abrir) => { $("#filtros").classList.toggle("aberto", abrir); document.body.classList.toggle("travado", abrir); };
  $("#abrirFiltros").addEventListener("click", () => painel(true));
  $("#fecharFiltros").addEventListener("click", () => painel(false));
  $("#aplicar").addEventListener("click", () => { painel(false); window.scrollTo({ top: 0, behavior: "smooth" }); });
  $("#ordemMob").innerHTML = $("#ordem").innerHTML;
  $("#ordemMob").value = estado.ordem;
  $("#ordemMob").addEventListener("change", e => { estado.ordem = e.target.value; $("#ordem").value = estado.ordem; muda(); });
  const soVeiculos = () => { if (estado.fav === "1") { estado.fav = ""; muda(); } window.scrollTo({ top: 0, behavior: "smooth" }); };
  $("#navVeiculos").addEventListener("click", soVeiculos);
  $("#abVeiculos").addEventListener("click", soVeiculos);
  $("#abInicio").addEventListener("click", () => { limparTudo(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  $("#abFav").addEventListener("click", () => $("#btnFav").click());
  $("#abCalc").addEventListener("click", () => $("#btnCalc").click());
  $("#abCfg").addEventListener("click", () => $("#btnCfg").click());
  $("#btnBusca").addEventListener("click", () => { window.scrollTo({ top: 0, behavior: "smooth" }); $("#q").focus({ preventScroll: true }); });
  $("#modal").addEventListener("close", () => {
    devolverCalc();
    if (new URLSearchParams(location.search).has("lote")) gravarURL();
    if (estado.fav === "1") recarregar();
  });
  $("#btnFav").addEventListener("click", () => { estado.fav = estado.fav === "1" ? "" : "1"; muda(); });
  $("#btnCfg").addEventListener("click", abrirConfig);
  $("#cfg-fechar").addEventListener("click", () => $("#cfg").close());
  $("#cfg-salvar").addEventListener("click", () => { $("#cfg-msg").textContent = "salvando e testando o envio…"; salvarConfig(); });
  $("#cfg-teste").addEventListener("click", async () => {
    $("#cfg-msg").textContent = "enviando…";
    const r = await fetch("/api/lembretes/teste", { method: "POST" });
    const d = await r.json();
    $("#cfg-msg").textContent = r.ok ? "✔ enviado por: " + d.canais.join(", ") : "✘ " + (d.detail || "falhou");
  });
  $("#modal").addEventListener("click", e => { if (e.target === $("#modal")) $("#modal").close(); });
  $("#csv").addEventListener("click", e => { e.preventDefault();
    if (window.baixarCSV) window.baixarCSV(params().toString()); else location.href = "/api/csv?" + params().toString(); });
  document.addEventListener("click", e => {
    const chip = e.target.closest("[data-f]");
    if (chip && chip.closest(".filtros")) {
      const f = chip.dataset.f, v = chip.dataset.v;
      const arr = estado[f];
      const i = arr.indexOf(v);
      i >= 0 ? arr.splice(i, 1) : arr.push(v);
      muda();
      return;
    }
    const rm = e.target.closest("[data-rm]");
    if (rm) {
      const [f, v] = [rm.dataset.rm, rm.dataset.v];
      if (MULTI.includes(f)) estado[f] = estado[f].filter(x => x !== v);
      else estado[f] = BOOL[f] ?? "";
      sincronizarControles();
      muda();
      return;
    }
    const fb = e.target.closest("[data-fav]");
    if (fb) {
      const on = !fb.classList.contains("on");
      favoritar(fb.dataset.fav, on).then((res) => {
        if (on && res && res.motivo === "sem_login" && !sessionStorage.getItem("aviso_token")) {
          sessionStorage.setItem("aviso_token", "1");
          toast(`♥ Salvo só neste navegador. <a href="#" id="t-cfg">Entre ou crie uma conta grátis</a> para guardar seus favoritos em qualquer aparelho e receber lembretes.`);
          $("#t-cfg")?.addEventListener("click", ev => { ev.preventDefault(); $("#toast").hidden = true; window.Conta.abrir("cadastrar"); });
        } else if (on && res && res.motivo === "sem_token" && !sessionStorage.getItem("aviso_token")) {
          sessionStorage.setItem("aviso_token", "1");
          toast(`♥ Salvo só neste navegador. <a href="#" id="t-cfg">Configure o token do GitHub</a> para sincronizar e receber lembretes por e-mail.`);
          $("#t-cfg")?.addEventListener("click", ev => { ev.preventDefault(); $("#toast").hidden = true; abrirConfig(); });
        } else if (res && res.ok === false && !["sem_token", "sem_login"].includes(res.motivo))
          toast("✘ Não salvou " + (window.Conta ? "na sua conta" : "no GitHub") + ": " + esc(res.motivo) + " (ficou salvo neste navegador)");
        fb.classList.toggle("on", on); fb.textContent = on ? "♥" : "♡";
        if (!on) fb.parentNode.querySelector(".sino")?.remove();
        if (!on && estado.fav === "1") recarregar();
      });
      return;
    }
    const card = e.target.closest(".card");
    if (card && !e.target.closest("a")) abrirLote(card.dataset.id);
  });
  new IntersectionObserver(es => { if (es[0].isIntersecting) carregarMais(); }, { rootMargin: "800px" }).observe($("#fim"));
}

// ---------------------------------------------------------------- facetas
function chips(id, campo, lista, ordem) {
  const sel = estado[campo];
  let itens = lista.slice();
  for (const v of sel) if (!itens.some(x => x.v === v)) itens.push({ v, n: 0 });
  if (ordem) itens.sort((a, b) => (ordem.indexOf(a.v) + 99) % 99 - (ordem.indexOf(b.v) + 99) % 99);
  $(id).innerHTML = itens.map(x => {
    const rot = (campo === "condicao" ? (ROTULO_COND[x.v] || x.v) : x.v);
    const cls = campo === "condicao" ? ` cond ${CLASSE_COND[x.v] || ""}` : "";
    const on = sel.includes(x.v);
    return `<button class="opc${on ? " on" : ""}${x.n ? "" : " zero"}" data-f="${campo}" data-v="${esc(x.v)}" role="checkbox" aria-checked="${on}">` +
      `<span class="cx"></span>${campo === "condicao" ? `<span class="${cls.trim()}">${esc(rot)}</span>` : `<span class="rot">${esc(rot)}</span>`}` +
      `<span class="n">(${num(x.n)})</span></button>`;
  }).join("");
}
function opcoes(id, lista, atual, rotulo, multi = false) {
  const sel = multi ? atual : [atual];
  let itens = lista.slice();
  for (const v of sel) if (v && !itens.some(x => x.v === v)) itens.unshift({ v, n: 0 });
  $(id).innerHTML = (multi ? "" : `<option value="">${rotulo}</option>`) +
    itens.map(x => `<option value="${esc(x.v)}"${sel.includes(x.v) ? " selected" : ""}>${esc(x.v)} (${num(x.n)})</option>`).join("");
}
async function carregarFacetas(g) {
  const r = await fetch("/api/facetas?" + params().toString());
  const f = await r.json();
  if (g !== geracao) return;
  chips("#f-condicao", "condicao", f.condicao, ORDEM_COND);
  chips("#f-tipo", "tipo", f.tipo);
  chips("#f-origem", "origem", f.origem);
  chips("#f-combustivel", "combustivel", f.combustivel.filter(x => x.v !== "(vazio)"));
  chips("#f-cambio", "cambio", f.cambio.filter(x => x.v !== "(vazio)"));
  chips("#f-fonte", "fonte", f.fonte);
  const ufs = f.uf.filter(x => x.v !== "(vazio)").sort((a, b) => a.v.localeCompare(b.v));
  opcoes("#f-uf", ufs, estado.uf, "", true);
  $("#f-cidade").hidden = !estado.uf.length;
  if (f.cidade) opcoes("#f-cidade", f.cidade.filter(x => x.v !== "(vazio)").sort((a, b) => a.v.localeCompare(b.v, "pt-BR")), estado.cidade, "Todas as cidades");
  opcoesData(f.data || []);
  opcoes("#f-marca", f.marca.filter(x => x.v !== "(vazio)").sort((a, b) => a.v.localeCompare(b.v)), estado.marca, "Todas as marcas");
}

// filtro de data: valores "2026-12-12" (dia exato), "ate15" (de hoje até daqui a 15 dias), "mais90", "sem"
function diaISO(soma) {
  const d = new Date(); d.setDate(d.getDate() + soma);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function rotuloData(v) {
  let m;
  if (v === "sem") return "sem data (em breve)";
  if ((m = /^ate(\d+)$/.exec(v))) return `até ${m[1]} dias`;
  if ((m = /^mais(\d+)$/.exec(v))) return `mais de ${m[1]} dias`;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v))) {
    const dt = `${m[3]}/${m[2]}/${m[1]}`;
    if (v === diaISO(0)) return `Hoje, ${dt}`;
    if (v === diaISO(1)) return `Amanhã, ${dt}`;
    const sem = new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
    return `${sem.charAt(0).toUpperCase() + sem.slice(1)}, ${dt}`;
  }
  return v;
}
function opcoesData(lista) {
  const itens = lista.slice();
  if (estado.data && !itens.some(x => x.v === estado.data)) itens.unshift({ v: estado.data, n: 0 });
  const dias = itens.filter(x => /^\d/.test(x.v)), resto = itens.filter(x => !/^\d/.test(x.v));
  const opt = x => `<option value="${esc(x.v)}"${x.v === estado.data ? " selected" : ""}>${esc(rotuloData(x.v))} (${num(x.n)})</option>`;
  $("#f-data").innerHTML = `<option value="">Qualquer data</option>` +
    (dias.length ? `<optgroup label="Por dia">${dias.map(opt).join("")}</optgroup>` : "") +
    `<optgroup label="Por período">${resto.map(opt).join("")}</optgroup>`;
}

// ---------------------------------------------------------------- lista
function filtrosAtivos() {
  const out = [];
  for (const k of MULTI) for (const v of estado[k]) out.push([k, v, v]);
  const rot = { q: "busca", cidade: "", marca: "", modelo: "modelo", preco_min: "preço ≥", preco_max: "preço ≤", ano_min: "ano ≥",
    ano_max: "ano ≤", km_min: "km ≥", km_max: "km ≤" };
  for (const [k, r] of Object.entries(rot)) if (estado[k]) out.push([k, "", `${r} ${estado[k]}`.trim()]);
  if (estado.dias) out.push(["dias", "", estado.dias === "1" ? "encerra em 24 h" : `encerra em até ${estado.dias} dias`]);
  if (estado.data) out.push(["data", "", "leilão: " + rotuloData(estado.data)]);
  if (estado.fav === "1") out.push(["fav", "", "♥ só favoritos"]);
  if (estado.so_foto === "1") out.push(["so_foto", "", "só com foto"]);
  if (estado.sem_km === "0") out.push(["sem_km", "", "só com km informado"]);
  const nf = out.filter(([f]) => f !== "q" && f !== "fav").length;
  $("#nFiltros").textContent = nf ? `(${nf})` : "";
  document.querySelectorAll(".f-sec[data-auto]").forEach(d => {  // seção fechada com filtro ativo dentro: abre
    if (d.dataset.auto.split(" ").some(k => out.some(([f]) => f === k))) d.open = true;
  });
  $("#ativos").innerHTML = out.map(([f, v, t]) => `<button class="chip" data-rm="${f}" data-v="${esc(v)}">${esc(t)} ✕</button>`).join("");
}
function badge(c) { return `<span class="cond ${CLASSE_COND[c] || "ni"}">${esc(ROTULO_COND[c] || c || "Não informado")}</span>`; }
function cartao(l) {
  const ano = l.ano_modelo ? (l.ano_fab && l.ano_fab !== l.ano_modelo ? `${l.ano_fab}/${l.ano_modelo}` : l.ano_modelo) : "";
  const specs = [ano, l.km != null && `${num(l.km)} km`].filter(Boolean);
  const loc = [l.cidade, l.uf].filter(Boolean).join("/");
  const precoRot = l.lance_atual ? "Lance atual" : l.preco_ref ? "Lance inicial / mínimo" : "";
  const quando = l.data_encerramento || l.status || "";
  const cond = l.condicao || "Não informado";
  return `<article class="card${l.ativo === 0 ? " inativo" : ""}" data-id="${esc(l.id)}">
    <div class="foto"><button class="fav-btn${l.fav ? " on" : ""}" data-fav="${esc(l.id)}" title="${l.fav ? "Remover dos favoritos" : "Salvar nos favoritos"}">${l.fav ? "♥" : "♡"}</button>
      ${l.lembrar ? `<span class="sino" title="Lembrete ${esc(rotuloAnt(l.antecedencia_min))} antes">🔔</span>` : ""}${l.foto ? `<img loading="lazy" src="${esc(l.foto)}" alt="" onerror="this.remove()">` : ""}<div class="sem">sem foto</div>
      <div class="cond-wrap"><span class="cond ${CLASSE_COND[cond] || "ni"}">${cond === "Não informado" ? ic("info") : ""}${esc(ROTULO_COND[cond] || cond)}</span></div></div>
    <div class="corpo">
      <div class="tit" title="${esc(l.titulo)}">${esc(l.titulo)}</div>
      <div class="lin dupla">${specs.length ? `<span>${ic("cal")}<span>${specs.map(esc).join("<i>|</i>")}</span></span>` : ""}<span>${ic("local")}<span>${esc(loc || "local não informado")}</span></span></div>
      ${quando ? `<div class="lin">${ic("relogio")}<span>${esc(quando)}</span></div>` : ""}
      <div class="tags">${l.fonte ? `<span class="tag-fonte">${ic("martelo")}${esc(l.fonte)}</span>` : ""}${l.tipo ? `<span class="tag-tipo">${esc(l.tipo)}</span>` : ""}${l.ativo === 0 ? `<span class="tag-tipo">saiu do site</span>` : ""}</div>
      <div class="preco"><small>${precoRot}</small>${l.preco_ref ? brl(l.preco_ref) : `<span class="sem-preco">preço não informado</span>`}</div>
      <div class="card-bts">
        <button class="btn-prim ver" type="button">${ic("olho")}Ver detalhes</button>
        ${l.link ? `<a class="btn-sec site" href="${esc(l.link)}" target="_blank" rel="noopener" title="Abrir no site do leilão">${ic("externo")}<span>Abrir site</span></a>` : ""}
      </div>
    </div></article>`;
}
async function carregarMais() {
  if (carregando || (pagina > 1 && (pagina - 1) * POR_PAGINA >= total)) return;
  carregando = true;
  const g = geracao;
  $("#fim").textContent = "carregando…";
  try {
    const r = await fetch("/api/lotes?" + params({ pagina, por_pagina: POR_PAGINA }).toString());
    const d = await r.json();
    if (g !== geracao) return;
    total = d.total;
    if (pagina === 1) $("#grade").innerHTML = d.itens.length ? "" : `<div class="vazio">Nenhum veículo com esses filtros.</div>`;
    $("#grade").insertAdjacentHTML("beforeend", d.itens.map(cartao).join(""));
    $("#resumo").textContent = num(total);
    pagina++;
    const mostrando = Math.min((pagina - 1) * POR_PAGINA, total);
    $("#fim").textContent = total ? `Mostrando ${num(mostrando)} de ${num(total)} veículos` + (mostrando >= total ? "" : " · role para ver mais") : "";
  } catch (e) {
    $("#fim").textContent = "erro ao carregar: " + e;
  } finally {
    if (g === geracao) carregando = false;
  }
}
async function contar24h(g) {  // quantos dos filtrados encerram nas próximas 24 h
  try {
    const d = await (await fetch("/api/lotes?" + params({ dias: 1, pagina: 1, por_pagina: 1 }).toString())).json();
    if (g === geracao) $("#st24").textContent = num(d.total);
  } catch (e) { /* */ }
}
function recarregar() {
  const fav = estado.fav === "1";
  $("#p24").classList.toggle("on", estado.dias === "1");
  $("#btnFav").classList.toggle("ativo", fav);
  $("#navVeiculos").classList.toggle("ativo", !fav);
  $("#abFav").classList.toggle("ativo", fav);
  $("#abVeiculos").classList.toggle("ativo", !fav);
  contarFav();
  geracao++;
  pagina = 1; total = 0; carregando = false;
  filtrosAtivos();
  carregarFacetas(geracao);
  carregarMais();
  contar24h(geracao);
}

// ---------------------------------------------------------------- detalhe
const ic = n => `<svg class="ic"><use href="#i-${n}"/></svg>`;
const mqPC = matchMedia("(min-width: 901px)");
const quandoTx = d => String(d || "").replace(/^(\d{2}\/\d{2}\/\d{4}) (\d{1,2}:\d{2}).*$/, "$1 às $2");
const capital = s => s ? s[0].toUpperCase() + s.slice(1) : s;
let detPre = null;

function kv(pares) {
  return pares.filter(([, v]) => v || v === 0).map(([k, v, html]) =>
    `<div class="d-kv"><span>${esc(k)}</span><span>${html ? v : esc(v)}</span></div>`).join("");
}
function cartaoDet(id, icone, titulo, corpo, aberto, extra = "") {
  return `<details class="d-card ${extra}" id="${id}"${aberto ? " open" : ""}>
    <summary>${ic(icone)}<span>${titulo}</span>${ic("baixo")}</summary><div class="d-card-corpo">${corpo}</div></details>`;
}

// Links de parceiros (afiliados), vindos de window.PARCEIROS: discretos, só texto, marcados como "Parceiros"
function parceiros(onde, l = {}) {
  const lista = (window.PARCEIROS || []).filter(p => p.onde === onde || p.onde === "ambos");
  if (!lista.length) return "";
  const dados = { marca: l.marca, modelo: l.modelo, ano: l.ano_modelo || l.ano_fab, placa: l.final_placa };
  const links = lista.map(p => {
    const url = p.url.replace(/\{(marca|modelo|ano|placa)\}/g, (_, k) => encodeURIComponent(dados[k] ?? ""));
    return /^https?:\/\//.test(url) ? `<a href="${esc(url)}" target="_blank" rel="sponsored noopener">${esc(p.rotulo)} ↗</a>` : "";
  }).filter(Boolean).join("");
  return links ? `<div class="parceiros"><span>Parceiros</span>${links}</div>` : "";
}

async function abrirLote(id) {
  const r = await fetch("/api/lotes/" + encodeURIComponent(id));
  const l = r.ok ? await r.json() : null;
  if (!l || !l.id) { toast("✘ Veículo não encontrado (pode ter saído do site do leilão)."); return; }
  const pc = mqPC.matches;
  const det = l.detalhes || {};
  const loteN = Object.entries(det).find(([k]) => /^lote\s*n/i.test(k))?.[1];
  const ano = [l.ano_fab, l.ano_modelo].filter(Boolean).join("/");
  const local = [l.cidade, l.uf].filter(Boolean).join("/");
  const fotos = (l.fotos && l.fotos.length) ? l.fotos : (l.foto ? [l.foto] : []);
  const valor = l.lance_atual || l.preco_ref;
  const valorRot = l.lance_atual ? "Lance atual" : l.valor_minimo ? "Lance inicial / mínimo" : "Preço de referência";

  const tags = [
    loteN && `<span class="d-tag forte">Lote: ${esc(loteN)}</span>`,
    l.fonte && `<span class="d-tag">Fonte: ${esc(l.fonte)}</span>`,
    l.data_encerramento && `<span class="d-tag">${ic("cal")}Leilão: ${esc(quandoTx(l.data_encerramento))}</span>`,
    l.ativo === 0 && `<span class="d-tag alerta">Saiu do site do leilão</span>`,
  ].filter(Boolean).join("");
  const chipsMob = [l.tipo, l.marca, l.combustivel, l.cor].filter(Boolean).map(t => `<span class="d-chip">${esc(t)}</span>`).join("");

  const galeria = fotos.length ? `
    <div class="d-galeria${fotos.length < 2 ? " uma" : ""}">
      <div class="d-foto">
        <div class="d-trilho" id="d-trilho">${fotos.map((u, i) => `<div class="d-slide"><img src="${esc(u)}" alt="Foto ${i + 1}" ${i ? 'loading="lazy"' : ""} onerror="this.parentNode.classList.add('quebrada')"></div>`).join("")}</div>
        ${fotos.length > 1 ? `<button class="d-seta esq" data-passo="-1" aria-label="Foto anterior">${ic("esq")}</button>
        <button class="d-seta dir" data-passo="1" aria-label="Próxima foto">${ic("dir")}</button>` : ""}
        <a class="d-expandir" id="d-expandir" href="${esc(fotos[0])}" target="_blank" rel="noopener" title="Abrir foto em tamanho real">${ic("expandir")}</a>
        <span class="d-cont" id="d-cont">1 / ${fotos.length}</span>
      </div>
      ${fotos.length > 1 ? `<div class="d-thumbs"><div class="d-thumbs-in" id="d-thumbs">${fotos.map((u, i) =>
        `<button class="d-thumb${i ? "" : " on"}" data-i="${i}" aria-label="Foto ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()"></button>`).join("")}</div></div>` : ""}
    </div>` : `<div class="d-galeria uma"><div class="d-foto"><div class="d-semfoto">${ic("carro")}<span>sem foto</span></div></div></div>`;

  const veiculo = kv([
    ["Marca", l.marca], ["Modelo", l.modelo], ["Ano fab./modelo", ano],
    ["Quilometragem", l.km != null ? num(l.km) + " km" : "não informada"], ["Combustível", l.combustivel], ["Câmbio", l.cambio],
    ["Cor", l.cor], ["Final da placa", l.final_placa], ["Tipo", l.tipo], ["Origem", l.origem],
    ["Local", local], ["Endereço", l.endereco],
  ]);
  const pracas = (l.pracas || []).map(p => [p.nome, [p.data, p.valor ? brl(p.valor) : ""].filter(Boolean).join(" — ")]);
  const leilao = kv([
    ["Preço de referência", brl(l.preco_ref)], ["Lance atual", brl(l.lance_atual)], ["Lance inicial / mínimo", brl(l.valor_minimo)],
    ["Avaliação / mercado", brl(l.valor_avaliacao)], ["Desconto", l.desconto ? l.desconto + "%" : ""],
    ["Data do leilão", l.data_encerramento],
    ["Situação", l.status && `<span class="d-status">${esc(capital(l.status))}</span>`, true],
    ["Modalidade", l.modalidade_original || l.modalidade], ["Comitente", l.comitente], ["Leiloeiro", l.leiloeiro], ["Fonte", l.fonte],
    ["Lote", loteN && `<span class="d-tag forte">${esc(loteN)}</span>`, true],
  ]);
  const detFonte = kv(Object.entries(det).map(([k, v]) => [k, v && typeof v === "object" ? JSON.stringify(v) : v]));
  const docs = (l.documentos || []).map(d => `<a class="btn-sec" href="${esc(d.url)}" target="_blank" rel="noopener">${ic("nota")} ${esc(d.nome)}</a>`).join("");
  const selos = Array.isArray(l.selos) ? l.selos.filter(Boolean) : [];
  const condicao = `<div class="d-cond">${badge(l.condicao)}</div>` + kv([
    ["Origem", l.origem], ["Selos", selos.join(", ")], ["Sua anotação", l.nota || "—"],
  ]);
  const historico = kv([...pracas, ["Data do leilão", l.data_encerramento], ["Situação", l.status && capital(l.status)],
    ["Visto na fonte em", (l.visto_em || "").replace("T", " ").slice(0, 16)]]);
  const vazio = t => `<p class="d-vazio">${t}</p>`;
  const abas = [
    ["geral", "grade", "Geral"],
    ["fotos", "imagem", `Fotos (${fotos.length})`],
    ["detalhes", "lista", "Detalhes"],
    ["docs", "nota", "Documentação"],
    ["obs", "balao", "Observações"],
    ["hist", "relogio", "Histórico"],
  ];
  const paineis = {
    geral: `<div class="d-cards tres">
      ${cartaoDet("d-c-veiculo", "carro", "Veículo", veiculo, true)}
      ${cartaoDet("d-c-leilao", "martelo", "Leilão", leilao, true)}
      ${cartaoDet("d-c-cond", "info", "Condição", condicao, true)}</div>`,
    fotos: fotos.length ? `<div class="d-fotos-grade">${fotos.map((u, i) =>
      `<button data-ir="${i}" aria-label="Ver foto ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()"></button>`).join("")}</div>`
      : vazio("Este lote não tem fotos."),
    detalhes: detFonte ? `<div class="d-card"><div class="d-card-corpo"><div class="d-kv2">${detFonte}</div></div></div>` : vazio("A fonte não informou detalhes extras."),
    docs: docs ? `<div class="d-docs">${docs}</div>` : vazio("Nenhum documento (edital, laudo) foi informado pela fonte. Confira no site do leilão."),
    obs: l.descricao ? `<div class="m-desc">${esc(l.descricao)}</div>` : vazio("A fonte não publicou descrição para este lote."),
    hist: historico ? `<div class="d-card"><div class="d-card-corpo">${historico}</div></div>` : vazio("Sem histórico."),
  };
  const antOpts = ANTECEDENCIAS.map(m => `<option value="${m}"${l.lembrar && l.antecedencia_min === m ? " selected" : ""}>${rotuloAnt(m)} antes</option>`).join("");

  $("#m-corpo").innerHTML = `
    <header class="d-cab">
      <button class="d-voltar mob" data-fechar aria-label="Voltar">${ic("voltar")}</button>
      <div class="d-cab-tit">
        <nav class="d-migalha pc"><button data-fechar aria-label="Início">${ic("casa")}</button>${ic("dir")}<button data-fechar>Veículos</button>${ic("dir")}<span>Detalhes do veículo</span></nav>
        <h2 class="pc" title="${esc(l.titulo)}">${esc(l.titulo)}</h2>
        <h2 class="mob">Detalhes do veículo</h2>
        ${tags ? `<div class="d-tags pc">${tags}</div>` : ""}
      </div>
      <div class="d-cab-acoes pc">
        <button class="btn-sec" data-dfav>${ic("estrela")}<span data-rot="Salvo|Salvar">Salvar</span></button>
        <button class="btn-sec" data-compart>${ic("compartilhar")}<span>Compartilhar</span></button>
        <button class="d-x" data-fechar aria-label="Fechar">${ic("x")}</button>
      </div>
    </header>
    <div class="d-grid">
      <div class="d-esq">
        ${galeria}
        <div class="d-resumo mob">
          <div class="d-tit-mob"><h1>${esc(l.titulo)}</h1><button class="d-coracao" data-dfav aria-label="Favorito">${ic("coracao2")}</button></div>
          ${chipsMob ? `<div class="d-chips">${chipsMob}</div>` : ""}
          <div class="d-preco">
            <div><small>${valorRot}</small><b>${valor ? brl(valor) : `<span class="sem-preco">não informado</span>`}</b></div>
            ${l.data_encerramento || l.status ? `<div><small>Encerramento</small><span>${ic("cal")}${esc(l.data_encerramento || l.status)}</span></div>` : ""}
          </div>
        </div>
        <div class="d-acoes">
          <a class="btn-prim d-abrir" href="${esc(l.link)}" target="_blank" rel="noopener"><span class="pc">${ic("externo")}</span><span class="mob">${ic("martelo")}</span>
            Abrir no site do leilão <span class="mob">${ic("externo")}</span></a>
          <div class="d-acoes-sec">
            <button class="d-ac" data-dfav>${ic("estrela")}<span class="pc" data-rot="Nos favoritos|Salvar nos favoritos">Salvar nos favoritos</span><span class="mob">Favorito</span></button>
            <button class="d-ac${l.lembrar ? " on" : ""}" id="d-bt-lembrar">${ic("sino")}<span>Lembrar</span></button>
            <button class="d-ac${l.nota ? " on" : ""}" id="d-bt-nota">${ic("lapis")}<span class="pc">${l.nota ? "Anotação" : "Adicionar anotação"}</span><span class="mob">Anotação</span></button>
            <button class="d-ac mob" id="d-bt-calc">${ic("calc")}<span>Calcular</span></button>
          </div>
        </div>
        <div class="d-painel" id="d-p-lembrar" ${l.lembrar ? "" : "hidden"}>
          <label>${ic("sino")} Lembrar do leilão
            <select id="lb-ant"><option value="0">não lembrar</option>${antOpts}</select></label>
        </div>
        <div class="d-painel" id="d-p-nota" ${l.nota ? "" : "hidden"}>
          <textarea id="lb-nota" maxlength="500" rows="2" placeholder="anotação (ex.: lance máx. R$ 20 mil, ver pneus)">${esc(l.nota || "")}</textarea>
        </div>
        <div id="lb-msg" class="aviso d-msg">${l.data_ref ? "" : "Sem data de leilão ainda — o lembrete vale quando a data aparecer numa próxima coleta."}</div>
        <nav class="d-abas" role="tablist">${abas.map(([k, i, t], n) =>
          `<button role="tab" data-aba="${k}" class="${n ? "" : "on"}" aria-selected="${!n}">${ic(i)}<span>${t}</span></button>`).join("")}</nav>
        ${abas.map(([k], n) => `<div class="d-aba" data-painel="${k}" ${n ? "hidden" : ""}>${paineis[k]}</div>`).join("")}
        ${parceiros("lote", l)}
        <p class="aviso d-rodape">Dados copiados de ${esc(l.fonte)} em ${esc((l.visto_em || "").replace("T", " "))}. Confira sempre o edital e a página oficial antes de dar lance.</p>
      </div>
      <aside class="d-dir pc" id="d-calc"></aside>
    </div>`;

  const m = $("#modal");
  if (!m.open) m.showModal();
  m.focus({ preventScroll: true });  // sem anel de foco no primeiro botão
  m.scrollTop = 0;
  ligarGaleria(fotos);

  let fav = !!l.fav;
  const pintarFav = () => m.querySelectorAll("[data-dfav]").forEach(b => {
    b.classList.toggle("on", fav);
    b.title = fav ? "Remover dos favoritos" : "Salvar nos favoritos";
    const rot = b.querySelector("[data-rot]");
    if (rot) rot.textContent = rot.dataset.rot.split("|")[fav ? 0 : 1];
  });
  pintarFav();
  const salvar = async (msg) => {
    const ant = +$("#lb-ant").value;
    if (ant && !fav) fav = true;  // lembrete implica favorito
    pintarFav();
    const res = await favoritar(l.id, fav, { lembrar: ant > 0, antecedencia_min: ant || 60, nota: $("#lb-nota").value });
    if (!fav) $("#lb-ant").value = "0";
    $("#d-bt-lembrar").classList.toggle("on", fav && +$("#lb-ant").value > 0);
    $("#lb-msg").textContent = msg || (fav ? (ant ? `✔ lembrete ${rotuloAnt(ant)} antes do leilão` : "✔ salvo nos favoritos") : "removido dos favoritos");
    const c = document.querySelector(`.card[data-id="${CSS.escape(l.id)}"] .fav-btn`);
    if (c) { c.classList.toggle("on", fav); c.textContent = fav ? "♥" : "♡"; }
    const cfg = await (await fetch("/api/lembretes/config")).json();
    if (res && res.ok === false && !["sem_token", "sem_login"].includes(res.motivo))
      $("#lb-msg").textContent = "✘ não salvou " + (cfg.contas ? "na sua conta: " : "no GitHub: ") + res.motivo;
    else if (cfg.contas && !cfg.token) $("#lb-msg").insertAdjacentHTML("beforeend", ` · salvo só neste navegador${ant ? " — o lembrete NÃO será enviado" : ""}. <a href="#" id="lb-cfg">Entre ou crie uma conta</a> para guardar e receber lembretes`);
    else if (cfg.estatico && !cfg.token) $("#lb-msg").insertAdjacentHTML("beforeend", ` · salvo só neste navegador${ant ? " — o lembrete NÃO será enviado" : ""}. <a href="#" id="lb-cfg">Configurar o token</a> para sincronizar e receber lembretes`);
    else if (cfg.estatico && ant && ant < 180) $("#lb-msg").textContent += " · o aviso pode atrasar até ~1 h; prefira 3 h ou mais";
    else if (cfg.estatico && ant) $("#lb-msg").textContent += " · um e-mail de confirmação chega em alguns minutos";
    if (cfg.contas && !cfg.token) { $("#lb-cfg")?.addEventListener("click", e => { e.preventDefault(); window.Conta.abrir("entrar"); }); return; }
    else if (ant && !cfg.algum_celular) $("#lb-msg").textContent += " · configure o e-mail em Lembretes, no topo";
    $("#lb-cfg")?.addEventListener("click", e => { e.preventDefault(); abrirConfig(); });
  };
  m.querySelectorAll("[data-dfav]").forEach(b => b.addEventListener("click", () => { fav = !fav; salvar(); }));
  m.querySelectorAll("[data-fechar]").forEach(b => b.addEventListener("click", () => m.close()));
  m.querySelector("[data-compart]").addEventListener("click", e => compartilhar(l, e.currentTarget));
  const painel = (bt, p, foco) => $(bt).addEventListener("click", () => {
    const abrir = $(p).hidden;
    $(p).hidden = !abrir;
    if (abrir) $(foco).focus();
  });
  painel("#d-bt-lembrar", "#d-p-lembrar", "#lb-ant");
  m.querySelector(".d-abas").addEventListener("click", e => {
    const b = e.target.closest("[data-aba]");
    if (!b) return;
    m.querySelectorAll("[data-aba]").forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", x === b); });
    m.querySelectorAll("[data-painel]").forEach(p => { p.hidden = p.dataset.painel !== b.dataset.aba; });
  });
  painel("#d-bt-nota", "#d-p-nota", "#lb-nota");

  detPre = {
    id: l.id, titulo: l.titulo, fonte: l.fonte, foto: fotos[0], lance: l.lance_atual || l.preco_ref || l.valor_minimo,
    tipo: l.tipo, marca: l.marca, modelo: l.modelo, ano: l.ano_modelo || l.ano_fab,
    salvarNota: async (txt) => {
      const atual = $("#lb-nota").value.split(" | ").filter(p => p && !p.startsWith("Lance máx.")).join(" | ");
      $("#lb-nota").value = (txt + (atual ? " | " + atual : "")).slice(0, 500);
      $("#d-p-nota").hidden = false;
      $("#d-bt-nota").classList.add("on");
      fav = true;
      await salvar("✔ lance máximo salvo na anotação");
    },
  };
  $("#d-bt-calc").addEventListener("click", () => abrirCalc(detPre));
  if (pc) abrirCalc(detPre, $("#d-calc"));
  $("#lb-ant").addEventListener("change", () => salvar());
  let tNota;
  $("#lb-nota").addEventListener("input", () => {
    $("#d-bt-nota").classList.toggle("on", !!$("#lb-nota").value.trim());
    clearTimeout(tNota);
    tNota = setTimeout(() => { if (fav || $("#lb-nota").value.trim()) { fav = true; salvar("✔ anotação salva"); } }, 700);
  });
}

function ligarGaleria(fotos) {
  const tr = $("#d-trilho");
  if (!tr) return;
  const thumbs = $("#d-thumbs");
  let atual = 0;
  const ir = (i, suave = true) => tr.scrollTo({ left: Math.max(0, Math.min(fotos.length - 1, i)) * tr.clientWidth, behavior: suave ? "smooth" : "auto" });
  const marcar = () => {
    const i = Math.round(tr.scrollLeft / Math.max(1, tr.clientWidth));
    if (i === atual && $("#d-cont").dataset.i === String(i)) return;
    atual = i;
    $("#d-cont").dataset.i = i;
    $("#d-cont").textContent = `${i + 1} / ${fotos.length}`;
    $("#d-expandir").href = fotos[i];
    if (!thumbs) return;
    thumbs.querySelectorAll(".d-thumb").forEach((t, k) => t.classList.toggle("on", k === i));
    const t = thumbs.children[i];
    if (!t) return;
    if (thumbs.scrollHeight > thumbs.clientHeight + 2) {  // coluna vertical (PC)
      if (t.offsetTop < thumbs.scrollTop || t.offsetTop + t.offsetHeight > thumbs.scrollTop + thumbs.clientHeight)
        thumbs.scrollTo({ top: t.offsetTop - (thumbs.clientHeight - t.offsetHeight) / 2, behavior: "smooth" });
    } else if (t.offsetLeft < thumbs.scrollLeft || t.offsetLeft + t.offsetWidth > thumbs.scrollLeft + thumbs.clientWidth)
      thumbs.scrollTo({ left: t.offsetLeft - (thumbs.clientWidth - t.offsetWidth) / 2, behavior: "smooth" });
  };
  let raf;
  tr.addEventListener("scroll", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(marcar); }, { passive: true });
  $("#modal").querySelectorAll(".d-seta").forEach(b => b.addEventListener("click", () => {
    const n = atual + +b.dataset.passo;
    const volta = n < 0 || n >= fotos.length;  // do fim para o começo (e vice-versa) sem animar por todas as fotos
    ir(n < 0 ? fotos.length - 1 : n >= fotos.length ? 0 : n, !volta);
  }));
  thumbs?.addEventListener("click", e => { const b = e.target.closest(".d-thumb"); if (b) ir(+b.dataset.i); });
  $("#modal").querySelector(".d-fotos-grade")?.addEventListener("click", e => {
    const b = e.target.closest("[data-ir]");
    if (!b) return;
    $("#modal").scrollTo({ top: 0, behavior: "smooth" });
    ir(+b.dataset.ir, false);
  });
  tr.tabIndex = 0;
  tr.addEventListener("keydown", e => {
    if (e.key === "ArrowRight") { e.preventDefault(); ir(atual + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); ir(atual - 1); }
  });
  new ResizeObserver(() => ir(atual, false)).observe(tr);  // mantém a foto atual ao redimensionar
}

async function compartilhar(l, bt) {
  const url = location.origin + location.pathname + "?lote=" + encodeURIComponent(l.id);
  if (navigator.share && !mqPC.matches) {
    try { await navigator.share({ title: l.titulo, url }); } catch (e) { /* cancelado */ }
    return;
  }
  const rot = bt.querySelector("span");
  try { await navigator.clipboard.writeText(url); rot.textContent = "Link copiado!"; }
  catch (e) { rot.textContent = "Não copiou"; }
  setTimeout(() => { rot.textContent = "Compartilhar"; }, 2200);
}

// ---------------------------------------------------------------- favoritos / lembretes
const ANTECEDENCIAS = window.MODO_ESTATICO ? [60, 180, 720, 1440, 2880] : [30, 60, 180, 720, 1440, 2880];
function rotuloAnt(m) { return !m ? "" : m < 60 ? `${m} min` : m < 1440 ? `${m / 60} h` : `${m / 1440} dia${m >= 2880 ? "s" : ""}`; }
async function favoritar(id, on, extra = {}) {
  const url = "/api/favoritos/" + encodeURIComponent(id);
  const r = on ? await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(extra) })
    : await fetch(url, { method: "DELETE" });
  contarFav();
  try { return await r.json(); } catch (e) { return null; }
}
async function contarFav() {
  try {
    const f = await (await fetch("/api/favoritos")).json();
    const soLocal = window.FavsGitHub && window.FavsGitHub.temPendentes();
    $("#nFav").textContent = f.length ? `(${f.length}${soLocal ? " · só neste navegador" : ""})` : "";
    $("#nFav").title = !soLocal ? "" : window.Conta ? "Entre na sua conta para guardar estes favoritos"
      : "Ainda não enviados ao GitHub: configure o token no 🔔 do topo";
  } catch (e) { /* */ }
}
function configEstatico(c) {
  $("#cfg .cfg-corpo").innerHTML = `
    <p>Os favoritos ficam salvos no arquivo <code>favoritos.json</code> do repositório <b>${esc(c.repo)}</b>. Para gravar nele
      (e o GitHub enviar os lembretes por e-mail), este navegador precisa de um <b>token</b> do GitHub — feito uma vez em cada aparelho.
      Sem o token, os favoritos ficam salvos só neste navegador e os lembretes não são enviados.</p>
    <ol class="aviso">
      <li>Abra <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com/settings/personal-access-tokens/new</a>.</li>
      <li>Nome: “leiloes”; validade: a que preferir; <b>Repository access</b>: <i>Only select repositories</i> → <b>${esc(c.repo.split("/")[1] || "")}</b>.</li>
      <li><b>Permissions → Repository permissions</b>: <b>Contents: Read and write</b> e <b>Actions: Read and write</b>
        (esta última só para o botão de e-mail de teste). Gere e copie o token.</li>
    </ol>
    <input id="cfg-token" type="password" placeholder="${c.token ? "token já salvo neste navegador — cole outro para trocar" : "github_pat_..."}" style="width:100%">
    <div class="m-acoes">
      <button id="cfg-salvar2" class="btn prim">Salvar token</button>
      ${c.token ? `<button id="cfg-teste2" class="btn">Enviar e-mail de teste</button><button id="cfg-sair" class="btn">Esquecer token</button>` : ""}
      <span id="cfg-msg" class="aviso">${c.token ? (c.pendentes ? "Token configurado, mas há favoritos ainda não enviados ao GitHub" : "Token configurado ✔") : (c.pendentes ? "⚠ favoritos salvos só neste navegador" : "")}</span>
    </div>
    <p class="aviso">Lembretes: o GitHub confere a cada ~15 min (às vezes atrasa até 1 h) e manda e-mail para o endereço
      configurado no repositório. Ao marcar um lembrete, chega um e-mail de confirmação em alguns minutos.
      O token fica guardado só neste navegador.</p>`;
  $("#cfg-salvar2").addEventListener("click", async () => {
    const t = $("#cfg-token").value.trim();
    if (!t) return;
    $("#cfg-msg").textContent = "conferindo…";
    const r = await fetch(`https://api.github.com/repos/${c.repo}`, { headers: { Authorization: "Bearer " + t } });
    const j = r.ok ? await r.json() : {};
    if (!r.ok || !(j.permissions && j.permissions.push)) { $("#cfg-msg").textContent = "✘ token sem permissão de escrita nesse repositório"; return; }
    localStorage.setItem("gh_token", t);
    await window.FavsGitHub.carregar();  // mescla o arquivo do GitHub com o que foi salvo aqui e envia
    $("#cfg-msg").textContent = window.FavsGitHub.temPendentes()
      ? "✘ token salvo, mas não consegui gravar os favoritos no GitHub — confira a permissão Contents"
      : "✔ token salvo — favoritos sincronizados com o GitHub";
    recarregar();
  });
  $("#cfg-teste2")?.addEventListener("click", async () => {
    $("#cfg-msg").textContent = "pedindo ao GitHub…";
    const r = await fetch(`https://api.github.com/repos/${c.repo}/actions/workflows/lembretes.yml/dispatches`, {
      method: "POST", headers: { Authorization: "Bearer " + localStorage.getItem("gh_token"), Accept: "application/vnd.github+json",
        "Content-Type": "application/json" }, body: JSON.stringify({ ref: "main", inputs: { teste: "true" } }) });
    $("#cfg-msg").textContent = r.ok ? "✔ pedido enviado — o e-mail de teste chega em 1–3 min"
      : r.status === 403 || r.status === 404 ? "✘ o token não tem a permissão Actions: Read and write" : `✘ GitHub respondeu ${r.status}`;
  });
  $("#cfg-sair")?.addEventListener("click", () => { localStorage.removeItem("gh_token"); $("#cfg-msg").textContent = "token removido deste navegador"; });
}
async function abrirConfig() {
  if (window.Conta) { window.Conta.abrir(); return; }
  if (window.MODO_ESTATICO) { configEstatico(await (await fetch("/api/lembretes/config")).json()); $("#cfg").showModal(); return; }
  const c = await (await fetch("/api/lembretes/config")).json();
  $("#cfg-user").value = c.email_usuario || "";
  $("#cfg-para").value = c.email_para && c.email_para !== c.email_usuario ? c.email_para : "";
  $("#cfg-pass").value = "";
  $("#cfg-pass").placeholder = c.email ? "senha de app já salva — preencha só para trocar" : "senha de app (16 caracteres)";
  $("#cfg-win").checked = c.windows;
  $("#cfg-msg").textContent = c.email ? `E-mail configurado ✔ (envia para ${c.email_para})` : "";
  $("#cfg").showModal();
}
async function salvarConfig() {
  const r = await fetch("/api/lembretes/config", { method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email_usuario: $("#cfg-user").value, email_senha: $("#cfg-pass").value,
      email_para: $("#cfg-para").value, windows: $("#cfg-win").checked }) });
  const c = await r.json();
  if (!r.ok) { $("#cfg-msg").textContent = "✘ " + (c.detail || "erro ao salvar"); return; }
  $("#cfg-pass").value = "";
  $("#cfg-msg").textContent = c.email ? `✔ salvo — um e-mail de teste foi enviado para ${c.email_para}` : "✔ salvo";
}

// ---------------------------------------------------------------- calculadora de arrematação
const normTx = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function lerNum(v) {  // aceita "50.000,00", "50000", "5,5", "R$ 31.000"
  let t = String(v ?? "").replace(/[R$\s%]/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = parseFloat(t);
  return isFinite(n) ? n : null;
}
const fmtNum = v => v == null ? "" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const brl2 = v => v == null ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const CALC_PADRAO = { pct: 70, com: 5, taxas: {} };
let calcCtx = {};  // { salvarNota } quando aberta a partir de um veículo
function calcPref() { try { return { ...CALC_PADRAO, ...JSON.parse(localStorage.getItem("calc_pref")) }; } catch (e) { return { ...CALC_PADRAO }; } }
function calcGuardarPref() {
  const taxas = {};
  document.querySelectorAll(".c-taxa").forEach(i => { if (lerNum(i.value) != null) taxas[i.dataset.k] = lerNum(i.value); });
  localStorage.setItem("calc_pref", JSON.stringify({ pct: lerNum($("#c-pct").value) ?? CALC_PADRAO.pct,
    com: lerNum($("#c-com").value) ?? CALC_PADRAO.com, taxas }));
}
function calcular() {
  const fipe = lerNum($("#c-fipe").value), pct = lerNum($("#c-pct").value) ?? 0, com = lerNum($("#c-com").value) ?? 0;
  const lance = lerNum($("#c-lance").value);
  let taxas = 0;
  document.querySelectorAll(".c-taxa").forEach(i => { taxas += lerNum(i.value) || 0; });
  const r = { fipe, pct, com, lance, taxas, max: null };
  if (fipe) {
    r.teto = fipe * pct / 100;
    r.max = Math.max(0, (r.teto - taxas) / (1 + com / 100));  // lance + lance×com + taxas = teto
  }
  if (lance != null) {
    r.comissao = lance * com / 100;
    r.custo = lance + r.comissao + taxas;
    if (fipe) r.pctFipe = r.custo / fipe * 100;
  }
  return r;
}
function calcRender() {
  const r = calcular();
  calcCtx.ultimo = r;
  const linha = (k, v, cls = "") => `<div class="linha${cls === "total" ? " total" : ""}"><span>${k}</span><b class="${cls}">${v}</b></div>`;
  let h = "";
  if (r.lance != null) {
    h += `<div class="res-bloco"><div class="res-sub">Com lance de ${brl2(r.lance)}</div>`;
    h += linha("Lance informado", brl2(r.lance));
    h += linha(`Comissão (${fmtNum(r.com)}%)`, brl2(r.comissao));
    if (r.taxas) h += linha("Taxas e custos fixos", brl2(r.taxas));
    h += linha("Custo total <small>(lance + comissão + taxas)</small>", brl2(r.custo), "total");
    if (r.fipe) {
      const ok = r.lance <= r.max;
      h += linha("Custo em % da FIPE", fmtNum(Math.round(r.pctFipe * 10) / 10) + "%", ok ? "ok" : "ruim");
      h += linha("Economia vs. FIPE", brl2(r.fipe - r.custo), r.fipe - r.custo >= 0 ? "ok" : "ruim");
    }
    h += `</div>`;
  }
  if (r.fipe) {
    h += `<div class="res-bloco res-max" id="calc-max"><div class="res-sub">Lance máximo <small>(custo total até ${fmtNum(r.pct)}% da FIPE)</small></div>
      <div class="grande">${brl2(r.max)}</div>`;
    h += linha("Teto do custo total", brl2(r.teto));
    h += linha(`Comissão no lance máximo (${fmtNum(r.com)}%)`, brl2(r.max * r.com / 100));
    if (r.lance != null) {
      const ok = r.lance <= r.max;
      h += linha(ok ? "Folga até o lance máximo" : "Passou do lance máximo em", brl2(Math.abs(r.max - r.lance)), ok ? "ok" : "ruim");
    }
    if (r.max === 0) h += `<div class="ruim">As taxas fixas já passam do teto: não compensa com esses números.</div>`;
    h += `</div>`;
  } else h += `<div class="aviso">Informe o valor FIPE para ver o lance máximo.</div>`;
  $("#calc-res").innerHTML = h;
  $("#calc-nota").hidden = !(calcCtx.salvarNota && r.max != null);
}

// FIPE (API pública parallelum, sem cadastro)
const FIPE_API = "https://parallelum.com.br/fipe/api/v1";
const fipeCache = new Map();
async function fipeGet(caminho) {
  if (!fipeCache.has(caminho)) fipeCache.set(caminho, fetch(FIPE_API + caminho).then(r => {
    if (!r.ok) throw new Error(r.status === 429 ? "limite de consultas da FIPE atingido — tente mais tarde ou digite o valor" : "FIPE respondeu " + r.status);
    return r.json();
  }).catch(e => { fipeCache.delete(caminho); throw e; }));
  return fipeCache.get(caminho);
}
let fipeModelos = [], fipeDica = {};
const fpOpcoes = (sel, itens, rot) => { $(sel).innerHTML = `<option value="">${rot}</option>` + itens.map(x => `<option value="${esc(x.codigo)}">${esc(x.nome)}</option>`).join(""); };
async function fipeMarcas() {
  $("#fp-msg").textContent = "carregando marcas…";
  fpOpcoes("#fp-modelo", [], "modelo…"); fpOpcoes("#fp-ano", [], "ano…"); fipeModelos = [];
  try {
    const marcas = await fipeGet(`/${$("#fp-tipo").value}/marcas`);
    fpOpcoes("#fp-marca", marcas, "marca…");
    $("#fp-msg").textContent = "";
    const dica = normTx(fipeDica.marca).trim();
    if (dica) {  // "VOLKSWAGEN" → "VW - VolksWagen", "CHEVROLET" → "GM - Chevrolet"
      const so = x => normTx(x).replace(/[^a-z0-9]/g, "");
      const m = marcas.find(x => so(x.nome) === so(dica))
        || marcas.find(x => normTx(x.nome).split(/[^a-z0-9]+/).includes(dica.split(/\s+/)[0]))
        || marcas.find(x => so(x.nome).includes(so(dica)));
      if (m) { $("#fp-marca").value = m.codigo; await fipeCarregarModelos(); }
    }
  } catch (e) { $("#fp-msg").textContent = "✘ " + e.message; }
}
async function fipeCarregarModelos() {
  fpOpcoes("#fp-modelo", [], "modelo…"); fpOpcoes("#fp-ano", [], "ano…"); fipeModelos = [];
  if (!$("#fp-marca").value) return;
  $("#fp-msg").textContent = "carregando modelos…";
  try {
    fipeModelos = (await fipeGet(`/${$("#fp-tipo").value}/marcas/${$("#fp-marca").value}/modelos`)).modelos || [];
    $("#fp-msg").textContent = "";
    fipeFiltrar();
  } catch (e) { $("#fp-msg").textContent = "✘ " + e.message; }
}
function fipeFiltrar() {
  const termos = normTx($("#fp-filtro").value).match(/[a-z0-9.]+/g) || [];
  const lista = fipeModelos.filter(m => { const n = normTx(m.nome); return termos.every(t => n.includes(t)); });
  fpOpcoes("#fp-modelo", lista, lista.length ? `modelo… (${lista.length})` : "nenhum modelo com esse filtro");
  if (lista.length === 1) { $("#fp-modelo").value = lista[0].codigo; fipeCarregarAnos(); }
}
async function fipeCarregarAnos() {
  fpOpcoes("#fp-ano", [], "ano…");
  if (!$("#fp-modelo").value) return;
  try {
    const anos = await fipeGet(`/${$("#fp-tipo").value}/marcas/${$("#fp-marca").value}/modelos/${$("#fp-modelo").value}/anos`);
    fpOpcoes("#fp-ano", anos, "ano…");
    const a = fipeDica.ano && anos.find(x => x.nome.startsWith(String(fipeDica.ano)));
    if (a) { $("#fp-ano").value = a.codigo; fipeValor(); }
  } catch (e) { $("#fp-msg").textContent = "✘ " + e.message; }
}
async function fipeValor() {
  if (!$("#fp-ano").value) return;
  $("#fp-msg").textContent = "consultando valor…";
  try {
    const v = await fipeGet(`/${$("#fp-tipo").value}/marcas/${$("#fp-marca").value}/modelos/${$("#fp-modelo").value}/anos/${$("#fp-ano").value}`);
    $("#c-fipe").value = fmtNum(lerNum(v.Valor));
    $("#fp-msg").textContent = `${v.Modelo} ${v.AnoModelo} · ${v.Combustivel} · ${v.MesReferencia.trim()} · código ${v.CodigoFipe}`;
    calcRender();
  } catch (e) { $("#fp-msg").textContent = "✘ " + e.message; }
}

// A calculadora mora no <dialog id="calc">; no PC ela é emprestada para a coluna direita do detalhe.
function devolverCalc() {
  const c = $(".calc-corpo");
  if (c.parentNode !== $("#calc")) $("#calc").append(c);
  c.classList.remove("embutida");
}
function abrirCalc(pre = {}, alvo = null) {
  const pref = calcPref();
  calcCtx = { id: pre.id || null, salvarNota: pre.salvarNota || null };
  fipeDica = { marca: pre.marca || "", ano: pre.ano || "" };
  $("#c-pct").value = fmtNum(pref.pct);
  $("#c-com").value = fmtNum(pref.com);
  document.querySelectorAll(".c-taxa").forEach(i => { i.value = pref.taxas[i.dataset.k] != null ? fmtNum(pref.taxas[i.dataset.k]) : ""; });
  $("#c-lance").value = pre.lance ? fmtNum(pre.lance) : "";
  $("#c-fipe").value = "";
  $("#fp-filtro").value = pre.modelo ? String(pre.modelo).split(/\s+/)[0] : "";
  $("#calc-veiculo").hidden = !pre.titulo;
  $("#calc-veiculo").innerHTML = pre.titulo ? `${pre.foto ? `<img src="${esc(pre.foto)}" alt="" onerror="this.remove()">` : ""}
    <div><b>${esc(pre.titulo)}</b>${pre.fonte ? `<small>${esc(pre.fonte)}</small>` : ""}</div>` : "";
  $("#calc-msg").textContent = "";
  // embutida no detalhe do lote (PC), os parceiros já aparecem no próprio detalhe: não repete
  $("#calc-parc").innerHTML = alvo ? "" : parceiros("calc", { marca: pre.marca, modelo: pre.modelo, ano_modelo: pre.ano });
  $("#fp-tipo").value = /moto/i.test(pre.tipo || "") ? "motos" : /caminh/i.test(pre.tipo || "") ? "caminhoes" : "carros";
  calcRender();
  const c = $(".calc-corpo");
  $("#calc-taxas-sec").open = true;  // taxas sempre abertas ao abrir a calculadora
  if (alvo) { alvo.append(c); c.classList.add("embutida"); }
  else { devolverCalc(); $("#calc").showModal(); $("#calc").focus({ preventScroll: true }); $("#calc").scrollTop = 0; }
  fipeMarcas();
}
function ligarCalc() {
  $("#btnCalc").addEventListener("click", () => abrirCalc());
  document.querySelectorAll(".calc-fechar").forEach(b => b.addEventListener("click", () => $("#calc").close()));
  $("#calc-calcular").addEventListener("click", () => {
    calcRender();
    if (!lerNum($("#c-fipe").value)) {
      $("#fp-msg").textContent = "Escolha o veículo na Tabela FIPE ou digite o valor FIPE.";
      $("#c-fipe").focus();
      return;
    }
    const alvo = $("#calc-max");
    alvo.scrollIntoView({ behavior: "smooth", block: "nearest" });
    alvo.classList.remove("piscar"); void alvo.offsetWidth; alvo.classList.add("piscar");
  });
  mqPC.addEventListener("change", () => {  // janela redimensionada com o detalhe aberto
    if (!$("#modal").open || !detPre) return;
    if (mqPC.matches && !$("#calc").open) {
      if (calcCtx.id === detPre.id) { $("#d-calc").append($(".calc-corpo")); $(".calc-corpo").classList.add("embutida"); $("#calc-parc").innerHTML = ""; }
      else abrirCalc(detPre, $("#d-calc"));
    } else if (!mqPC.matches) devolverCalc();
  });
  $("#calc").addEventListener("click", e => { if (e.target === $("#calc")) $("#calc").close(); });
  $("#fp-tipo").addEventListener("change", () => { fipeDica = {}; fipeMarcas(); });
  $("#fp-marca").addEventListener("change", fipeCarregarModelos);
  $("#fp-filtro").addEventListener("input", fipeFiltrar);
  $("#fp-modelo").addEventListener("change", fipeCarregarAnos);
  $("#fp-ano").addEventListener("change", fipeValor);
  $(".calc-corpo").addEventListener("input", e => {
    if (e.target.matches("#c-pct, #c-com, .c-taxa")) calcGuardarPref();
    if (e.target.matches("input:not(#fp-filtro)")) calcRender();
  });
  $("#calc-limpar").addEventListener("click", () => {
    localStorage.removeItem("calc_pref");
    ["#c-fipe", "#c-lance"].forEach(s => $(s).value = "");
    document.querySelectorAll(".c-taxa").forEach(i => i.value = "");
    $("#c-pct").value = fmtNum(CALC_PADRAO.pct); $("#c-com").value = fmtNum(CALC_PADRAO.com);
    calcRender();
  });
  $("#calc-nota").addEventListener("click", async () => {
    const r = calcCtx.ultimo;
    if (!r || r.max == null || !calcCtx.salvarNota) return;
    const txt = `Lance máx. ${brl2(r.max)} (FIPE ${brl2(r.fipe)}, ${fmtNum(r.pct)}%, leiloeiro ${fmtNum(r.com)}%, taxas ${brl2(r.taxas)})`;
    $("#calc-msg").textContent = "salvando…";
    await calcCtx.salvarNota(txt);
    $("#calc-msg").textContent = "✔ salvo na anotação do veículo";
  });
}

function toast(html, ms = 9000) {
  const t = $("#toast");
  t.innerHTML = html; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}

// ---------------------------------------------------------------- início
async function status() {
  try {
    const s = await (await fetch("/api/status")).json();
    const erros = s.fontes.filter(f => !f.ok).map(f => f.fonte);
    if (s.ultima_coleta) {
      const d = new Date(s.ultima_coleta);
      $("#stAtual").textContent = `Atualizado em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ` +
        d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      $("#sub").textContent = erros.length ? `· falhou: ${erros.join(", ")}` : "";
    } else {
      $("#stAtual").textContent = "Sem dados";
      $("#sub").textContent = "· banco vazio — rode: python -m veiculos_br coletar";
    }
    if (s.link_publico && ["127.0.0.1", "localhost"].includes(location.hostname))
      $("#sub").insertAdjacentHTML("beforeend", ` · 🌐 <a href="${esc(s.link_publico)}" target="_blank" rel="noopener">${esc(s.link_publico.replace("https://", ""))}</a>`);
    $("#pAtual").title = s.fontes.map(f => `${f.fonte}: ${f.ok ? f.n + " lotes" : "ERRO " + f.erro}`).join("\n");
  } catch (e) { /* ignora */ }
}
window.addEventListener("favs:mudou", () => recarregar());  // entrou/saiu da conta
lerURL();
sincronizarControles();
ligar();
ligarCalc();
status();
recarregar();
const loteURL = new URLSearchParams(location.search).get("lote");
if (loteURL) abrirLote(loteURL);
})();
