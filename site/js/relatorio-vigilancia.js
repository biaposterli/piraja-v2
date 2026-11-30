// Blocos do relatório ligados à vigilância (vigilancia.js): leitura em
// linguagem simples, grupos de parasitos e faixas de decisão, intensidade,
// métodos pelo que cada um procura e fatores associados.

import { esc, nomeCientificoHtml, literal } from "./util.js";
import { tabela } from "./tabelas.js";
import { secaoTitulo, subTitulo, info, expansivel, grafico } from "./relatorio.js";
import { floresta, pontosIC, COR } from "./graficos.js";
import { n1, n2, pctBR, icBR, pBR, pTexto, ROTULO_ALVO } from "./vigilancia.js";

const ajuda = (txt) => `<span class="pj-ajuda" tabindex="0" data-dica="${esc(txt)}" aria-label="${esc(txt)}">?</span>`;
let _seq = 0;
// milhar com espaço fino (o ponto viraria vírgula decimal na conversão para pt-BR)
const milhar = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
const novoGrupo = (pref) => `${pref}${++_seq}`;

/** Abas simples (mesmo mecanismo das outras abas do relatório). */
function abasSimples(itens, pref) {
  const g = novoGrupo(pref);
  return `<div class="pj-abas simples" role="tablist" data-grupo="${g}">` +
    itens.map((it, i) => `<button class="pj-aba" type="button" role="tab" aria-selected="${i === 0}" data-aba="${g}-${it.id}">${esc(it.titulo)}</button>`).join("") +
    `</div>` + itens.map((it, i) => `<div data-painel="${g}-${it.id}" data-grupo="${g}"${i ? " hidden" : ""}>${it.html}</div>`).join("");
}

// ---------------------------------------------------------------- leitura rápida
export function blocoLeitura(v) {
  if (!v || !v.textos) return "";
  const t = v.textos;
  // uma frase por item, com os números em negrito; no celular, mostra 3 itens e "Ler tudo"
  // negrito só nos números principais: fora de parênteses e de aspas (IC e nomes de faixa ficam normais)
  const destacar = (p) => {
    let fora = "", dentro = 0, aspas = false, out = "";
    const flush = () => { out += esc(fora).replace(/(\d+(?:,\d+)?%|\b\d+ de \d+\b|\b\d+ em cada 10\b)/g, "<b>$1</b>"); fora = ""; };
    for (const ch of String(p)) {
      if (!dentro && !aspas && (ch === "(" || ch === "\"")) { flush(); }
      if (dentro || aspas || ch === "(" || ch === "\"") out += esc(ch); else fora += ch;
      if (ch === "(") dentro++;
      else if (ch === ")" && dentro) dentro--;
      else if (ch === "\"" ) aspas = !aspas;
    }
    flush();
    return out;
  };
  const painel = (paras, extra = "") =>
    `<div class="pj-leitura-texto recolhido" data-copiavel><ul class="pj-leitura-itens">${paras.map((p) => `<li>${destacar(p)}</li>`).join("")}</ul>${extra}</div>` +
    `<div class="pj-leitura-acoes">${paras.length > 3 || extra ? `<button class="pj-btn sec peq pj-ler-tudo" type="button" data-acao="ler-tudo" aria-expanded="false">Ler tudo</button>` : ""}` +
    `<button class="pj-btn sec peq" type="button" data-acao="copiar-texto">Copiar texto</button></div>`;
  const dicas = t.comunidade.dicas.length
    ? `<p class="pj-leitura-dicas-tit">Como se proteger</p><ul class="pj-leitura-dicas">${t.comunidade.dicas.map((d) => `<li>${esc(d)}</li>`).join("")}</ul>` : "";
  return `<div class="pj-secao pj-leitura">` + secaoTitulo("Leitura rápida",
    "O mesmo resultado contado para três públicos. Os textos são montados a partir dos números deste relatório, com frases-modelo, sem inteligência artificial: o que está escrito é sempre o que foi calculado. Copie e adapte ao seu contexto.") +
    abasSimples([
      { id: "gestao", titulo: "Para a gestão", html: painel(t.gestao.paragrafos) },
      { id: "pesquisa", titulo: "Para artigo", html: painel(t.pesquisa.paragrafos) },
      { id: "comunidade", titulo: "Para escolas e famílias", html: painel(t.comunidade.paragrafos, dicas) },
    ], "leit") + `</div>`;
}

// ---------------------------------------------------------------- grupos e faixas de decisão
function regua(g) {
  const ref = g.ref;
  const max = 100;
  const pos = (x) => `${Math.max(0, Math.min(100, (100 * x) / max)).toFixed(2)}%`;
  let ini = 0;
  const seg = ref.faixas.map((f, i) => {
    const fim = Math.min(f.ate, max);
    const s = `<span class="seg n${i}" style="left:${pos(ini)};width:${pos(fim - ini)}" title="${esc(`${f.rotulo}: ${f.acao}`)}"></span>`;
    ini = fim;
    return s;
  }).join("");
  const marcas = ref.faixas.slice(0, -1).map((f) => `<span class="marca" style="left:${pos(f.ate)}">${f.ate}%</span>`).join("");
  const ic = g.ic95_inf !== null ? `<span class="ic" style="left:${pos(g.ic95_inf)};width:${pos(g.ic95_sup - g.ic95_inf)}"></span>` : "";
  return `<div class="pj-regua" role="img" aria-label="${esc(`${g.titulo}: ${pctBR(g.prev)}, faixa ${g.faixa.rotulo}`)}">${seg}${ic}` +
    `<span class="ponto" style="left:${pos(g.prev)}" data-dica="${esc(`${pctBR(g.prev)} (IC 95%: ${icBR(g.ic95_inf, g.ic95_sup)})`)}"></span>${marcas}</div>`;
}

function cartaoGrupo(g) {
  // título em cima, número grande embaixo (largura total), espécies em etiquetas
  const etiquetas = g.componentes
    ? g.componentes.map((c) => `<span class="pj-etq">${nomeCientificoHtml(c.nome)} <b>${pctBR(c.prev)}</b></span>`).join("")
    : String(g.subtitulo).split(", ").map((n) => `<span class="pj-etq">${nomeCientificoHtml(n)}</span>`).join("");
  let h = `<div class="pj-grupo${g.ref ? " com-ref" : ""}">` +
    `<div class="tit">${esc(g.titulo)}</div>` +
    `<div class="num"><span class="val">${pctBR(g.prev)}</span><span class="leg">${g.k} de ${g.n} pacientes<br>IC 95%: ${icBR(g.ic95_inf, g.ic95_sup)}</span></div>`;
  if (g.ref) {
    const f = g.faixa;
    h += regua(g) +
      `<div class="pj-decisao n${f.indice}"><b>Faixa ${esc(f.rotulo)}:</b> ${esc(f.acao)}.` +
      (f.firme ? "" : ` <span class="incerto">O intervalo de confiança vai da faixa “${esc(f.faixaInf.rotulo)}” à “${esc(f.faixaSup.rotulo)}”: a classificação é incerta.</span>`) +
      `</div>`;
  }
  h += `<div class="pj-etqs">${etiquetas}</div>`;
  h += `<details class="pj-mais pj-grupo-mais"><summary>Sobre este grupo${g.ref ? " e a referência" : ""}</summary><p>${esc(g.leitura)}</p>` +
    (g.ref ? `<p>Referência: ${esc(g.ref.fonte)}, ${esc(g.ref.publico)}.</p>` : "") + `</details></div>`;
  return h;
}

export function blocoGrupos(v) {
  if (!v || (!v.grupos.length && !v.cobertura.length)) return "";
  let h = `<div class="pj-secao">` + secaoTitulo("Grupos de parasitos e decisões de controle",
    "Junta as espécies pela forma de transmissão e compara com as faixas que orientam o tratamento coletivo. As faixas são referências de programas de saúde, definidas para populações e inquéritos específicos (veja a fonte em cada cartão): a decisão de tratar é da vigilância local.");
  if (v.grupos.length) h += `<div class="pj-grupos">${v.grupos.map(cartaoGrupo).join("")}</div>`;
  if (v.cobertura.length) {
    h += `<div class="pj-espaco"></div>` + subTitulo("O que os métodos desta planilha podem deixar passar") +
      v.cobertura.map((a) => `<div class="pj-alerta aviso">${esc(a.texto)}</div>`).join("");
  }
  return h + `</div>`;
}

// ---------------------------------------------------------------- intensidade (Kato-Katz)
export function blocoIntensidade(v) {
  const it = v && v.intensidade;
  if (!it || !it.especies.length) return "";
  let h = `<div class="pj-secao">` + secaoTitulo(`Intensidade da infecção (${it.metodo})`,
    "A doença causada por helmintos depende da quantidade de vermes, estimada pelos ovos por grama de fezes (OPG) no Kato-Katz. A OMS classifica cada infecção como leve, moderada ou intensa; as metas de eliminação como problema de saúde pública usam a proporção de infecções moderadas e intensas.");
  if (!it.celulasComOpg) {
    return h + info(`A planilha não traz a contagem de ovos. Para ver a intensidade, escreva o OPG entre parênteses depois do nome, na coluna do ${esc(it.metodo)}: ` +
      "<b>Ascaris lumbricoides (1200)</b> ou <b>A. lumbricoides (1.200 OPG) + T. trichiura (48)</b>. O nome continua sendo lido normalmente.") + `</div>`;
  }
  const linhas = it.especies.map((e) => ({
    especie: e.especie, positivos: e.positivos, comContagem: e.comContagem, leve: e.leve, moderada: e.moderada, intensa: e.intensa,
    mediana: e.mediana, limites: `${milhar(e.limites.moderada)} / ${milhar(e.limites.intensa)}`,
    modint: `${pctBR(e.prev_mod_int)} (${icBR(...e.mod_int_ic95)})`,
  }));
  h += tabela([
    { k: "especie", t: "Espécie", fmt: (x) => nomeCientificoHtml(x) }, { k: "positivos", t: "Positivos", tipo: "int" },
    { k: "comContagem", t: "Com OPG", tipo: "int" }, { k: "leve", t: "Leve", tipo: "int" }, { k: "moderada", t: "Moderada", tipo: "int" },
    { k: "intensa", t: "Intensa", tipo: "int" }, { k: "mediana", t: "OPG mediano", tipo: "num", fmt: (x) => (x === null ? "—" : milhar(Math.round(x))) },
    { k: "limites", t: "Limites moderada / intensa (OPG)" }, { k: "modint", t: "Mod. + intensa (% da base)" }], linhas, { ordenavel: false });
  h += `<div class="pj-legenda">Base: ${it.nBase} pacientes com resultado conclusivo no ${esc(it.metodo)}. OPG de cada paciente = média das coletas (coleta negativa conta como zero). ` +
    "Limites da OMS. Pacientes positivos sem contagem ficam fora da classificação.</div>";
  if (it.geoModInt) {
    const g = it.geoModInt;
    h += `<div class="pj-decisao ${g.prev < 2 ? "n0" : "n2"}"><b>Geo-helmintos em intensidade moderada ou intensa: ${pctBR(g.prev)}</b> (${g.k} de ${g.n}; IC 95%: ${icBR(g.ic95_inf, g.ic95_sup)}). ` +
      `Meta da OMS para 2030: menos de 2%${g.prev < 2 ? " — atingida nesta amostra." : "."}</div>`;
  }
  return h + `</div>`;
}

// ---------------------------------------------------------------- métodos por alvo
export function blocoMetodosAlvo(v, m) {
  const mt = v && v.metodos;
  if (!mt) return "";
  const grupos = mt.grupos;
  let h = `<div class="pj-secao">` + secaoTitulo("O que cada método procura — sensibilidade relativa",
    "Nem todo método foi feito para achar tudo: Kato-Katz procura ovos de helmintos e Baermann-Picanço, larvas de Strongyloides; Willis e Faust são métodos de flutuação para cistos de protozoários e ovos leves de helmintos, e não procuram larvas. Por isso a prevalência geral de cada método (gráfico acima) não mede a qualidade dele. Aqui cada método é comparado só no que se propõe a detectar, contra um padrão de referência composto: o paciente é considerado positivo para o grupo se QUALQUER método fecal o encontrou. Como esse padrão também é imperfeito, a sensibilidade é relativa, não absoluta.");
  // um painel por grupo: ponto = sensibilidade relativa, linha = IC 95% (só métodos que têm o grupo como alvo)
  const paineis = grupos.map((g) => {
    const gs = mt.linhas.filter((l) => l.celulas[g].alvo && l.celulas[g].sens !== null)
      .sort((a, b) => b.celulas[g].sens - a.celulas[g].sens)
      .map((l) => { const c = l.celulas[g]; return { rotulo: l.metodo, valores: [{ v: c.sens, inf: c.ic95_inf, sup: c.ic95_sup, dica: `${l.metodo}\nEncontrou ${c.k} de ${c.n}\nIC 95%: ${icBR(c.ic95_inf, c.ic95_sup)}` }] }; });
    if (!gs.length) return "";
    return `<div><div class="pj-secao-sub">${esc(ROTULO_ALVO[g])}</div>` +
      grafico((w) => pontosIC(gs, [{ rotulo: ROTULO_ALVO[g], cor: COR.MATA }], { largura: w, xmax: 100, tituloX: "Sensibilidade relativa (%)" })) +
      `<div class="pj-legenda">n = ${mt.linhas.find((l) => l.celulas[g].alvo)?.celulas[g].n ?? 0} positivos no padrão composto${g === "strongyloides" ? " — poucos casos: IC muito largo" : ""}</div></div>`;
  }).filter(Boolean);
  if (paineis.length) h += `<div class="pj-cols c${Math.min(3, paineis.length)} pj-sens-graficos">${paineis.join("")}</div>`;
  const cab = grupos.map((g) => `<th class="num">${esc(ROTULO_ALVO[g])}</th>`).join("");
  const corpo = mt.linhas.map((l) => `<tr><th scope="row">${esc(l.metodo)}${l.descricao ? `<span class="desc">${esc(l.descricao)}</span>` : ""}</th>` +
    grupos.map((g) => {
      const c = l.celulas[g];
      if (!c.alvo) return `<td class="num fora" data-dica="${esc(`${l.metodo} não foi feito para ${ROTULO_ALVO[g].toLowerCase()}`)}">fora do alvo</td>`;
      if (c.sens === null) return `<td class="num zero">—</td>`;
      return `<td class="num" style="--a:${(0.06 + 0.6 * c.sens / 100).toFixed(2)}" data-dica="${esc(`${l.metodo} · ${ROTULO_ALVO[g]}\nEncontrou ${c.k} de ${c.n} positivos do padrão composto\nIC 95%: ${icBR(c.ic95_inf, c.ic95_sup)}`)}">` +
        `${n1(c.sens)}%<span class="n">${c.k}/${c.n}</span></td>`;
    }).join("") + `</tr>`).join("");
  h += expansivel("Tabela: todos os métodos e grupos, inclusive “fora do alvo”",
    `<div class="pj-tabela-wrap"><table class="pj-calor pj-sens"><thead><tr><th>Método</th>${cab}</tr></thead><tbody>${corpo}</tbody></table></div>` +
    `<div class="pj-legenda">Cada célula: % dos pacientes positivos no padrão composto que aquele método encontrou (entre os pacientes com resultado conclusivo no método). Passe o mouse para ver o IC 95%.</div>`);

  // concordância entre pares
  const rot = { todos: "Qualquer parasito", ...ROTULO_ALVO };
  const itens = ["todos", ...grupos].filter((g) => mt.pares[g] && mt.pares[g].length).map((g) => ({
    id: g, titulo: rot[g],
    html: tabela([
      { k: "par", t: "Par de métodos" }, { k: "n", t: "Pacientes", tipo: "int" },
      { k: "concordancia", t: "Concordância", tipo: "num", fmt: (x) => `${n1(x)}%` },
      { k: "kappa", t: "Kappa", tipo: "num", fmt: (x) => n2(x) }, { k: "leitura", t: "Leitura do kappa" },
      { k: "disc", t: "Discordâncias (só 1º+ / só 2º+)" }, { k: "p_mcnemar", t: "p (McNemar)", tipo: "num", fmt: (x) => pBR(x) },
      { k: "conclusao", t: "Leitura", quebra: true }],
    mt.pares[g].map((p) => ({ ...p, disc: `${p.pn} / ${p.np}`,
      conclusao: p.p_mcnemar < 0.05 && p.maisSensivel ? `${p.maisSensivel} detecta mais` : "sem diferença detectável" })), { altura: 420 }),
  }));
  if (itens.length) {
    h += `<div class="pj-espaco"></div>` + subTitulo("Concordância entre pares de métodos",
      "Os dois métodos aplicados à mesma amostra do mesmo paciente. O kappa mede a concordância além do acaso (0 = acaso, 1 = perfeita); o teste de McNemar usa só os pacientes em que os métodos discordaram e diz se um deles encontra mais positivos que o outro. Pares entre métodos com alvos diferentes não aparecem.") +
      abasSimples(itens, "par") +
      `<div class="pj-legenda">Leitura do kappa (Landis e Koch, 1977): até 0,20 leve; 0,21–0,40 razoável; 0,41–0,60 moderada; 0,61–0,80 substancial; acima de 0,80 quase perfeita.</div>`;
  }
  return h + `</div>`;
}

// ---------------------------------------------------------------- fatores associados
const fmtRazao = (x, a, b) => (x === undefined || x === null ? "—" : `${n2(x)} (${n2(a)}–${n2(b)})`);

function tabelaVariavel(r, temAjuste) {
  const linhas = r.niveis.map((x) => ({
    nivel: x.nivel, n: x.n, k: x.k, prev: `${pctBR(x.prev)} (${icBR(x.ic95_inf, x.ic95_sup)})`,
    rp: x.referencia ? "referência" : fmtRazao(x.rp, x.rp_inf, x.rp_sup),
    or: x.referencia ? "referência" : fmtRazao(x.or, x.or_inf, x.or_sup) + (x.corrigida ? "*" : ""),
    oraj: x.referencia ? "referência" : fmtRazao(x.or_aj, x.or_aj_inf, x.or_aj_sup),
  }));
  const cols = [{ k: "nivel", t: r.rotulo, literal: true }, { k: "n", t: "Pacientes", tipo: "int" }, { k: "k", t: "Positivos", tipo: "int" },
    { k: "prev", t: "Prevalência (IC 95%)" }, { k: "rp", t: "RP bruta (IC 95%)", fmt: (x) => x },
    { k: "or", t: "OR bruta (IC 95%)" }, ...(temAjuste ? [{ k: "oraj", t: "OR ajustada (IC 95%)" }] : [])];
  return `<div class="pj-fator">` + `<div class="pj-secao-sub">${literal(r.rotulo)} <span class="pj-p">${pTexto(r.p)} (qui-quadrado, ${r.gl} gl)</span></div>` +
    tabela(cols, linhas, { ordenavel: false }) +
    (r.cautela ? `<div class="pj-legenda">Algumas categorias têm poucos pacientes (frequência esperada &lt; 5): leia o p-valor com cautela.</div>` : "") + `</div>`;
}

/** Gráficos de floresta do desfecho: RP bruta e (se houver) OR ajustada. */
function floresta2(d, temAjuste) {
  const linhas = (campo) => d.variaveis.flatMap((r) => [{ cabecalho: `${r.rotulo}  (${pTexto(r.p)})` },
    ...r.niveis.map((x) => (x.referencia ? { rotulo: x.nivel, ref: true }
      : { rotulo: x.nivel, v: x[campo], inf: x[`${campo}_inf`], sup: x[`${campo}_sup`],
        dica: `${r.rotulo} = ${x.nivel}\n${x.k} de ${x.n} (${pctBR(x.prev)})\n${campo === "rp" ? "RP bruta" : "OR ajustada"}: ${fmtRazao(x[campo], x[`${campo}_inf`], x[`${campo}_sup`])}` }))]);
  const g = (campo, rot) => grafico((w) => floresta(linhas(campo), { largura: Math.min(w, 860), rotuloValor: `${rot} (IC 95%)` }));
  const leg = `<div class="pj-legenda">Quadrado = estimativa; linha = IC 95%; linha tracejada = 1 (sem diferença). Quadrado vazio: o IC inclui 1. ` +
    `Preenchido em cobre: prevalência maior que a da referência; em verde: menor. □ = categoria de referência.</div>`;
  const itens = [{ id: "rp", titulo: "Razão de prevalências (bruta)", html: g("rp", "RP") + leg }];
  if (temAjuste) itens.push({ id: "oraj", titulo: "Razão de chances ajustada", html: g("or_aj", "OR ajustada") + leg });
  return itens.length > 1 ? abasSimples(itens, "flo") : itens[0].html;
}

export function abaFatores(v) {
  const f = v && v.fatores;
  if (!f) return "";
  let h = `<div class="pj-secao">` + secaoTitulo("Fatores associados",
    "Compara a prevalência entre as categorias de cada coluna extra da planilha (por exemplo, tipo de água, esgoto, renda, sexo) e da faixa etária. É um estudo transversal: mostra associação, não causa. A razão de prevalências (RP) diz quantas vezes a prevalência de uma categoria é maior que a da categoria de referência (a mais frequente). A razão de chances (OR) ajustada vem de uma regressão logística com todas as variáveis juntas e controla uma pela outra; quando a prevalência é alta, a OR exagera a RP.");
  h += `<div class="pj-nota"><p><b>Como ler:</b> RP = 1 significa nenhuma diferença. Um IC 95% que não inclui 1 indica associação estatisticamente significativa; essas categorias aparecem listadas logo abaixo do desfecho. ` +
    "Variáveis entram automaticamente quando a coluna tem de 2 a 8 categorias por paciente e pelo menos 20 pacientes preenchidos.</p></div>";
  const itens = f.desfechos.map((d) => {
    let html = `<p class="pj-resumo-linha">Desfecho: <b>${esc(d.desfecho.rotulo)}</b> · ${d.k} de ${d.n} pacientes (${pctBR(d.prev)}).</p>`;
    if (d.semVariacao) return { id: d.desfecho.id, titulo: d.desfecho.rotulo, html: html + info("Todos os pacientes têm o mesmo resultado: não há o que comparar.") };
    const temAjuste = d.ajustado && !d.ajustado.falhou;
    html += floresta2(d, temAjuste);
    html += expansivel("Tabelas com todos os números (prevalência, RP, OR bruta e ajustada)", d.variaveis.map((r) => tabelaVariavel(r, temAjuste)).join(""));
    const sig = [];
    for (const r of d.variaveis) for (const x of r.niveis) {
      if (!x.referencia && x.rp_inf !== undefined && (x.rp_inf > 1 || x.rp_sup < 1)) {
        sig.push(`${literal(r.rotulo)} = <b>${literal(x.nivel)}</b>: prevalência ${x.rp > 1 ? `${n2(x.rp)} vez(es) maior` : `${n1(100 * (1 - x.rp))}% menor`} que em “${literal(r.referencia)}” (RP ${n2(x.rp)}; IC 95%: ${n2(x.rp_inf)}–${n2(x.rp_sup)})`);
      }
    }
    html = html.replace("</p>", "</p>" + (sig.length
      ? `<div class="pj-nota"><p><b>Associações com IC 95% que não inclui 1:</b></p><ul class="pj-notas">${sig.map((s) => `<li>${s}</li>`).join("")}</ul></div>`
      : `<div class="pj-nota"><p>Nenhuma categoria teve razão de prevalências com IC 95% que exclua 1.</p></div>`));
    if (d.ajustado) {
      html += d.ajustado.falhou
        ? `<div class="pj-legenda">OR ajustada não calculada: ${d.ajustado.poucos ? `poucos pacientes com todas as variáveis preenchidas (${d.ajustado.n}) para o número de categorias` : d.ajustado.separacao ? "alguma categoria tem só positivos ou só negativos (separação)" : "o modelo não convergiu"}.</div>`
        : `<div class="pj-legenda">OR ajustada: regressão logística com ${esc(d.ajustado.variaveis.join(", "))}; ${d.ajustado.n} pacientes com todas as variáveis preenchidas (${d.ajustado.k} positivos). IC 95% de Wald.</div>`;
    }
    html += `<div class="pj-legenda">RP bruta com IC 95% pelo método de Katz (log); OR bruta pelo método de Woolf (* = correção de 0,5 por casela zero).</div>`;
    return { id: d.desfecho.id, titulo: d.desfecho.rotulo, html };
  });
  h += abasSimples(itens, "fat");
  return h + `</div>`;
}
