// Login por e-mail com código (Apps Script + Google Planilha, ver cadastro/Codigo.gs).
// A pessoa é reconhecida pelo e-mail: em outro aparelho, com o mesmo e-mail, continua
// sendo uma pessoa só. Este aparelho guarda a sessão; cada área aberta conta um acesso.
// Só o cadastro e o registro de uso saem do aparelho: as planilhas de coleta, nunca.
import { URL_CADASTRO, CONTATO } from "./cadastro-config.js";
import { esc } from "./util.js";

export const CARGOS = ["Pesquisador(a) ou docente", "Estudante de graduação", "Estudante de pós-graduação",
  "Técnico(a) de laboratório", "Biomédico(a)", "Farmacêutico(a)", "Biólogo(a)", "Médico(a)", "Enfermeiro(a)",
  "Técnico(a) de enfermagem", "Médico(a) veterinário(a)", "Agente Comunitário de Saúde (ACS)",
  "Agente de Combate às Endemias (ACE)", "Profissional de vigilância em saúde", "Gestor(a) de saúde",
  "Professor(a) da educação básica", "Outro"];
export const TIPOS_INSTITUICAO = ["Universidade ou instituto de pesquisa", "Secretaria municipal de saúde",
  "Secretaria estadual de saúde", "LACEN", "Unidade de saúde (UBS, USF ou hospital)", "Escola", "ONG",
  "Empresa ou laboratório privado", "Outro"];

const CHAVE = "piraja.sessao";
const FILA = "piraja.filaAcessos";
const ULTIMO = "piraja.ultimoAcesso.";
const INTERVALO_MS = 30 * 60 * 1000; // a mesma área aberta de novo em 30 min não conta outro acesso

const ler = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const gravar = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento */ } };

async function chamar(dados) {
  // corpo text/plain: o Apps Script aceita sem pedido prévio de CORS
  const r = await fetch(URL_CADASTRO, { method: "POST", body: JSON.stringify(dados), redirect: "follow" });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export const loginLigado = () => Boolean(URL_CADASTRO);
export const sessaoAtual = () => ler(CHAVE);

/** Garante uma pessoa cadastrada antes de usar a área; registra o acesso. */
export async function exigirLogin(area) {
  if (!loginLigado()) return null;
  let s = ler(CHAVE);
  if (!s || !s.token || !s.perfil) s = await abrirLogin(s);
  mostrarSessao(s);
  registrarAcesso(area);
  return s;
}

export function sair() {
  gravar(CHAVE, null);
  gravar(FILA, null);
  location.reload();
}

// ------------------------------------------------------------------ acessos (com fila offline)
function registrarAcesso(area) {
  const agora = Date.now();
  const ult = Number(ler(ULTIMO + area) || 0);
  if (agora - ult >= INTERVALO_MS) {
    gravar(ULTIMO + area, agora);
    const fila = ler(FILA) || [];
    fila.push({ area, quando: new Date(agora).toISOString() });
    gravar(FILA, fila.slice(-50));
  }
  enviarFila();
}

let enviando = false;
async function enviarFila() {
  const s = ler(CHAVE);
  if (enviando || !s || !s.token || !navigator.onLine) return;
  enviando = true;
  try {
    let fila = ler(FILA) || [];
    while (fila.length) {
      const item = fila[0];
      let r;
      try { r = await chamar({ acao: "acesso", email: s.email, token: s.token, area: item.area, quando: item.quando }); } catch { break; } // sem rede: tenta depois
      if (r && (r.sessao === false || r.cadastro === false)) { gravar(CHAVE, null); gravar(FILA, null); location.reload(); return; }
      fila = (ler(FILA) || []).slice(1);
      gravar(FILA, fila);
    }
  } finally { enviando = false; }
}
addEventListener("online", () => { if (loginLigado()) enviarFila(); });

// ------------------------------------------------------------------ "Conectado como…"
function mostrarSessao(s) {
  const el = document.getElementById("sessao");
  if (!el || !s || !s.perfil) return;
  el.hidden = false;
  el.innerHTML = `Conectado como <strong>${esc(s.perfil.nome.split(" ")[0])}</strong> <span>${esc(s.email)}</span> ` +
    `<button type="button" class="pj-sessao-sair">Sair</button>`;
  el.querySelector("button").addEventListener("click", sair);
}

// ------------------------------------------------------------------ janela de login
const privacidade = () =>
  `<details class="pj-privacidade"><summary>Como usamos seus dados</summary>` +
  `<p>O Pirajá guarda seu e-mail, nome completo, instituição e cargo para saber quem usa a plataforma e quantas vezes cada área é aberta. ` +
  `Esses números entram em relatórios de uso do projeto, sem identificar ninguém. Só a equipe do LaPaHV/UFRN vê os dados. ` +
  `As planilhas de coleta que você analisa <b>não</b> são enviadas: continuam só no seu aparelho.</p>` +
  `<p>Para corrigir ou apagar seus dados, ${CONTATO ? `escreva para <a href="mailto:${esc(CONTATO)}">${esc(CONTATO)}</a>` : "fale com a equipe do LaPaHV/UFRN"}.</p></details>`;

const opcoes = (lista) => `<option value="">Escolha…</option>` + lista.map((x) => `<option>${esc(x)}</option>`).join("");

function abrirLogin(inicial) {
  return new Promise((resolver) => {
    const d = document.createElement("dialog");
    d.className = "pj-dialogo pj-login";
    d.setAttribute("aria-labelledby", "login-titulo");
    document.body.appendChild(d);
    d.addEventListener("cancel", (e) => e.preventDefault()); // não fecha com Esc
    let email = inicial && inicial.email ? inicial.email : "";
    let token = inicial && inicial.token ? inicial.token : "";

    const tela = (html) => { d.innerHTML = `<form novalidate>${html}<div class="pj-login-msg" role="alert" aria-live="polite"></div></form>`; return d.querySelector("form"); };
    const msg = (t, tipo = "erro") => { const el = d.querySelector(".pj-login-msg"); el.innerHTML = t ? `<div class="pj-alerta ${tipo}">${t}</div>` : ""; };
    const ocupado = (form, sim) => { for (const b of form.querySelectorAll("button")) b.disabled = sim; };
    const falhaRede = () => msg(navigator.onLine
      ? "Não foi possível falar com o servidor do Pirajá. Tente de novo em alguns minutos."
      : "Sem internet. O primeiro acesso precisa de internet; depois, o Pirajá funciona sem ela.");

    const concluir = (s) => { gravar(CHAVE, s); d.close(); d.remove(); resolver(s); };

    function telaEmail() {
      const f = tela(`<span class="pj-eyebrow">Pirajá</span><h2 id="login-titulo">Entre para usar o Pirajá</h2>` +
        `<p>Use seu e-mail: enviaremos um código de 6 números. Depois, este aparelho lembra de você.</p>` +
        `<label class="pj-campo"><span>E-mail</span><input type="email" name="email" autocomplete="email" required value="${esc(email)}"></label>` +
        `<div class="pj-btns"><button class="pj-btn" type="submit">Receber código</button></div>` + privacidade());
      f.email.focus();
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const v = f.email.value.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) { msg("Escreva um e-mail válido."); return; }
        ocupado(f, true); msg("");
        try {
          const r = await chamar({ acao: "codigo", email: v });
          if (!r.ok) { msg(esc(r.erro)); return; }
          email = v;
          telaCodigo();
        } catch { falhaRede(); } finally { ocupado(f, false); }
      });
    }

    function telaCodigo() {
      const f = tela(`<span class="pj-eyebrow">Pirajá</span><h2 id="login-titulo">Confira seu e-mail</h2>` +
        `<p>Enviamos um código para <b>${esc(email)}</b>. Ele vale por 10 minutos. Se não chegar, olhe também o spam.</p>` +
        `<label class="pj-campo"><span>Código</span><input type="text" name="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="7" pattern="[0-9 ]*" class="pj-codigo" required></label>` +
        `<div class="pj-btns"><button class="pj-btn" type="submit">Entrar</button>` +
        `<button class="pj-btn sec" type="button" data-l="reenviar">Reenviar código</button>` +
        `<button class="pj-btn sec" type="button" data-l="trocar">Usar outro e-mail</button></div>`);
      f.codigo.focus();
      f.querySelector('[data-l="trocar"]').addEventListener("click", telaEmail);
      f.querySelector('[data-l="reenviar"]').addEventListener("click", async () => {
        ocupado(f, true);
        try {
          const r = await chamar({ acao: "codigo", email });
          msg(r.ok ? "Enviamos um código novo." : esc(r.erro), r.ok ? "ok" : "erro");
        } catch { falhaRede(); } finally { ocupado(f, false); }
      });
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const codigo = f.codigo.value.replace(/\D/g, "");
        if (codigo.length !== 6) { msg("Escreva os 6 números do código."); return; }
        ocupado(f, true); msg("");
        try {
          const r = await chamar({ acao: "verificar", email, codigo });
          if (!r.ok) { msg(esc(r.erro)); return; }
          token = r.token;
          if (r.perfil) concluir({ email, token, perfil: r.perfil });
          else { gravar(CHAVE, { email, token, perfil: null }); telaCadastro(); }
        } catch { falhaRede(); } finally { ocupado(f, false); }
      });
    }

    function telaCadastro() {
      const f = tela(`<span class="pj-eyebrow">Primeiro acesso</span><h2 id="login-titulo">Conte quem você é</h2>` +
        `<p>Só uma vez. Assim sabemos quem usa o Pirajá.</p>` +
        `<label class="pj-campo"><span>Nome completo</span><input type="text" name="nome" autocomplete="name" maxlength="120" required></label>` +
        `<label class="pj-campo"><span>Tipo de instituição</span><select name="tipo_instituicao" required>${opcoes(TIPOS_INSTITUICAO)}</select></label>` +
        `<label class="pj-campo" data-outro="tipo" hidden><span>Qual tipo?</span><input type="text" name="tipo_outro" maxlength="80"></label>` +
        `<label class="pj-campo"><span>Nome da instituição</span><input type="text" name="instituicao" autocomplete="organization" maxlength="160" placeholder="Ex.: UFRN, Secretaria Municipal de Saúde de Natal" required></label>` +
        `<label class="pj-campo"><span>Cargo ou função</span><select name="cargo" required>${opcoes(CARGOS)}</select></label>` +
        `<label class="pj-campo" data-outro="cargo" hidden><span>Qual cargo?</span><input type="text" name="cargo_outro" maxlength="80"></label>` +
        privacidade() +
        `<label class="pj-check"><input type="checkbox" name="consentimento"><span>Li como os dados são usados e concordo.</span></label>` +
        `<div class="pj-btns"><button class="pj-btn" type="submit">Concluir cadastro</button></div>`);
      const alternar = (sel, chave) => sel.addEventListener("change", () => { d.querySelector(`[data-outro="${chave}"]`).hidden = sel.value !== "Outro"; });
      alternar(f.tipo_instituicao, "tipo");
      alternar(f.cargo, "cargo");
      f.nome.focus();
      f.addEventListener("submit", async (e) => {
        e.preventDefault();
        const perfil = { nome: f.nome.value.trim(), tipo_instituicao: f.tipo_instituicao.value, tipo_outro: f.tipo_outro.value.trim(),
          instituicao: f.instituicao.value.trim(), cargo: f.cargo.value, cargo_outro: f.cargo_outro.value.trim(), consentimento: f.consentimento.checked };
        const falta = perfil.nome.split(/\s+/).length < 2 ? "Escreva o nome completo."
          : !perfil.tipo_instituicao ? "Escolha o tipo de instituição."
            : perfil.tipo_instituicao === "Outro" && !perfil.tipo_outro ? "Escreva o tipo de instituição."
              : !perfil.instituicao ? "Escreva o nome da instituição."
                : !perfil.cargo ? "Escolha o cargo ou função."
                  : perfil.cargo === "Outro" && !perfil.cargo_outro ? "Escreva o cargo ou função."
                    : !perfil.consentimento ? "Para usar o Pirajá, marque a concordância." : "";
        if (falta) { msg(falta); return; }
        ocupado(f, true); msg("");
        try {
          const r = await chamar({ acao: "cadastrar", email, token, perfil });
          if (r.sessao === false) { gravar(CHAVE, null); token = ""; telaEmail(); msg("A sessão venceu. Entre de novo."); return; }
          if (!r.ok) { msg(esc(r.erro)); return; }
          concluir({ email, token, perfil: r.perfil });
        } catch { falhaRede(); } finally { ocupado(f, false); }
      });
    }

    if (email && token) telaCadastro(); else telaEmail();
    d.showModal();
  });
}
