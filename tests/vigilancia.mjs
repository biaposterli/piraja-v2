// Confere a leitura de vigilância (site/js/vigilancia.js) com a planilha de teste.
// Os valores esperados de OR ajustada foram conferidos com o statsmodels
// (regressão logística) e o qui-quadrado com o scipy.
//
// Uso: node tests/vigilancia.mjs [caminho_node_modules] — termina com código 1 se algo falhar.
// (node_modules precisa ter exceljs; a planilha de teste é lida pelo SheetJS de site/vendor)

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const RAIZ = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const nm = process.argv[2] || path.resolve("node_modules");
const require = createRequire(path.join(nm, "x.js"));
globalThis.ExcelJS = require("exceljs");
globalThis.XLSX = require(path.join(RAIZ, "site/vendor/xlsx.full.min.js"));

const { lerPlanilha } = await import("../site/js/tabela.js");
const { prepararPlanilha, estadoInicialConfig, analisar } = await import("../site/js/pipeline.js");
const { analisarVigilancia, faixaDe, REF_GEO, REF_ESQ, qui2P } = await import("../site/js/vigilancia.js");
const { parseResultCellRaw } = await import("../site/js/engine.js");
const { lerIdades, presetAutomatico, cortesDoPreset } = await import("../site/js/idade.js");
const { decimalBR, textoBR, partesNome, literal } = await import("../site/js/util.js");
const { computeMetrics, novaConfig } = await import("../site/js/engine.js");

let falhas = 0;
const ok = (c, msg) => { if (!c) { falhas++; console.log("FALHOU:", msg); } };
const perto = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

// leitor: contagem de ovos entre parênteses não vira "espécie"
ok(JSON.stringify(parseResultCellRaw("A. lumbricoides (1.200 OPG) + T. trichiura (48)")[1]) ===
  JSON.stringify(["Ascaris lumbricoides", "Trichuris trichiura"]), "OPG entre parênteses é ignorado no nome");

// formatação
ok(decimalBR("55.7% (IC 52.9–58.5)") === "55,7% (IC 52,9–58,5)", "vírgula decimal");
ok(textoBR('<rect x="12.5"/><text>3.4%</text>') === '<rect x="12.5"/><text>3,4%</text>', "textoBR não mexe em atributos");
ok(partesNome("Taenia sp.").map((p) => p.it).join() === "true,false,false", "itálico de Taenia sp.");
ok(partesNome("Ancilostomídeos")[0].it === false, "Ancilostomídeos sem itálico");
ok(textoBR(`<td>${literal("2024.015")}</td><td>3.4</td>`) === "<td>2024&#46;015</td><td>3,4</td>", "código do paciente não vira vírgula");

// intensidade: respeita o limite de amostras e não conta linha repetida duas vezes
{
  const linhas = [];
  for (let i = 0; i < 25; i++) for (const [c, x] of [["P1", 1000], ["P2", 9000]]) {
    linhas.push({ id_paciente: `A${i}`, coleta: c, nome_paciente: "x", status_amostra: "Entregue", metodo_kato_katz: i ? "-" : `Ascaris lumbricoides (${x})` });
  }
  linhas.push({ id_paciente: "A0", coleta: "P1", nome_paciente: "x", status_amostra: "Entregue", metodo_kato_katz: "Ascaris lumbricoides (1000)" });
  const df = { columns: ["id_paciente", "coleta", "nome_paciente", "status_amostra", "metodo_kato_katz"], rows: linhas.map((r, i) => ({ ...r, _idx: i })) };
  const todas = analisarVigilancia(computeMetrics(df, novaConfig()), df).intensidade.especies[0];
  const so1 = analisarVigilancia(computeMetrics(df, novaConfig({ n_amostras: 1 })), df).intensidade.especies[0];
  ok(todas.moderada === 1 && todas.mediana === 5000, "OPG médio de P1 e P2 (linha repetida ignorada)");
  ok(so1.leve === 1 && so1.mediana === 1000, "com 1 amostra por paciente, só a P1 entra no OPG");
}

// faixas
ok(faixaDe(REF_GEO, 10.9, 9.2, 12.8).indice === 0 && faixaDe(REF_GEO, 10.9, 9.2, 12.8).firme, "geo < 20%");
ok(faixaDe(REF_GEO, 21, 17, 25).firme === false, "IC que cruza 20% fica incerto");
ok(faixaDe(REF_ESQ, 30, 26, 34).indice === 2, "esquistossomose ≥ 25%");
ok(perto(qui2P(3.84, 1), 0.05, 0.001), "qui-quadrado 1 gl");

// planilha de teste
const arq = path.join(RAIZ, "site/exemplos/Planilha_Teste_Piraja.xlsx");
const pl = await lerPlanilha(readFileSync(arq).buffer, arq);
const prep = prepararPlanilha(pl);
const r = analisar(prep.df, estadoInicialConfig(prep.df, prep.cfgPlanilha));
const m = r.metrics;
ok(perto(m.prev_fecal, 55.7, 0.05), `prevalência fecal inalterada (${m.prev_fecal})`);
const idades = lerIdades(prep.df);
const v = analisarVigilancia(m, prep.df, { idades, cortes: cortesDoPreset(presetAutomatico(idades), idades) });

const geo = v.grupos.find((g) => g.id === "geo");
ok(geo && geo.k === 128 && geo.n === 1177, "geo-helmintos 128/1177");
ok(v.grupos.some((g) => g.id === "esq"), "esquistossomose aparece (há Kato-Katz)");
ok(v.intensidade && v.intensidade.celulasComOpg > 0, "intensidade lida do Kato-Katz");
ok(v.intensidade.geoModInt && v.intensidade.geoModInt.k === 12, "12 geo-helmintos moderados/intensos");

const willis = v.metodos.linhas.find((l) => l.metodo === "Willis");
ok(willis && willis.celulas.protozoario.alvo && willis.celulas.helminto.alvo && !willis.celulas.strongyloides.alvo, "Willis: protozoários e helmintos no alvo, larvas fora");
const kk = v.metodos.linhas.find((l) => l.metodo === "Kato-Katz");
ok(kk && !kk.celulas.protozoario.alvo && kk.celulas.helminto.alvo, "Kato-Katz: helmintos no alvo, protozoários fora");

const d = v.fatores.desfechos.find((x) => x.desfecho.id === "pat_fezes");
const agua = d.variaveis.find((x) => x.coluna === "agua_consumo");
const poco = agua.niveis.find((x) => x.nivel === "Poço");
ok(agua.rotulo === "Água de consumo", "rótulo da coluna");
ok(perto(poco.rp, 3.20, 0.01) && perto(poco.or, 6.07, 0.01), "RP e OR brutas (Poço)");
ok(perto(poco.or_aj, 5.90, 0.01) && perto(poco.or_aj_inf, 3.95, 0.01) && perto(poco.or_aj_sup, 8.81, 0.01), "OR ajustada = statsmodels");
ok(agua.p < 1e-20 && agua.p > 1e-27, `qui-quadrado água (${agua.p})`);
ok(d.ajustado && d.ajustado.n === 1056, "modelo ajustado com 1056 pacientes completos");

ok(v.textos.comunidade.paragrafos[0].includes("crianças"), "texto para famílias fala de crianças (todos < 13 anos)");
ok(v.textos.gestao.paragrafos.some((p) => p.includes("Geo-helmintos: 10,9%")), "texto para a gestão em pt-BR");

if (falhas) { console.log(`${falhas} FALHA(S)`); process.exit(1); }
console.log("TODAS AS VERIFICAÇÕES DE VIGILÂNCIA PASSARAM");
