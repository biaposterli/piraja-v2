// Análise rápida: qualquer planilha com quem, resultado e onde.
// Funções puras (sem página): ler a planilha, sugerir o tipo de cada coluna,
// entender os valores e calcular a positividade por local, idade, sexo, tempo e fator.
import { semAcento, normText } from "./util.js";
import { wilsonCi, cochranArmitageTrend } from "./engine.js";
import { paraAnos, faixas, PRESETS, cortesDoPreset, presetAutomatico } from "./idade.js";
import { qui2P } from "./vigilancia.js";
import { limiteFunil, N_MIN_FUNIL } from "./padroes.js";

export const TIPOS = [
  { id: "id", nome: "Quem (código)" }, { id: "resultado", nome: "Resultado" },
  { id: "municipio", nome: "Município" }, { id: "uf", nome: "UF" }, { id: "bairro", nome: "Bairro" },
  { id: "data_coleta", nome: "Data da coleta" }, { id: "data_nascimento", nome: "Data de nascimento" },
  { id: "idade", nome: "Idade" }, { id: "sexo", nome: "Sexo" }, { id: "teste", nome: "Teste ou agravo" },
  { id: "variavel", nome: "Outra variável" }, { id: "ignorar", nome: "Ignorar" },
];
export const OBRIGATORIOS = ["id", "resultado", "municipio"];
const UNICOS = new Set(TIPOS.map((t) => t.id).filter((t) => t !== "variavel" && t !== "ignorar"));
export const ESCOLHAS = {
  servico: { nome: "Procuraram o serviço ou foram notificadas", medida: "Positividade", rotulo: "Positividade entre testados" },
  planejada: { nome: "Amostra planejada ou grupo inteiro", medida: "Prevalência", rotulo: "Prevalência no grupo estudado" },
};
export const MAX_NIVEIS = 8, N_MIN_FATOR = 20;

/** minúsculas, sem acento, espaços únicos (mesma chave dos mapas). */
export const chave = (x) => (x === null || x === undefined ? "" : semAcento(String(x)).toLowerCase().replaceAll("-", " ").split(/\s+/).filter(Boolean).join(" "));
const chaveCol = (x) => chave(x).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const vazio = (v) => v === null || v === undefined || (typeof v === "string" && !v.trim());
const UFS = new Set(["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"]);

// ------------------------------------------------------------------ planilha
/** { nomes, abas } (tabela.js) -> { aba, colunas, linhas, config } */
export function tabelaDaPlanilha(planilha) {
  const nomes = planilha.nomes;
  const aba = nomes.find((n) => chave(n) === "dados") ||
    nomes.find((n) => !/^config|^leia|^legenda|^valores/i.test(n) && planilha.abas[n].filter((l) => l.some((v) => !vazio(v))).length >= 2) || nomes[0];
  const m = planilha.abas[aba] || [];
  const ini = m.findIndex((l) => l.some((v) => !vazio(v)));
  if (ini < 0) return { aba, colunas: [], linhas: [], config: lerConfig(planilha) };
  const usadas = m[ini].map((v, i) => (vazio(v) ? null : i)).filter((i) => i !== null);
  const vistos = new Map();
  const colunas = usadas.map((i) => {
    let nome = String(m[ini][i]).trim();
    const n = (vistos.get(nome) || 0) + 1;
    vistos.set(nome, n);
    if (n > 1) nome = `${nome} (${n})`;
    return nome;
  });
  const linhas = m.slice(ini + 1).map((l) => usadas.map((i) => (l[i] === undefined ? null : l[i]))).filter((l) => l.some((v) => !vazio(v)));
  return { aba, colunas, linhas, config: lerConfig(planilha) };
}

/** Aba Config_Analise do modelo: como as pessoas foram escolhidas e o grupo estudado. */
export function lerConfig(planilha) {
  const nome = planilha.nomes.find((n) => chave(n) === "config_analise" || chave(n) === "config analise");
  if (!nome) return null;
  const out = { escolha: null, grupo: null };
  for (const l of planilha.abas[nome]) {
    const p = chave(l[0]), v = normText(l[1]);
    if (!v) continue;
    if (p.startsWith("como as pessoas")) out.escolha = /planejad|inteiro/.test(chave(v)) ? "planejada" : /servico|notific/.test(chave(v)) ? "servico" : null;
    else if (p.startsWith("grupo")) out.grupo = v;
  }
  return out;
}

// ------------------------------------------------------------------ resultado, sexo
const POS = ["positivo", "positiva", "pos", "p", "+", "reagente", "reativo", "reativa", "detectavel", "detectado", "detectada", "presente", "sim", "s", "1", "confirmado", "confirmada", "positive"];
const NEG = ["negativo", "negativa", "neg", "n", "-", "nao reagente", "nr", "n r", "nao reativo", "nao reativa", "nao detectavel", "nao detectado", "nao detectada", "nd", "ausente", "nao", "0", "descartado", "descartada", "negative"];
const SEM = ["inconclusivo", "inconclusiva", "indeterminado", "indeterminada", "invalido", "invalida", "amostra insuficiente", "insuficiente", "nao realizado", "nao realizada", "ignorado", "sem resultado", "aguardando", "em analise", "pendente"];
const normValor = (v) => {
  const t = chave(v).replace(/[.;:!?()[\]"']/g, " ").replace(/\s+/g, " ").trim();
  return t || (String(v ?? "").trim() === "+" ? "+" : String(v ?? "").trim() === "-" ? "-" : "");
};
/** valor da célula -> "Positivo" | "Negativo" | "Sem resultado" | null (não reconhecido). */
export function classificarResultado(v) {
  if (vazio(v)) return "Sem resultado";
  if (v === true) return "Positivo";
  if (v === false) return "Negativo";
  const t = normValor(v);
  if (POS.includes(t)) return "Positivo";
  if (NEG.includes(t)) return "Negativo";
  if (SEM.includes(t)) return "Sem resultado";
  return null;
}

export function lerSexo(v) {
  const t = normValor(v);
  if (["f", "fem", "feminino", "feminina", "mulher"].includes(t)) return "Feminino";
  if (["m", "masc", "masculino", "homem"].includes(t)) return "Masculino";
  return null;
}

// ------------------------------------------------------------------ datas
const DIAS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const dataValida = (a, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= DIAS[m - 1] && !(m === 2 && d === 29 && (a % 4 !== 0 || (a % 100 === 0 && a % 400 !== 0)));
/** célula -> Date (UTC) ou null. ordem: "dm" (dia/mês) ou "md" para textos com barras. */
export function lerData(v, ordem = "dm") {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  if (typeof v === "number") return v > 1000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000) : null;
  const t = normText(v);
  if (!t) return null;
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (m) {
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const [d, mes] = ordem === "md" ? [Number(m[2]), Number(m[1])] : [Number(m[1]), Number(m[2])];
    return dataValida(ano, mes, d) ? new Date(Date.UTC(ano, mes - 1, d)) : null;
  }
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m && dataValida(Number(m[1]), Number(m[2]), Number(m[3]))) return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return null;
}

/** Datas de uma coluna: ordem provável, quantas podem ser lidas dos dois jeitos e quantas são impossíveis. */
export function examinarDatas(valores) {
  let soDm = 0, soMd = 0, ambiguas = 0, invalidas = 0, lidas = 0;
  const exInvalidas = [];
  for (const v of valores) {
    if (vazio(v)) continue;
    const t = typeof v === "string" ? normText(v) : null;
    const m = t && /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]);
      if (a > 12 && b <= 12) soDm++;
      else if (b > 12 && a <= 12) soMd++;
      else if (a !== b && a <= 12 && b <= 12) ambiguas++;
    }
    const ok = lerData(v, "dm") || lerData(v, "md");
    if (ok) lidas++;
    else { invalidas++; if (exInvalidas.length < 3) exInvalidas.push(String(v)); }
  }
  return { ordem: soMd > soDm ? "md" : "dm", evidencia: Math.max(soDm, soMd), ambiguas, invalidas, exInvalidas, lidas };
}

/** Semana epidemiológica (domingo a sábado; a SE 1 contém o dia 4 de janeiro). */
export function semanaEpi(d) {
  const inicio = (ano) => { const j4 = Date.UTC(ano, 0, 4); return j4 - new Date(j4).getUTCDay() * 86400000; };
  let ano = d.getUTCFullYear();
  if (d.getTime() < inicio(ano)) ano--;
  else if (d.getTime() >= inicio(ano + 1)) ano++;
  return { ano, se: Math.floor((d.getTime() - inicio(ano)) / (7 * 86400000)) + 1 };
}

// ------------------------------------------------------------------ colunas
const PADROES = [
  ["data_nascimento", /nasc/],
  ["id", /^(id|cod|codigo|registro|prontuario|matricula|amostra|n|no|num|numero|id_.*|cod_.*|.*_id|paciente|pessoa|sujeito)$/],
  ["resultado", /result|resul|diagnost|reagen|positiv|classif|conclus|^res_|_res$|^tr$|_tr$|^status$/],
  ["municipio", /munic|cidade|^mun_|_mun$|^mun$/],
  ["uf", /^uf$|^sg_uf|^uf_|_uf$|^estado$|^uf_res/],
  ["bairro", /bairro|localidade|distrito|comunidade/],
  ["data_coleta", /colet|^dt_|^data|notif|atend|exame_data|^dt$/],
  ["idade", /idade|^age$/],
  ["sexo", /sexo|genero|^sex$/],
  ["teste", /teste|agravo|exame|metodo|tecnica/],
  ["ignorar", /obs|coment|nome|cpf|cns|telefone|endere|logradouro|email|mae|responsavel/],
];
/** Tipo sugerido para cada coluna, pelo nome e pelo conteúdo. */
export function sugerirTipos(colunas, linhas) {
  const usados = new Set();
  const amostra = (i) => linhas.slice(0, 400).map((l) => l[i]).filter((v) => !vazio(v));
  const tipos = colunas.map((nome, i) => {
    const k = chaveCol(nome);
    for (const [tipo, re] of PADROES) {
      if (!re.test(k)) continue;
      if (UNICOS.has(tipo) && usados.has(tipo)) continue;
      // "teste" com valores de resultado é o próprio resultado
      if (tipo === "teste" && !usados.has("resultado") && fracao(amostra(i), (v) => classificarResultado(v) !== null) > 0.8) { usados.add("resultado"); return "resultado"; }
      usados.add(tipo);
      return tipo;
    }
    return null;
  });
  // pelo conteúdo, para as colunas que o nome não resolveu
  return tipos.map((t, i) => {
    if (t) return t;
    const a = amostra(i);
    const pega = (tipo, ok) => { if (!usados.has(tipo) && a.length && ok) { usados.add(tipo); return tipo; } return null; };
    return pega("resultado", fracao(a, (v) => { const c = classificarResultado(v); return c === "Positivo" || c === "Negativo"; }) > 0.8 && new Set(a.map(normValor)).size <= 12)
      || pega("uf", fracao(a, (v) => UFS.has(String(v).trim().toUpperCase())) > 0.9)
      || pega("sexo", fracao(a, (v) => lerSexo(v) !== null) > 0.9)
      || pega("data_coleta", fracao(a, (v) => lerData(v) !== null) > 0.9)
      || (a.length && new Set(a.map((v) => chave(v))).size <= MAX_NIVEIS && (a.length < 20 || new Set(a.map((v) => chave(v))).size <= a.length / 3) ? "variavel" : "ignorar");
  });
}
const fracao = (lista, f) => (lista.length ? lista.filter(f).length / lista.length : 0);

/** Falta alguma coluna obrigatória? */
export function faltando(tipos) {
  return OBRIGATORIOS.filter((t) => !tipos.includes(t));
}

/** Valores diferentes de uma coluna de resultado: [{ chave, exemplo, n, sugestao }] */
export function valoresResultado(linhas, i) {
  const m = new Map();
  for (const l of linhas) {
    const v = l[i];
    const k = vazio(v) ? "" : normValor(v) || String(v);
    if (!m.has(k)) m.set(k, { chave: k, exemplo: vazio(v) ? "(vazio)" : String(v).trim(), n: 0, sugestao: classificarResultado(v) });
    m.get(k).n++;
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

// ------------------------------------------------------------------ municípios
/**
 * Confere os pares município/UF com o índice do IBGE ([{ nome, uf, k }]).
 * -> [{ municipio, uf, n, status: "ok"|"uf_inferida"|"ambiguo"|"nao_encontrado", nome, ufCerta, sugestao }]
 */
export function conferirMunicipios(pares, indice, parecido) {
  const porK = new Map();
  for (const m of indice) { if (!porK.has(m.k)) porK.set(m.k, []); porK.get(m.k).push(m); }
  const porUf = new Map();
  for (const m of indice) { if (!porUf.has(m.uf)) porUf.set(m.uf, []); porUf.get(m.uf).push(m); }
  return pares.map(({ municipio, uf, n }) => {
    const k = chave(municipio), u = String(uf ?? "").trim().toUpperCase();
    const achados = (porK.get(k) || []).filter((m) => !u || m.uf === u);
    if (achados.length === 1) return { municipio, uf: u, n, status: u ? "ok" : "uf_inferida", nome: achados[0].nome, ufCerta: achados[0].uf };
    if (achados.length > 1) return { municipio, uf: u, n, status: "ambiguo", opcoes: achados.map((m) => m.uf) };
    const lista = u && porUf.has(u) ? porUf.get(u) : indice;
    const kk = parecido ? parecido(k, lista.map((m) => m.k)) : null;
    const sug = kk ? lista.find((m) => m.k === kk) : null;
    return { municipio, uf: u, n, status: "nao_encontrado", sugestao: sug ? { nome: sug.nome, uf: sug.uf } : null };
  });
}

/** Pares município/UF distintos da planilha, com o nº de linhas. */
export function paresMunicipio(linhas, iMun, iUf) {
  const m = new Map();
  for (const l of linhas) {
    if (vazio(l[iMun])) continue;
    const mun = String(l[iMun]).trim(), uf = iUf >= 0 && !vazio(l[iUf]) ? String(l[iUf]).trim().toUpperCase() : "";
    const k = `${chave(mun)}|${uf}`;
    if (!m.has(k)) m.set(k, { municipio: mun, uf, n: 0 });
    m.get(k).n++;
  }
  return [...m.values()].sort((a, b) => b.n - a.n);
}

// ------------------------------------------------------------------ pessoas
/**
 * Linhas -> pessoas (uma por código). opcoes: { resultados: { chave: classe }, municipios: { "chave|UF": { nome, uf } | null },
 * ordemData: "dm"|"md" }. Uma pessoa é positiva se algum resultado dela for positivo.
 */
export function montarPessoas(tabela, tipos, opcoes = {}) {
  const col = (t) => tipos.indexOf(t);
  const iId = col("id"), iRes = col("resultado"), iMun = col("municipio"), iUf = col("uf"), iBai = col("bairro");
  const iDc = col("data_coleta"), iDn = col("data_nascimento"), iIda = col("idade"), iSexo = col("sexo"), iTeste = col("teste");
  const iVars = tipos.map((t, i) => (t === "variavel" ? i : -1)).filter((i) => i >= 0);
  const ordem = opcoes.ordemData || "dm";
  const avisos = { semId: 0, repetidos: 0, idadesInvalidas: 0, datasInvalidas: 0, semMunicipio: 0, foraDoMapa: 0, resultadosNaoMapeados: 0 };
  const porId = new Map(), porTeste = new Map();
  tabela.linhas.forEach((l, n) => {
    let id = iId >= 0 ? normText(l[iId]) : null;
    if (id === null) { avisos.semId++; id = `linha ${n + 2}`; }
    const vRes = l[iRes];
    const kRes = vazio(vRes) ? "" : normValor(vRes) || String(vRes);
    let res = opcoes.resultados && kRes in opcoes.resultados ? opcoes.resultados[kRes] : classificarResultado(vRes);
    if (!res) { avisos.resultadosNaoMapeados++; res = "Sem resultado"; }
    let mun = iMun >= 0 && !vazio(l[iMun]) ? String(l[iMun]).trim() : null;
    let uf = iUf >= 0 && !vazio(l[iUf]) ? String(l[iUf]).trim().toUpperCase() : "";
    if (mun) {
      const corr = opcoes.municipios ? opcoes.municipios[`${chave(mun)}|${uf}`] : undefined;
      if (corr) { mun = corr.nome; uf = corr.uf; } else if (corr === null) avisos.foraDoMapa++;
    }
    const dc = iDc >= 0 ? lerData(l[iDc], ordem) : null;
    if (iDc >= 0 && !vazio(l[iDc]) && !dc) avisos.datasInvalidas++;
    let idade = null;
    const dn = iDn >= 0 ? lerData(l[iDn], ordem) : null;
    if (dn && dc) idade = (dc - dn) / (365.2425 * 86400000);
    else if (iIda >= 0) idade = paraAnos(l[iIda]);
    if (idade !== null && (idade < 0 || idade > 120)) { avisos.idadesInvalidas++; idade = null; }
    const teste = iTeste >= 0 ? normText(l[iTeste]) : null;
    const reg = {
      id, res, municipio: mun, uf, bairro: iBai >= 0 ? normText(l[iBai]) : null, data: dc, idade,
      sexo: iSexo >= 0 ? lerSexo(l[iSexo]) : null, teste,
      vars: Object.fromEntries(iVars.map((i) => [tabela.colunas[i], normText(l[i])])),
    };
    // por teste (uma pessoa por teste)
    if (teste) {
      if (!porTeste.has(teste)) porTeste.set(teste, new Map());
      juntar(porTeste.get(teste), reg);
    }
    juntar(porId, reg);
  });
  const pessoas = [...porId.values()];
  avisos.semMunicipio = pessoas.filter((p) => !p.municipio).length;
  avisos.repetidos = tabela.linhas.length - porId.size;
  return { pessoas, testes: [...porTeste.entries()].map(([nome, m]) => ({ nome, pessoas: [...m.values()] })), avisos };
}
const ORDEM_RES = { "Positivo": 2, "Negativo": 1, "Sem resultado": 0 };
function juntar(mapa, r) {
  const a = mapa.get(r.id);
  if (!a) { mapa.set(r.id, { ...r, vars: { ...r.vars } }); return; }
  if (ORDEM_RES[r.res] > ORDEM_RES[a.res]) a.res = r.res;
  for (const c of ["municipio", "uf", "bairro", "idade", "sexo"]) if ((a[c] === null || a[c] === "") && r[c] !== null && r[c] !== "") a[c] = r[c];
  if (r.data && (!a.data || r.data < a.data)) a.data = r.data; // a primeira coleta
  for (const [c, v] of Object.entries(r.vars)) if (a.vars[c] === null && v !== null) a.vars[c] = v;
}

// ------------------------------------------------------------------ análise
const um = (v) => Math.round(v * 10) / 10;
function proporcao(lista) {
  const n = lista.length, k = lista.filter((p) => p.res === "Positivo").length;
  const [inf, sup] = wilsonCi(k, n);
  return { n, k, prev: n ? um(100 * k / n) : null, ic95_inf: inf, ic95_sup: sup };
}
function agrupar(lista, chaveFn) {
  const m = new Map();
  for (const p of lista) { const k = chaveFn(p); if (k === null || k === undefined || k === "") continue; if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  return m;
}

/**
 * pessoas -> relatório. o: { cortes (faixas etárias; null = automático) }
 */
export function analisarRapida(pessoas, testes = [], o = {}) {
  const base = pessoas.filter((p) => p.res !== "Sem resultado");
  const geral = { ...proporcao(base), semResultado: pessoas.length - base.length, total: pessoas.length };

  // território (mesmos campos do Entero, para o mapa)
  const mun = [...agrupar(base, (p) => (p.municipio ? `${p.municipio}|${p.uf}` : null)).entries()].map(([k, l]) => {
    const [municipio, uf] = k.split("|");
    const r = proporcao(l);
    return { municipio, uf, n_pacientes: r.n, n_positivos: r.k, prevalencia: r.prev, ic95_inf: r.ic95_inf, ic95_sup: r.ic95_sup,
      n_positivos_patogenico: r.k, prevalencia_patogenico: r.prev };
  }).sort((a, b) => b.n_pacientes - a.n_pacientes);
  const bai = [...agrupar(base, (p) => (p.bairro && p.municipio ? `${p.bairro}|${p.municipio}|${p.uf}` : null)).entries()].map(([k, l]) => {
    const [bairro, municipio, uf] = k.split("|");
    const r = proporcao(l);
    return { bairro, municipio, uf, n_pacientes: r.n, n_positivos: r.k, prevalencia: r.prev, ic95_inf: r.ic95_inf, ic95_sup: r.ic95_sup,
      n_positivos_patogenico: r.k, prevalencia_patogenico: r.prev };
  }).sort((a, b) => b.n_pacientes - a.n_pacientes);

  // funil entre municípios
  const munOk = mun.filter((r) => r.n_pacientes >= N_MIN_FUNIL);
  let funil = { suficiente: false, nOk: munOk.length };
  if (munOk.length >= 3) {
    const nT = munOk.reduce((t, r) => t + r.n_pacientes, 0), kT = munOk.reduce((t, r) => t + r.n_positivos, 0);
    const p0 = kT / nT;
    const pontos = munOk.map((r) => {
      const n = r.n_pacientes, k = r.n_positivos, prev = k / n;
      const fora = (q1, q2) => (prev > limiteFunil(n, p0, q2) ? "acima" : prev < limiteFunil(n, p0, q1) ? "abaixo" : "");
      const f998 = fora(0.001, 0.999), f95 = fora(0.025, 0.975);
      return { nome: `${r.municipio}${r.uf ? `/${r.uf}` : ""}`, n, k, prev: 100 * prev, f95, f998,
        situacao: f998 ? `${f998} da faixa de 99,8%` : f95 ? `${f95} da faixa de 95%` : "dentro do esperado" };
    });
    funil = { suficiente: true, p0: 100 * p0, pontos, fora: mun.length - munOk.length };
  }

  // idade
  const comIdade = base.filter((p) => p.idade !== null);
  let idade = null;
  if (comIdade.length) {
    const info = { max: Math.max(...comIdade.map((p) => p.idade)), min: Math.min(...comIdade.map((p) => p.idade)) };
    const cortes = o.cortes || cortesDoPreset(presetAutomatico(info), info);
    const fx = faixas(cortes);
    let linhas = fx.map((f) => ({ faixa: f.rotulo, ...proporcao(comIdade.filter((p) => p.idade >= f.ini && p.idade < f.fim)) }));
    // tira faixas vazias das pontas
    while (linhas.length && !linhas[0].n) linhas.shift();
    while (linhas.length && !linhas[linhas.length - 1].n) linhas.pop();
    const ok = linhas.filter((l) => l.n);
    const tend = ok.length >= 3 ? cochranArmitageTrend(ok.map((l, i) => ({ n_potes_entregues: i, n_pacientes: l.n, n_positivos: l.k }))) : null;
    idade = { cortes, linhas, tendencia: tend, nSemIdade: base.length - comIdade.length };
  }

  // sexo
  const sx = agrupar(base, (p) => p.sexo);
  const sexo = sx.size ? { linhas: ["Feminino", "Masculino"].filter((s) => sx.has(s)).map((s) => ({ sexo: s, ...proporcao(sx.get(s)) })),
    nSemSexo: base.filter((p) => !p.sexo).length } : null;

  // semanas epidemiológicas
  const comData = base.filter((p) => p.data);
  let tempo = null;
  if (comData.length) {
    const g = agrupar(comData, (p) => { const s = semanaEpi(p.data); return `${s.ano}-${String(s.se).padStart(2, "0")}`; });
    const dia = 86400000;
    const tMin = Math.min(...comData.map((p) => p.data.getTime())), tMax = Math.max(...comData.map((p) => p.data.getTime()));
    const seq = [];
    for (let t = tMin - new Date(tMin).getUTCDay() * dia; t <= tMax && seq.length < 600; t += 7 * dia) {
      const s = semanaEpi(new Date(t));
      seq.push(`${s.ano}-${String(s.se).padStart(2, "0")}`);
    }
    tempo = { semanas: seq.map((k) => ({ chave: k, ano: Number(k.slice(0, 4)), se: Number(k.slice(5)), ...proporcao(g.get(k) || []) })),
      nSemData: base.length - comData.length,
      inicio: new Date(Math.min(...comData.map((p) => p.data))), fim: new Date(Math.max(...comData.map((p) => p.data))) };
  }

  // testes
  const porTeste = testes.length > 1 ? testes.map((t) => ({ teste: t.nome, ...proporcao(t.pessoas.filter((p) => p.res !== "Sem resultado")) }))
    .sort((a, b) => b.n - a.n) : null;

  // fatores associados
  const fatores = [];
  const candidatos = [];
  if (sexo && sexo.linhas.length === 2) candidatos.push({ nome: "Sexo", valor: (p) => p.sexo });
  if (idade && idade.linhas.filter((l) => l.n).length >= 2) {
    // muitas faixas para comparar: usa os ciclos de vida (criança, adolescente, adulto, pessoa idosa)
    const ciclos = PRESETS.find((x) => x.id === "ciclos");
    const fx = idade.linhas.filter((l) => l.n).length > MAX_NIVEIS ? faixas(ciclos.cortes, ciclos.nomes) : faixas(idade.cortes);
    candidatos.push({ nome: "Faixa etária", valor: (p) => { if (p.idade === null) return null; const f = fx.find((x) => p.idade >= x.ini && p.idade < x.fim); return f ? f.rotulo : null; },
      ordem: fx.map((f) => f.rotulo) });
  }
  const nomesVars = pessoas.length ? Object.keys(pessoas[0].vars) : [];
  for (const c of nomesVars) candidatos.push({ nome: c, valor: (p) => p.vars[c] });
  for (const c of candidatos) {
    const r = fator(base, c);
    if (r) fatores.push(r);
  }

  return { geral, municipios: mun, bairros: bai, funil, idade, sexo, tempo, porTeste, fatores };
}

/** RP (Katz, log) de cada nível contra o mais frequente, e qui-quadrado de independência. */
function fator(base, c) {
  const g = agrupar(base, (p) => c.valor(p));
  const n = [...g.values()].reduce((t, l) => t + l.length, 0);
  if (g.size < 2 || g.size > MAX_NIVEIS || n < N_MIN_FATOR) return null;
  let niveis = [...g.entries()].map(([nivel, l]) => ({ nivel, ...proporcao(l) }));
  if (c.ordem) niveis.sort((a, b) => c.ordem.indexOf(a.nivel) - c.ordem.indexOf(b.nivel));
  else niveis.sort((a, b) => b.n - a.n || String(a.nivel).localeCompare(String(b.nivel), "pt-BR"));
  const ref = niveis.reduce((m, x) => (x.n > m.n ? x : m), niveis[0]);
  for (const x of niveis) {
    x.referencia = x === ref;
    if (x.referencia) { x.rp = 1; x.rp_inf = null; x.rp_sup = null; continue; }
    let a = x.k, b = x.n - x.k, cc = ref.k, d = ref.n - ref.k;
    if (!a || !b || !cc || !d) { a += 0.5; b += 0.5; cc += 0.5; d += 0.5; }
    const rp = (a / (a + b)) / (cc / (cc + d));
    const se = Math.sqrt(1 / a - 1 / (a + b) + 1 / cc - 1 / (cc + d));
    x.rp = rp; x.rp_inf = Math.exp(Math.log(rp) - 1.959963984540054 * se); x.rp_sup = Math.exp(Math.log(rp) + 1.959963984540054 * se);
  }
  // qui-quadrado r x 2
  const K = niveis.reduce((t, x) => t + x.k, 0);
  let chi = 0, esperadoBaixo = false;
  for (const x of niveis) {
    for (const [obs, tot] of [[x.k, K], [x.n - x.k, n - K]]) {
      const e = x.n * tot / n;
      if (e < 5) esperadoBaixo = true;
      if (e > 0) chi += (obs - e) ** 2 / e;
    }
  }
  const gl = niveis.length - 1;
  const p = K === 0 || K === n ? null : qui2P(chi, gl);
  return { variavel: c.nome, niveis, n, p, gl, esperadoBaixo };
}

export { PRESETS };
