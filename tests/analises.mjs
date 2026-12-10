// node tests/analises.mjs — modos de análise do relatório (Básico, Médio, Avançado, manual)
const { ANALISES, analisesDoModo, analisesAtivas, trocarModo, marcarAnalise, lerEscolha, secoesPdf, abaExcelEntra } = await import("../site/js/analises.js");

let falhas = 0;
const ok = (c, msg) => { if (!c) { falhas++; console.log("FALHOU: " + msg); } };
const lista = (s) => [...s].sort().join(",");

const b = analisesDoModo("basico"), m = analisesDoModo("medio"), a = analisesDoModo("avancado");
ok(lista(b) === "amostragem,especies,grupos,idade,leitura,mapa,poli", "Básico: " + lista(b));
ok(lista(m) === lista(new Set([...b, "metodo_especie", "intensidade", "bairro", "idade_especies", "calor"])), "Médio: " + lista(m));
ok(a.size === ANALISES.length, "Avançado tem tudo");
ok([...b].every((x) => m.has(x)) && [...m].every((x) => a.has(x)), "cada modo inclui o anterior");

const padrao = lerEscolha(); // sem localStorage no Node: usa o padrão
ok(padrao.modo === "basico", "padrão é o Básico");
ok(lista(analisesAtivas(padrao)) === lista(b), "padrão mostra o Básico");

const manual = trocarModo({ modo: "medio", marcadas: {} }, "manual");
ok(manual.modo === "manual" && lista(analisesAtivas(manual)) === lista(m), "manual parte do modo anterior");
const sem = marcarAnalise({ modo: "basico", marcadas: {} }, "poli", false);
ok(sem.modo === "manual" && !analisesAtivas(sem).has("poli") && analisesAtivas(sem).has("especies"), "desmarcar passa para manual");
const com = marcarAnalise(sem, "fatores", true);
ok(analisesAtivas(com).has("fatores"), "marcar uma análise do avançado");

const pdf = secoesPdf(b);
ok(pdf.leitura_gestao && pdf.leitura_pesquisa && pdf.leitura_comunidade, "PDF: leitura rápida inteira no Básico");
ok(pdf.municipio && pdf.mapa && !pdf.bairro, "PDF: município e mapa sim, bairro não no Básico");
ok(!pdf.metodos && !pdf.potes && !pdf.base && !pdf.fatores, "PDF: avançado fora do Básico");
ok(secoesPdf(new Set(["metodo_especie_ic"])).metodo_especie, "PDF: tabela longa de IC sai sozinha");

ok(abaExcelEntra("Prevalencia_Geral", b), "Excel: prevalência geral sai sempre");
ok(abaExcelEntra("Config_Parasitos", new Set()), "Excel: configuração sai sempre");
ok(!abaExcelEntra("Base_por_Paciente", b) && abaExcelEntra("Base_por_Paciente", a), "Excel: base só no Avançado");
ok(!abaExcelEntra("Prevalencia_Bairro", b) && abaExcelEntra("Prevalencia_Bairro", m), "Excel: bairro a partir do Médio");
ok(abaExcelEntra("Base_por_Paciente", null), "Excel: sem escolha, tudo");

if (falhas) { console.log(`${falhas} FALHA(S)`); process.exit(1); }
console.log("TODAS AS VERIFICAÇÕES DAS ANÁLISES PASSARAM");
