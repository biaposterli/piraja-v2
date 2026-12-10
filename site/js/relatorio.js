// Passo 04 — relatório na tela (mesmas seções e textos do app original).

import { esc, textoBR, nomeCientificoHtml, literal } from "./util.js";
import { tabela, comIC, textoIC } from "./tabelas.js";
import { COR, COR_CATEGORIA, graficoEspecies, graficoTodos, colunas, barrasH, linha, funil, pontosIC, partesSvg } from "./graficos.js";
import { analisarIdade } from "./idade.js";
import { lerOpcoesPdf } from "./opcoes-pdf.js";

/** Análise marcada? (A = Set das análises escolhidas; null = todas) */
const ver = (A, id) => !A || A.has(id);
import { icones } from "./ilustracoes.js";
import { CATEGORIAS_AMOSTRAGEM } from "./engine.js";
import { analisarPadroes, limiteFunil, N_MIN_FUNIL, N_MIN_CALOR } from "./padroes.js";
import { blocoLeitura, blocoGrupos, blocoIntensidade, blocoMetodosAlvo, abaFatores } from "./relatorio-vigilancia.js";

// ---------------------------------------------------------------- pequenos blocos
/** Series.round(1) do pandas (numpy: arredonda x·10 com empate para o par). */
export function npRound1(v) {
  const x = v * 10, f = Math.floor(x), d = x - f;
  const r = d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1);
  return r / 10;
}

export function formatIC(inf, sup) {
  if (inf === null || inf === undefined || sup === null || sup === undefined) return "IC 95% não calculável (n = 0)";
  return `IC 95%: ${inf.toFixed(1)}–${sup.toFixed(1)}%`;
}
const prevValor = (prev, n) => (n ? `${prev.toFixed(1)}%` : "—");
function prevLegenda(inf, sup, n, temMetodo, dominio) {
  if (!temMetodo) return `Não avaliado — nenhum método de ${dominio} nesta planilha.`;
  if (!n) return "Não avaliado — nenhum resultado conclusivo.";
  return formatIC(inf, sup);
}

function ajuda(txt) {
  return txt ? `<span class="pj-ajuda" tabindex="0" data-dica="${esc(txt)}" aria-label="${esc(txt)}">?</span>` : "";
}

export function metrica(rotulo, valor, legenda = "", dica = "") {
  return `<div class="pj-metrica"><div class="rot"><span>${esc(rotulo)}</span>${ajuda(dica)}</div>` +
    `<div class="val">${esc(valor)}</div>${legenda ? `<div class="leg">${esc(legenda)}</div>` : ""}</div>`;
}

/** Legenda de seção: textos longos mostram só a 1ª frase; o resto fica em "Mais detalhes". */
function legendaSecao(txt) {
  if (!txt) return "";
  const corte = txt.length > 170 ? txt.search(/[.:—]\s(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ(“"'])/u) : -1;
  if (corte < 40 || corte > txt.length - 30) return `<div class="pj-legenda">${esc(txt)}</div>`;
  const ini = txt.slice(0, corte + 1), resto = txt.slice(corte + 1).trim();
  return `<div class="pj-legenda">${esc(ini)} <details class="pj-mais"><summary>Mais detalhes</summary>${esc(resto)}</details></div>`;
}
export function secaoTitulo(t, legenda = "") {
  return `<div class="pj-secao-titulo">${esc(t)}</div>` + legendaSecao(legenda);
}
export function subTitulo(t, legenda = "") {
  return `<div class="pj-secao-sub">${esc(t)}</div>` + legendaSecao(legenda);
}
/** Notas curtas sobre a base (neutras, uma por linha). */
const notas = (itens) => (itens.length ? `<ul class="pj-notas">${itens.map((t) => `<li>${t}</li>`).join("")}</ul>` : "");

/** Cartão de um tipo de amostra: todos os parasitos e só patogênicos lado a lado. */
function cartaoDominio(titulo, dica, n, temMetodo, nomeDominio, prev, ic, prevPat, icPat) {
  if (!temMetodo || !n) {
    return metrica(titulo, "—", prevLegenda(null, null, n, temMetodo, nomeDominio), dica);
  }
  const ic1 = (a, b) => (a === null || a === undefined ? "" : `IC 95%: ${a.toFixed(1)}–${b.toFixed(1)}%`);
  const iguais = prev === prevPat;
  const par = iguais
    ? `<div><div class="val">${prev.toFixed(1)}%</div><div class="leg">todos os achados são patogênicos · ${ic1(...ic)}</div></div>`
    : `<div><div class="val">${prev.toFixed(1)}%</div><div class="leg">todos os parasitos<br>${ic1(...ic)}</div></div>` +
      `<div><div class="val pat">${prevPat.toFixed(1)}%</div><div class="leg">só patogênicos<br>${ic1(...icPat)}</div></div>`;
  return `<div class="pj-metrica pj-resumo"><div class="rot"><span>${esc(titulo)}</span>${ajuda(dica)}</div>` +
    `<div class="pj-par">${par}</div><div class="leg base">${n} pacientes com resultado conclusivo</div></div>`;
}
export const info = (t) => `<div class="pj-alerta info">${t}</div>`;
// Gráficos são desenhados na largura real do contêiner (texto sempre nítido e
// do mesmo tamanho): aqui só fica o "lugar" e a função que desenha.
const _graficos = new Map();
let _gseq = 0;
export function grafico(fn) {
  const id = `g${++_gseq}`;
  _graficos.set(id, fn);
  return `<div class="pj-grafico-fig"><div class="pj-grafico-box" data-g="${id}"></div>${botoesBaixar(id)}</div>`;
}
/** Só os botões de baixar, para um desenho que na tela é feito em HTML (ex.: barra de partes). */
function soBaixar(fn) {
  const id = `g${++_gseq}`;
  _graficos.set(id, fn);
  return botoesBaixar(id);
}
function botoesBaixar(id) {
  return `<div class="pj-grafico-acoes"><span>Baixar gráfico:</span>` +
    `<button type="button" class="pj-btn sec peq" data-acao="baixar-grafico" data-g="${id}" data-formato="png" title="Imagem PNG em alta resolução (300 dpi), para documentos e apresentações">PNG</button>` +
    `<button type="button" class="pj-btn sec peq" data-acao="baixar-grafico" data-g="${id}" data-formato="svg" title="Vetor SVG: amplia sem perder qualidade e pode ser editado (Inkscape, Illustrator)">SVG</button></div>`;
}
/** SVG de um gráfico do relatório numa largura fixa (para baixar), já com vírgula decimal. */
export function svgDoGrafico(id, largura = 900) {
  const fn = _graficos.get(id);
  return fn ? textoBR(fn(largura)) : null;
}
/** Desenha (ou redesenha, se a largura mudou) os gráficos visíveis dentro de raiz. */
export function desenharGraficos(raiz = document) {
  for (const el of raiz.querySelectorAll(".pj-grafico-box[data-g]")) {
    if (!el.offsetParent) continue; // aba fechada: desenha quando abrir
    const w = Math.round(el.clientWidth);
    if (!w || Number(el.dataset.w) === w) continue;
    const fn = _graficos.get(el.dataset.g);
    if (!fn) continue;
    el.innerHTML = textoBR(fn(Math.max(280, w)));
    el.dataset.w = String(w);
  }
}
export function expansivel(titulo, corpo, aberto = false) {
  return `<details class="pj-exp"${aberto ? " open" : ""}><summary>${esc(titulo)}</summary><div class="corpo">${corpo}</div></details>`;
}

const COLS_ESPECIE = [
  { k: "especie", t: "Espécie" }, { k: "n", t: "N", tipo: "int" }, { k: "prevalencia", t: "Prevalência %", tipo: "pct" },
  { k: "categoria", t: "Categoria", tipo: "cat" }, { k: "ic", t: "IC 95%", tipo: "txt" },
];

// ---------------------------------------------------------------- gráficos por espécie
function graficoEspeciesTela(esp, soPat, vazio) {
  let d = esp;
  if (d.length && soPat) d = d.filter((r) => r.categoria === "Patogênico");
  if (!d.length) return info(vazio);
  return grafico((w) => graficoEspecies(d, { largura: w, italico: true }));
}

let _alt = 0;
function blocoDominio(titulo, legenda, esp, nBase, nPos, prev, ic, nPat, prevPat, icPat, temMetodo) {
  let h = secaoTitulo(titulo, legenda);
  if (!temMetodo) return h + info("Nenhum método deste tipo de amostra foi incluído na análise (veja o passo 03).");
  if (!nBase) return h + info("Nenhum paciente com resultado conclusivo neste tipo de amostra.");
  const iguais = nPos === nPat;
  h += `<p class="pj-resumo-linha"><b>${nPos} de ${nBase}</b> pacientes com algum parasito (${prevValor(prev, nBase)}, ${formatIC(...ic)})` +
    (iguais ? " — todos patogênicos." : ` · <b>${nPat}</b> com patogênico (${prevValor(prevPat, nBase)}, ${formatIC(...icPat)}).`) + `</p>`;
  if (iguais || !esp.some((r) => r.categoria === "Patogênico")) {
    h += graficoEspeciesTela(esp, false, "Nenhum parasito detectado.");
  } else {
    const g = `alt${++_alt}`;
    h += `<div class="pj-abas simples" role="tablist" data-grupo="${g}">` +
      `<button class="pj-aba" role="tab" aria-selected="true" data-aba="${g}-todos">Todos os parasitos</button>` +
      `<button class="pj-aba" role="tab" aria-selected="false" data-aba="${g}-pat">Só patogênicos</button></div>` +
      `<div data-painel="${g}-todos" data-grupo="${g}">${graficoEspeciesTela(esp, false, "Nenhum parasito detectado.")}</div>` +
      `<div data-painel="${g}-pat" data-grupo="${g}" hidden>${graficoEspeciesTela(esp, true, "Nenhum parasito patogênico detectado.")}</div>`;
  }
  h += expansivel("Tabela por espécie com IC 95% (Wilson)", tabela(COLS_ESPECIE, comIC(esp)));
  return h;
}

const partesPoli = (m) => [{ rotulo: "Negativo", valor: m.neg, cor: COR.SALVIA }, { rotulo: "Monoparasitismo", valor: m.mono, cor: COR.FOLHA },
  { rotulo: "Poliparasitismo", valor: m.poli, cor: COR.MATA }];

/** Barra única dividida em partes (≤ 4), com rótulos abaixo — substitui a rosca. */
function barraPartes(partes) {
  const tot = partes.reduce((t, p) => t + p.valor, 0) || 1;
  return `<div class="pj-partes" role="img" aria-label="${esc(partes.map((p) => `${p.rotulo}: ${p.valor}`).join(", "))}">` +
    partes.filter((p) => p.valor).map((p) => `<span style="flex:${p.valor};background:${p.cor}" data-dica="${esc(`${p.rotulo}: ${p.valor} (${(100 * p.valor / tot).toFixed(1)}%)`)}"></span>`).join("") +
    `</div><div class="pj-partes-leg">` + partes.map((p) => `<div><i style="background:${p.cor}"></i><span class="v">${(100 * p.valor / tot).toFixed(1)}%</span> ${esc(p.rotulo)} <span class="n">(${p.valor})</span></div>`).join("") + `</div>`;
}

// ---------------------------------------------------------------- abas
/** Cartão de destaque do mapa (o interruptor #mapa-on continua sendo o controle). */
function cartaoMapa() {
  return `<div class="pj-cartao-mapa" id="cartao-mapa"><div class="ilus">${icones.mapa("#F4F1EA")}</div>` +
    `<div class="txt"><div class="tit">Mapa da prevalência</div>` +
    `<p>Veja no mapa onde estão os casos, por município ou por bairro de moradia. Sai uma figura pronta para artigo (PNG ou TIFF, 300 dpi) e um mapa interativo para explorar.</p>` +
    `<label class="pj-toggle pj-toggle-grande"><input type="checkbox" id="mapa-on"> <span data-rotulo-mapa>Gerar mapa</span></label></div></div>` +
    `<p class="pj-legenda pj-status-mapas" data-status-mapas hidden></p><div id="painel-mapa"></div>`;
}

function abaGeral(m, vig = null, A = null) {
  const dom = new Set(m.metodos_ativos.map((x) => x[3]));
  const temF = dom.has("fecal"), temL = dom.has("lamina");
  const nF = m.fecal_conclusivo.length, nL = m.lamina_conclusivo.length, nC = m.combinada_base.length;
  let h = `<div class="pj-secao">${secaoTitulo("Resumo executivo")}<div class="pj-cols c3">` +
    cartaoDominio("Fezes", "Base: pacientes com resultado CONCLUSIVO em pelo menos um método fecal presente nesta planilha. Achados exclusivos de métodos de lâmina não entram aqui. Pacientes com todos os resultados fecais marcados como 'Amostra insuficiente' são excluídos do denominador (não contam como negativos). 'Só patogênicos' conta pacientes com ao menos um parasito classificado como patogênico no passo 03. IC 95% pelo método de Wilson.",
      nF, temF, "amostra fecal", m.prev_fecal, [m.prev_fecal_ic95_inf, m.prev_fecal_ic95_sup], m.prev_fecal_patogenico, [m.prev_fecal_patogenico_ic95_inf, m.prev_fecal_patogenico_ic95_sup]) +
    cartaoDominio("Lâmina (todos os pacientes)", "Base: TODOS os pacientes com resultado conclusivo do(s) método(s) de lâmina desta planilha (Graham) — tenham entregado só a lâmina ou fezes e lâmina. Reflete tipicamente Enterobius vermicularis. IC 95% pelo método de Wilson.",
      nL, temL, "lâmina", m.prev_lamina, [m.prev_lamina_ic95_inf, m.prev_lamina_ic95_sup], m.prev_lamina_patogenico, [m.prev_lamina_patogenico_ic95_inf, m.prev_lamina_patogenico_ic95_sup]) +
    metrica("Combinada (fezes ou lâmina)", prevValor(m.prev_combinada, nC),
      `${prevLegenda(m.prev_combinada_ic95_inf, m.prev_combinada_ic95_sup, nC, true, "nenhum domínio")} · mistura tipos de amostra, use com cautela`,
      "Todos os pacientes com pelo menos um resultado conclusivo, em qualquer domínio (fezes e/ou lâmina) — mistura profundidades diagnósticas diferentes. IC 95% calculado pelo método de Wilson.") +
    `</div>`;

  const itens = [];
  const nInc = m.fecal_inconclusivo.length + m.lamina_inconclusivo.length;
  if (nInc > 0) {
    itens.push(`<b>${m.fecal_inconclusivo.length} paciente(s) com fezes e ${m.lamina_inconclusivo.length} com lâmina sem resultado conclusivo</b> ficaram fora dos denominadores — não contam como negativos.` +
      ajuda("Pacientes que entregaram a amostra, mas tiveram todos os métodos daquele tipo marcados como 'Amostra insuficiente' (ou sem resultado). Células 'Não realizado' não entram nesta contagem: são excluídas do denominador do método sem contar como inconclusivas."));
  }
  if (m.apenas_lamina.length > 0) {
    const pos = m.lamina_only_conclusivo.filter((r) => r.positivo_lamina).length;
    itens.push(`<b>${m.apenas_lamina.length} paciente(s) só entregaram a lâmina</b> (já somados na lâmina); neste subgrupo, ${m.prev_lamina_only.toFixed(1)}% positivos (${pos} de ${m.lamina_only_conclusivo.length}).`);
  }
  h += notas(itens) + `</div>`;

  // leitura em linguagem simples (logo depois dos números)
  if (ver(A, "leitura")) h += blocoLeitura(vig);

  // profundidade de amostragem: uma faixa com as quatro categorias
  if (ver(A, "amostragem")) {
    const cat = CATEGORIAS_AMOSTRAGEM.map((c) => ({ c, n: m.cat_counts[c], p: npRound1(100 * m.cat_counts[c] / m.total) }));
    h += `<div class="pj-secao">${subTitulo("Material entregue por paciente")}<div class="pj-faixa">` +
      cat.map((x) => `<div><span class="v">${x.n}</span><span class="p">${x.p.toFixed(1)}%</span><span class="r">${esc(x.c)}</span></div>`).join("") + `</div></div>`;
  }

  return h;
}

/** Tabelas de prevalência por município e bairro, com o mapa em destaque. */
function blocoTerritorio(m, A = null) {
  let h = "";
  {
    h += `<div class="pj-secao" id="secao-territorio">` + secaoTitulo("Prevalência por território (moradia)",
      "Pacientes com resultado conclusivo, agrupados pelo bairro e município onde moram. Positivo = qualquer parasito em qualquer tipo de amostra (mesma base da prevalência combinada). IC 95% pelo método de Wilson.");
    const comMun = ver(A, "mapa"), comBai = ver(A, "bairro");
    if (comMun) h += cartaoMapa();
    const colsT = (nivel) => [
      ...(nivel === "bairro" ? [{ k: "bairro", t: "Bairro", literal: true }] : []), { k: "municipio", t: "Município", literal: true }, { k: "uf", t: "UF" },
      { k: "n_pacientes", t: "Pacientes", tipo: "int" }, { k: "n_positivos", t: "Positivos", tipo: "int" },
      { k: "prevalencia", t: "Prevalência %", tipo: "pct" }, { k: "ic", t: "IC 95%" }, { k: "prevalencia_patogenico", t: "Só patogênicos %", tipo: "pct" }];
    const tm = m.territorio_municipio, tb = m.territorio_bairro;
    const pequenos = tb.filter((r) => r.n_pacientes < 10).length;
    const painelMun = tm.length ? tabela(colsT("municipio"), comIC(tm)) : info("Nenhum paciente com município preenchido.");
    const painelBai = tb.length ? tabela(colsT("bairro"), comIC(tb)) +
      (pequenos ? `<div class="pj-legenda">${pequenos} bairro(s) com menos de 10 pacientes: a prevalência desses bairros é pouco precisa (veja a largura do IC 95%).</div>` : "")
      : info("Nenhum paciente com bairro preenchido.");
    if (comMun && comBai) {
      h += `<div class="pj-abas simples" role="tablist" data-grupo="terr">` +
        `<button class="pj-aba" role="tab" aria-selected="true" data-aba="terr-mun">Por município</button>` +
        `<button class="pj-aba" role="tab" aria-selected="false" data-aba="terr-bai">Por bairro</button></div>` +
        `<div data-painel="terr-mun" data-grupo="terr">${painelMun}</div>` +
        `<div data-painel="terr-bai" data-grupo="terr" hidden>${painelBai}</div>`;
    } else if (comMun) h += subTitulo("Por município") + painelMun;
    else h += subTitulo("Por bairro") + painelBai;
    const av = [];
    if (m.territorio_sem_bairro && comBai) av.push(`${m.territorio_sem_bairro} paciente(s) sem bairro preenchido ficaram fora da tabela por bairro`);
    if (m.territorio_sem_municipio && comMun) av.push(`${m.territorio_sem_municipio} sem município ficaram fora da tabela por município`);
    const inc = m.territorio_inconsistentes;
    if (inc.length) {
      av.push(`${inc.length} paciente(s) com bairro/município diferentes entre as coletas — foi usado o da primeira linha (${inc.slice(0, 10).join(", ")}${inc.length > 10 ? "…" : ""})`);
    }
    if (av.length) h += `<div class="pj-legenda">Atenção: ${esc(av.join("; "))}.</div>`;
    h += `</div>`;
  }
  return h;
}

function abaTerritorio(m, A = null) {
  return (ver(A, "mapa") || ver(A, "bairro") ? blocoTerritorio(m, A) : "") + (ver(A, "funil") || ver(A, "calor") ? abaPadroes(m, A) : "");
}

function abaVigilancia(vig, A = null) {
  return (ver(A, "grupos") ? blocoGrupos(vig) : "") + (ver(A, "intensidade") ? blocoIntensidade(vig) : "");
}

function abaDados(m, idade, vig, A = null) {
  return abaExportar(m, idade, vig, A) + (ver(A, "base") ? abaBase(m) : "");
}

function abaEspecies(m, vig = null, A = null) {
  const fec = m.metodos_ativos.filter((x) => x[3] === "fecal").map((x) => x[1]);
  const lam = m.metodos_ativos.filter((x) => x[3] === "lamina").map((x) => x[1]);
  const fc = m.fecal_conclusivo, lc = m.lamina_conclusivo;
  let h = "";
  if (ver(A, "especies")) {
  h += `<div class="pj-secao">` + blocoDominio(
    "Amostras de fezes",
    `Métodos de fezes: ${fec.join(", ") || "—"}. Base: pacientes com resultado conclusivo nas fezes; um paciente conta uma vez por espécie, mesmo que ela tenha aparecido em mais de uma coleta ou método. Achados da lâmina não entram aqui.`,
    m.especies_resumo, fc.length, fc.filter((r) => r.positivo_fecal).length, m.prev_fecal, [m.prev_fecal_ic95_inf, m.prev_fecal_ic95_sup],
    m.n_fecal_patogenico, m.prev_fecal_patogenico, [m.prev_fecal_patogenico_ic95_inf, m.prev_fecal_patogenico_ic95_sup], fec.length > 0) + `</div>`;
  h += `<div class="pj-secao">` + blocoDominio(
    `Lâmina (${lam.join(" / ") || "Graham"})`,
    "Base: pacientes com resultado conclusivo na lâmina (fita/swab perianal). Analisada separadamente das fezes, porque a lâmina pesquisa um conjunto diferente de parasitos (tipicamente Enterobius vermicularis).",
    m.especies_lamina_resumo, lc.length, lc.filter((r) => r.positivo_lamina).length, m.prev_lamina, [m.prev_lamina_ic95_inf, m.prev_lamina_ic95_sup],
    m.n_lamina_patogenico, m.prev_lamina_patogenico, [m.prev_lamina_patogenico_ic95_inf, m.prev_lamina_patogenico_ic95_sup], lam.length > 0) + `</div>`;
  }

  // mono x poli
  if (ver(A, "poli")) h += `<div class="pj-secao">${secaoTitulo("Mono x poliparasitismo", "Base: espécies de origem fecal.")}` +
    barraPartes(partesPoli(m)) + soBaixar((w) => partesSvg(partesPoli(m), { largura: Math.min(w, 760), titulo: "Mono x poliparasitismo (espécies de origem fecal)" })) +
    `<div style="margin-top:16px">${subTitulo("Combinações mais frequentes")}` +
    (m.combos_resumo.length ? tabela([{ k: "combinacao", t: "Combinação", quebra: true }, { k: "n", t: "Pacientes", tipo: "int" }], m.combos_resumo, { altura: 300 })
      : info("Nenhuma coinfecção registrada.")) + `</div></div>`;

  // método x espécie (mapa de cores) e a tabela longa com IC 95%
  const comME = ver(A, "metodo_especie"), comIC95 = ver(A, "metodo_especie_ic");
  if (comME || comIC95) {
  h += `<div class="pj-secao">` + subTitulo("Prevalência por método diagnóstico e espécie",
    "Cada célula mostra a prevalência (%) daquela espécie especificamente pelo método indicado, com denominador = pacientes com resultado conclusivo NAQUELE método. Uma mesma espécie pode aparecer em mais de um método fecal (ex.: um ovo de helminto pode ser visto tanto no HPJ quanto no Willis). Colunas mostram só os métodos presentes nesta planilha.");
  if (m.metodo_especie_resumo.length && m.metodos_ativos_nomes.length) {
    const piv = pivotMetodoEspecie(m);
    const vmax = Math.max(1, ...piv.flatMap((r) => m.metodos_ativos_nomes.map((_, i) => r[`m${i}`] ?? 0)));
    const celula = (v) => (v === null || v === undefined ? `<span class="pj-vazio">·</span>`
      : `<span class="pj-celula" style="--a:${(0.08 + 0.64 * v / vmax).toFixed(2)}">${v.toFixed(1)}</span>`);
    if (comME) {
      h += `<div class="pj-calor-leg"><span class="rot">Cor:</span><span class="pj-calor-rampa" aria-hidden="true"></span><span class="ext">0% a ${vmax.toFixed(1)}% (mesma escala em toda a tabela)</span></div>`;
      h += tabela([{ k: "especie", t: "Espécie" }, ...m.metodos_ativos_nomes.map((nm, i) => ({ k: `m${i}`, t: nm, tipo: "pct", fmt: celula }))], piv);
    }
    if (comIC95) h += expansivel("Ver com intervalos de confiança (IC 95%, Wilson)", tabela([
      { k: "metodo", t: "Método" }, { k: "especie", t: "Espécie" }, { k: "n", t: "N", tipo: "int" },
      { k: "prevalencia", t: "Prevalência %", tipo: "pct" }, { k: "categoria", t: "Categoria", tipo: "cat" }, { k: "ic", t: "IC 95%" }],
    comIC(m.metodo_especie_resumo)));
  } else h += info("Nenhum dado suficiente para o cruzamento método x espécie.");
  h += `</div>`;
  }

  // visão unificada
  const leg = "Reúne, num só gráfico, as espécies encontradas por métodos fecais e por métodos de lâmina presentes nesta planilha. As bases de cálculo diferem por domínio — a tabela ao lado do gráfico mostra o denominador (Base N) e o(s) método(s) que detectou(aram) cada espécie. Quando a mesma espécie foi encontrada em métodos de domínios diferentes (ex.: Enterobius vermicularis, tipicamente por um método de lâmina, mas ocasionalmente também visível num método fecal), ela aparece numa única linha \"Fecal + Lâmina\" — o cálculo é feito por paciente, então quem foi detectado por mais de um método conta uma vez só, não duas.";
  const corpo = secaoTitulo("Prevalência de todos os parasitos", leg) + `<div class="pj-cols c32"><div>` +
    (m.todos_parasitos_resumo.length ? grafico((w) => graficoTodos(m.todos_parasitos_resumo, { largura: w, italico: true })) : info("Nenhum parasito detectado nesta base.")) +
    `</div><div>` + tabela([
    { k: "especie", t: "Espécie" }, { k: "categoria", t: "Categoria", tipo: "cat" }, { k: "dominio", t: "Amostra" }, { k: "n", t: "N", tipo: "int" },
    { k: "prevalencia", t: "Prevalência %", tipo: "pct" }, { k: "base_n", t: "Base N", tipo: "int" }, { k: "metodos", t: "Método(s)" }, { k: "ic", t: "IC 95%" }],
  comIC(m.todos_parasitos_resumo)) + `<div class="pj-legenda">IC 95% pelo método de Wilson, calculado sobre o denominador (Base N) de cada espécie.</div></div></div>`;
  if (ver(A, "especies")) h += expansivel("Visão unificada — fezes e lâmina num só gráfico", corpo);
  return h;
}

export function pivotMetodoEspecie(m) {
  const nomes = m.metodos_ativos_nomes;
  const porEsp = new Map();
  for (const r of m.metodo_especie_resumo) {
    if (!porEsp.has(r.especie)) porEsp.set(r.especie, {});
    const o = porEsp.get(r.especie);
    if (!(r.metodo in o)) o[r.metodo] = r.prevalencia; // aggfunc="first"
  }
  return [...porEsp.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((e) => {
    const o = { especie: e };
    nomes.forEach((nm, i) => { o[`m${i}`] = nm in porEsp.get(e) ? porEsp.get(e)[nm] : null; });
    return o;
  });
}

function abaMetodos(m, vig = null, A = null) {
  let h = "";
  if (ver(A, "metodos")) {
  h += `<div class="pj-secao">` + secaoTitulo("Comparação entre métodos diagnósticos",
    "Denominador = pacientes com resultado conclusivo naquele método específico (exclui quem teve só 'Amostra insuficiente' ou 'Não realizado' nesse método). Lista só os métodos presentes nesta planilha.");
  if (m.metodos_resumo.length) {
    const xmax = Math.max(10, Math.min(110, Math.max(...m.metodos_resumo.map((r) => r.prevalencia)) * 1.25));
    h += `<div class="pj-cols c2">`;
    for (const titulo of ["Pote de fezes", "Lâmina"]) {
      const b = [...m.metodos_resumo.filter((r) => r.amostra_biologica === titulo)].sort((x, y) => y.prevalencia - x.prevalencia);
      if (!b.length) continue;
      h += `<div>${subTitulo(titulo)}` + grafico((w) => barrasH(b.map((r) => ({
        rotulo: r.metodo, valor: r.prevalencia, cor: COR.MATA, texto: `${r.prevalencia.toFixed(1)}%`,
        dica: `${r.metodo} (${titulo})\nPrevalência: ${r.prevalencia.toFixed(1)}%\n${r.n_pacientes_positivas} de ${r.n_pacientes_testaveis} testáveis\nIC 95%: ${textoIC(r, "–")}` })),
      { largura: w, xmax, tituloX: "Prevalência (%)" })) + `</div>`;
    }
    h += `</div>`;
  } else h += info("Nenhum método detectado nesta planilha.");
  h += expansivel("Tabela por método com IC 95% (Wilson)", tabela([
    { k: "metodo", t: "Método" }, { k: "amostra_biologica", t: "Amostra" }, { k: "n_pacientes_testaveis", t: "Testáveis", tipo: "int" },
    { k: "n_pacientes_positivas", t: "Positivos", tipo: "int" }, { k: "n_pacientes_inconclusivas", t: "Inconclusivos", tipo: "int" },
    { k: "prevalencia", t: "Prevalência %", tipo: "pct" }, { k: "ic", t: "IC 95%" }], comIC(m.metodos_resumo)));
  const especificos = m.metodos_ativos.filter((x) => ["metodo_kato_katz", "metodo_baermann_picanco"].includes(x[0])).map((x) => x[1]);
  if (especificos.length) {
    h += `<div class="pj-alerta info">${esc(especificos.length > 1 ? `${especificos.slice(0, -1).join(", ")} e ${especificos[especificos.length - 1]}` : especificos[0])} ${especificos.length > 1 ? "procuram" : "procura"} só uma parte dos parasitos (ovos de helmintos ou larvas de <i>Strongyloides</i>), por isso ${especificos.length > 1 ? "têm" : "tem"} prevalência geral menor. ` +
      "Isso não quer dizer que funcionem pior: compare os métodos pelo que cada um procura, na tabela de sensibilidade logo abaixo.</div>";
  }
  h += `</div>`;
  }
  if (ver(A, "metodos_alvo")) h += blocoMetodosAlvo(vig, m);

  // McNemar
  if (ver(A, "metodos")) {
  h += `<div class="pj-secao">` + subTitulo("HPJ x Willis — teste de McNemar (todos os parasitos)",
    "Compara os dois métodos aplicados à MESMA amostra de fezes do mesmo paciente (dados pareados) — testa se um método detecta mais positivos que o outro, usando só os pacientes em que os dois métodos discordaram entre si. Só calculado quando a planilha traz os dois métodos.");
  const mc = m.mcnemar_hpj_willis;
  if (mc.n_pareado === 0 || !mc.tabela) {
    h += info("Sem pacientes com resultado conclusivo em HPJ e Willis simultaneamente (ou um dos dois métodos não está presente nesta planilha) — teste não calculado.");
  } else {
    const tb = mc.tabela;
    const rot = { exato: "teste exato (< 25 discordâncias)", chi2_corrigido: "qui-quadrado com correção de continuidade",
      sem_discordancia: "sem discordâncias — nada a testar" }[mc.metodo] || mc.metodo;
    h += `<div class="pj-cols c23"><div>` + tabela([{ k: "r", t: "" }, { k: "a", t: "Willis +", tipo: "int" }, { k: "b", t: "Willis −", tipo: "int" }],
      [{ r: "HPJ +", a: tb.pp, b: tb.pn }, { r: "HPJ −", a: tb.np, b: tb.nn }], { ordenavel: false }) + `</div><div>` +
      metrica("p-valor (McNemar)", mc.p_valor === null ? "—" : mc.p_valor < 0.001 ? "< 0.001" : mc.p_valor.toFixed(3),
        `n pareado = ${mc.n_pareado} · ${tb.pn + tb.np} discordância(s) (${tb.pn} HPJ+/Willis−, ${tb.np} HPJ−/Willis+) · ${rot}.`) +
      (mc.p_valor !== null ? `<div class="pj-legenda">${mc.p_valor < 0.05 ? "p < 0,05 — diferença estatisticamente significativa entre os métodos nesta amostra." : "p ≥ 0,05 — sem evidência estatística de diferença entre os métodos nesta amostra."}</div>` : "") +
      `</div></div>`;
  }
  h += `</div>`;
  }
  if (!ver(A, "potes")) return h;

  // nº de potes
  h += `<div class="pj-secao">` + secaoTitulo("Efeito do número de potes de fezes entregues",
    "Usa somente positividade fecal (qualquer método fecal presente na planilha). Compara SUBGRUPOS diferentes de pacientes (quem entregou 1, 2 ou 3 potes), o que pode ter viés de seleção — veja a curva cumulativa abaixo, calculada no mesmo grupo de pacientes, para uma estimativa sem esse viés.");
  if (m.efeito_n_coletas.length) {
    h += grafico((w) => colunas([{ cor: COR.MATA, barras: m.efeito_n_coletas.map((r) => ({ rotulo: `${r.n_potes_entregues} pote(s)\nn = ${r.n_pacientes}`, valor: r.prevalencia,
      texto: `${r.prevalencia.toFixed(1)}%`, dica: `${r.n_potes_entregues} pote(s) entregue(s)\nPrevalência: ${r.prevalencia.toFixed(1)}%\n${r.n_positivos} de ${r.n_pacientes} pacientes` })) }],
    { largura: Math.min(w, 460), altura: 280, tituloY: "Prevalência (%)",
      ymax: Math.max(10, Math.min(110, Math.max(...m.efeito_n_coletas.map((r) => r.prevalencia)) * 1.2)) }));
  } else h += info("Dados insuficientes para este gráfico.");
  const ca = m.cochran_armitage_efeito_coletas;
  if (ca.p_valor !== null) {
    h += `<div class="pj-legenda">Teste de tendência de Cochran-Armitage: Z = ${ca.estatistica_z.toFixed(3)}, p = ${ca.p_valor < 0.001 ? "< 0.001" : ca.p_valor.toFixed(3)} (${ca.n_grupos} grupos).${ajuda(ca.aviso)}</div>`;
  } else if (ca.n_grupos && ca.n_grupos >= 2) {
    h += `<div class="pj-legenda">Teste de tendência de Cochran-Armitage não calculável nesta base. ${esc(ca.aviso)}</div>`;
  }
  h += `</div>`;

  // curva cumulativa
  h += `<div class="pj-secao">${secaoTitulo("Ganho marginal por amostra — curva cumulativa")}`;
  const cum = m.fecal_cumulativa;
  if (cum.length) {
    const kMax = Math.max(...cum.map((r) => r.k));
    h += `<div class="pj-legenda">Mesmo grupo de ${cum[0].n_pacientes} paciente(s) que entregou o número máximo de potes observado no estudo (${kMax}), medindo quantos ficariam positivos se o laboratório parasse na 1ª, 2ª ... até a última coleta. Como são os mesmos pacientes acompanhados (medida repetida), este gráfico não sofre o viés de comparar subgrupos diferentes de pacientes.</div>`;
    h += grafico((w) => linha(cum.map((r) => ({ x: r.k, y: r.prevalencia_cumulativa, texto: `${r.prevalencia_cumulativa.toFixed(1)}%`,
      dica: `Até a ${r.k}ª coleta\nPrevalência cumulativa: ${r.prevalencia_cumulativa.toFixed(1)}%\nn = ${r.n_pacientes}` })),
    { largura: Math.min(w, 600), altura: 260, tituloX: "Nº de potes considerados (cumulativo)", tituloY: "Prevalência cumulativa (%)",
      ymax: Math.max(10, Math.min(110, Math.max(...cum.map((r) => r.prevalencia_cumulativa)) * 1.2)) }));
  } else h += info("Dados insuficientes para a curva cumulativa (nenhum paciente com coletas identificadas por P1/P2/P3).");
  return h + `</div>`;
}

function abaBase(m) {
  const linhas = [...m.por_paciente].sort((a, b) => (a.id_paciente < b.id_paciente ? -1 : a.id_paciente > b.id_paciente ? 1 : 0));
  return `<div class="pj-secao">${secaoTitulo("Base completa por paciente")}` + tabela([
    { k: "id_paciente", t: "Paciente", literal: true }, { k: "nome_paciente", t: "Nome", literal: true }, { k: "categoria_amostragem", t: "Amostragem" },
    { k: "n_coletas_pote_entregue", t: "Potes", tipo: "int" }, { k: "n_coletas_lamina_entregue", t: "Lâminas", tipo: "int" },
    { k: "fecal_status", t: "Fezes", tipo: "status" }, { k: "lamina_status", t: "Lâmina", tipo: "status" },
    { k: "positivo_algum_metodo", t: "Positivo", tipo: "bool" }, { k: "tem_patogenico", t: "Patogênico", tipo: "bool" },
    { k: "especies_str", t: "Espécies", tipo: "txt", quebra: true }], linhas, { altura: 520 }) + `</div>`;
}

// ---------------------------------------------------------------- padrões (exploratório)
const N_POUCOS = 20; // abaixo disso, a linha do mapa de calor fica esmaecida

/** Marca da categoria no cabeçalho dos mapas de calor: forma + cor (não só cor). */
const CLASSE_CAT = { "Patogênico": "pat", "Comensal": "com", "Não classificado": "nc" };
export const catPonto = (cat) => `<span class="pj-cat-ponto ${CLASSE_CAT[cat] || "nc"}" aria-hidden="true"></span>`;
const legendaCategorias = () => `${catPonto("Patogênico")} patogênico · ${catPonto("Comensal")} comensal · ${catPonto("Não classificado")} não classificado`;

/** Célula de mapa de calor com as duas escalas: por coluna (padrão) e única. */
function celulaCalor(v, aCol, aGlob) {
  // até 0,72 de opacidade o texto escuro mantém contraste ≥ 4,5:1 (por isso não há texto branco)
  const a = (x) => (0.08 + 0.64 * x).toFixed(2);
  return `<td class="num" style="--a:${a(aCol)}" data-a="${a(aCol)}" data-ag="${a(aGlob)}">${v.toFixed(1)}</td>`;
}
/** Legenda de cores do mapa de calor + escolha da escala. */
function legendaCalor(maxGlob, rotuloColuna) {
  return `<div class="pj-calor-leg"><span class="rot">Cor:</span><span class="pj-calor-rampa" aria-hidden="true"></span>` +
    `<span class="ext" data-ext-col>de menor a maior <b>${esc(rotuloColuna)}</b></span>` +
    `<span class="ext" data-ext-glob hidden>0% a ${maxGlob.toFixed(1)}% (mesma escala em todas as colunas)</span>` +
    `<span class="pj-calor-escala" role="group" aria-label="Escala de cor"><button type="button" class="pj-btn sec peq" data-acao="escala-calor" data-escala="col" aria-pressed="true">Por coluna</button>` +
    `<button type="button" class="pj-btn sec peq" data-acao="escala-calor" data-escala="glob" aria-pressed="false">Escala única</button></span></div>`;
}
const abrevEspecie = (e) => {
  const p = e.split(" ");
  return p.length === 2 && !/^sp\.?$/.test(p[1]) ? `${p[0][0]}. ${p[1]}` : e;
};

/** "Como ler", com um município de verdade desta planilha. */
function exemploFunil(f, nomeAmostra) {
  const ex = f.pontos.find((p) => p.f998) || f.pontos.find((p) => p.f95) ||
    [...f.pontos].sort((a, b) => Math.abs(b.prev - f.p0) - Math.abs(a.prev - f.p0))[0];
  if (!ex) return "";
  const p0 = f.p0 / 100;
  const [i95, s95] = [100 * limiteFunil(ex.n, p0, 0.025), 100 * limiteFunil(ex.n, p0, 0.975)];
  const fora = ex.prev > s95 || ex.prev < i95;
  return expansivel("Como ler este gráfico — exemplo com um município desta planilha",
    `<div class="pj-nota pj-exemplo"><p><b>${esc(ex.nome)}</b> teve ${ex.k} de ${ex.n} pacientes com parasito patogênico em ${esc(nomeAmostra)} (${ex.prev.toFixed(1)}%). ` +
    `A média do levantamento é ${f.p0.toFixed(1)}%.</p>` +
    `<p>Se ${esc(ex.nome)} fosse igual à média, uma amostra de ${ex.n} pacientes daria, só pelo acaso, algo entre ${i95.toFixed(1)}% e ${s95.toFixed(1)}% em 95% das vezes. ` +
    (fora ? `${ex.prev.toFixed(1)}% está <b>fora</b> dessa faixa: a diferença dificilmente é só acaso e merece investigação (condições de moradia, água, saneamento, ou diferenças na coleta).`
      : `${ex.prev.toFixed(1)}% está <b>dentro</b> dessa faixa: com ${ex.n} pacientes, essa diferença pode ser só acaso.`) + `</p>` +
    `<p>Por isso o funil é largo à esquerda (poucos pacientes, muita variação por acaso) e estreito à direita. Ordenar municípios pela prevalência bruta, sem o funil, coloca os menores nas pontas do ranking só por acaso.</p></div>`);
}

function blocoFunil(f, titulo, rotuloEsforco, nomeAmostra) {
  let h = subTitulo(titulo);
  if (!f.suficiente) {
    return h + info(`São necessários pelo menos 3 municípios com ${N_MIN_FUNIL} ou mais pacientes conclusivos em ${nomeAmostra} (há ${f.nOk}).`);
  }
  const pts = f.pontos.map((p) => ({ ...p, dica: `${p.nome}\n${p.k} de ${p.n} pacientes (${p.prev.toFixed(1)}%)\n${rotuloEsforco}: ${p.esforco.toFixed(1)} por paciente\n${p.situacao}` }));
  h += grafico((w) => funil(pts, f.p0, (n, q) => limiteFunil(n, f.p0 / 100, q),
    { largura: Math.min(w, 820), altura: 340, tituloX: "Nº de pacientes com resultado conclusivo", tituloY: "Com parasito patogênico (%)" }));
  const fora998 = f.pontos.filter((p) => p.f998);
  const fora95 = f.pontos.filter((p) => p.f95 && !p.f998);
  const esperados = Math.round(f.pontos.length * 0.05);
  const frases = [];
  frases.push(fora998.length
    ? `<b>${fora998.length} município(s) fora da faixa de 99,8%</b> (diferença difícil de explicar pelo acaso): ${fora998.map((p) => `${esc(p.nome)} (${p.prev.toFixed(1)}%, ${p.f998})`).join("; ")}.`
    : "Nenhum município fora da faixa de 99,8%.");
  if (fora95.length) {
    frases.push(`${fora95.length} fora só da faixa de 95% — com ${f.pontos.length} municípios, cerca de ${esperados} ficariam fora dela por acaso.`);
  }
  const variaEsforco = f.esforcoMax - f.esforcoMin >= 0.5;
  if (variaEsforco) {
    frases.push(`Atenção: a média de ${rotuloEsforco.toLowerCase()} por paciente varia de ${f.esforcoMin.toFixed(1)} a ${f.esforcoMax.toFixed(1)} entre os municípios. Mais coletas aumentam a chance de encontrar parasitos — confira essa coluna antes de comparar.`);
  }
  h += `<div class="pj-nota">${frases.map((t) => `<p>${t}</p>`).join("")}</div>`;
  h += exemploFunil(f, nomeAmostra);
  h += expansivel(`Tabela dos ${f.pontos.length} municípios`, tabela([
    { k: "municipio", t: "Município", literal: true }, { k: "uf", t: "UF" }, { k: "n", t: "Pacientes", tipo: "int" },
    { k: "k", t: "Com patogênico", tipo: "int" }, { k: "prev", t: "%", tipo: "pct" },
    { k: "esforco", t: `${rotuloEsforco} / paciente`, tipo: "num", fmt: (v) => v.toFixed(1) }, { k: "situacao", t: "Situação" }],
  f.pontos, { altura: 420 }));
  if (f.foraFunil) h += `<div class="pj-legenda">${f.foraFunil} município(s) com menos de ${N_MIN_FUNIL} pacientes ficaram fora.</div>`;
  return h;
}

function blocoCalor(c) {
  let h = subTitulo("Espécies por município (fezes)");
  if (!c) return h + info(`O mapa de calor precisa de pelo menos 2 municípios com ${N_MIN_CALOR} ou mais pacientes conclusivos nas fezes.`);
  const cab = c.especies.map((e) => `<th class="num" title="${esc(e.especie)} · ${esc(e.categoria)}">${catPonto(e.categoria)}${nomeCientificoHtml(abrevEspecie(e.especie))}</th>`).join("");
  const maxGlob = Math.max(0.1, ...c.linhas.flatMap((l) => l.valores));
  const REG = ["", "Norte", "Nordeste", "Centro-Oeste", "Sudeste", "Sul"];
  let regAnt = null;
  const corpo = c.linhas.map((l) => (l.regiao !== regAnt && (regAnt = l.regiao) ? `<tr class="reg"><th colspan="${c.especies.length + 1}">${REG[l.regiao] || "Sem UF"}</th></tr>` : "") + `<tr${l.n < N_POUCOS ? ' class="poucos"' : ""}><th scope="row">${literal(l.nome)} <span class="n">${l.n}</span></th>` + l.valores.map((v, j) => {
    const a = c.maxCol[j] ? v / c.maxCol[j] : 0;
    return v ? celulaCalor(v, a, v / maxGlob) : `<td class="num zero">·</td>`;
  }).join("") + `</tr>`).join("");
  h += `<div class="pj-legenda">Prevalência (%) de cada espécie em cada município, agrupados por região. Na escala “por coluna”, a cor compara os municípios <b>dentro de cada espécie</b>; na “escala única”, a mesma cor vale o mesmo percentual em toda a tabela. Marca no cabeçalho: ${legendaCategorias()}.</div>`;
  h += `<div class="pj-calor-bloco">` + legendaCalor(maxGlob, "de cada espécie") + `<div class="pj-tabela-wrap pj-calor-wrap"><table class="pj-calor"><thead><tr><th>Município <span class="n">n</span></th>${cab}</tr></thead><tbody>${corpo}</tbody></table></div></div>`;
  const nPoucos = c.linhas.filter((l) => l.n < N_POUCOS).length;
  if (nPoucos) h += `<div class="pj-legenda"><span class="pj-amostra-poucos">Linhas esmaecidas</span>: ${nPoucos} município(s) com menos de ${N_POUCOS} pacientes. Com poucos pacientes, um único caso muda a prevalência em vários pontos (com 10 pacientes, cada caso vale 10%): compare essas linhas com cautela.</div>`;
  if (c.foraCalor) h += `<div class="pj-legenda">${c.foraCalor} município(s) com menos de ${N_MIN_CALOR} pacientes ficaram fora.</div>`;
  return h;
}

function abaPadroes(m, A = null) {
  const r = analisarPadroes(m);
  const comFunil = ver(A, "funil");
  let h = `<div class="pj-secao">` + secaoTitulo("Padrões entre municípios",
    "Leitura exploratória dos municípios de moradia, sempre com fezes e lâmina separadas. Não muda nenhuma prevalência do relatório. Os pacientes vêm da amostra do levantamento (por exemplo, creches ou escolas), que não representa necessariamente a população do município: use estes gráficos para levantar hipóteses, não para classificar municípios.");
  if (comFunil) {
    h += blocoFunil(r.fezes, "Fezes — municípios em relação à média do levantamento", "Potes", "fezes");
    h += `<div class="pj-espaco"></div>` + blocoFunil(r.lamina, "Lâmina — municípios em relação à média do levantamento", "Lâminas", "lâmina");
  }
  if (ver(A, "calor")) h += (comFunil ? `<div class="pj-espaco"></div>` : "") + blocoCalor(r.calor);
  if (comFunil) h += `<div class="pj-legenda" style="margin-top:14px">Como ler o funil: cada ponto é um município. A faixa verde-clara mostra até onde a proporção pode variar só por acaso em torno da média, dado o número de pacientes (limites binomiais exatos de 95%); as linhas finas, o limite de 99,8%. Municípios pequenos ficam na boca larga do funil porque têm estimativas menos precisas.</div>`;
  return h + `</div>`;
}

// ---------------------------------------------------------------- faixa etária
const fmtP3 = (p) => (p === null || p === undefined ? "—" : p < 0.001 ? "< 0.001" : p.toFixed(3));

function blocoIdade(d, titulo, nomeAmostra) {
  let h = subTitulo(titulo);
  if (!d.nTotal) return h + info(`Nenhum paciente com idade e resultado conclusivo em ${nomeAmostra}.`);
  const iguais = d.linhas.every((l) => l.k === l.k_pat);
  const series = iguais ? [{ rotulo: "Com parasito", cor: COR.COBRE }]
    : [{ rotulo: "Todos os parasitos", cor: COR.MATA }, { rotulo: "Só patogênicos", cor: COR.COBRE }];
  const grupos = d.linhas.map((l) => {
    const um = (v, inf, sup, k, rot) => (l.n ? { v, inf, sup, dica: `${l.faixa} · ${rot}\n${k} de ${l.n} pacientes (${v.toFixed(1)}%)\nIC 95%: ${inf.toFixed(1)}–${sup.toFixed(1)}%` } : null);
    const todos = um(l.prev, l.ic95_inf, l.ic95_sup, l.k, iguais ? "com parasito" : "todos os parasitos");
    const pat = um(l.prev_pat, l.pat_ic95_inf, l.pat_ic95_sup, l.k_pat, "só patogênicos");
    return { rotulo: `${l.faixa}`, valores: iguais ? [pat] : [todos, pat] };
  });
  h += grafico((w) => pontosIC(grupos, series, { largura: Math.min(w, 760), tituloX: "Prevalência (%) com IC 95%" }));
  const ic = (a, b) => (a === null ? "—" : `${a.toFixed(1)}–${b.toFixed(1)}`);
  h += tabela([{ k: "faixa", t: "Faixa etária" }, { k: "n", t: "Pacientes", tipo: "int" },
    ...(iguais ? [] : [{ k: "prev", t: "Todos %", tipo: "pct" }, { k: "ic", t: "IC 95%" }]),
    { k: "prev_pat", t: iguais ? "Com parasito %" : "Só patogênicos %", tipo: "pct" }, { k: "icp", t: "IC 95%" }],
  d.linhas.map((l) => ({ ...l, ic: ic(l.ic95_inf, l.ic95_sup), icp: ic(l.pat_ic95_inf, l.pat_ic95_sup) })), { ordenavel: false });
  const t1 = d.tendencia, t2 = d.tendenciaPat;
  if (d.linhas.filter((l) => l.n).length >= 3 && (t1.p_valor !== null || t2.p_valor !== null)) {
    const parte = (t, rot) => (t.p_valor === null ? "" : `${rot} p = ${fmtP3(t.p_valor)}${t.p_valor < 0.05 ? (t.estatistica_z > 0 ? " (aumenta com a idade)" : " (diminui com a idade)") : ""}`);
    const partes = iguais ? [parte(t2, "")] : [parte(t1, "todos os parasitos:"), parte(t2, "só patogênicos:")];
    h += `<div class="pj-legenda">Tendência com a idade (Cochran-Armitage): ${partes.filter(Boolean).join(" · ")}.` +
      ajuda("Testa se a positividade sobe ou desce de forma ordenada ao longo das faixas. p < 0,05 indica tendência. Faixas vazias não entram.") + `</div>`;
  }
  return h;
}

function abaIdade(m, idade, A = null) {
  const r = analisarIdade(m, idade.idades, idade.cortes);
  const comPrev = ver(A, "idade");
  let h = `<div class="pj-secao">` + secaoTitulo(comPrev ? "Prevalência por faixa etária" : "Espécies por faixa etária",
    "Mesmos denominadores do relatório (pacientes com resultado conclusivo em cada tipo de amostra), com fezes e lâmina separadas. Pacientes sem idade na planilha ficam fora desta aba. As faixas são definidas no passo 03, aba Faixa etária.");
  if (idade.idades.nSemIdade) h += `<div class="pj-legenda">${idade.idades.nSemIdade} paciente(s) sem idade ficaram fora.</div>`;
  if (comPrev) {
    h += blocoIdade(r.fezes, "Fezes", "fezes");
    h += `<div class="pj-espaco"></div>` + blocoIdade(r.lamina, "Lâmina", "lâmina");
  }
  // espécies x faixa (fezes)
  const esp = r.especies.filter((e) => e.valores.some((v) => v));
  if (!ver(A, "idade_especies")) { /* não marcada */ } else if (!(esp.length && r.fezes.linhas.length > 1)) {
    if (!comPrev) h += info("Não há espécies suficientes, ou faixas suficientes, para este quadro.");
  } else {
    h += (comPrev ? `<div class="pj-espaco"></div>` : "") + subTitulo("Espécies por faixa etária (fezes)");
    h += `<div class="pj-legenda">Prevalência (%) de cada espécie em cada faixa. Na escala “por linha”, a cor compara as faixas <b>dentro de cada espécie</b>; na “escala única”, a mesma cor vale o mesmo percentual em toda a tabela. Marca: ${legendaCategorias()}.</div>`;
    const maxGlobI = Math.max(0.1, ...esp.flatMap((e) => e.valores.map((v) => v ?? 0)));
    const cab = r.fezes.linhas.map((l) => `<th class="num">${esc(l.faixa)} <span class="n">${l.n}</span></th>`).join("");
    const corpo = esp.map((e) => {
      const mx = Math.max(...e.valores.map((v) => v ?? 0));
      return `<tr><th scope="row">${catPonto(e.categoria)}${nomeCientificoHtml(e.especie)}</th>` +
        e.valores.map((v) => {
          if (v === null) return `<td class="num zero">—</td>`;
          if (!v) return `<td class="num zero">·</td>`;
          const a = mx ? v / mx : 0;
          return celulaCalor(v, a, v / maxGlobI);
        }).join("") + `</tr>`;
    }).join("");
    h += `<div class="pj-calor-bloco">` + legendaCalor(maxGlobI, "de cada espécie (linha)").replace("Por coluna", "Por linha") +
      `<div class="pj-tabela-wrap pj-calor-wrap"><table class="pj-calor"><thead><tr><th>Espécie</th>${cab}</tr></thead><tbody>${corpo}</tbody></table></div></div>`;
  }
  return h + `</div>`;
}

function abaExportar(m, idade, vig = null, A = null) {
  const op = lerOpcoesPdf();
  const bairro = m.tem_territorio && ver(A, "bairro")
    ? `<p class="pj-texto">Na tabela por bairro do PDF, mostrar só bairros com pelo menos <input type="number" min="1" step="1" data-pdf-bairro value="${op.bairroMin}" aria-label="Mínimo de pacientes por bairro" style="width:4.5em"> paciente(s).</p>` : "";
  const mapa = m.tem_territorio && ver(A, "mapa") ? `<p class="pj-legenda" id="pdf-mapa-nota">Para o mapa entrar no PDF, gere-o antes na aba Território.</p>` : "";
  return `<div class="pj-secao">${secaoTitulo("Baixe o relatório")}` +
    `<p class="pj-texto">O Excel e o PDF trazem as mesmas análises escolhidas para a tela. O resumo inicial e a nota metodológica saem sempre. ` +
    `<a href="#" data-acao="ir-analises">Mudar as análises</a></p><div class="pj-cols c2 pj-exportar">` +
    `<div class="pj-metrica"><div class="pj-secao-sub">Excel</div><p class="pj-texto">As tabelas em abas separadas, prontas para outras análises.</p>` +
    `<button class="pj-btn" type="button" data-acao="baixar-excel">${icones.baixar("#F4F1EA", "#F4F1EA")} Baixar relatório em Excel</button></div>` +
    `<div class="pj-metrica"><div class="pj-secao-sub">PDF</div><p class="pj-texto">Relatório formatado, para imprimir ou enviar.</p>` + bairro + mapa +
    `<button class="pj-btn" type="button" data-acao="baixar-pdf" style="margin-top:12px">${icones.baixar("#F4F1EA", "#F4F1EA")} Baixar relatório em PDF</button>` +
    `<div class="pj-legenda" id="nota-mapa-pdf" style="margin-top:10px"></div></div></div></div>`;
}

// ---------------------------------------------------------------- passo 04 inteiro
export function renderRelatorio(m, idade = null, vig = null, extra = {}) {
  const nomes = m.metodos_ativos_nomes;
  let h = `<section class="pj-passo" id="passo-4"><div class="pj-step"><div class="badge">4</div><h2>Relatório da análise</h2></div>` +
    `<div class="pj-legenda pj-rel-sub">${m.total} pacientes ${m.criterios.length ? "incluídos" : ""}${extra.nColetas ? ` · ${extra.nColetas} coletas` : ""} · ` +
    `${m.fecal.length} com fezes entregues · ${m.apenas_lamina.length} só com lâmina · <span title="${esc(nomes.join(", "))}">${nomes.length} método(s): ${esc(nomes.join(", "))}</span></div>`;
  if (m.criterios.length) {
    const exc = m.excluidos_criterios;
    h += `<div class="pj-note"><strong>Critérios de inclusão:</strong> ${esc(m.criterios.join("; "))}. Entraram na análise <strong>${m.total}</strong> ` +
      `de ${m.total_antes_criterios} pacientes; <strong>${exc.length}</strong> foram excluídos de todas as contas.</div>`;
    if (exc.length) {
      h += expansivel(`Ver os ${exc.length} pacientes excluídos e o motivo`,
        tabela([{ k: "id_paciente", t: "Paciente", literal: true }, { k: "nome_paciente", t: "Nome", literal: true }, { k: "motivo", t: "Motivo da exclusão", quebra: true }], exc));
    }
  }
  // Abas por assunto (uma pergunta por aba), só com as análises escolhidas
  const A = extra.analises || null;
  const algum = (...ids) => ids.some((id) => ver(A, id));
  if (extra.modoNome) {
    h += `<div class="pj-legenda pj-rel-modo">Análises: <b>${esc(extra.modoNome)}</b> · <a href="#" data-acao="ir-analises">mudar</a></div>`;
  }
  const temGrupos = vig && (vig.grupos.length || vig.cobertura.length) && ver(A, "grupos");
  const temInt = vig && vig.intensidade && vig.intensidade.especies.length && ver(A, "intensidade");
  const temVig = temGrupos || temInt;
  const temMetodos = algum("metodos", "potes") || (vig && vig.metodos && ver(A, "metodos_alvo"));
  const abas = [
    ["geral", "Visão geral", icones.visao()],
    ...(temVig ? [["vigilancia", "Vigilância", icones.criterios()]] : []),
    ...(algum("especies", "poli", "metodo_especie", "metodo_especie_ic") ? [["especies", "Espécies", icones.parasito()]] : []),
    ...(temMetodos ? [["metodos", "Métodos", icones.microscopio()]] : []),
    ...(idade && algum("idade", "idade_especies") ? [["idade", "Faixa etária", icones.paciente()]] : []),
    ...(m.tem_territorio && algum("mapa", "bairro", "calor", "funil") ? [["territorio", "Território", icones.mapa()]] : []),
    ...(vig && vig.fatores && ver(A, "fatores") ? [["fatores", "Fatores", icones.criterios()]] : []),
    ["dados", ver(A, "base") ? "Exportar e base" : "Exportar", icones.baixar()],
  ];
  h += `<div class="pj-abas-barra" data-barra-rel><label class="pj-abas-select"><span>Seção do relatório</span>` +
    `<select data-sel-aba="rel" aria-label="Seção do relatório">${abas.map(([id, t]) => `<option value="rel-${id}">${esc(t)}</option>`).join("")}</select></label>` +
    `<div class="pj-abas-rolagem"><div class="pj-abas" role="tablist" data-grupo="rel">` + abas.map(([id, t, ic], i) =>
    `<button class="pj-aba" role="tab" aria-selected="${i === 0}" data-aba="rel-${id}">${ic}${esc(t)}</button>`).join("") + `</div></div></div>`;
  const conteudo = { geral: abaGeral(m, vig, A), especies: abaEspecies(m, vig, A), metodos: abaMetodos(m, vig, A), dados: abaDados(m, idade, vig, A) };
  if (temVig) conteudo.vigilancia = abaVigilancia(vig, A);
  if (vig && vig.fatores) conteudo.fatores = abaFatores(vig);
  if (m.tem_territorio) conteudo.territorio = abaTerritorio(m, A);
  if (idade) conteudo.idade = abaIdade(m, idade, A);
  h += abas.map(([id], i) => `<div data-painel="rel-${id}" data-grupo="rel"${i ? " hidden" : ""}>${conteudo[id]}</div>`).join("");
  h += `<button type="button" class="pj-topo" data-acao="topo" aria-label="Voltar ao topo do relatório" hidden>↑ Topo</button>`;
  return h + `</section>`;
}
