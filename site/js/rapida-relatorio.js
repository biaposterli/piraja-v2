// Relatório da Análise rápida (na tela): abas Visão geral, Território, Faixa etária e sexo,
// Ao longo do tempo, Fatores e Exportar. Usa os mesmos gráficos e tabelas do Entero.
import { esc, literal } from "./util.js";
import { grafico, secaoTitulo, subTitulo, metrica, info, expansivel } from "./relatorio.js";
import { pontosIC, colunas, funil, floresta, barrasH, COR } from "./graficos.js";
import { tabela, comIC } from "./tabelas.js";
import { limiteFunil, N_MIN_FUNIL } from "./padroes.js";
import { PRESETS, cortesDoPreset } from "./idade.js";
import { icones } from "./ilustracoes.js";

export const pct = (v) => (v === null || v === undefined ? "—" : `${Number(v).toFixed(1).replace(".", ",")}%`);
export const icTxt = (a, b) => (a === null || a === undefined ? "—" : `${String(a).replace(".", ",")}–${String(b).replace(".", ",")}%`);
export const n2 = (v) => (v === null || v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(2).replace(".", ","));
export const pTxt = (p) => (p === null || p === undefined ? "—" : p < 0.001 ? "p < 0,001" : `p = ${p.toFixed(3).replace(".", ",")}`);
export const milhar = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202F");
export const dataBR = (d) => (d ? `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}` : "—");

/** Frase principal do relatório (tela, PDF e Excel). */
export function frasePrincipal(rel, ctx) {
  const g = rel.geral;
  const grupo = ctx.grupo ? ctx.grupo : "o grupo testado";
  const emGrupo = ctx.grupo ? `no grupo estudado (${grupo})` : "no grupo testado";
  const num = `${pct(g.prev)} (IC 95% ${icTxt(g.ic95_inf, g.ic95_sup)}; ${milhar(g.k)} de ${milhar(g.n)})`;
  if (ctx.escolha === "planejada") {
    return `Prevalência de ${num} ${emGrupo}. O número vale para esse grupo; para estendê-lo a outra população, a amostra precisa representá-la.`;
  }
  return `Positividade de ${num} entre as pessoas testadas${ctx.grupo ? ` (${grupo})` : ""}. ` +
    "Mostra quantos testados deram positivo, não a frequência na população: quem procura o teste costuma ter mais motivo para estar positivo.";
}

/** Destaques em linguagem simples (maiores valores com IC que não cruza o geral). */
export function destaques(rel) {
  const g = rel.geral, out = [];
  const acima = (l) => l.n >= 10 && l.ic95_inf !== null && l.ic95_inf > g.prev;
  const mun = rel.municipios.filter((m) => m.n_pacientes >= 10 && m.ic95_inf > g.prev).map((m) => `${m.municipio} (${pct(m.prevalencia)})`);
  if (mun.length) out.push(`Acima do conjunto, mesmo considerando o IC 95%: ${mun.slice(0, 5).join(", ")}.`);
  if (rel.idade) {
    const f = rel.idade.linhas.filter(acima).map((l) => `${l.faixa} (${pct(l.prev)})`);
    if (f.length) out.push(`Faixas etárias acima do conjunto: ${f.join(", ")}.`);
  }
  for (const fz of rel.fatores) {
    if (fz.p === null || fz.p >= 0.05) continue;
    const alto = fz.niveis.filter((x) => !x.referencia && x.rp_inf > 1).map((x) => x.nivel);
    const ref = fz.niveis.find((x) => x.referencia).nivel;
    if (alto.length) out.push(`${fz.variavel}: maior em ${alto.join(", ")} do que em ${ref} (${pTxt(fz.p)}).`);
  }
  return out;
}

const COLS_T = (nivel, pessoasRot) => [
  ...(nivel === "bairro" ? [{ k: "bairro", t: "Bairro", literal: true }] : []), { k: "municipio", t: "Município", literal: true }, { k: "uf", t: "UF" },
  { k: "n_pacientes", t: pessoasRot, tipo: "int" }, { k: "n_positivos", t: "Positivos", tipo: "int" },
  { k: "prevalencia", t: "%", tipo: "pct" }, { k: "ic", t: "IC 95%" }];

function abaGeral(rel, ctx) {
  const g = rel.geral;
  let h = `<div class="pj-secao">${secaoTitulo("Resumo")}<div class="pj-cols c3">` +
    metrica(ctx.rotulo, pct(g.prev), `IC 95%: ${icTxt(g.ic95_inf, g.ic95_sup)} · ${milhar(g.k)} de ${milhar(g.n)}`,
      "Pessoas com resultado positivo divididas pelas pessoas com resultado (positivo ou negativo). IC 95% pelo método de Wilson.") +
    metrica("Pessoas com resultado", milhar(g.n), `${milhar(g.total)} pessoas na planilha`) +
    metrica("Sem resultado", milhar(g.semResultado), "inconclusivo, inválido ou vazio: fora do denominador") + `</div>`;
  h += `<div class="pj-alerta info"><b>Como ler:</b> ${esc(frasePrincipal(rel, ctx))}</div>`;
  const d = destaques(rel);
  if (d.length) h += `<div class="pj-secao">${subTitulo("Destaques")}<ul class="pj-notas">${d.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`;
  const av = ctx.avisos, notas = [];
  if (av.repetidos) notas.push(`${av.repetidos} linha(s) repetiam o código de uma pessoa: cada pessoa contou uma vez (positiva se algum resultado foi positivo).`);
  if (av.semId) notas.push(`${av.semId} linha(s) sem código: cada uma contou como uma pessoa.`);
  if (av.semMunicipio) notas.push(`${av.semMunicipio} pessoa(s) sem município: entram no total, ficam fora do território.`);
  if (av.datasInvalidas) notas.push(`${av.datasInvalidas} data(s) de coleta impossíveis ficaram sem data.`);
  if (av.idadesInvalidas) notas.push(`${av.idadesInvalidas} idade(s) impossíveis (abaixo de 0 ou acima de 120 anos) ficaram sem idade.`);
  if (notas.length) h += `<ul class="pj-notas">${notas.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
  h += `</div>`;
  if (rel.porTeste) {
    const max = Math.max(10, ...rel.porTeste.map((t) => t.ic95_sup || 0)) * 1.1;
    h += `<div class="pj-secao">${secaoTitulo("Por teste ou agravo", "Cada teste com as suas próprias pessoas: quem fez dois testes aparece nos dois.")}` +
      grafico((w) => barrasH(rel.porTeste.map((t) => ({ rotulo: t.teste, valor: t.prev || 0, cor: COR.COBRE, texto: pct(t.prev),
        dica: `${t.teste}\n${t.k} de ${t.n} (${pct(t.prev)})\nIC 95%: ${icTxt(t.ic95_inf, t.ic95_sup)}` })), { largura: Math.min(w, 760), xmax: max, tituloX: `${ctx.medida} (%)` })) +
      tabela([{ k: "teste", t: "Teste ou agravo", literal: true }, { k: "n", t: "Pessoas", tipo: "int" }, { k: "k", t: "Positivos", tipo: "int" },
        { k: "prev", t: "%", tipo: "pct" }, { k: "ic", t: "IC 95%" }], rel.porTeste.map((t) => ({ ...t, ic: icTxt(t.ic95_inf, t.ic95_sup) }))) + `</div>`;
  }
  return h;
}

function cartaoMapa(medida) {
  return `<div class="pj-cartao-mapa" id="cartao-mapa"><div class="ilus">${icones.mapa("#F4F1EA")}</div>` +
    `<div class="txt"><div class="tit">Mapa da ${esc(medida.toLowerCase())}</div>` +
    `<p>Veja no mapa onde estão os positivos, por município ou por bairro de moradia. Sai uma figura pronta para artigo (PNG ou TIFF, 300 dpi) e um mapa interativo para explorar.</p>` +
    `<label class="pj-toggle pj-toggle-grande"><input type="checkbox" id="mapa-on"> <span data-rotulo-mapa>Gerar mapa</span></label></div></div>` +
    `<div id="painel-mapa"></div>`;
}

function abaTerritorio(rel, ctx) {
  if (!rel.municipios.length) return info("Nenhuma pessoa com município e resultado.");
  let h = `<div class="pj-secao">${secaoTitulo(`${ctx.medida} por território (moradia)`, "Pessoas com resultado, agrupadas pelo município e bairro onde moram. IC 95% pelo método de Wilson.")}`;
  h += cartaoMapa(ctx.medida);
  const pequenos = rel.municipios.filter((r) => r.n_pacientes < 10).length;
  const tm = tabela(COLS_T("municipio", "Pessoas"), comIC(rel.municipios));
  if (rel.bairros.length) {
    h += `<div class="pj-abas simples" role="tablist" data-grupo="terr">` +
      `<button class="pj-aba" role="tab" aria-selected="true" data-aba="terr-mun">Por município</button>` +
      `<button class="pj-aba" role="tab" aria-selected="false" data-aba="terr-bai">Por bairro</button></div>` +
      `<div data-painel="terr-mun" data-grupo="terr">${tm}</div>` +
      `<div data-painel="terr-bai" data-grupo="terr" hidden>${tabela(COLS_T("bairro", "Pessoas"), comIC(rel.bairros))}</div>`;
  } else h += subTitulo("Por município") + tm;
  if (pequenos) h += `<div class="pj-legenda">${pequenos} município(s) com menos de 10 pessoas: o número é pouco preciso (veja a largura do IC 95%).</div>`;
  h += `</div>`;
  const f = rel.funil;
  h += `<div class="pj-secao">${secaoTitulo("Municípios em relação ao conjunto", "Cada ponto é um município. A faixa clara mostra até onde o número pode variar só por acaso, dado o número de pessoas (limites binomiais exatos de 95%); as linhas finas, o limite de 99,8%. Municípios fora da faixa dificilmente se explicam pelo acaso.")}`;
  if (!f.suficiente) h += info(`São necessários pelo menos 3 municípios com ${N_MIN_FUNIL} ou mais pessoas (há ${f.nOk}).`);
  else {
    const pts = f.pontos.map((p) => ({ ...p, dica: `${p.nome}\n${p.k} de ${p.n} (${pct(p.prev)})\n${p.situacao}` }));
    h += grafico((w) => funil(pts, f.p0, (n, q) => limiteFunil(n, f.p0 / 100, q),
      { largura: Math.min(w, 820), altura: 340, tituloX: "Nº de pessoas com resultado", tituloY: `${ctx.medida} (%)` }));
    const fora = f.pontos.filter((p) => p.f998);
    h += `<div class="pj-nota"><p>${fora.length ? `<b>${fora.length} município(s) fora da faixa de 99,8%:</b> ${fora.map((p) => `${esc(p.nome)} (${pct(p.prev)}, ${p.f998})`).join("; ")}.` : "Nenhum município fora da faixa de 99,8%."}</p></div>`;
    if (f.fora) h += `<div class="pj-legenda">${f.fora} município(s) com menos de ${N_MIN_FUNIL} pessoas ficaram fora.</div>`;
  }
  return h + `</div>`;
}

function seletorFaixas(ctx) {
  const atual = ctx.cortes ? ctx.cortes.join() : "";
  const ops = [`<option value=""${atual ? "" : " selected"}>Automáticas</option>`,
    ...PRESETS.map((p) => { const c = cortesDoPreset(p, ctx.infoIdade).join(); return `<option value="${c}"${c === atual ? " selected" : ""}>${esc(p.nome)}</option>`; })];
  return `<label class="pj-campo" style="max-width:340px"><span>Faixas etárias</span><select data-campo="faixas">${ops.join("")}</select></label>`;
}

function abaIdadeSexo(rel, ctx) {
  let h = "";
  if (rel.idade) {
    const d = rel.idade;
    h += `<div class="pj-secao">${secaoTitulo(`${ctx.medida} por faixa etária`, "Idade calculada pela data de nascimento e a data da coleta, ou lida da coluna de idade.")}` + seletorFaixas(ctx);
    if (d.nSemIdade) h += `<div class="pj-legenda">${d.nSemIdade} pessoa(s) sem idade ficaram fora desta seção.</div>`;
    h += grafico((w) => pontosIC(d.linhas.map((l) => ({ rotulo: l.faixa, valores: [l.n ? { v: l.prev, inf: l.ic95_inf, sup: l.ic95_sup, dica: `${l.faixa}\n${l.k} de ${l.n} (${pct(l.prev)})\nIC 95%: ${icTxt(l.ic95_inf, l.ic95_sup)}` } : null] })),
      [{ rotulo: ctx.medida, cor: COR.COBRE }], { largura: Math.min(w, 760), tituloX: `${ctx.medida} (%) com IC 95%` }));
    h += tabela([{ k: "faixa", t: "Faixa etária" }, { k: "n", t: "Pessoas", tipo: "int" }, { k: "k", t: "Positivos", tipo: "int" }, { k: "prev", t: "%", tipo: "pct" }, { k: "ic", t: "IC 95%" }],
      d.linhas.map((l) => ({ ...l, ic: icTxt(l.ic95_inf, l.ic95_sup) })), { ordenavel: false });
    if (d.tendencia && d.tendencia.p_valor !== null) {
      h += `<div class="pj-legenda">Tendência com a idade (Cochran-Armitage): ${pTxt(d.tendencia.p_valor)}${d.tendencia.p_valor < 0.05 ? (d.tendencia.estatistica_z > 0 ? ", aumenta com a idade" : ", diminui com a idade") : ""}.</div>`;
    }
    h += `</div>`;
  }
  if (rel.sexo && rel.sexo.linhas.length) {
    const s = rel.sexo;
    h += `<div class="pj-secao">${secaoTitulo(`${ctx.medida} por sexo`)}` +
      grafico((w) => pontosIC(s.linhas.map((l) => ({ rotulo: l.sexo, valores: [{ v: l.prev, inf: l.ic95_inf, sup: l.ic95_sup, dica: `${l.sexo}\n${l.k} de ${l.n} (${pct(l.prev)})` }] })),
        [{ rotulo: ctx.medida, cor: COR.COBRE }], { largura: Math.min(w, 760), tituloX: `${ctx.medida} (%) com IC 95%` })) +
      tabela([{ k: "sexo", t: "Sexo" }, { k: "n", t: "Pessoas", tipo: "int" }, { k: "k", t: "Positivos", tipo: "int" }, { k: "prev", t: "%", tipo: "pct" }, { k: "ic", t: "IC 95%" }],
        s.linhas.map((l) => ({ ...l, ic: icTxt(l.ic95_inf, l.ic95_sup) })), { ordenavel: false });
    if (s.nSemSexo) h += `<div class="pj-legenda">${s.nSemSexo} pessoa(s) sem sexo informado ficaram fora.</div>`;
    h += `</div>`;
  }
  return h || info("A planilha não tem idade, data de nascimento nem sexo.");
}

function abaTempo(rel, ctx) {
  const t = rel.tempo;
  if (!t) return info("A planilha não tem data da coleta.");
  const rot = (s) => `SE ${s.se}${t.semanas[0].ano !== t.semanas[t.semanas.length - 1].ano ? `/${String(s.ano).slice(2)}` : ""}`;
  let h = `<div class="pj-secao">${secaoTitulo("Positivos por semana epidemiológica", `Semana epidemiológica da data da coleta (domingo a sábado). Coletas de ${dataBR(t.inicio)} a ${dataBR(t.fim)}.`)}`;
  h += grafico((w) => colunas([{ cor: COR.COBRE, barras: t.semanas.map((s) => ({ rotulo: rot(s), valor: s.k, texto: t.semanas.length <= 20 ? String(s.k) : "",
    dica: `${rot(s)} de ${s.ano}\n${s.k} positivos de ${s.n} testados${s.n ? ` (${pct(s.prev)})` : ""}` })) }],
  { largura: Math.min(w, 980), altura: 300, tituloY: "Positivos" }));
  h += expansivel("Tabela por semana, com o número de testados e a " + ctx.medida.toLowerCase(), tabela([
    { k: "rot", t: "Semana" }, { k: "ano", t: "Ano" }, { k: "n", t: "Testados", tipo: "int" }, { k: "k", t: "Positivos", tipo: "int" },
    { k: "prev", t: "%", tipo: "pct" }, { k: "ic", t: "IC 95%" }], t.semanas.map((s) => ({ ...s, rot: rot(s), ic: icTxt(s.ic95_inf, s.ic95_sup) })), { ordenavel: false, altura: 420 }));
  if (t.nSemData) h += `<div class="pj-legenda">${t.nSemData} pessoa(s) sem data da coleta ficaram fora.</div>`;
  h += `<div class="pj-legenda">Mais positivos numa semana pode ser só mais gente testada: compare com a coluna de testados.</div>`;
  return h + `</div>`;
}

function abaFatores(rel, ctx) {
  if (!rel.fatores.length) {
    return info(`Nenhuma variável para comparar. Entram sexo, faixa etária e as colunas marcadas como "Outra variável", com 2 a 8 categorias e pelo menos 20 pessoas com resultado.`);
  }
  const linhas = rel.fatores.flatMap((f) => [{ cabecalho: f.variavel },
    ...f.niveis.map((x) => (x.referencia ? { rotulo: String(x.nivel), ref: true }
      : { rotulo: String(x.nivel), v: x.rp, inf: x.rp_inf, sup: x.rp_sup, dica: `${f.variavel} = ${x.nivel}\n${x.k} de ${x.n} (${pct(x.prev)})\nRP: ${n2(x.rp)} (IC 95% ${n2(x.rp_inf)}–${n2(x.rp_sup)})` }))]);
  let h = `<div class="pj-secao">${secaoTitulo("Fatores associados", `Razão de ${ctx.medida.toLowerCase()}s (RP) de cada categoria em relação à mais frequente (referência), com IC 95% pelo método de Katz. Associação não é causa: as variáveis podem estar ligadas entre si.`)}`;
  h += grafico((w) => floresta(linhas, { largura: Math.min(w, 860), rotuloValor: "RP (IC 95%)" }));
  h += `<div class="pj-legenda">Quadrado = estimativa; linha = IC 95%; linha tracejada = 1 (sem diferença). □ = categoria de referência.</div>`;
  for (const f of rel.fatores) {
    h += expansivel(`${f.variavel} — ${pTxt(f.p)} (qui-quadrado, ${f.gl} gl)`, tabela([
      { k: "nivel", t: "Categoria", literal: true }, { k: "n", t: "Pessoas", tipo: "int" }, { k: "k", t: "Positivos", tipo: "int" },
      { k: "prev", t: "%", tipo: "pct" }, { k: "ic", t: "IC 95%" }, { k: "rpTxt", t: "RP (IC 95%)" }],
    f.niveis.map((x) => ({ ...x, ic: icTxt(x.ic95_inf, x.ic95_sup), rpTxt: x.referencia ? "referência" : `${n2(x.rp)} (${n2(x.rp_inf)}–${n2(x.rp_sup)})` })), { ordenavel: false }) +
      (f.esperadoBaixo ? `<div class="pj-legenda">Alguma casela tem valor esperado abaixo de 5: o p do qui-quadrado é aproximado.</div>` : ""));
  }
  return h + `</div>`;
}

function abaExportar() {
  return `<div class="pj-secao">${secaoTitulo("Baixe o relatório")}<div class="pj-cols c2 pj-exportar">` +
    `<div class="pj-metrica"><div class="pj-secao-sub">PDF</div><p class="pj-texto">Relatório formatado, para imprimir ou enviar. Se você gerar o mapa na aba Território, ele entra também.</p>` +
    `<button class="pj-btn" type="button" data-acao="baixar-pdf">${icones.baixar("#F4F1EA", "#F4F1EA")} Baixar relatório em PDF</button>` +
    `<div class="pj-legenda" id="nota-mapa-pdf" style="margin-top:10px"></div></div>` +
    `<div class="pj-metrica"><div class="pj-secao-sub">Excel</div><p class="pj-texto">Todas as tabelas em abas separadas e a base por pessoa, prontas para outras análises.</p>` +
    `<button class="pj-btn" type="button" data-acao="baixar-excel">${icones.baixar("#F4F1EA", "#F4F1EA")} Baixar relatório em Excel</button></div>` +
    `</div></div>`;
}

/** HTML do relatório. ctx: { medida, rotulo, escolha, grupo, avisos, arquivo, cortes, infoIdade, abaRel } */
export function htmlRelatorio(rel, ctx) {
  const abas = [
    ["geral", "Visão geral", icones.visao()],
    ["territorio", "Território", icones.mapa()],
    ...(rel.idade || rel.sexo ? [["idade", "Faixa etária e sexo", icones.paciente()]] : []),
    ...(rel.tempo ? [["tempo", "Ao longo do tempo", icones.criterios()]] : []),
    ["fatores", "Fatores", icones.criterios()],
    ["dados", "Exportar", icones.baixar()],
  ];
  const conteudo = { geral: abaGeral(rel, ctx), territorio: abaTerritorio(rel, ctx), idade: abaIdadeSexo(rel, ctx), tempo: abaTempo(rel, ctx),
    fatores: abaFatores(rel, ctx), dados: abaExportar() };
  const atual = abas.some(([id]) => `rel-${id}` === ctx.abaRel) ? ctx.abaRel : "rel-geral";
  let h = `<section class="pj-passo" id="passo-relatorio"><div class="pj-step"><div class="badge">5</div><h2>${esc(ctx.grupo || "Relatório da análise")}</h2></div>` +
    `<div class="pj-legenda pj-rel-sub">${literal(ctx.arquivo)} · ${milhar(rel.geral.total)} pessoas · ${milhar(rel.geral.n)} com resultado · ${rel.municipios.length} município(s)` +
    `${rel.tempo ? ` · coletas de ${dataBR(rel.tempo.inicio)} a ${dataBR(rel.tempo.fim)}` : ""} · <a href="#" data-acao="ir-escolha">${esc(ctx.rotulo)}</a></div>`;
  h += `<div class="pj-abas-barra"><label class="pj-abas-select"><span>Seção do relatório</span>` +
    `<select data-sel-aba="rel" aria-label="Seção do relatório">${abas.map(([id, t]) => `<option value="rel-${id}"${`rel-${id}` === atual ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>` +
    `<div class="pj-abas-rolagem"><div class="pj-abas" role="tablist" data-grupo="rel">` + abas.map(([id, t, ic]) =>
    `<button class="pj-aba" role="tab" aria-selected="${`rel-${id}` === atual}" data-aba="rel-${id}">${ic}${esc(t)}</button>`).join("") + `</div></div></div>`;
  h += abas.map(([id]) => `<div data-painel="rel-${id}" data-grupo="rel"${`rel-${id}` === atual ? "" : " hidden"}>${conteudo[id]}</div>`).join("");
  return h + `</section>`;
}
