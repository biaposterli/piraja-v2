// Quais análises o relatório mostra. A escolha vale para a tela, o PDF e o Excel.
// O resumo executivo, os botões de baixar e a nota metodológica do PDF saem sempre.
// A escolha fica guardada neste navegador.

/** nivel: 1 = Básico, 2 = Médio, 3 = Avançado (cada modo inclui os anteriores). */
export const ANALISES = [
  { id: "leitura", nome: "Leitura rápida (gestão, artigo, escolas e famílias)", grupo: "Leitura e vigilância", nivel: 1 },
  { id: "grupos", nome: "Grupos de parasitos e decisão de controle", grupo: "Leitura e vigilância", nivel: 1 },
  { id: "especies", nome: "Prevalência de cada parasito (fezes, lâmina e visão unificada)", grupo: "Parasitos", nivel: 1 },
  { id: "poli", nome: "Mono x poliparasitismo e combinações", grupo: "Parasitos", nivel: 1 },
  { id: "amostragem", nome: "Material entregue por paciente", grupo: "Pacientes", nivel: 1 },
  { id: "idade", nome: "Prevalência por faixa etária", grupo: "Pacientes", nivel: 1, requer: "idade" },
  { id: "mapa", nome: "Mapa e prevalência por município", grupo: "Território", nivel: 1, requer: "territorio" },
  { id: "metodo_especie", nome: "Prevalência por método e espécie", grupo: "Métodos", nivel: 2 },
  { id: "intensidade", nome: "Intensidade da infecção (Kato-Katz)", grupo: "Parasitos", nivel: 2, requer: "intensidade" },
  { id: "bairro", nome: "Prevalência por bairro", grupo: "Território", nivel: 2, requer: "territorio" },
  { id: "idade_especies", nome: "Espécies por faixa etária", grupo: "Pacientes", nivel: 2, requer: "idade" },
  { id: "calor", nome: "Espécies por município", grupo: "Território", nivel: 2, requer: "territorio" },
  { id: "metodos", nome: "Comparação entre métodos e teste de McNemar", grupo: "Métodos", nivel: 3 },
  { id: "metodos_alvo", nome: "Sensibilidade relativa e concordância (kappa)", grupo: "Métodos", nivel: 3, requer: "metodos_alvo" },
  { id: "potes", nome: "Efeito do nº de potes e curva cumulativa", grupo: "Métodos", nivel: 3 },
  { id: "metodo_especie_ic", nome: "Tabela longa de IC 95% por método e espécie", grupo: "Métodos", nivel: 3 },
  { id: "funil", nome: "Funil entre municípios", grupo: "Território", nivel: 3, requer: "territorio" },
  { id: "fatores", nome: "Fatores associados (razão de prevalências e regressão)", grupo: "Pacientes", nivel: 3, requer: "fatores" },
  { id: "base", nome: "Base completa por paciente", grupo: "Anexos", nivel: 3 },
];

export const MODOS = [
  { id: "basico", nome: "Básico", nivel: 1, desc: "Para gestão, escolas e saúde: prevalências, grupos de controle, faixa etária e mapa." },
  { id: "medio", nome: "Médio", nivel: 2, desc: "O básico, mais métodos x espécies, intensidade, bairros e espécies por idade e município." },
  { id: "avancado", nome: "Avançado", nivel: 3, desc: "Tudo, com os testes estatísticos, o funil, os fatores associados e a base completa." },
  { id: "manual", nome: "Escolher manualmente", nivel: null, desc: "Marque uma a uma as análises que entram." },
];

export const MODO_PADRAO = "basico";
const CHAVE = "piraja.analises";

/** Análises de um modo pronto -> Set de ids. */
export function analisesDoModo(modo) {
  const m = MODOS.find((x) => x.id === modo && x.nivel);
  return new Set(ANALISES.filter((a) => a.nivel <= (m ? m.nivel : 3)).map((a) => a.id));
}

/** Escolha -> Set das análises marcadas. */
export function analisesAtivas(esc) {
  if (!esc || esc.modo !== "manual") return analisesDoModo(esc ? esc.modo : MODO_PADRAO);
  return new Set(ANALISES.filter((a) => esc.marcadas[a.id]).map((a) => a.id));
}

/** Nova escolha ao trocar de modo; no manual, parte do que estava marcado. */
export function trocarModo(esc, modo) {
  if (modo === "manual") {
    const atual = analisesAtivas(esc);
    return { modo, marcadas: Object.fromEntries(ANALISES.map((a) => [a.id, atual.has(a.id)])) };
  }
  return { ...esc, modo };
}

/** Marca ou desmarca uma análise (passa para o modo manual). */
export function marcarAnalise(esc, id, ligado) {
  const base = trocarModo(esc, "manual");
  return { modo: "manual", marcadas: { ...base.marcadas, [id]: Boolean(ligado) } };
}

export function lerEscolha() {
  try {
    const s = JSON.parse(localStorage.getItem(CHAVE) || "null");
    if (s && MODOS.some((m) => m.id === s.modo)) {
      const marcadas = Object.fromEntries(ANALISES.map((a) => [a.id, Boolean(s.marcadas && s.marcadas[a.id])]));
      return { modo: s.modo, marcadas };
    }
  } catch { /* sem armazenamento: usa o padrão */ }
  return { modo: MODO_PADRAO, marcadas: Object.fromEntries(ANALISES.map((a) => [a.id, a.nivel === 1])) };
}

export function salvarEscolha(esc) {
  try { localStorage.setItem(CHAVE, JSON.stringify(esc)); } catch { /* ignora */ }
}

/** Seções do PDF (pdf.js) que cada análise liga. */
const PDF = {
  leitura: ["leitura_gestao", "leitura_pesquisa", "leitura_comunidade"], grupos: ["grupos"],
  especies: ["fezes", "lamina", "todos", "especies_fecais"], poli: ["poli"], amostragem: ["amostragem"],
  idade: ["idade"], idade_especies: ["idade_especies"], mapa: ["municipio", "mapa"], bairro: ["bairro"], intensidade: ["intensidade"],
  metodo_especie: ["metodo_especie"], metodo_especie_ic: ["metodo_especie_ic"], metodos: ["metodos"],
  metodos_alvo: ["metodos_alvo"], potes: ["potes"], fatores: ["fatores"], base: ["base"],
};

/** { id da seção do PDF: incluir? } para as análises marcadas. */
export function secoesPdf(ativas) {
  const s = {};
  for (const [id, secoes] of Object.entries(PDF)) for (const x of secoes) s[x] = ativas.has(id);
  // a tabela longa sai mesmo sem o mapa de cores de método x espécie
  if (ativas.has("metodo_especie_ic")) s.metodo_especie = true;
  return s;
}

/** Aba do Excel -> análise que a liga (abas fora da lista saem sempre). */
const EXCEL = {
  Base_por_Paciente: ["base"], Categoria_Amostragem: ["amostragem"],
  Todos_os_Parasitos: ["especies"], Prevalencia_Especie_Lamina: ["especies"], Prevalencia_por_Especie: ["especies"],
  Prevalencia_Metodo_x_Especie: ["metodo_especie", "metodo_especie_ic"], Poliparasitismo: ["poli"], Combinacoes: ["poli"],
  Comparacao_Metodos: ["metodos"], McNemar_HPJ_x_Willis: ["metodos"],
  Prevalencia_x_NColetas: ["potes"], Curva_Cumulativa_Fecal: ["potes"], CochranArmitage_NPotes: ["potes"],
  Prevalencia_Municipio: ["mapa"], Prevalencia_Bairro: ["bairro"],
  Prevalencia_Faixa_Etaria: ["idade"], Especies_Faixa_Etaria: ["idade_especies"],
  Leitura_Rapida: ["leitura"], Grupos_e_Faixas: ["grupos"], Sensibilidade_Relativa: ["metodos_alvo"],
  Concordancia_Metodos: ["metodos_alvo"], Intensidade_KatoKatz: ["intensidade"], Fatores_Associados: ["fatores"],
};

export function abaExcelEntra(nome, ativas) {
  const ids = EXCEL[nome];
  return !ids || !ativas || ids.some((id) => ativas.has(id));
}
