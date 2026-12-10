// Relatório da Análise rápida em Excel (ExcelJS) e em PDF (pdfmake), com a identidade do Pirajá.
import { carregarExcelJS, carregarScript } from "./tabela.js";
import { textoBR } from "./util.js";
import { pontosIC, colunas, COR } from "./graficos.js";
import { agoraTexto, LOGOS_PARCEIROS } from "./planilhas.js";
import { pct, icTxt, n2, pTxt, dataBR, frasePrincipal, destaques } from "./rapida-relatorio.js";

const MATA = "FF11483D", PAPEL = "FFF4F1EA", SUP = "FFFBF9F4", LINHA = "FFDCD6C8";
const um = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
const dois = (v) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

// ------------------------------------------------------------------ Excel
/** Abas do relatório: [nome, cabeçalho, linhas]. */
export function abasRapida(rel, ctx, pessoas) {
  const g = rel.geral;
  const abas = [];
  abas.push(["Resumo", ["Item", "Valor"], [
    ["Arquivo", ctx.arquivo], ["Gerado em", agoraTexto()], ["Como as pessoas foram escolhidas", ctx.escolha === "planejada" ? "Amostra planejada ou grupo inteiro" : "Procuraram o serviço ou foram notificadas"],
    ["Grupo estudado", ctx.grupo || "—"], ["Medida", ctx.rotulo], ["Pessoas na planilha", g.total], ["Pessoas com resultado", g.n], ["Positivos", g.k],
    [`${ctx.medida} (%)`, g.prev], ["IC 95% inferior (%)", g.ic95_inf], ["IC 95% superior (%)", g.ic95_sup], ["Sem resultado (fora do denominador)", g.semResultado],
    ["Leitura", frasePrincipal(rel, ctx)], ...destaques(rel).map((d, i) => [`Destaque ${i + 1}`, d]),
  ]]);
  const T = ["n_pessoas", "positivos", "percentual", "ic95_inf", "ic95_sup"];
  const terr = (r) => [r.n_pacientes, r.n_positivos, r.prevalencia, r.ic95_inf, r.ic95_sup];
  abas.push(["Por_Municipio", ["municipio", "uf", ...T], rel.municipios.map((r) => [r.municipio, r.uf, ...terr(r)])]);
  if (rel.bairros.length) abas.push(["Por_Bairro", ["bairro", "municipio", "uf", ...T], rel.bairros.map((r) => [r.bairro, r.municipio, r.uf, ...terr(r)])]);
  if (rel.funil.suficiente) abas.push(["Funil_Municipios", ["municipio", "n_pessoas", "positivos", "percentual", "situacao"], rel.funil.pontos.map((p) => [p.nome, p.n, p.k, um(p.prev), p.situacao])]);
  const L = (l) => [l.n, l.k, l.prev, l.ic95_inf, l.ic95_sup];
  if (rel.idade) abas.push(["Por_Faixa_Etaria", ["faixa_etaria", ...T], [...rel.idade.linhas.map((l) => [l.faixa, ...L(l)]),
    ...(rel.idade.tendencia && rel.idade.tendencia.p_valor !== null ? [["Tendência (Cochran-Armitage) — p-valor", null, null, rel.idade.tendencia.p_valor, null, null]] : [])]]);
  if (rel.sexo) abas.push(["Por_Sexo", ["sexo", ...T], rel.sexo.linhas.map((l) => [l.sexo, ...L(l)])]);
  if (rel.tempo) abas.push(["Por_Semana_Epidemiologica", ["ano", "semana", ...T], rel.tempo.semanas.map((s) => [s.ano, s.se, ...L(s)])]);
  if (rel.porTeste) abas.push(["Por_Teste", ["teste", ...T], rel.porTeste.map((t) => [t.teste, ...L(t)])]);
  if (rel.fatores.length) {
    abas.push(["Fatores_Associados", ["variavel", "categoria", "referencia", ...T, "rp", "rp_ic95_inf", "rp_ic95_sup", "p_qui_quadrado"],
      rel.fatores.flatMap((f) => f.niveis.map((x) => [f.variavel, x.nivel, x.referencia ? "Sim" : "Não", ...L(x), dois(x.rp), dois(x.rp_inf), dois(x.rp_sup),
        f.p === null ? null : Math.round(f.p * 10000) / 10000]))]);
  }
  const vars = pessoas.length ? Object.keys(pessoas[0].vars) : [];
  abas.push(["Base_por_Pessoa", ["codigo", "resultado", "municipio", "uf", "bairro", "data_coleta", "idade_anos", "sexo", "teste", ...vars],
    pessoas.map((p) => [p.id, p.res, p.municipio, p.uf, p.bairro, p.data, p.idade === null ? null : um(p.idade), p.sexo, p.teste, ...vars.map((v) => p.vars[v])])]);
  return abas;
}

export async function relatorioExcelRapida(rel, ctx, pessoas) {
  const ExcelJS = await carregarExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Pirajá";
  for (const [nome, cab, linhas] of abasRapida(rel, ctx, pessoas)) {
    const ws = wb.addWorksheet(nome, { views: [{ state: "frozen", ySplit: 1 }] });
    ws.addRow(cab);
    for (const l of linhas) ws.addRow(l);
    const h = ws.getRow(1);
    h.height = 26;
    h.eachCell((c) => {
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: MATA } };
      c.font = { name: "Calibri", bold: true, color: { argb: PAPEL } };
      c.alignment = { vertical: "middle", indent: 1 };
    });
    ws.eachRow((row, i) => {
      if (i === 1) return;
      row.eachCell((c) => {
        c.font = { name: "Calibri", size: 11 };
        c.border = { bottom: { style: "thin", color: { argb: LINHA } } };
        if (i % 2 === 0) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUP } };
        if (c.value instanceof Date) c.numFmt = "dd/mm/yyyy";
      });
    });
    ws.columns.forEach((c, i) => {
      let w = String(cab[i] ?? "").length;
      for (const l of linhas.slice(0, 300)) w = Math.max(w, String(l[i] ?? "").length);
      c.width = Math.min(nome === "Resumo" && i === 1 ? 100 : 48, Math.max(10, w + 2));
    });
    if (nome === "Resumo") ws.getColumn(2).alignment = { wrapText: true, vertical: "top" };
  }
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

// ------------------------------------------------------------------ PDF
const MM = 72 / 25.4;
const INK = "#1B2421", INK_SOFT = "#4E5B55", INK_FAINT = "#5E6963", MATA_H = "#11483D", LINE = "#DCD6C8", SAGE = "#A9C3B8";
const FONTES = {
  "InstrumentSans-Regular.ttf": "brand/fonts/InstrumentSans-Regular.ttf", "InstrumentSans-SemiBold.ttf": "brand/fonts/InstrumentSans-SemiBold.ttf",
  "Fraunces-Regular.ttf": "brand/fonts/Fraunces-Regular.ttf", "Fraunces-SemiBold.ttf": "brand/fonts/Fraunces-SemiBold.ttf",
};
const FONTS = {
  InstrumentSans: { normal: "InstrumentSans-Regular.ttf", bold: "InstrumentSans-SemiBold.ttf", italics: "InstrumentSans-Regular.ttf", bolditalics: "InstrumentSans-SemiBold.ttf" },
  Fraunces: { normal: "Fraunces-Regular.ttf", bold: "Fraunces-SemiBold.ttf", italics: "Fraunces-Regular.ttf", bolditalics: "Fraunces-SemiBold.ttf" },
};
async function binario(caminho) {
  const r = await fetch(caminho);
  if (!r.ok) throw new Error(`não foi possível carregar ${caminho}`);
  return new Uint8Array(await r.arrayBuffer());
}
function base64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
let _pdf = null;
async function pdfMake() {
  if (_pdf) return _pdf;
  if (!globalThis.pdfMake) await carregarScript("vendor/pdfmake.min.js");
  const vfs = {};
  for (const [nome, caminho] of Object.entries(FONTES)) vfs[nome] = base64(await binario(caminho));
  _pdf = { pdfMake: globalThis.pdfMake, vfs };
  return _pdf;
}
const P = (t, estilo = "body", extra = {}) => ({ text: t, style: estilo, ...extra });
const h2 = (t) => ({ text: t, style: "h2" });
const esp = (mm) => ({ text: "", margin: [0, 0, 0, mm * MM] });
function tab(cab, linhas, larguras) {
  if (!linhas.length) return P("Sem dados.");
  return {
    table: { headerRows: 1, widths: larguras, dontBreakRows: true,
      body: [cab.map((t) => ({ text: t, bold: true, color: INK_FAINT, fontSize: 8 })), ...linhas.map((l) => l.map((v) => ({ text: v === null || v === undefined ? "—" : String(v), color: INK, fontSize: 8 })))] },
    layout: { hLineWidth: (i, n) => (i === 0 || i === n.table.body.length ? 0 : i === 1 ? 0.9 : 0.4), hLineColor: (i) => (i === 1 ? SAGE : LINE),
      vLineWidth: () => 0, paddingLeft: () => 5, paddingRight: () => 5, paddingTop: () => 3.5, paddingBottom: () => 3.5 },
  };
}
const svgNo = (svg, mm) => ({ svg: textoBR(svg), width: mm * MM, font: "InstrumentSans" });

export async function relatorioPdfRapida(rel, ctx, mapa = null) {
  const { pdfMake: pm, vfs } = await pdfMake();
  let logo = null, parceiros = null;
  try { logo = "data:image/png;base64," + base64(await binario("brand/piraja-simbolo-cor.png")); } catch { logo = null; }
  try { parceiros = await Promise.all(LOGOS_PARCEIROS.map(async (c) => "data:image/png;base64," + base64(await binario(c)))); } catch { parceiros = null; }
  const g = rel.geral, c = [];
  c.push({ columns: [
    { width: "*", columns: [...(logo ? [{ image: logo, width: 12 * MM }] : []),
      { stack: [{ text: "Pirajá", style: "title" }, { text: "ANÁLISE RÁPIDA", fontSize: 7.5, bold: true, color: "#9C4A2F", characterSpacing: 1 }], margin: [3 * MM, 0, 0, 0] }] },
    ...(parceiros ? [{ width: 13 * MM, image: parceiros[0], fit: [13 * MM, 16 * MM] }, { width: 30 * MM, image: parceiros[1], fit: [30 * MM, 9.6 * MM], margin: [3 * MM, 3.4 * MM, 0, 0] }] : []),
  ] });
  c.push(esp(3), { canvas: [{ type: "line", x1: 0, y1: 0, x2: 174 * MM, y2: 0, lineWidth: 1.4, lineColor: MATA_H }] }, esp(4));
  c.push({ text: ctx.grupo || "Relatório da análise", style: "title" }, esp(1));
  c.push(P(`${ctx.arquivo} · gerado em ${agoraTexto()} · ${g.total} pessoas · ${g.n} com resultado · ${rel.municipios.length} município(s)` +
    (rel.tempo ? ` · coletas de ${dataBR(rel.tempo.inicio)} a ${dataBR(rel.tempo.fim)}` : ""), "small"), esp(4));
  c.push({ columns: [
    { width: 58 * MM, stack: [{ text: ctx.rotulo.toUpperCase(), fontSize: 7.5, bold: true, color: INK_FAINT, characterSpacing: 0.8 },
      { text: pct(g.prev), font: "Fraunces", bold: true, fontSize: 26, color: "#9C4A2F" },
      { text: `IC 95%: ${icTxt(g.ic95_inf, g.ic95_sup)} · ${g.k} de ${g.n}`, style: "small" }] },
    { width: "*", stack: [P(frasePrincipal(rel, ctx)), ...(g.semResultado ? [esp(1), P(`${g.semResultado} pessoa(s) sem resultado ficaram fora do denominador.`, "small")] : [])] },
  ], columnGap: 6 * MM });
  const d = destaques(rel);
  if (d.length) { c.push(h2("Destaques")); c.push({ ul: d.map((t) => P(t)) }); }

  c.push(h2(`${ctx.medida} por município`));
  c.push(tab(["Município", "UF", "Pessoas", "Positivos", "%", "IC 95%"], rel.municipios.map((r) => [r.municipio, r.uf, r.n_pacientes, r.n_positivos, pct(r.prevalencia), icTxt(r.ic95_inf, r.ic95_sup)]),
    ["*", 14 * MM, 18 * MM, 18 * MM, 16 * MM, 28 * MM]));
  if (mapa) c.push(esp(4), { stack: [{ text: "Mapa", style: "h3" }, { image: mapa.dataUrl, width: 172 * MM }], unbreakable: true });
  if (rel.bairros.length) {
    const b = rel.bairros.filter((r) => r.n_pacientes >= 5);
    c.push(h2(`${ctx.medida} por bairro`), P(`Bairros com pelo menos 5 pessoas (${b.length} de ${rel.bairros.length}); a lista completa está no Excel.`, "small"), esp(1));
    c.push(tab(["Bairro", "Município", "Pessoas", "Positivos", "%", "IC 95%"], b.map((r) => [r.bairro, r.municipio, r.n_pacientes, r.n_positivos, pct(r.prevalencia), icTxt(r.ic95_inf, r.ic95_sup)]),
      ["*", 40 * MM, 16 * MM, 16 * MM, 14 * MM, 26 * MM]));
  }
  if (rel.idade) {
    c.push(h2(`${ctx.medida} por faixa etária`));
    c.push(svgNo(pontosIC(rel.idade.linhas.map((l) => ({ rotulo: l.faixa, valores: [l.n ? { v: l.prev, inf: l.ic95_inf, sup: l.ic95_sup } : null] })),
      [{ rotulo: ctx.medida, cor: COR.COBRE }], { largura: 640, tituloX: `${ctx.medida} (%) com IC 95%` }), 150));
    c.push(esp(2), tab(["Faixa etária", "Pessoas", "Positivos", "%", "IC 95%"], rel.idade.linhas.map((l) => [l.faixa, l.n, l.k, pct(l.prev), icTxt(l.ic95_inf, l.ic95_sup)]), ["*", 20 * MM, 20 * MM, 16 * MM, 30 * MM]));
    if (rel.idade.tendencia && rel.idade.tendencia.p_valor !== null) c.push(esp(1), P(`Tendência com a idade (Cochran-Armitage): ${pTxt(rel.idade.tendencia.p_valor)}.`, "small"));
  }
  if (rel.sexo && rel.sexo.linhas.length) {
    c.push(h2(`${ctx.medida} por sexo`));
    c.push(tab(["Sexo", "Pessoas", "Positivos", "%", "IC 95%"], rel.sexo.linhas.map((l) => [l.sexo, l.n, l.k, pct(l.prev), icTxt(l.ic95_inf, l.ic95_sup)]), ["*", 20 * MM, 20 * MM, 16 * MM, 30 * MM]));
  }
  if (rel.tempo) {
    const t = rel.tempo;
    c.push(h2("Positivos por semana epidemiológica"));
    c.push(svgNo(colunas([{ cor: COR.COBRE, barras: t.semanas.map((s) => ({ rotulo: `SE ${s.se}`, valor: s.k, texto: t.semanas.length <= 20 ? String(s.k) : "" })) }],
      { largura: 680, altura: 260, tituloY: "Positivos" }), 170));
    c.push(esp(1), P("Mais positivos numa semana pode ser só mais gente testada: veja o número de testados por semana no Excel.", "small"));
  }
  if (rel.porTeste) {
    c.push(h2("Por teste ou agravo"));
    c.push(tab(["Teste", "Pessoas", "Positivos", "%", "IC 95%"], rel.porTeste.map((l) => [l.teste, l.n, l.k, pct(l.prev), icTxt(l.ic95_inf, l.ic95_sup)]), ["*", 20 * MM, 20 * MM, 16 * MM, 30 * MM]));
  }
  if (rel.fatores.length) {
    c.push(h2("Fatores associados"));
    c.push(P(`Razão de ${ctx.medida.toLowerCase()}s (RP) de cada categoria em relação à mais frequente, com IC 95% (Katz). Associação não é causa.`, "small"), esp(1));
    c.push(tab(["Variável", "Categoria", "Pessoas", "%", "RP (IC 95%)", "p"], rel.fatores.flatMap((f) => f.niveis.map((x, i) => [i ? "" : f.variavel, String(x.nivel), x.n, pct(x.prev),
      x.referencia ? "referência" : `${n2(x.rp)} (${n2(x.rp_inf)}–${n2(x.rp_sup)})`, i ? "" : pTxt(f.p)])), [34 * MM, "*", 16 * MM, 14 * MM, 34 * MM, 20 * MM]));
  }
  c.push(esp(6), { canvas: [{ type: "line", x1: 0, y1: 0, x2: 174 * MM, y2: 0, lineWidth: 0.8, lineColor: LINE }] }, esp(3));
  c.push(P("Nota metodológica: cada pessoa conta uma vez (o mesmo código em mais de uma linha é positivo se algum resultado foi positivo). " +
    "Resultados inconclusivos, inválidos ou vazios ficam fora do denominador. IC 95% pelo método de Wilson; razões de prevalência com IC de Katz; " +
    "qui-quadrado de independência; tendência pela idade com Cochran-Armitage. Semana epidemiológica de domingo a sábado, com a semana 1 contendo o dia 4 de janeiro. " +
    (ctx.escolha === "planejada" ? "As pessoas foram escolhidas por amostra planejada ou são o grupo inteiro: o número vale para esse grupo."
      : "As pessoas procuraram o serviço ou foram notificadas: a positividade não estima a frequência na população."), "small"));
  const dd = {
    pageSize: "A4", pageMargins: [18 * MM, 18 * MM, 18 * MM, 16 * MM],
    info: { title: "Relatório da Análise rápida — Pirajá", creator: "Pirajá", producer: "Pirajá (pdfmake)" },
    defaultStyle: { font: "InstrumentSans", fontSize: 9.5, color: INK_SOFT, lineHeight: 1.25 },
    styles: {
      title: { font: "Fraunces", bold: true, fontSize: 20, color: MATA_H },
      h2: { font: "Fraunces", bold: true, fontSize: 13.5, color: MATA_H, margin: [0, 14, 0, 6] },
      h3: { font: "Fraunces", bold: true, fontSize: 11.5, color: MATA_H, margin: [0, 6, 0, 4] },
      body: { fontSize: 9.5, color: INK_SOFT, lineHeight: 1.3 }, small: { fontSize: 8, color: INK_FAINT, lineHeight: 1.25 },
    },
    footer: (a, t) => ({ text: `Pirajá · Análise rápida — página ${a} de ${t}`, alignment: "right", fontSize: 7, color: INK_FAINT, margin: [0, 18, 18 * MM, 0] }),
    content: c,
  };
  return new Promise((res, rej) => {
    try { pm.createPdf(dd, null, FONTS, vfs).getBuffer((b) => res(new Uint8Array(b))); } catch (e) { rej(e); }
  });
}
