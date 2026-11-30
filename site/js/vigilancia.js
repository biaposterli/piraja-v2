// Leitura de vigilância do relatório — Pirajá (versão web)
//
// Tudo aqui é calculado A PARTIR do resultado do motor (engine.js), sem mudar
// nenhuma prevalência já calculada:
//   · grupos de parasitos (geo-helmintos, esquistossomose, protozoários
//     patogênicos, comensais, Enterobius) e as faixas de decisão da OMS e do
//     Ministério da Saúde;
//   · avisos de cobertura dos métodos (o que a planilha não consegue detectar);
//   · comparação de métodos pelo que cada um se propõe a detectar
//     (sensibilidade relativa ao padrão composto, kappa e McNemar por par);
//   · intensidade da infecção pelo Kato-Katz (ovos por grama entre parênteses);
//   · fatores associados (colunas extras da planilha): razão de prevalências
//     bruta e razão de chances ajustada por regressão logística;
//   · textos em linguagem simples para três públicos.

import { wilsonCi, parseResultCell, stdStatus, categoriaDe, normColeta, aplicarLimiteAmostras, RE_OPG } from "./engine.js";
import { normText, semAcento, erfc, chaveTexto, isNulo, pyStr } from "./util.js";
import { faixas, nomesDoPreset } from "./idade.js";

// ---------------------------------------------------------------- formatação (pt-BR)
export const n1 = (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toFixed(1).replace(".", ","));
export const n2 = (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toFixed(2).replace(".", ","));
export const pctBR = (v) => `${n1(v)}%`;
export const icBR = (a, b) => (a === null || a === undefined ? "—" : `${n1(a)}–${n1(b)}%`);
export const pBR = (p) => (p === null || p === undefined ? "—" : p < 0.001 ? "< 0,001" : Number(p).toFixed(3).replace(".", ","));
/** "p = 0,021" ou "p < 0,001". */
export const pTexto = (p) => (p !== null && p !== undefined && p < 0.001 ? "p < 0,001" : `p = ${pBR(p)}`);
const pct = (k, n) => (n ? (100 * k) / n : 0);

// ---------------------------------------------------------------- taxonomia simples
const chaveEsp = (e) => semAcento(String(e)).toLowerCase();
const RE_PROTO = /giardia|entamoeba|endolimax|iodamoeba|chilomastix|blastocystis|balantidium|cryptosporidium|cyclospora|cystoisospora|isospora|dientamoeba|trichomonas|sarcocystis|microspor|protozo/;
const RE_HELM = /ascaris|trichuris|ancilostom|necator|ancylostoma|strongyloides|enterobius|hymenolepis|taenia|schistosoma|fasciola|toxocara|diphyllobothrium|capillaria|trichostrongylus|dipylidium|helminto|teni/;
export const ehProtozoario = (e) => RE_PROTO.test(chaveEsp(e));
export const ehHelminto = (e) => !ehProtozoario(e) && RE_HELM.test(chaveEsp(e));
export const ehGeo = (e) => /ascaris|trichuris|ancilostom|necator|ancylostoma/.test(chaveEsp(e));
export const ehSchisto = (e) => /schistosoma/.test(chaveEsp(e));
export const ehStrongy = (e) => /strongyloides/.test(chaveEsp(e));
export const ehEnterobius = (e) => /enterobius/.test(chaveEsp(e));
const componenteGeo = (e) => {
  const k = chaveEsp(e);
  if (k.includes("ascaris")) return "Ascaris lumbricoides";
  if (k.includes("trichuris")) return "Trichuris trichiura";
  return "Ancilostomídeos";
};

/** Nome popular (para o texto em linguagem simples). */
export function nomePopular(e) {
  const k = chaveEsp(e);
  if (k.includes("ascaris")) return "lombriga (Ascaris)";
  if (k.includes("trichuris")) return "tricocéfalo (Trichuris)";
  if (/ancilostom|necator|ancylostoma/.test(k)) return "amarelão (ancilostomídeos)";
  if (k.includes("giardia")) return "giárdia";
  if (k.includes("histolytica")) return "ameba que pode causar disenteria (Entamoeba histolytica/dispar)";
  if (k.includes("enterobius")) return "oxiúro (Enterobius)";
  if (k.includes("strongyloides")) return "estrongiloides (Strongyloides)";
  if (k.includes("hymenolepis")) return "Hymenolepis nana, uma tênia pequena";
  if (k.includes("taenia")) return "tênia (solitária)";
  if (k.includes("schistosoma")) return "esquistossomo (barriga-d'água)";
  if (k.includes("blastocystis")) return "Blastocystis";
  if (k.includes("balantidium")) return "Balantidium";
  return e;
}

// ---------------------------------------------------------------- faixas de decisão
export const REF_GEO = {
  id: "geo",
  fonte: "OMS — quimioprofilaxia das geo-helmintíases (2017)",
  publico: "definidas para crianças em idade escolar e outros grupos de risco numa comunidade",
  faixas: [
    { ate: 20, rotulo: "abaixo de 20%", acao: "sem indicação de tratamento coletivo; tratar os casos diagnosticados", nivel: 0 },
    { ate: 50, rotulo: "20% a 49%", acao: "tratamento coletivo uma vez por ano", nivel: 1 },
    { ate: Infinity, rotulo: "50% ou mais", acao: "tratamento coletivo duas vezes por ano", nivel: 2 },
  ],
};
export const REF_ESQ = {
  id: "esq",
  fonte: "Ministério da Saúde — Vigilância da esquistossomose mansoni: diretrizes técnicas (4ª ed., 2014)",
  publico: "definidas para a localidade, em inquérito coproscópico",
  faixas: [
    { ate: 15, rotulo: "abaixo de 15%", acao: "tratar os positivos", nivel: 0 },
    { ate: 25, rotulo: "15% a 24%", acao: "tratar os positivos e os conviventes", nivel: 1 },
    { ate: Infinity, rotulo: "25% ou mais", acao: "tratamento coletivo da localidade", nivel: 2 },
  ],
};
const faixaIdx = (ref, v) => ref.faixas.findIndex((f) => v < f.ate);

/** Faixa da prevalência e se o IC 95% inteiro cai nela. */
export function faixaDe(ref, prev, inf, sup) {
  const i = faixaIdx(ref, prev);
  const a = inf === null || inf === undefined ? i : faixaIdx(ref, inf);
  const b = sup === null || sup === undefined ? i : faixaIdx(ref, sup);
  return { ...ref.faixas[i], indice: i, firme: a === b, faixaInf: ref.faixas[a], faixaSup: ref.faixas[b] };
}

// Intensidade pelo Kato-Katz (ovos por grama de fezes) — OMS
export const LIMIARES_OPG = [
  { teste: (e) => chaveEsp(e).includes("ascaris"), nome: "Ascaris lumbricoides", moderada: 5000, intensa: 50000 },
  { teste: (e) => chaveEsp(e).includes("trichuris"), nome: "Trichuris trichiura", moderada: 1000, intensa: 10000 },
  { teste: (e) => /ancilostom|necator|ancylostoma/.test(chaveEsp(e)), nome: "Ancilostomídeos", moderada: 2000, intensa: 4000 },
  { teste: (e) => chaveEsp(e).includes("schistosoma mansoni"), nome: "Schistosoma mansoni", moderada: 100, intensa: 400 },
];

// ---------------------------------------------------------------- utilidades
const conc = (s) => s === "positivo" || s === "negativo";
const nomeMetodo = (m, col) => (m.metodos_ativos.find((x) => x[0] === col) || [])[1];

function grupoResumo(base, teste, campo = "especies_fecais") {
  const n = base.length;
  const k = base.filter((r) => (r[campo] || []).some(teste)).length;
  const [inf, sup] = wilsonCi(k, n);
  return { n, k, prev: pct(k, n), ic95_inf: n ? inf : null, ic95_sup: n ? sup : null };
}

// ---------------------------------------------------------------- grupos e faixas
function analisarGrupos(m) {
  const fc = m.fecal_conclusivo || [];
  const lc = m.lamina_conclusivo || [];
  const cols = new Set(m.metodos_ativos.map((x) => x[0]));
  const cfg = m.config;
  const temFezes = m.metodos_ativos.some((x) => x[3] === "fecal");
  const temLamina = m.metodos_ativos.some((x) => x[3] === "lamina");
  const especiesFec = (m.especies_resumo || []).map((r) => r.especie);
  const out = [];

  if (temFezes && fc.length) {
    // geo-helmintos
    const geo = grupoResumo(fc, ehGeo);
    const comp = ["Ascaris lumbricoides", "Trichuris trichiura", "Ancilostomídeos"].map((nome) => ({
      nome, ...grupoResumo(fc, (e) => ehGeo(e) && componenteGeo(e) === nome) }));
    out.push({ id: "geo", titulo: "Geo-helmintos", subtitulo: "Ascaris, Trichuris e ancilostomídeos",
      ...geo, componentes: comp, ref: REF_GEO, faixa: faixaDe(REF_GEO, geo.prev, geo.ic95_inf, geo.ic95_sup),
      leitura: "Transmitidos pelo solo contaminado por fezes humanas. A OMS usa a prevalência somada dos três para decidir o tratamento coletivo." });

    // esquistossomose: só quando há Kato-Katz ou o parasito foi encontrado
    if (cols.has("metodo_kato_katz") || especiesFec.some(ehSchisto)) {
      const esq = grupoResumo(fc, ehSchisto);
      out.push({ id: "esq", titulo: "Esquistossomose", subtitulo: "Schistosoma mansoni", ...esq, ref: REF_ESQ,
        faixa: faixaDe(REF_ESQ, esq.prev, esq.ic95_inf, esq.ic95_sup),
        leitura: "Transmitida pelo contato com água doce onde vivem caramujos infectados. As faixas do Ministério valem para localidades de área endêmica." });
    }

    // protozoários patogênicos
    const protoPat = (e) => ehProtozoario(e) && categoriaDe(e, cfg) === "Patogênico";
    if (especiesFec.some(protoPat)) {
      out.push({ id: "proto", titulo: "Protozoários patogênicos", subtitulo: especiesFec.filter(protoPat).join(", "),
        ...grupoResumo(fc, protoPat), ref: null,
        leitura: "Transmitidos pela via fecal-oral: água, alimentos ou mãos contaminados. Não há faixa de tratamento coletivo; o indicador aponta falhas de água, saneamento e higiene." });
    }

    // comensais como indicador de exposição fecal-oral
    const comensal = (e) => categoriaDe(e, cfg) === "Comensal";
    if (especiesFec.some(comensal)) {
      out.push({ id: "comensal", titulo: "Comensais (indicador)", subtitulo: especiesFec.filter(comensal).join(", "),
        ...grupoResumo(fc, comensal), ref: null,
        leitura: "Não causam doença, mas chegam ao intestino pelo mesmo caminho dos patogênicos. Muitos comensais indicam que a população ingere água ou alimento contaminado por fezes." });
    }
  }
  if (temLamina && lc.length) {
    out.push({ id: "enterobius", titulo: "Enterobiose", subtitulo: "Enterobius vermicularis (lâmina)",
      ...grupoResumo(lc, ehEnterobius, "especies_lamina"), ref: null,
      leitura: "Transmitida de pessoa para pessoa (mãos, unhas, roupas de cama). Comum onde pessoas convivem de perto, como creches, escolas e famílias numerosas." });
  }
  return out;
}

/** Avisos do que a planilha NÃO consegue detectar bem com os métodos presentes. */
function analisarCobertura(m) {
  const cols = new Set(m.metodos_ativos.map((x) => x[0]));
  const avisos = [];
  const temFezes = m.metodos_ativos.some((x) => x[3] === "fecal");
  if (temFezes && !cols.has("metodo_baermann_picanco") && !m.metodos_ativos.some((x) => /baermann|rugai|harada|agar/i.test(x[1]))) {
    avisos.push({ alvo: "Strongyloides stercoralis", texto: "Não há Baermann-Picanço (ou Rugai) na planilha. Esses métodos procuram larvas vivas; sem eles, Strongyloides stercoralis tende a ficar subestimado." });
  }
  if (!m.metodos_ativos.some((x) => x[3] === "lamina")) {
    avisos.push({ alvo: "Enterobius vermicularis", texto: "Não há método de lâmina (Graham). Os ovos de Enterobius vermicularis ficam na região perianal e raramente aparecem nas fezes; a prevalência fecal subestima a enterobiose." });
  }
  if (temFezes && !cols.has("metodo_kato_katz")) {
    avisos.push({ alvo: "intensidade", texto: "Não há Kato-Katz na planilha, por isso a intensidade das infecções por helmintos (ovos por grama) não pode ser avaliada." });
  }
  const fecais = m.metodos_ativos.filter((x) => x[3] === "fecal");
  if (fecais.length && fecais.every((x) => ["metodo_kato_katz", "metodo_baermann_picanco"].includes(x[0]))) {
    avisos.push({ alvo: "protozoários", texto: "Os métodos fecais desta planilha não foram feitos para cistos de protozoários. Giardia e amebas ficam subestimadas." });
  }
  return avisos;
}

// ---------------------------------------------------------------- métodos por alvo
// O que cada método se propõe a detectar (métodos desconhecidos: amplo espectro)
const ALVOS_METODO = {
  metodo_willis: ["protozoario", "helminto"],
  metodo_kato_katz: ["helminto"],
  metodo_baermann_picanco: ["strongyloides"],
  metodo_faust: ["protozoario", "helminto"],
};
const AMPLO = ["protozoario", "helminto", "strongyloides"];
export const ROTULO_ALVO = { protozoario: "Protozoários", helminto: "Helmintos", strongyloides: "Strongyloides (larvas)" };
// "helminto" = ovos de helmintos (Strongyloides, que sai como larva, fica à parte)
const TESTE_ALVO = { protozoario: ehProtozoario, helminto: (e) => ehHelminto(e) && !ehStrongy(e), strongyloides: ehStrongy, todos: () => true };
export const DESCRICAO_ALVO = {
  metodo_willis: "flutuação: cistos de protozoários e ovos leves de helmintos",
  metodo_kato_katz: "quantitativo: ovos de helmintos",
  metodo_baermann_picanco: "termo-hidrotropismo: larvas de Strongyloides",
  metodo_hpj: "sedimentação: amplo espectro",
  metodo_faust: "centrífugo-flutuação: cistos de protozoários e ovos leves",
  metodo_mifc: "sedimentação por centrifugação: amplo espectro",
  metodo_ritchie: "sedimentação por centrifugação: amplo espectro",
};
const alvosDe = (col) => ALVOS_METODO[col] || AMPLO;

function kappaCohen(a, b, c, d) {
  const n = a + b + c + d;
  if (!n) return null;
  const po = (a + d) / n;
  const pe = ((a + b) * (a + c) + (c + d) * (b + d)) / (n * n);
  if (pe >= 1) return po === 1 ? 1 : null;
  return (po - pe) / (1 - pe);
}
export function leituraKappa(k) {
  if (k === null || k === undefined) return "—";
  if (k < 0) return "pior que o acaso";
  if (k <= 0.2) return "leve";
  if (k <= 0.4) return "razoável";
  if (k <= 0.6) return "moderada";
  if (k <= 0.8) return "substancial";
  return "quase perfeita";
}
function mcnemar(b, c) {
  const nd = b + c;
  if (!nd) return 1;
  if (nd < 25) {
    // binomial exato bicaudal
    const k = Math.min(b, c);
    let s = 0, termo = 0.5 ** nd; // C(nd,0)·0,5^nd
    for (let i = 0; i <= k; i++) { s += termo; termo = (termo * (nd - i)) / (i + 1); }
    return Math.min(1, 2 * s);
  }
  const x2 = ((Math.abs(b - c) - 1) ** 2) / nd;
  return erfc(Math.sqrt(x2 / 2));
}

function analisarMetodos(m) {
  const fecais = m.metodos_ativos.filter((x) => x[3] === "fecal");
  const pp = (m.analisavel || []).filter((r) => r.metodos);
  if (fecais.length < 2 || !pp.length) return null;
  const achou = (r, nm, g) => (r.metodos[nm]?.especies || []).some(TESTE_ALVO[g]);
  const temStrongy = pp.some((r) => fecais.some(([, nm]) => achou(r, nm, "strongyloides")));
  const grupos = ["protozoario", "helminto", ...(temStrongy || fecais.some((x) => x[0] === "metodo_baermann_picanco") ? ["strongyloides"] : [])];
  // padrão composto: positivo para o grupo em QUALQUER método fecal
  const composto = (r, g) => fecais.some(([, nm]) => achou(r, nm, g));
  const linhas = fecais.map(([col, nm]) => {
    const base = pp.filter((r) => conc(r.metodos[nm].status));
    const celulas = {};
    for (const g of grupos) {
      const ref = base.filter((r) => composto(r, g));
      const k = ref.filter((r) => achou(r, nm, g)).length;
      const det = base.filter((r) => achou(r, nm, g)).length;
      const [inf, sup] = wilsonCi(k, ref.length);
      const noAlvo = alvosDe(col).includes(g);
      celulas[g] = { alvo: noAlvo, principal: noAlvo && alvosDe(col).length === 1, n: ref.length, k, sens: ref.length ? pct(k, ref.length) : null,
        ic95_inf: ref.length ? inf : null, ic95_sup: ref.length ? sup : null, deteccao: pct(det, base.length), nBase: base.length };
    }
    return { coluna: col, metodo: nm, descricao: DESCRICAO_ALVO[col] || "", alvos: alvosDe(col), nBase: base.length, celulas };
  });
  // concordância entre pares, por grupo (só pares em que os dois métodos têm o grupo como alvo)
  const pares = {};
  for (const g of ["todos", ...grupos]) {
    const lista = [];
    for (let i = 0; i < fecais.length; i++) {
      for (let j = i + 1; j < fecais.length; j++) {
        const [ca, na] = fecais[i], [cb, nb] = fecais[j];
        if (g !== "todos" && !(linhas[i].celulas[g].alvo && linhas[j].celulas[g].alvo)) continue;
        // Strongyloides: só os pares que envolvem um método feito para larvas
        if (g === "strongyloides" && !(alvosDe(ca).length === 1 || alvosDe(cb).length === 1)) continue;
        // "qualquer parasito" só entre métodos que procuram protozoários E helmintos
        if (g === "todos" && (alvosDe(ca).length < 2 || alvosDe(cb).length < 2)) continue;
        const base = pp.filter((r) => conc(r.metodos[na].status) && conc(r.metodos[nb].status));
        let a = 0, b = 0, c = 0, d = 0;
        for (const r of base) {
          const x = g === "todos" ? r.metodos[na].status === "positivo" : achou(r, na, g);
          const y = g === "todos" ? r.metodos[nb].status === "positivo" : achou(r, nb, g);
          if (x && y) a++; else if (x) b++; else if (y) c++; else d++;
        }
        const n = base.length;
        if (!n) continue;
        const kap = kappaCohen(a, b, c, d);
        lista.push({ par: `${na} × ${nb}`, a: na, b: nb, n, pp: a, pn: b, np: c, nn: d,
          concordancia: pct(a + d, n), kappa: kap, leitura: leituraKappa(kap), p_mcnemar: mcnemar(b, c),
          maisSensivel: b > c ? na : c > b ? nb : null });
      }
    }
    pares[g] = lista;
  }
  return { grupos, linhas, pares };
}

// ---------------------------------------------------------------- intensidade (Kato-Katz)
function lerOpgCelula(raw, cfg) {
  // "A. lumbricoides (1.200 OPG) + T. trichiura (48)" -> Map(espécie -> OPG)
  const out = new Map();
  if (isNulo(raw)) return out;
  const txt = pyStr(raw);
  const re = /([^+,()]+?)\s*\(\s*(\d[\d.\s]*)\s*(?:opg|o\.p\.g\.?|ovos\s*\/\s*g|ovos por grama)?\s*\)/giu;
  for (const mt of txt.matchAll(re)) {
    const [, nome] = parseResultCell(mt[1].trim(), cfg);
    const v = Number(mt[2].replace(/[.\s]/g, ""));
    if (nome && nome.length === 1 && Number.isFinite(v)) out.set(nome[0], v);
  }
  return out;
}

function analisarIntensidade(m, df) {
  const kk = m.metodos_ativos.find((x) => x[0] === "metodo_kato_katz" || /kato/i.test(x[1]));
  if (!kk || !df) return null;
  const [col, nm, statusKey] = kk;
  const cfg = m.config;
  // mesmas coletas que o motor usou: respeita o limite de amostras por paciente (P1..Pn)
  const linhas = cfg && cfg.n_amostras ? aplicarLimiteAmostras(df, cfg.n_amostras).rows : df.rows;
  const porId = new Map(); // id -> Map(coleta -> { especies:Set, opg: Map })
  let celulasComOpg = 0;
  for (const row of linhas) {
    const id = normText(row.id_paciente);
    if (id === null) continue;
    if (stdStatus(row[statusKey]) !== "Entregue") continue;
    const [label, especies, positivo] = parseResultCell(row[col], cfg);
    if (label === null || label === "Não realizado" || label === "Amostra insuficiente") continue;
    const opg = positivo ? lerOpgCelula(row[col], cfg) : new Map();
    if (opg.size) celulasComOpg++;
    if (!porId.has(id)) porId.set(id, new Map());
    // linha repetida da mesma coleta conta uma vez só (como no motor): junta espécies e fica com o maior OPG
    const chave = normColeta(row.coleta) || `__linha_${row._idx}`;
    const atual = porId.get(id).get(chave);
    if (!atual) porId.get(id).set(chave, { especies: new Set(positivo ? especies : []), opg });
    else {
      if (positivo) for (const e of especies) atual.especies.add(e);
      for (const [e, x] of opg) atual.opg.set(e, Math.max(x, atual.opg.get(e) ?? 0));
    }
  }
  for (const [id, mapa] of porId) porId.set(id, [...mapa.values()]);
  const base = (m.analisavel || []).filter((r) => r.metodos?.[nm] && conc(r.metodos[nm].status));
  const nBase = base.length;
  const resultado = [];
  for (const lim of LIMIARES_OPG) {
    let pos = 0, semContagem = 0, leve = 0, moderada = 0, intensa = 0;
    const medias = [];
    for (const r of base) {
      const coletas = porId.get(r.id_paciente) || [];
      const temEsp = coletas.some((c) => [...c.especies].some(lim.teste));
      if (!temEsp) continue;
      pos++;
      // média aritmética do OPG nas coletas conclusivas (coleta negativa = 0)
      let soma = 0, valido = true;
      for (const c of coletas) {
        const esp = [...c.especies].find(lim.teste);
        if (!esp) continue;
        const v = c.opg.get(esp);
        if (v === undefined) { valido = false; break; }
        soma += v;
      }
      if (!valido) { semContagem++; continue; }
      const media = soma / coletas.length;
      medias.push(media);
      if (media >= lim.intensa) intensa++;
      else if (media >= lim.moderada) moderada++;
      else leve++;
    }
    if (!pos) continue;
    const nCont = leve + moderada + intensa;
    const [mi, ms] = wilsonCi(moderada + intensa, nBase);
    const [ii, is] = wilsonCi(intensa, nBase);
    medias.sort((a, b) => a - b);
    resultado.push({
      especie: lim.nome, limites: lim, positivos: pos, comContagem: nCont, semContagem, leve, moderada, intensa,
      mediana: medias.length ? medias[Math.floor((medias.length - 1) / 2)] : null,
      prev_mod_int: pct(moderada + intensa, nBase), mod_int_ic95: [mi, ms],
      prev_intensa: pct(intensa, nBase), intensa_ic95: [ii, is],
    });
  }
  // qualquer geo-helminto em intensidade moderada ou intensa (meta da OMS: < 2%)
  const geo = resultado.filter((r) => r.especie !== "Schistosoma mansoni");
  let geoModInt = null;
  if (geo.length && celulasComOpg) {
    const ids = new Set();
    for (const r of base) {
      const coletas = porId.get(r.id_paciente) || [];
      for (const lim of LIMIARES_OPG.slice(0, 3)) {
        if (!coletas.some((c) => [...c.especies].some(lim.teste))) continue;
        let soma = 0, ok = true;
        for (const c of coletas) {
          const esp = [...c.especies].find(lim.teste);
          if (!esp) continue;
          const v = c.opg.get(esp);
          if (v === undefined) { ok = false; break; }
          soma += v;
        }
        if (ok && soma / coletas.length >= lim.moderada) ids.add(r.id_paciente);
      }
    }
    const [a, b] = wilsonCi(ids.size, nBase);
    geoModInt = { k: ids.size, n: nBase, prev: pct(ids.size, nBase), ic95_inf: a, ic95_sup: b };
  }
  return { metodo: nm, nBase, celulasComOpg, especies: resultado, geoModInt };
}

// ---------------------------------------------------------------- fatores associados
const COLS_FIXAS = new Set(["id_paciente", "coleta", "nome_paciente", "nome_responsavel", "bairro", "municipio", "uf",
  "status_amostra", "status_lamina", "observacoes", "observacao", "obs", "idade", "idade_anos", "idade_meses",
  "data_nascimento", "data_coleta", "_idx"]);
export const DESFECHOS = [
  { id: "pat_fezes", rotulo: "Parasito patogênico nas fezes", base: "fecal_conclusivo", campo: "positivo_fecal_patogenico" },
  { id: "qualquer_fezes", rotulo: "Qualquer parasito nas fezes", base: "fecal_conclusivo", campo: "positivo_fecal" },
  { id: "lamina", rotulo: "Parasito na lâmina (Graham)", base: "lamina_conclusivo", campo: "positivo_lamina" },
];
const N_MIN_VARIAVEL = 20;
const MAX_NIVEIS = 8;

// rótulos mais legíveis para nomes de coluna comuns (sem acento na planilha)
const ROTULOS_COLUNA = { agua_consumo: "Água de consumo", agua: "Água", esgoto: "Esgoto", sexo: "Sexo", renda: "Renda familiar",
  escolaridade_mae: "Escolaridade da mãe", saneamento: "Saneamento", creche: "Creche", escola: "Escola", animais: "Animais em casa" };
const ACENTOS = [[/\bagua\b/g, "água"], [/\bmae\b/g, "mãe"], [/\bfamilia\b/g, "família"], [/\bhigiene\b/g, "higiene"], [/\bconsumo\b/g, "consumo"]];
const rotuloColuna = (c) => {
  const k = String(c).trim().toLowerCase();
  if (ROTULOS_COLUNA[k]) return ROTULOS_COLUNA[k];
  let t = k.replace(/_/g, " ");
  for (const [re, x] of ACENTOS) t = t.replace(re, x);
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Variáveis candidatas: colunas extras com 2 a 8 categorias por paciente. */
function variaveisCandidatas(m, df, idade, ignorar = []) {
  if (!df) return [];
  const metodosCols = new Set([...m.metodos_ativos.map((x) => x[0]), ...ignorar.filter(Boolean)]);
  const cols = df.columns.filter((c) => !COLS_FIXAS.has(c) && !metodosCols.has(c) && !c.startsWith("metodo_") && !c.startsWith("_"));
  const vars = [];
  for (const c of cols) {
    const valores = new Map(); // id -> rótulo
    const rotulos = new Map(); // chave -> rótulo original (o 1º visto)
    for (const row of df.rows) {
      const id = normText(row.id_paciente);
      if (id === null || valores.has(id)) continue;
      const v = normText(row[c]);
      if (v === null) continue;
      const k = chaveTexto(v);
      if (!rotulos.has(k)) rotulos.set(k, v);
      valores.set(id, rotulos.get(k));
    }
    const niveis = new Set(valores.values());
    if (niveis.size < 2 || niveis.size > MAX_NIVEIS || valores.size < N_MIN_VARIAVEL) continue;
    // muitos valores únicos para poucos pacientes = provavelmente identificador
    if (niveis.size > valores.size / 3) continue;
    vars.push({ coluna: c, rotulo: rotuloColuna(c), valores });
  }
  if (idade && idade.idades && idade.cortes) {
    const fx = faixas(idade.cortes, nomesDoPreset(idade.cortes));
    const valores = new Map();
    for (const [id, anos] of idade.idades.porId) {
      const i = fx.findIndex((f) => anos >= f.ini && anos < f.fim);
      if (i >= 0) valores.set(id, fx[i].rotulo);
    }
    const ordem = fx.map((f) => f.rotulo);
    if (new Set(valores.values()).size >= 2) vars.unshift({ coluna: "__faixa_etaria", rotulo: "Faixa etária", valores, ordem });
  }
  return vars;
}

// distribuição qui-quadrado: P(X > x) com gl graus de liberdade (gama incompleta regularizada)
function lnGamma(z) {
  const g = [676.5203681218851, -1259.1392167224028, 771.3234287776531, -176.6150291621406,
    12.507343278686905, -0.13857109526572012, 9.984369578019572e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1;
  let x = 0.9999999999998099;
  for (let i = 0; i < g.length; i++) x += g[i] / (z + i + 1);
  const t = z + g.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
function gamaQ(a, x) {
  if (x <= 0) return 1;
  if (x < a + 1) {
    let soma = 1 / a, termo = soma;
    for (let n = 1; n < 500; n++) { termo *= x / (a + n); soma += termo; if (Math.abs(termo) < Math.abs(soma) * 1e-14) break; }
    return 1 - soma * Math.exp(-x + a * Math.log(x) - lnGamma(a));
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * h;
}
export const qui2P = (x, gl) => gamaQ(gl / 2, x / 2);

/** Regressão logística (IRLS). X: linhas com 1ª coluna = 1. -> { beta, ep, convergiu } */
function logistica(X, y) {
  const p = X[0].length, n = X.length;
  let beta = new Array(p).fill(0);
  let convergiu = false, cov = null;
  for (let it = 0; it < 40; it++) {
    const H = Array.from({ length: p }, () => new Array(p).fill(0));
    const g = new Array(p).fill(0);
    for (let i = 0; i < n; i++) {
      let eta = 0;
      for (let j = 0; j < p; j++) eta += X[i][j] * beta[j];
      const mu = 1 / (1 + Math.exp(-eta));
      const w = Math.max(mu * (1 - mu), 1e-10);
      for (let j = 0; j < p; j++) {
        g[j] += X[i][j] * (y[i] - mu);
        for (let k = j; k < p; k++) H[j][k] += X[i][j] * X[i][k] * w;
      }
    }
    for (let j = 0; j < p; j++) for (let k = 0; k < j; k++) H[j][k] = H[k][j];
    cov = inversa(H);
    if (!cov) return { convergiu: false };
    const passo = cov.map((l) => l.reduce((s, v, k) => s + v * g[k], 0));
    beta = beta.map((b, j) => b + passo[j]);
    if (beta.some((b) => !Number.isFinite(b) || Math.abs(b) > 15)) return { convergiu: false, separacao: true };
    if (Math.max(...passo.map(Math.abs)) < 1e-8) { convergiu = true; break; }
  }
  return { beta, ep: cov.map((l, j) => Math.sqrt(Math.max(l[j], 0))), convergiu };
}
function inversa(A) {
  const n = A.length;
  const M = A.map((l, i) => [...l, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c];
    for (let k = 0; k < 2 * n; k++) M[c][k] /= d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c];
      if (f) for (let k = 0; k < 2 * n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((l) => l.slice(n));
}

const Z = 1.959963984540054;

function analisarDesfecho(m, vars, d) {
  const base = m[d.base] || [];
  if (base.length < N_MIN_VARIAVEL) return null;
  const y = new Map(base.map((r) => [r.id_paciente, r[d.campo] ? 1 : 0]));
  const kTot = [...y.values()].reduce((a, b) => a + b, 0);
  if (!kTot || kTot === base.length) return { desfecho: d, n: base.length, k: kTot, variaveis: [], semVariacao: true };
  const resultado = [];
  for (const v of vars) {
    const porNivel = new Map();
    for (const [id, yy] of y) {
      const nv = v.valores.get(id);
      if (nv === undefined) continue;
      if (!porNivel.has(nv)) porNivel.set(nv, { n: 0, k: 0 });
      const o = porNivel.get(nv); o.n++; o.k += yy;
    }
    if (porNivel.size < 2) continue;
    let niveis = [...porNivel.entries()].map(([nivel, o]) => ({ nivel, ...o, prev: pct(o.k, o.n) }));
    if (v.ordem) niveis.sort((a, b) => v.ordem.indexOf(a.nivel) - v.ordem.indexOf(b.nivel));
    else niveis.sort((a, b) => b.n - a.n || String(a.nivel).localeCompare(String(b.nivel), "pt"));
    const ref = niveis[0];
    const nV = niveis.reduce((s, x) => s + x.n, 0), kV = niveis.reduce((s, x) => s + x.k, 0);
    // qui-quadrado de independência
    let x2 = 0, esperadosBaixos = 0;
    for (const x of niveis) {
      const e1 = (x.n * kV) / nV, e0 = (x.n * (nV - kV)) / nV;
      if (e1 < 5) esperadosBaixos++;
      if (e0 < 5) esperadosBaixos++;
      if (e1 > 0) x2 += ((x.k - e1) ** 2) / e1;
      if (e0 > 0) x2 += ((x.n - x.k - e0) ** 2) / e0;
    }
    const gl = niveis.length - 1;
    for (const x of niveis) {
      const [ii, is] = wilsonCi(x.k, x.n);
      x.ic95_inf = ii; x.ic95_sup = is;
      x.referencia = x === ref;
      if (x === ref) continue;
      // razão de prevalências (log, Katz)
      if (x.k > 0 && ref.k > 0) {
        const rp = (x.k / x.n) / (ref.k / ref.n);
        const ep = Math.sqrt(1 / x.k - 1 / x.n + 1 / ref.k - 1 / ref.n);
        x.rp = rp; x.rp_inf = rp * Math.exp(-Z * ep); x.rp_sup = rp * Math.exp(Z * ep);
      }
      // razão de chances (Woolf; correção de 0,5 se houver casela zero)
      let a = x.k, b = x.n - x.k, c = ref.k, dd = ref.n - ref.k;
      if (!a || !b || !c || !dd) { a += 0.5; b += 0.5; c += 0.5; dd += 0.5; x.corrigida = true; }
      const or = (a * dd) / (b * c), epo = Math.sqrt(1 / a + 1 / b + 1 / c + 1 / dd);
      x.or = or; x.or_inf = or * Math.exp(-Z * epo); x.or_sup = or * Math.exp(Z * epo);
    }
    resultado.push({ coluna: v.coluna, rotulo: v.rotulo, n: nV, niveis, referencia: ref.nivel,
      qui2: x2, gl, p: qui2P(x2, gl), cautela: esperadosBaixos > 0.2 * niveis.length * 2 });
  }

  // modelo ajustado: todas as variáveis juntas, casos completos
  let ajustado = null;
  if (resultado.length >= 2) {
    const usar = resultado;
    const ids = [...y.keys()].filter((id) => usar.every((r) => vars.find((v) => v.coluna === r.coluna).valores.has(id)));
    const termos = [];
    for (const r of usar) for (const nv of r.niveis) if (!nv.referencia) termos.push({ variavel: r, nivel: nv.nivel });
    if (ids.length >= Math.max(30, 10 * termos.length)) {
      const X = ids.map((id) => [1, ...termos.map((t) => (vars.find((v) => v.coluna === t.variavel.coluna).valores.get(id) === t.nivel ? 1 : 0))]);
      const yy = ids.map((id) => y.get(id));
      const fit = logistica(X, yy);
      if (fit.convergiu) {
        termos.forEach((t, j) => {
          const b = fit.beta[j + 1], ep = fit.ep[j + 1];
          const nv = t.variavel.niveis.find((x) => x.nivel === t.nivel);
          nv.or_aj = Math.exp(b); nv.or_aj_inf = Math.exp(b - Z * ep); nv.or_aj_sup = Math.exp(b + Z * ep);
          nv.p_aj = erfc(Math.abs(b / ep) / Math.SQRT2);
        });
        ajustado = { n: ids.length, k: yy.reduce((a, b) => a + b, 0), variaveis: usar.map((r) => r.rotulo) };
      } else ajustado = { falhou: true, separacao: Boolean(fit.separacao), n: ids.length };
    } else ajustado = { falhou: true, poucos: true, n: ids.length, termos: termos.length };
  }
  return { desfecho: d, n: base.length, k: kTot, prev: pct(kTot, base.length), variaveis: resultado, ajustado };
}

function analisarFatores(m, df, idade, ignorar) {
  const vars = variaveisCandidatas(m, df, idade, ignorar);
  if (!vars.length) return null;
  const temLamina = m.metodos_ativos.some((x) => x[3] === "lamina");
  const temFezes = m.metodos_ativos.some((x) => x[3] === "fecal");
  const desfechos = DESFECHOS.filter((d) => (d.base === "lamina_conclusivo" ? temLamina : temFezes))
    .map((d) => analisarDesfecho(m, vars, d)).filter((r) => r && r.variaveis && r.variaveis.length);
  if (!desfechos.length) return null;
  return { variaveis: vars.map((v) => v.rotulo), desfechos };
}

// ---------------------------------------------------------------- textos em linguagem simples
const emCada10 = (p) => {
  const x = Math.round(p / 10);
  if (p > 0 && x === 0) return "menos de 1";
  return String(x);
};
const lista = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} e ${xs[xs.length - 1]}`);

function textoComunidade(m, v, idade) {
  const fc = m.fecal_conclusivo.length, lc = m.lamina_conclusivo.length;
  // "crianças" só quando a planilha tem idade e todos têm menos de 13 anos
  const criancas = Boolean(idade && idade.idades && idade.idades.max !== null && idade.idades.max < 13);
  const quem = criancas ? "crianças" : "pessoas";
  const par = [];
  if (fc) {
    par.push(`Examinamos as fezes de ${fc} ${quem}. Em cada 10, cerca de ${emCada10(m.prev_fecal)} tinham algum parasito` +
      (m.prev_fecal_patogenico < m.prev_fecal ? `, e cerca de ${emCada10(m.prev_fecal_patogenico)} tinham um parasito que pode causar doença.` : "."));
    const pat = m.especies_resumo.filter((r) => r.categoria === "Patogênico").slice(0, 3).map((r) => nomePopular(r.especie));
    if (pat.length) par.push(`Os que podem causar doença e apareceram mais foram: ${lista(pat)}.`);
    const com = v.grupos.find((g) => g.id === "comensal");
    if (com && com.prev >= 5) {
      par.push(`Cerca de ${emCada10(com.prev)} em cada 10 ${quem} tinham amebas ou outros protozoários que não fazem mal. Mesmo assim, elas são um sinal: mostram que a água, os alimentos ou as mãos tiveram contato com fezes.`);
    }
  }
  if (lc) {
    const ent = v.grupos.find((g) => g.id === "enterobius");
    if (ent && ent.k) par.push(`No exame da fita (lâmina), ${ent.k} de ${lc} ${quem} tinham oxiúro, um verme que passa de pessoa para pessoa e causa coceira no bumbum, principalmente à noite.`);
  }
  const dicas = ["Lavar as mãos com água e sabão antes de comer e depois de ir ao banheiro.", "Beber água filtrada ou fervida e lavar bem frutas e verduras."];
  const esp = new Set([...m.especies_resumo.map((r) => r.especie), ...m.especies_lamina_resumo.map((r) => r.especie)]);
  if ([...esp].some((e) => /ancilostom|strongyloides|necator/.test(chaveEsp(e)))) dicas.push("Andar calçado, principalmente em terra e quintal.");
  if ([...esp].some(ehEnterobius)) dicas.push("Manter as unhas curtas e lavar com frequência roupas de cama e toalhas.");
  if ([...esp].some(ehSchisto)) dicas.push("Evitar banho em rios, lagoas e açudes onde há caramujos.");
  dicas.push("Quem teve resultado positivo deve procurar a unidade de saúde: o tratamento é simples e gratuito no SUS.");
  return { paragrafos: par, dicas };
}

function textoGestao(m, v) {
  const par = [];
  const fc = m.fecal_conclusivo.length;
  if (fc) {
    par.push(`Base: ${fc} pacientes com resultado conclusivo nas fezes. Prevalência de qualquer parasito: ${pctBR(m.prev_fecal)} ` +
      `(IC 95%: ${icBR(m.prev_fecal_ic95_inf, m.prev_fecal_ic95_sup)}); de parasitos patogênicos: ${pctBR(m.prev_fecal_patogenico)} ` +
      `(IC 95%: ${icBR(m.prev_fecal_patogenico_ic95_inf, m.prev_fecal_patogenico_ic95_sup)}).`);
  }
  for (const g of v.grupos) {
    if (!g.ref) continue;
    const f = g.faixa;
    par.push(`${g.titulo}: ${pctBR(g.prev)} (IC 95%: ${icBR(g.ic95_inf, g.ic95_sup)}), faixa "${f.rotulo}" — referência: ${f.acao}` +
      (f.firme ? "." : `. Atenção: o intervalo de confiança vai da faixa "${f.faixaInf.rotulo}" à faixa "${f.faixaSup.rotulo}"; a classificação é incerta.`));
  }
  const proto = v.grupos.find((g) => g.id === "proto");
  const com = v.grupos.find((g) => g.id === "comensal");
  if (proto || com) {
    par.push(`Indicadores de transmissão fecal-oral: ${[proto ? `protozoários patogênicos ${pctBR(proto.prev)}` : "", com ? `comensais ${pctBR(com.prev)}` : ""].filter(Boolean).join("; ")}. ` +
      "Apontam necessidade de ações de água, saneamento e higiene, que o tratamento medicamentoso não resolve sozinho.");
  }
  if (v.intensidade?.geoModInt) {
    const g = v.intensidade.geoModInt;
    par.push(`Infecções por geo-helmintos de intensidade moderada ou intensa (Kato-Katz): ${pctBR(g.prev)} (IC 95%: ${icBR(g.ic95_inf, g.ic95_sup)}). ` +
      `A meta da OMS para eliminar as geo-helmintíases como problema de saúde pública é ficar abaixo de 2%${g.prev < 2 ? " — meta atingida nesta amostra." : "."}`);
  }
  for (const a of v.cobertura) par.push(`Limitação: ${a.texto}`);
  if (m.fecal_inconclusivo.length) par.push(`${m.fecal_inconclusivo.length} paciente(s) com amostra de fezes inconclusiva ficaram fora do denominador.`);
  return { paragrafos: par };
}

function textoPesquisa(m, v) {
  const fc = m.fecal_conclusivo.length, lc = m.lamina_conclusivo.length;
  const par = [];
  const metF = m.metodos_ativos.filter((x) => x[3] === "fecal").map((x) => x[1]);
  if (fc) {
    const nPos = m.fecal_conclusivo.filter((r) => r.positivo_fecal).length;
    let t = `Dos ${fc} pacientes com resultado conclusivo no exame parasitológico de fezes (${lista(metF)}), ${nPos} ` +
      `(${pctBR(m.prev_fecal)}; IC 95%: ${icBR(m.prev_fecal_ic95_inf, m.prev_fecal_ic95_sup)}) apresentaram ao menos um parasito intestinal, ` +
      `e ${m.n_fecal_patogenico} (${pctBR(m.prev_fecal_patogenico)}; IC 95%: ${icBR(m.prev_fecal_patogenico_ic95_inf, m.prev_fecal_patogenico_ic95_sup)}) ao menos uma espécie patogênica.`;
    const top = m.especies_resumo.slice(0, 4).map((r) => `${r.especie} (${pctBR(r.prevalencia)})`);
    if (top.length) t += ` As espécies mais frequentes foram ${lista(top)}.`;
    if (m.poli) t += ` O poliparasitismo ocorreu em ${m.poli} pacientes (${pctBR(pct(m.poli, fc))}).`;
    par.push(t);
  }
  if (lc) {
    const nPosL = m.lamina_conclusivo.filter((r) => r.positivo_lamina).length;
    par.push(`Pela fita adesiva (método de Graham), ${nPosL} de ${lc} pacientes foram positivos (${pctBR(m.prev_lamina)}; IC 95%: ${icBR(m.prev_lamina_ic95_inf, m.prev_lamina_ic95_sup)}).`);
  }
  const geo = v.grupos.find((g) => g.id === "geo");
  if (geo) par.push(`A prevalência de geo-helmintos foi de ${pctBR(geo.prev)} (IC 95%: ${icBR(geo.ic95_inf, geo.ic95_sup)}).`);
  const melhor = v.metodos?.linhas.filter((l) => l.celulas.protozoario?.alvo && l.celulas.protozoario.sens !== null)
    .sort((a, b) => b.celulas.protozoario.sens - a.celulas.protozoario.sens)[0];
  const melhorH = v.metodos?.linhas.filter((l) => l.celulas.helminto?.alvo && l.celulas.helminto.sens !== null)
    .sort((a, b) => b.celulas.helminto.sens - a.celulas.helminto.sens)[0];
  if (melhor || melhorH) {
    par.push("Em relação ao padrão de referência composto (positividade em qualquer método fecal), " +
      [melhor ? `o método com maior sensibilidade relativa para protozoários foi ${melhor.metodo} (${pctBR(melhor.celulas.protozoario.sens)})` : "",
        melhorH ? `para helmintos, ${melhorH.metodo} (${pctBR(melhorH.celulas.helminto.sens)})` : ""].filter(Boolean).join("; ") + ".");
  }
  par.push("Prevalências calculadas por paciente; amostras insuficientes excluídas dos denominadores; intervalos de confiança de 95% pelo método de Wilson.");
  return { paragrafos: par };
}

// ---------------------------------------------------------------- entrada
/** metrics (+ df e idade opcionais) -> leitura de vigilância completa. */
/** colunasMetodo: todas as colunas de método da configuração (inclusive as desmarcadas), que nunca viram "fator". */
export function analisarVigilancia(m, df = null, idade = null, colunasMetodo = []) {
  const v = { grupos: analisarGrupos(m), cobertura: analisarCobertura(m), metodos: null, intensidade: null, fatores: null };
  try { v.metodos = analisarMetodos(m); } catch (e) { console.error(e); }
  try { v.intensidade = analisarIntensidade(m, df); } catch (e) { console.error(e); }
  try { v.fatores = analisarFatores(m, df, idade, colunasMetodo); } catch (e) { console.error(e); }
  v.textos = { comunidade: textoComunidade(m, v, idade), gestao: textoGestao(m, v), pesquisa: textoPesquisa(m, v) };
  return v;
}

export { RE_OPG };
