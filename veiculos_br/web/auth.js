// Contas de usuário (Supabase Auth). Só entra em ação no site online quando window.SUPABASE_URL está definido.
// Expõe window.Conta: sessão, janela "Entrar / Criar conta / Minha conta" e o cliente `sb` usado pelo api_local.js.
// Ao entrar ou sair, dispara o evento "conta:mudou" (o api_local.js recarrega os favoritos do usuário).
(() => {
"use strict";
if (!window.SUPABASE_URL || !window.SUPABASE_ANON || !window.supabase) return;

const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const VOLTA = location.origin + location.pathname;  // para onde os links de e-mail (confirmação, nova senha) voltam
const ERROS = {
  "Invalid login credentials": "e-mail ou senha incorretos",
  "Email not confirmed": "confirme o e-mail antes de entrar (veja a caixa de entrada e o spam)",
  "User already registered": "já existe uma conta com esse e-mail — use Entrar ou Esqueci a senha",
  "Password should be at least 6 characters": "a senha precisa ter pelo menos 6 caracteres",
  "Unable to validate email address: invalid format": "e-mail inválido",
  "For security purposes, you can only request this after": "aguarde alguns segundos antes de pedir de novo",
  "Email rate limit exceeded": "muitos e-mails enviados agora; tente de novo em alguns minutos",
  "New password should be different from the old password.": "a nova senha precisa ser diferente da atual",
};
const traduz = e => { const m = (e && (e.message || e.error_description)) || String(e);
  for (const [k, v] of Object.entries(ERROS)) if (m.startsWith(k)) return v; return m; };

const sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

const Conta = {
  sb, usuario: null, perfil: null,
  pronto: null,  // Promise: sessão inicial resolvida
  nome() { return (this.perfil && this.perfil.nome) || (this.usuario && (this.usuario.user_metadata?.nome || this.usuario.email)) || ""; },
  async carregarPerfil() {
    if (!this.usuario) { this.perfil = null; return; }
    const { data } = await sb.from("perfis").select("nome,email_avisos,avisos_ativos,preferencias").eq("id", this.usuario.id).maybeSingle();
    this.perfil = data || { nome: "", email_avisos: this.usuario.email, avisos_ativos: true, preferencias: {} };
  },
  abrir(aba) { abrirJanela(aba || (this.usuario ? "conta" : "entrar")); },
  exigir(motivo) { if (this.usuario) return true; abrirJanela("entrar", motivo); return false; },
};
window.Conta = Conta;

let idAtual;
async function definirUsuario(u) {
  const mudou = (u && u.id) !== idAtual;
  idAtual = u && u.id;
  Conta.usuario = u || null;
  if (mudou) await Conta.carregarPerfil();
  pintarTopo();
  return mudou;
}
Conta.pronto = sb.auth.getSession().then(({ data }) => definirUsuario(data.session && data.session.user)).catch(() => {});
sb.auth.onAuthStateChange((evento, sessao) => {
  if (evento === "PASSWORD_RECOVERY") { setTimeout(() => abrirJanela("nova_senha"), 0); }
  Conta.pronto.then(async () => {
    if (await definirUsuario(sessao && sessao.user)) window.dispatchEvent(new CustomEvent("conta:mudou"));
  });
});

// ------------------------------------------------------------------ topo: botão Entrar / nome
function pintarTopo() {
  let b = $("#btnConta");
  if (!b) {
    b = document.createElement("button");
    b.id = "btnConta";
    b.className = "btn-contorno conta-btn";
    b.addEventListener("click", () => Conta.abrir());
    $(".topo-dir").appendChild(b);
    $("#btnCfg")?.setAttribute("hidden", "");  // lembretes agora ficam dentro de "Minha conta"
    const ab = $("#abCfg");
    if (ab) ab.innerHTML = `<svg class="ic"><use href="#i-sino"/></svg>Conta`;
  }
  const nome = Conta.nome();
  b.innerHTML = Conta.usuario
    ? `<span class="avatar" aria-hidden="true">${esc((nome.trim()[0] || "?").toUpperCase())}</span><span class="so-pc">${esc(nome.split(/[\s@]/)[0])}</span><svg class="ic chev so-pc" aria-hidden="true"><use href="#i-baixo"/></svg>`
    : "Entrar";
  b.title = Conta.usuario ? "Minha conta" : "Entrar ou criar conta";
}

// ------------------------------------------------------------------ janela
function janela() {
  let d = $("#conta");
  if (d) return d;
  d = document.createElement("dialog");
  d.id = "conta";
  d.innerHTML = `<div class="m-cab"><h2 id="ct-tit"></h2><button class="link" data-fechar aria-label="Fechar">✕</button></div>
    <div class="cfg-corpo" id="ct-corpo"></div>`;
  d.addEventListener("click", e => { if (e.target === d || e.target.closest("[data-fechar]")) d.close(); });
  document.body.appendChild(d);
  return d;
}
const campo = (id, tipo, rotulo, extra = "") =>
  `<label class="ct-campo"><span>${rotulo}</span><input id="${id}" type="${tipo}" ${extra}></label>`;
const botaoGoogle = () => window.SUPABASE_GOOGLE
  ? `<button class="btn ct-google" data-google><b>G</b> Entrar com Google</button><div class="ct-ou"><span>ou</span></div>` : "";

const TELAS = {
  entrar: motivo => ["Entrar", `
    ${motivo ? `<p class="ct-motivo">${esc(motivo)}</p>` : ""}
    ${botaoGoogle()}
    <form data-form="entrar">
      ${campo("ct-email", "email", "E-mail", 'autocomplete="email" required')}
      ${campo("ct-senha", "password", "Senha", 'autocomplete="current-password" required')}
      <div class="m-acoes"><button class="btn prim" type="submit">Entrar</button><span class="aviso" data-msg></span></div>
    </form>
    <p class="ct-links"><a href="#" data-ir="recuperar">Esqueci a senha</a> · Não tem conta? <a href="#" data-ir="cadastrar">Criar conta grátis</a></p>`],
  cadastrar: () => ["Criar conta", `
    <p class="aviso">Grátis. Com a conta, seus favoritos ficam salvos em qualquer aparelho e você recebe lembretes por e-mail antes dos leilões.</p>
    ${botaoGoogle()}
    <form data-form="cadastrar">
      ${campo("ct-nome", "text", "Nome", 'autocomplete="name" maxlength="60" required')}
      ${campo("ct-email", "email", "E-mail", 'autocomplete="email" required')}
      ${campo("ct-senha", "password", "Senha (mín. 8 caracteres)", 'autocomplete="new-password" minlength="8" required')}
      <label class="chk"><input id="ct-termos" type="checkbox" required> Li e aceito os <a href="termos.html" target="_blank">termos de uso</a> e a <a href="privacidade.html" target="_blank">política de privacidade</a></label>
      <div class="m-acoes"><button class="btn prim" type="submit">Criar conta</button><span class="aviso" data-msg></span></div>
    </form>
    <p class="ct-links">Já tem conta? <a href="#" data-ir="entrar">Entrar</a></p>`],
  recuperar: () => ["Recuperar senha", `
    <p class="aviso">Enviaremos um link para você criar uma senha nova.</p>
    <form data-form="recuperar">
      ${campo("ct-email", "email", "E-mail da conta", 'autocomplete="email" required')}
      <div class="m-acoes"><button class="btn prim" type="submit">Enviar link</button><span class="aviso" data-msg></span></div>
    </form>
    <p class="ct-links"><a href="#" data-ir="entrar">Voltar para Entrar</a></p>`],
  nova_senha: () => ["Criar senha nova", `
    <form data-form="nova_senha">
      ${campo("ct-senha", "password", "Senha nova (mín. 8 caracteres)", 'autocomplete="new-password" minlength="8" required')}
      <div class="m-acoes"><button class="btn prim" type="submit">Salvar senha</button><span class="aviso" data-msg></span></div>
    </form>`],
  conta: () => {
    const p = Conta.perfil || {};
    return ["Minha conta", `
    <p class="aviso">Conectado como <b>${esc(Conta.usuario.email)}</b></p>
    <form data-form="perfil">
      ${campo("ct-nome", "text", "Nome", `maxlength="60" value="${esc(p.nome || "")}"`)}
      <h3>🔔 Lembretes de leilão</h3>
      <p class="aviso">Marque o sino num veículo e escolha a antecedência. O aviso chega por e-mail (conferido a cada ~15 min;
        às vezes atrasa — prefira 3 h ou mais). Ao marcar, chega um e-mail de confirmação.</p>
      ${campo("ct-avisos", "email", "E-mail que recebe os lembretes", `value="${esc(p.email_avisos || Conta.usuario.email)}"`)}
      <label class="chk"><input id="ct-ativos" type="checkbox" ${p.avisos_ativos !== false ? "checked" : ""}> enviar lembretes por e-mail</label>
      <div class="m-acoes"><button class="btn prim" type="submit">Salvar</button><span class="aviso" data-msg></span></div>
    </form>
    <details class="ct-mais"><summary>Trocar senha</summary>
      <form data-form="nova_senha">
        ${campo("ct-senha", "password", "Senha nova (mín. 8 caracteres)", 'autocomplete="new-password" minlength="8" required')}
        <div class="m-acoes"><button class="btn" type="submit">Trocar senha</button><span class="aviso" data-msg></span></div>
      </form>
    </details>
    <details class="ct-mais"><summary>Excluir minha conta</summary>
      <p class="aviso">Apaga a conta, os favoritos e os lembretes para sempre. Digite <b>EXCLUIR</b> para confirmar.</p>
      <form data-form="excluir">
        ${campo("ct-confirma", "text", "Confirmação", 'autocomplete="off" required')}
        <div class="m-acoes"><button class="btn ct-perigo" type="submit">Excluir conta</button><span class="aviso" data-msg></span></div>
      </form>
    </details>
    <div class="m-acoes"><button class="btn" data-sair>Sair</button></div>`];
  },
};

function abrirJanela(aba, motivo) {
  if (aba === "conta" && !Conta.usuario) aba = "entrar";
  const d = janela();
  const [tit, html] = TELAS[aba](motivo);
  $("#ct-tit").textContent = tit;
  $("#ct-corpo").innerHTML = html;
  $("#ct-corpo").querySelectorAll("[data-ir]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); abrirJanela(a.dataset.ir); }));
  $("#ct-corpo").querySelector("[data-google]")?.addEventListener("click", () =>
    sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: VOLTA } }));
  $("#ct-corpo").querySelector("[data-sair]")?.addEventListener("click", async () => { await sair(); d.close(); });
  $("#ct-corpo").querySelectorAll("form").forEach(f => f.addEventListener("submit", e => { e.preventDefault(); enviar(f); }));
  if (!d.open) d.showModal();
  $("#ct-corpo").querySelector("input:not([type=checkbox])")?.focus();
}

async function sair() {
  window.dispatchEvent(new CustomEvent("conta:saindo"));
  await sb.auth.signOut();
}

async function enviar(form) {
  const msg = form.querySelector("[data-msg]"), bt = form.querySelector("[type=submit]");
  const v = id => (form.querySelector("#" + id) || {}).value?.trim() ?? "";
  const ok = t => { msg.textContent = t; msg.className = "aviso ct-ok"; };
  msg.className = "aviso"; msg.textContent = "aguarde…"; bt.disabled = true;
  try {
    const tipo = form.dataset.form;
    if (tipo === "entrar") {
      const { error } = await sb.auth.signInWithPassword({ email: v("ct-email"), password: form.querySelector("#ct-senha").value });
      if (error) throw error;
      $("#conta").close();
    } else if (tipo === "cadastrar") {
      const { data, error } = await sb.auth.signUp({ email: v("ct-email"), password: form.querySelector("#ct-senha").value,
        options: { data: { nome: v("ct-nome") }, emailRedirectTo: VOLTA } });
      if (error) throw error;
      if (data.session) $("#conta").close();
      else ok("✔ conta criada! Abra o e-mail que enviamos e clique no link para confirmar (veja também o spam).");
    } else if (tipo === "recuperar") {
      const { error } = await sb.auth.resetPasswordForEmail(v("ct-email"), { redirectTo: VOLTA });
      if (error) throw error;
      ok("✔ se existir uma conta com esse e-mail, o link chega em alguns minutos.");
    } else if (tipo === "nova_senha") {
      const { error } = await sb.auth.updateUser({ password: form.querySelector("#ct-senha").value });
      if (error) throw error;
      ok("✔ senha alterada");
    } else if (tipo === "perfil") {
      const dados = { nome: v("ct-nome"), email_avisos: v("ct-avisos") || Conta.usuario.email, avisos_ativos: form.querySelector("#ct-ativos").checked };
      const { error } = await sb.from("perfis").update(dados).eq("id", Conta.usuario.id);
      if (error) throw error;
      Conta.perfil = { ...Conta.perfil, ...dados };
      pintarTopo();
      ok("✔ salvo");
    } else if (tipo === "excluir") {
      if (v("ct-confirma").toUpperCase() !== "EXCLUIR") { msg.textContent = "digite EXCLUIR para confirmar"; return; }
      const { error } = await sb.rpc("excluir_minha_conta");
      if (error) throw error;
      await sair();
      ok("conta excluída");
    }
  } catch (e) {
    msg.textContent = "✘ " + traduz(e);
  } finally {
    bt.disabled = false;
  }
}

pintarTopo();
})();
