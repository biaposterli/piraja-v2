// Página da Análise rápida: planilha -> colunas -> valores -> quem foi testado -> relatório.
import { esc, literal, textoBR } from "./util.js";
import { lerPlanilha } from "./tabela.js";
import * as I from "./ilustracoes.js";
import { desenharGraficos } from "./relatorio.js";
import { ligarOrdenacao } from "./tabelas.js";
import { exigirLogin } from "./login.js";
import {
  TIPOS, OBRIGATORIOS, ESCOLHAS, tabelaDaPlanilha, sugerirTipos, faltando, valoresResultado, examinarDatas,
  paresMunicipio, conferirMunicipios, montarPessoas, analisarRapida, chave,
} from "./rapida-motor.js";
import { htmlRelatorio } from "./rapida-relatorio.js";

const PAPEL = "#F4F1EA";
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const $ = (s, r = document) => r.querySelector(s);
const R = {}; // estado da análise atual
function zerar() {
  Object.assign(R, { arquivo: null, tabela: null, tipos: [], valores: [], resultados: {}, munConf: [], munEscolha: {}, munErro: null,
    datas: null, ordemData: "dm", escolha: null, grupo: "", cortes: null, rel: null, pessoas: null, avisos: null, mapa: null, abaRel: "rel-geral" });
}
zerar();

// ===================================================================== navegação
const SECOES = [
  { id: "inicio", nome: "Início", icone: () => I.icones.visao(PAPEL, "#D08A6A") },
  { id: "planilha", nome: "Planilha", icone: () => I.icones.upload(PAPEL, "#D08A6A") },
  { id: "colunas", nome: "Conferir colunas", icone: () => I.icones.criterios(PAPEL, "#D08A6A"), precisa: "tabela" },
  { id: "valores", nome: "Conferir valores", icone: () => I.icones.criterios(PAPEL, "#D08A6A"), precisa: "valores" },
  { id: "escolha", nome: "Quem foi testado", icone: () => I.icones.paciente(PAPEL, "#D08A6A"), precisa: "valores" },
  { id: "relatorio", nome: "Relatório", icone: () => I.icones.mapa(PAPEL, "#D08A6A"), precisa: "rel" },
  { id: "ajuda", nome: "Ajuda", icone: () => I.icones.paciente(PAPEL, "#D08A6A") },
];
const TITULOS = { inicio: "Análise rápida", planilha: "Enviar planilha", colunas: "Conferir colunas", valores: "Conferir valores",
  escolha: "Como as pessoas foram escolhidas", relatorio: "Relatório", ajuda: "Ajuda" };
let secaoAtual = "inicio";
const pronto = (p) => (p === "tabela" ? Boolean(R.tabela) : p === "valores" ? Boolean(R.tabela && R.datas) : p === "rel" ? Boolean(R.rel) : true);

function montarNav() {
  const botoes = (movel) => SECOES.map((s) => `<button type="button" data-ir="${s.id}"${s.precisa ? ` data-precisa="${s.precisa}"` : ""}>` +
    `${movel ? "" : s.icone()}<span>${s.nome}</span></button>`).join("");
  $("#nav").innerHTML = botoes(false);
  $("#mnav").innerHTML = botoes(true);
  atualizarNav();
}
function atualizarNav() {
  for (const b of document.querySelectorAll("[data-ir]")) {
    if (b.closest(".pj-nav, .pj-mnav")) b.setAttribute("aria-current", b.dataset.ir === secaoAtual ? "page" : "false");
    if (b.dataset.precisa) b.classList.toggle("sem-dados", !pronto(b.dataset.precisa));
  }
  const chip = $("#arquivo-atual");
  chip.hidden = !R.arquivo;
  if (R.arquivo) chip.innerHTML = `<span>Planilha</span><b title="${esc(R.arquivo)}">${esc(R.arquivo)}</b>`;
}
function ir(id, { rolar = true, historico = true } = {}) {
  const s = SECOES.find((x) => x.id === id) || SECOES[0];
  if (s.precisa && !pronto(s.precisa)) {
    if (historico) toast("Envie uma planilha primeiro.");
    return ir(R.tabela ? "colunas" : "planilha", { rolar, historico });
  }
  secaoAtual = s.id;
  for (const v of document.querySelectorAll("[data-view]")) v.hidden = v.dataset.view !== s.id;
  $("#titulo-secao").textContent = TITULOS[s.id];
  document.title = `${TITULOS[s.id]} · Pirajá`;
  if (historico && location.hash !== `#${s.id}`) history.pushState(null, "", `#${s.id}`);
  atualizarNav();
  if (s.id === "relatorio") desenharGraficos();
  if (rolar) scrollTo({ top: 0 });
}

// ===================================================================== utilidades
function toast(msg, ms = 3800) {
  const t = document.createElement("div");
  t.className = "pj-toast";
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function baixar(dados, nome, tipo) {
  const blob = dados instanceof Blob ? dados : new Blob([dados], { type: tipo || "application/octet-stream" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function comBotao(btn, fn) {
  const txt = btn ? btn.innerHTML : "";
  if (btn) { btn.disabled = true; btn.innerHTML = "Gerando…"; }
  try { await fn(); } catch (e) {
    console.error(e);
    toast("Não foi possível gerar o arquivo: " + (e.message || e));
  } finally { if (btn) { btn.disabled = false; btn.innerHTML = txt; } }
}
const alerta = (tipo, t) => `<div class="pj-alerta ${tipo}">${t}</div>`;
const milhar = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
const col = (t) => R.tipos.indexOf(t);

// ===================================================================== 1. planilha
async function carregarArquivo(file) {
  const msgs = $("#msgs-arquivo");
  msgs.innerHTML = `<div class="pj-carregando">Lendo ${esc(file.name)}…</div>`;
  try {
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error("envie um arquivo .xlsx, .xls ou .csv");
    const planilha = await lerPlanilha(await file.arrayBuffer(), file.name);
    const tabela = tabelaDaPlanilha(planilha);
    if (!tabela.colunas.length || !tabela.linhas.length) throw new Error("a planilha está vazia");
    zerar();
    R.arquivo = file.name;
    R.tabela = tabela;
    R.tipos = sugerirTipos(tabela.colunas, tabela.linhas);
    if (tabela.config) { R.escolha = tabela.config.escolha; R.grupo = tabela.config.grupo || ""; }
    msgs.innerHTML = "";
    renderColunas();
    ir("colunas");
  } catch (e) {
    console.error(e);
    msgs.innerHTML = alerta("erro", `Não consegui ler esse arquivo (${esc(e.message || e)}).`);
  }
}

async function abrirTeste() {
  try {
    const r = await fetch("exemplos/Planilha_Teste_Analise_Rapida.xlsx");
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    ir("planilha");
    await carregarArquivo(new File([await r.blob()], "Planilha_Teste_Analise_Rapida.xlsx", { type: XLSX_MIME }));
  } catch (e) {
    toast(`Não consegui abrir a planilha de teste (${e.message || e}).`);
  }
}

// ===================================================================== 2. colunas
function renderColunas() {
  const t = R.tabela;
  const falta = faltando(R.tipos);
  const nomeTipo = Object.fromEntries(TIPOS.map((x) => [x.id, x.nome]));
  let h = `<div class="pj-step"><div class="badge">2</div><h2>Confira as colunas</h2></div>` +
    `<p>O Pirajá adivinhou pelo nome e pelo conteúdo de cada coluna da aba <b>${literal(t.aba)}</b> (${milhar(t.linhas.length)} linhas). Mude o que estiver errado. ` +
    `Colunas marcadas como <b>Outra variável</b> entram em Fatores associados; as marcadas como <b>Ignorar</b> não entram em nada.</p>`;
  if (falta.length) h += alerta("aviso", `Falta marcar: <b>${falta.map((f) => esc(nomeTipo[f])).join(", ")}</b>. ${falta.includes("municipio") ? "Sem município não há território nem mapa. " : ""}Estas colunas são obrigatórias.`);
  h += `<div class="pj-tabela-wrap" style="max-height:none"><table class="pj-tabela pj-colunas"><thead><tr><th scope="col">Coluna da planilha</th><th scope="col">Exemplos</th><th scope="col">É…</th></tr></thead><tbody>` +
    t.colunas.map((c, i) => {
      const ex = [...new Set(t.linhas.slice(0, 200).map((l) => l[i]).filter((v) => v !== null && v !== "").map((v) => (v instanceof Date ? v.toISOString().slice(0, 10).split("-").reverse().join("/") : String(v))))].slice(0, 3);
      return `<tr><td><code>${literal(c)}</code></td><td class="pj-ex">${ex.map(literal).join(" · ") || `<span class="pj-vazio">vazia</span>`}</td>` +
        `<td><select data-coluna="${i}" aria-label="Tipo da coluna ${esc(c)}">` +
        TIPOS.map((x) => `<option value="${x.id}"${R.tipos[i] === x.id ? " selected" : ""}>${esc(x.nome)}</option>`).join("") + `</select>` +
        (OBRIGATORIOS.includes(R.tipos[i]) ? ` <span class="pj-obrig">obrigatória</span>` : "") + `</td></tr>`;
    }).join("") + `</tbody></table></div>`;
  h += `<div class="pj-btns" style="margin-top:16px"><button class="pj-btn" type="button" data-acao="ir-valores"${falta.length ? " disabled" : ""}>Continuar</button></div>`;
  $("#passo-colunas").innerHTML = h;
}

function mudarTipo(i, tipo) {
  // tipos únicos: quem já tinha esse tipo passa a "Ignorar"
  if (tipo !== "variavel" && tipo !== "ignorar") R.tipos = R.tipos.map((t, j) => (j !== i && t === tipo ? "ignorar" : t));
  R.tipos[i] = tipo;
  R.datas = null; R.rel = null;
  renderColunas();
  atualizarNav();
}

// ===================================================================== 3. valores
let _indice = null;
async function indiceIbge() {
  if (_indice) return _indice;
  const md = await import("./mapa-dados.js");
  const lista = await md.indiceMunicipios();
  _indice = { lista: lista.map((m) => ({ nome: m.nome, uf: m.uf, k: chave(m.nome) })), parecido: (k, l) => md.closeMatch(k, l, 0.8) };
  return _indice;
}

async function prepararValores() {
  const t = R.tabela;
  // resultado: mantém as escolhas já feitas
  const vals = valoresResultado(t.linhas, col("resultado"));
  const antes = R.resultados;
  R.resultados = {};
  for (const v of vals) R.resultados[v.chave] = antes[v.chave] ?? v.sugestao ?? "";
  R.valores = vals;
  // datas
  R.datas = {
    coleta: col("data_coleta") >= 0 ? examinarDatas(t.linhas.map((l) => l[col("data_coleta")])) : null,
    nascimento: col("data_nascimento") >= 0 ? examinarDatas(t.linhas.map((l) => l[col("data_nascimento")])) : null,
  };
  R.ordemData = (R.datas.coleta || R.datas.nascimento || { ordem: "dm" }).ordem;
  // municípios (índice do IBGE)
  R.munErro = null;
  try {
    const idx = await indiceIbge();
    R.munConf = conferirMunicipios(paresMunicipio(t.linhas, col("municipio"), col("uf")), idx.lista, idx.parecido);
  } catch (e) {
    console.warn(e);
    R.munConf = [];
    R.munErro = "Não consegui abrir a lista de municípios do IBGE (sem internet?). Os nomes serão usados como estão.";
  }
  R.munEscolha = {};
  for (const m of R.munConf) {
    const k = `${chave(m.municipio)}|${m.uf}`;
    if (m.status === "ok" || m.status === "uf_inferida") R.munEscolha[k] = { nome: m.nome, uf: m.ufCerta };
  }
}

function previa() {
  return montarPessoas(R.tabela, R.tipos, { resultados: R.resultados, municipios: R.munEscolha, ordemData: R.ordemData });
}

function renderValores() {
  const pend = R.valores.filter((v) => !R.resultados[v.chave]).length;
  const nTotal = R.valores.reduce((s, v) => s + v.n, 0);
  let h = `<div class="pj-step"><div class="badge">3</div><h2>Confira os valores</h2></div>` +
    `<p>O Pirajá leu cada valor diferente da planilha. O que ele entendeu sozinho já vem marcado; o que ficou em dúvida aparece em destaque e precisa da sua escolha.</p>` +
    `<div class="pj-chips"><span class="ok">${milhar(R.tabela.linhas.length)} linhas</span>${pend ? `<span class="pend">${pend} valor(es) para escolher</span>` : `<span class="ok">resultados conferidos</span>`}</div>`;
  h += `<div class="pj-cols c2 pj-valores">`;
  // resultado
  h += `<section class="pj-metrica"><div class="pj-secao-sub">Resultado (${literal(R.tabela.colunas[col("resultado")])})</div>` +
    R.valores.map((v) => {
      const sel = R.resultados[v.chave];
      return `<label class="pj-valor${sel ? "" : " pendente"}"><span><code>${literal(v.exemplo)}</code> <small>${milhar(v.n)} linha(s)</small></span>` +
        `<select data-resultado="${esc(v.chave)}" aria-label="O que significa ${esc(v.exemplo)}"><option value="">Escolha…</option>` +
        ["Positivo", "Negativo", "Sem resultado"].map((c) => `<option${sel === c ? " selected" : ""}>${c}</option>`).join("") + `</select></label>`;
    }).join("") +
    `<p class="pj-legenda">"Sem resultado" fica fora do denominador e é contado à parte (${milhar(nTotal)} linhas no total).</p></section>`;
  // municípios
  const problemas = R.munConf.filter((m) => m.status === "nao_encontrado" || m.status === "ambiguo");
  const inferidas = R.munConf.filter((m) => m.status === "uf_inferida").length;
  h += `<section class="pj-metrica"><div class="pj-secao-sub">Municípios</div>`;
  if (R.munErro) h += alerta("aviso", esc(R.munErro));
  else if (!problemas.length) h += `<p class="pj-texto">Todos os ${R.munConf.length} municípios foram encontrados na lista do IBGE.${inferidas ? ` A UF de ${inferidas} foi completada pelo nome.` : ""}</p>`;
  else {
    h += `<p class="pj-legenda">Comparados com a lista do IBGE. Quem ficar sem correção entra no total, mas fica fora do mapa.</p>` + problemas.map((m) => {
      const k = `${chave(m.municipio)}|${m.uf}`;
      const atual = R.munEscolha[k];
      let ops = `<option value="">${m.status === "ambiguo" ? "Escolha a UF…" : "Manter como está"}</option>`;
      if (m.status === "ambiguo") ops += m.opcoes.map((u) => `<option value="${esc(m.municipio)}|${u}"${atual && atual.uf === u ? " selected" : ""}>${esc(m.municipio)} (${u})</option>`).join("");
      else if (m.sugestao) ops += `<option value="${esc(m.sugestao.nome)}|${m.sugestao.uf}"${atual ? " selected" : ""}>${esc(m.sugestao.nome)} (${m.sugestao.uf})</option>`;
      return `<label class="pj-valor${atual ? "" : " pendente"}"><span><b>${literal(m.municipio)}</b>${m.uf ? ` / ${esc(m.uf)}` : ""} <small>${milhar(m.n)} linha(s)` +
        `${m.status === "ambiguo" ? " · existe em mais de um estado" : m.sugestao ? "" : " · sem sugestão"}</small></span>` +
        `<select data-municipio="${esc(k)}" aria-label="Correção de ${esc(m.municipio)}">${ops}</select></label>`;
    }).join("");
  }
  h += `</section>`;
  // datas
  const d = R.datas;
  h += `<section class="pj-metrica"><div class="pj-secao-sub">Datas</div>`;
  if (!d.coleta && !d.nascimento) h += `<p class="pj-texto">A planilha não tem datas.</p>`;
  for (const [nome, ex] of [["Data da coleta", d.coleta], ["Data de nascimento", d.nascimento]]) {
    if (!ex) continue;
    h += `<p class="pj-texto"><b>${nome}</b>: ${milhar(ex.lidas)} lida(s)${ex.invalidas ? `; <span class="pj-cobre">${ex.invalidas} impossível(is), como ${ex.exInvalidas.map(literal).join(", ")}: ficam sem data</span>` : ""}.</p>`;
  }
  const amb = (d.coleta?.ambiguas || 0) + (d.nascimento?.ambiguas || 0);
  const evid = (d.coleta?.evidencia || 0) + (d.nascimento?.evidencia || 0);
  if (amb) {
    h += `<label class="pj-valor${evid ? "" : " pendente"}"><span><b>${amb} data(s) em texto podem ser lidas dos dois jeitos</b>, como 03/04.` +
      `${evid ? ` As outras ${milhar(evid)} datas em texto da planilha estão em ${R.ordemData === "md" ? "mês/dia" : "dia/mês"}, então elas foram lidas assim.` : " Confira como ler."}</span>` +
      `<select data-campo="ordemData"><option value="dm"${R.ordemData === "dm" ? " selected" : ""}>Dia/mês (3 de abril)</option>` +
      `<option value="md"${R.ordemData === "md" ? " selected" : ""}>Mês/dia (4 de março)</option></select></label>`;
  }
  h += `</section>`;
  // outras checagens
  const { avisos, pessoas } = previa();
  const outras = [];
  if (avisos.repetidos) outras.push(`${milhar(avisos.repetidos)} linha(s) repetem o código de uma pessoa: <b>cada pessoa conta uma vez</b>, positiva se algum resultado for positivo.`);
  if (avisos.semId) outras.push(`${milhar(avisos.semId)} linha(s) sem código: cada uma conta como uma pessoa.`);
  if (avisos.semMunicipio) outras.push(`${milhar(avisos.semMunicipio)} pessoa(s) sem município: entram no total, ficam fora do território.`);
  if (avisos.idadesInvalidas) outras.push(`${milhar(avisos.idadesInvalidas)} idade(s) abaixo de 0 ou acima de 120 anos ficam sem idade.`);
  h += `<section class="pj-metrica"><div class="pj-secao-sub">Outras checagens</div><p class="pj-texto">${milhar(pessoas.length)} pessoa(s) diferentes.</p>` +
    (outras.length ? `<ul class="pj-notas">${outras.map((t) => `<li>${t}</li>`).join("")}</ul>` : `<p class="pj-texto">Nada mais a conferir.</p>`) + `</section>`;
  h += `</div><div class="pj-btns" style="margin-top:16px"><button class="pj-btn" type="button" data-acao="ir-escolha"${pend ? " disabled" : ""}>Continuar</button>` +
    (pend ? `<span class="pj-legenda pj-cobre">Escolha o que significam os valores em destaque.</span>` : "") + `</div>`;
  $("#passo-valores").innerHTML = textoBR(h);
}

// ===================================================================== 4. quem foi testado
function renderEscolha() {
  const e = R.escolha || "servico";
  const rot = ESCOLHAS[e];
  const descr = { servico: "Atendimento de rotina, demanda espontânea, pré-natal, notificação, investigação de surto.",
    planejada: "Inquérito com sorteio, todos os alunos de uma escola, todas as casas de um bairro, triagem de uma comunidade inteira." };
  let h = `<div class="pj-step"><div class="badge">4</div><h2>Como as pessoas foram escolhidas?</h2></div>` +
    `<p>A resposta muda o nome do número principal do relatório. Quem procura um teste costuma ter mais motivo para estar positivo, então esse número não vale para toda a população.</p>` +
    `<fieldset class="pj-escolha"><legend class="pj-oculto">Como as pessoas foram escolhidas</legend>` +
    Object.entries(ESCOLHAS).map(([id, x]) => `<label class="pj-modo"><input type="radio" name="escolha" value="${id}" data-campo="escolha"${e === id ? " checked" : ""}>` +
      `<span><b>${esc(x.nome)}</b><small>${esc(descr[id])}</small></span></label>`).join("") + `</fieldset>` +
    `<label class="pj-campo" style="max-width:640px"><span>Grupo estudado (opcional, aparece no título do relatório)</span>` +
    `<input type="text" data-campo="grupo" maxlength="140" value="${esc(R.grupo)}" placeholder="Ex.: pessoas testadas nas UBS de Natal em 2026"></label>` +
    `<div class="pj-alerta info">O número principal vai se chamar <b>${esc(rot.rotulo)}</b>.</div>` +
    `<div class="pj-btns" style="margin-top:12px"><button class="pj-btn" type="button" data-acao="gerar">Gerar relatório</button></div>`;
  $("#passo-escolha").innerHTML = h;
}

// ===================================================================== 5. relatório
function gerar({ manterAba = false } = {}) {
  if (!R.escolha) R.escolha = "servico";
  const { pessoas, testes, avisos } = previa();
  R.pessoas = pessoas; R.avisos = avisos;
  R.rel = analisarRapida(pessoas, testes, { cortes: R.cortes });
  if (!manterAba) R.abaRel = "rel-geral";
  R.mapa = null;
  renderRelatorio();
}
function contexto() {
  const e = ESCOLHAS[R.escolha || "servico"];
  const comIdade = R.pessoas.filter((p) => p.idade !== null && p.res !== "Sem resultado");
  return { medida: e.medida, rotulo: e.rotulo, escolha: R.escolha, grupo: R.grupo.trim(), avisos: R.avisos, arquivo: R.arquivo,
    cortes: R.cortes, abaRel: R.abaRel,
    infoIdade: comIdade.length ? { max: Math.max(...comIdade.map((p) => p.idade)), min: Math.min(...comIdade.map((p) => p.idade)) } : null };
}
function renderRelatorio() {
  $("#relatorio").innerHTML = textoBR(htmlRelatorio(R.rel, contexto()));
  atualizarNav();
  desenharGraficos();
}

async function alternarMapa(ligado) {
  for (const el of document.querySelectorAll("[data-rotulo-mapa]")) el.textContent = ligado ? "Mapa ligado" : "Gerar mapa";
  const painel = $("#painel-mapa");
  if (!ligado) { painel.innerHTML = ""; R.mapa = null; notaMapa(); return; }
  painel.innerHTML = `<div class="pj-carregando">Carregando o módulo de mapas…</div>`;
  try {
    const { montarPainelMapa } = await import("./mapa-painel.js");
    const ctx = contexto();
    await montarPainelMapa(painel, { territorio_municipio: R.rel.municipios, territorio_bairro: R.rel.bairros },
      (fig) => { R.mapa = fig; notaMapa(); }, { medida: ctx.medida, qualTexto: "", pessoas: "pessoas", semIndicador: true });
  } catch (e) {
    console.error(e);
    painel.innerHTML = alerta("erro", `Não foi possível abrir os mapas (${esc(e.message || e)}).`);
  }
}
function notaMapa() {
  const n = $("#nota-mapa-pdf");
  if (n) n.textContent = R.mapa ? `Mapa pronto para o PDF: “${R.mapa.titulo}”.` : "Gere o mapa na aba Território para ele entrar no PDF.";
}

// ===================================================================== eventos
function trocarAba(btn) {
  const grupo = btn.closest("[data-grupo]").dataset.grupo;
  const alvo = btn.dataset.aba;
  for (const b of btn.parentElement.querySelectorAll(".pj-aba")) b.setAttribute("aria-selected", String(b === btn));
  for (const p of document.querySelectorAll(`[data-painel][data-grupo="${grupo}"]`)) p.hidden = p.dataset.painel !== alvo;
  if (grupo === "rel") {
    R.abaRel = alvo;
    const sel = document.querySelector('[data-sel-aba="rel"]');
    if (sel) sel.value = alvo;
    if (alvo === "rel-dados") notaMapa();
  }
  desenharGraficos();
}

async function aoClicar(e) {
  const aba = e.target.closest(".pj-aba");
  if (aba) { trocarAba(aba); return; }
  const destino = e.target.closest("[data-ir]");
  if (destino) { ir(destino.dataset.ir); return; }
  const el = e.target.closest("[data-acao]");
  if (!el) return;
  const acao = el.dataset.acao;
  if (el.tagName === "A") e.preventDefault();
  if (acao === "abrir-teste") abrirTeste();
  else if (acao === "recolher-barra") {
    const rec = !document.body.classList.contains("barra-recolhida");
    document.body.classList.toggle("barra-recolhida", rec);
    el.setAttribute("aria-expanded", String(!rec));
    try { localStorage.setItem("piraja.barraRecolhida", rec ? "1" : "0"); } catch { /* sem armazenamento */ }
    setTimeout(() => desenharGraficos(), 220);
  } else if (acao === "ir-valores") {
    el.disabled = true;
    el.textContent = "Conferindo…";
    await prepararValores();
    renderValores();
    ir("valores");
  } else if (acao === "ir-escolha") {
    if (!R.datas) { ir("colunas"); return; }
    renderEscolha();
    ir("escolha");
  } else if (acao === "gerar") {
    gerar();
    ir("relatorio");
  } else if (acao === "baixar-grafico") {
    await comBotao(el, async () => {
      const { baixarGrafico } = await import("./baixar-grafico.js");
      await baixarGrafico(el, baixar);
    });
  } else if (acao === "baixar-excel") {
    await comBotao(el, async () => {
      const { relatorioExcelRapida } = await import("./rapida-exportar.js");
      baixar(await relatorioExcelRapida(R.rel, contexto(), R.pessoas), "Relatorio_Analise_Rapida.xlsx", XLSX_MIME);
    });
  } else if (acao === "baixar-pdf") {
    await comBotao(el, async () => {
      const { relatorioPdfRapida } = await import("./rapida-exportar.js");
      baixar(await relatorioPdfRapida(R.rel, contexto(), R.mapa), "Relatorio_Analise_Rapida.pdf", "application/pdf");
    });
  }
}

function aoMudar(e) {
  const t = e.target;
  if (t.matches("[data-coluna]")) { mudarTipo(Number(t.dataset.coluna), t.value); return; }
  if (t.matches("[data-resultado]")) { R.resultados[t.dataset.resultado] = t.value; R.rel = null; renderValores(); return; }
  if (t.matches("[data-municipio]")) {
    if (t.value) { const [nome, uf] = t.value.split("|"); R.munEscolha[t.dataset.municipio] = { nome, uf }; } else delete R.munEscolha[t.dataset.municipio];
    R.rel = null; renderValores(); return;
  }
  if (t.dataset.campo === "ordemData") { R.ordemData = t.value; R.rel = null; renderValores(); return; }
  if (t.dataset.campo === "escolha") { R.escolha = t.value; renderEscolha(); return; }
  if (t.dataset.campo === "faixas") { R.cortes = t.value ? t.value.split(",").map(Number) : null; gerar({ manterAba: true }); return; }
  if (t.matches("[data-sel-aba]")) { const b = document.querySelector(`#relatorio .pj-aba[data-aba="${CSS.escape(t.value)}"]`); if (b) trocarAba(b); return; }
  if (t.id === "mapa-on") alternarMapa(t.checked);
}
function aoDigitar(e) {
  if (e.target.dataset.campo === "grupo") R.grupo = e.target.value;
}

function ligarDicas() {
  const dica = $("#dica");
  const mostrar = (el, x, y) => {
    dica.textContent = el.dataset.dica;
    dica.hidden = false;
    const r = dica.getBoundingClientRect();
    let left = x + 14, top = y + 14;
    if (left + r.width > innerWidth - 8) left = x - r.width - 14;
    if (top + r.height > innerHeight - 8) top = y - r.height - 14;
    dica.style.left = `${Math.max(8, left)}px`;
    dica.style.top = `${Math.max(8, top)}px`;
  };
  document.addEventListener("mousemove", (e) => { const el = e.target.closest?.("[data-dica]"); if (el) mostrar(el, e.clientX, e.clientY); else dica.hidden = true; });
  document.addEventListener("scroll", () => { dica.hidden = true; }, { passive: true });
}

function iniciar() {
  exigirLogin("Análise rápida");
  for (const el of document.querySelectorAll("[data-icone]")) {
    const nome = el.dataset.icone;
    const svg = nome === "baixar-claro" ? I.icones.baixar() : nome === "baixar" ? I.icones.baixar(PAPEL, PAPEL)
      : nome === "upload" ? I.icones.upload() : nome === "cadeado" ? I.icones.cadeado(PAPEL, "#D08A6A") : "";
    el.insertAdjacentHTML("afterbegin", svg);
  }
  ligarOrdenacao();
  ligarDicas();
  let tempo = 0;
  addEventListener("resize", () => { clearTimeout(tempo); tempo = setTimeout(() => desenharGraficos(), 150); });
  document.addEventListener("toggle", () => desenharGraficos(), true);
  document.addEventListener("click", aoClicar);
  document.addEventListener("change", aoMudar);
  document.addEventListener("input", aoDigitar);
  const input = $("#arquivo"), drop = $("#drop");
  input.addEventListener("change", () => input.files[0] && carregarArquivo(input.files[0]));
  for (const ev of ["dragenter", "dragover"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("sobre"); });
  for (const ev of ["dragleave", "drop"]) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("sobre"); });
  drop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) carregarArquivo(f); });
  montarNav();
  try { if (localStorage.getItem("piraja.barraRecolhida") === "1") document.body.classList.add("barra-recolhida"); } catch { /* sem armazenamento */ }
  addEventListener("popstate", () => ir(location.hash.slice(1) || "inicio", { historico: false }));
  ir(location.hash.slice(1) || "inicio", { rolar: false, historico: false });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    navigator.serviceWorker.register("sw.js").then(() => navigator.serviceWorker.ready)
      .then(() => { const o = $("#offline"); if (o) o.hidden = false; })
      .catch((e) => console.warn("Service worker não registrado:", e));
  }
}

iniciar();
