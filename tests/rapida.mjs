// node tests/rapida.mjs — motor da Análise rápida (site/js/rapida-motor.js)
const M = await import("../site/js/rapida-motor.js");

let falhas = 0;
const ok = (c, msg) => { if (!c) { falhas++; console.log("FALHOU: " + msg); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

// ---- resultado, sexo, datas
for (const v of ["Positivo", "POS.", "+", "Reagente", "REAGENTE", "Detectável", "1", 1, true, "sim"]) eq(M.classificarResultado(v), "Positivo", `positivo: ${v}`);
for (const v of ["Negativo", "neg", "-", "Não reagente", "NR", "não detectado", "0", 0, false]) eq(M.classificarResultado(v), "Negativo", `negativo: ${v}`);
for (const v of ["Inconclusivo", "Inválido", "Amostra insuficiente", "", null]) eq(M.classificarResultado(v), "Sem resultado", `sem resultado: ${v}`);
eq(M.classificarResultado("talvez"), null, "valor desconhecido");
eq([M.lerSexo("F"), M.lerSexo("masc"), M.lerSexo("x")], ["Feminino", "Masculino", null], "sexo");
eq(M.lerData("03/04/2026").toISOString().slice(0, 10), "2026-04-03", "dia/mês");
eq(M.lerData("03/04/2026", "md").toISOString().slice(0, 10), "2026-03-04", "mês/dia");
eq(M.lerData("31/02/2026"), null, "data impossível");
eq(M.lerData("2026-13-01"), null, "mês 13");
eq(M.lerData(46091).toISOString().slice(0, 10), "2026-03-10", "número de série do Excel");
const ex = M.examinarDatas(["25/03/2026", "03/04/2026", "10/03/2026", "31/02/2026", "", "2026-03-11"]);
ok(ex.ordem === "dm" && ex.ambiguas === 2 && ex.invalidas === 1, "examinar datas: " + JSON.stringify(ex));

// ---- semana epidemiológica
eq(M.semanaEpi(new Date(Date.UTC(2026, 2, 10))), { ano: 2026, se: 10 }, "10/03/2026 = SE 10");
eq(M.semanaEpi(new Date(Date.UTC(2026, 0, 4))), { ano: 2026, se: 1 }, "04/01/2026 = SE 1");
eq(M.semanaEpi(new Date(Date.UTC(2026, 0, 3))), { ano: 2025, se: 53 }, "03/01/2026 = SE 53 de 2025");
eq(M.semanaEpi(new Date(Date.UTC(2024, 11, 31))), { ano: 2025, se: 1 }, "31/12/2024 = SE 1 de 2025");

// ---- colunas
const cols = ["cod_amostra", "resultado_TR", "municipio_res", "UF", "bairro", "dt_coleta", "dt_nasc", "sexo", "zona", "nome_paciente", "observacao"];
const t = M.sugerirTipos(cols, [["A1", "Reagente", "Natal", "RN", "Alecrim", "10/03/2026", "01/01/1990", "F", "Urbana", "Fulana", "x"]]);
eq(t, ["id", "resultado", "municipio", "uf", "bairro", "data_coleta", "data_nascimento", "sexo", "variavel", "ignorar", "ignorar"], "tipos sugeridos");
eq(M.faltando(["id", "resultado"]), ["municipio"], "obrigatórias");
const t2 = M.sugerirTipos(["X", "Y"], [["Positivo", "SP"], ["Negativo", "RJ"], ["Positivo", "SP"]]);
eq(t2, ["resultado", "uf"], "tipos pelo conteúdo");

// ---- municípios
const indice = [["Natal", "RN"], ["Parnamirim", "RN"], ["Macaíba", "RN"], ["Bom Jesus", "RN"], ["Bom Jesus", "PI"]].map(([nome, uf]) => ({ nome, uf, k: M.chave(nome) }));
const parecido = (k, lista) => lista.find((x) => x.slice(0, 7) === k.slice(0, 7)) || null;
const conf = M.conferirMunicipios([{ municipio: "natal", uf: "", n: 3 }, { municipio: "Parnamirin", uf: "RN", n: 2 }, { municipio: "Bom Jesus", uf: "", n: 1 }, { municipio: "Macaiba", uf: "RN", n: 1 }], indice, parecido);
eq(conf.map((c) => c.status), ["uf_inferida", "nao_encontrado", "ambiguo", "ok"], "status dos municípios");
eq(conf[1].sugestao, { nome: "Parnamirim", uf: "RN" }, "sugestão de município");

// ---- pessoas e análise
const linhas = [];
const muns = [["Natal", "RN"], ["Parnamirim", "RN"], ["Macaíba", "RN"], ["São Gonçalo do Amarante", "RN"]];
let semente = 7;
const rnd = () => { semente = (semente * 16807) % 2147483647; return semente / 2147483647; };
for (let i = 0; i < 400; i++) {
  const [mun, uf] = muns[i % 4];
  const idade = 15 + Math.floor(rnd() * 60);
  const zona = rnd() < 0.5 ? "Urbana" : "Rural";
  const pPos = (zona === "Rural" ? 0.3 : 0.1) + (i % 4 === 0 ? 0.1 : 0);
  const d = new Date(Date.UTC(2026, 2, 1 + Math.floor(rnd() * 70)));
  linhas.push([`P${i}`, rnd() < pPos ? "Reagente" : "Não reagente", mun, uf, i % 2 ? "Centro" : "Norte", d, null, idade, rnd() < 0.5 ? "F" : "M", "TR", zona]);
}
linhas.push(["P0", "Reagente", "Natal", "RN", "Centro", new Date(Date.UTC(2026, 2, 2)), null, 30, "F", "TR", "Urbana"]); // repetido
linhas.push([null, "Inválido", "Natal", "RN", null, null, null, null, null, "TR", null]); // sem código, sem resultado
const tab = { colunas: ["id", "resultado", "municipio", "uf", "bairro", "data_coleta", "data_nascimento", "idade", "sexo", "teste", "zona"], linhas };
const tipos = ["id", "resultado", "municipio", "uf", "bairro", "data_coleta", "data_nascimento", "idade", "sexo", "teste", "variavel"];
const { pessoas, testes, avisos } = M.montarPessoas(tab, tipos);
ok(pessoas.length === 401 && avisos.repetidos === 1 && avisos.semId === 1, "pessoas e repetidos: " + JSON.stringify(avisos));
ok(pessoas.find((p) => p.id === "P0").res === "Positivo", "repetido positivo em alguma linha = positivo");
const r = M.analisarRapida(pessoas, testes);
const k = pessoas.filter((p) => p.res === "Positivo").length;
ok(r.geral.n === 400 && r.geral.k === k && r.geral.semResultado === 1, "geral: " + JSON.stringify(r.geral));
ok(r.geral.ic95_inf < r.geral.prev && r.geral.prev < r.geral.ic95_sup, "IC contém a estimativa");
ok(r.municipios.length === 4 && r.municipios.reduce((t, m) => t + m.n_pacientes, 0) === 400, "municípios somam o total");
ok(r.municipios[0].prevalencia_patogenico === r.municipios[0].prevalencia, "campos do mapa");
ok(r.bairros.length === 4, "bairros");
ok(r.funil.suficiente && r.funil.pontos.length === 4, "funil");
ok(r.idade && r.idade.linhas[0].faixa === "15 a 19 anos" && r.idade.linhas.reduce((t, l) => t + l.n, 0) === 400, "faixas do IBGE");
ok(r.sexo.linhas.length === 2, "sexo");
ok(r.tempo.semanas.length >= 10 && r.tempo.semanas.reduce((t, s) => t + s.n, 0) === 400, "semanas somam o total");
ok(r.tempo.semanas.every((s, i, a) => i === 0 || s.chave > a[i - 1].chave), "semanas em ordem e sem repetir");
ok(r.porTeste === null, "um teste só: sem comparação");
const fz = r.fatores.find((f) => f.variavel === "zona");
ok(fz && fz.niveis.length === 2 && fz.p < 0.001, "zona associada: " + JSON.stringify(fz && { p: fz.p }));
const rural = fz.niveis.find((x) => x.nivel === "Rural"), urbana = fz.niveis.find((x) => x.nivel === "Urbana");
ok(rural.referencia ? urbana.rp < 0.7 && urbana.rp_sup < 1 : rural.rp > 1.5 && rural.rp_inf > 1, "RP da zona na direção certa");
ok(fz.niveis.filter((x) => x.referencia).length === 1, "uma referência por variável");
ok(r.fatores.some((f) => f.variavel === "Sexo"), "sexo entra em fatores");
const ff = r.fatores.find((f) => f.variavel === "Faixa etária");
ok(ff && ff.niveis.map((x) => x.nivel).join() === "Adolescente (12 a 17 anos),Adulto (18 a 59 anos),Pessoa idosa (60 anos ou mais)", "faixa etária em ciclos de vida quando há faixas demais: " + (ff && ff.niveis.map((x) => x.nivel)));

// mapeamento manual de valores e correção de município
const tab2 = { colunas: ["id", "res", "mun", "uf"], linhas: [["1", "POSIT", "Parnamirin", "RN"], ["2", "neg", "Natal", "RN"]] };
const p2 = M.montarPessoas(tab2, ["id", "resultado", "municipio", "uf"], { resultados: { posit: "Positivo" }, municipios: { "parnamirin|RN": { nome: "Parnamirim", uf: "RN" } } });
ok(p2.pessoas[0].res === "Positivo" && p2.pessoas[0].municipio === "Parnamirim", "valor mapeado e município corrigido");

// planilha: aba Dados e Config_Analise
const pl = { nomes: ["Leia-me", "Dados", "Config_Analise"], abas: {
  "Leia-me": [["texto"]], Dados: [["id_pessoa", "resultado"], ["1", "Positivo"], [null, null]],
  Config_Analise: [["Parâmetro", "Valor"], ["Como as pessoas foram escolhidas", "Amostra planejada ou grupo inteiro"], ["Grupo estudado", "Escolas de Natal"]] } };
const tp = M.tabelaDaPlanilha(pl);
ok(tp.aba === "Dados" && tp.linhas.length === 1 && tp.config.escolha === "planejada" && tp.config.grupo === "Escolas de Natal", "lê Dados e Config_Analise");

if (falhas) { console.log(`${falhas} FALHA(S)`); process.exit(1); }
console.log("TODAS AS VERIFICAÇÕES DA ANÁLISE RÁPIDA PASSARAM");
