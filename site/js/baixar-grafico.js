// Baixar qualquer gráfico do relatório como PNG (300 dpi) ou SVG (vetor).
//
// O gráfico é redesenhado numa largura fixa (a mesma no celular e no
// computador), com fundo branco e as fontes do Pirajá embutidas no próprio
// arquivo, para sair igual ao da tela em qualquer programa.

import { svgDoGrafico } from "./relatorio.js";
import { semAcento } from "./util.js";

const LARGURA = 900;      // px do desenho (o PNG sai 3x maior: 2700 px ≈ 23 cm a 300 dpi)
const ESCALA_PNG = 3;
const FONTES = [["brand/fonts/InstrumentSans-Regular.ttf", "400 500"], ["brand/fonts/InstrumentSans-SemiBold.ttf", "600 900"]];

let _fontes = null;
function fontesCss() {
  if (_fontes) return _fontes;
  _fontes = (async () => {
    const regras = [];
    for (const [url, peso] of FONTES) {
      const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
      let s = "";
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
      regras.push(`@font-face{font-family:"Instrument Sans";font-weight:${peso};src:url(data:font/ttf;base64,${btoa(s)}) format("truetype");}`);
    }
    return regras.join("");
  })().catch((e) => { _fontes = null; throw e; });
  return _fontes;
}

/** SVG pronto para arquivo: fundo branco, fontes embutidas, sem classes da tela. */
async function svgCompleto(id) {
  const bruto = svgDoGrafico(id, LARGURA);
  if (!bruto) throw new Error("gráfico não encontrado");
  const doc = new DOMParser().parseFromString(bruto, "image/svg+xml");
  const raiz = doc.documentElement;
  raiz.removeAttribute("class");
  const ns = "http://www.w3.org/2000/svg";
  const estilo = doc.createElementNS(ns, "style");
  estilo.textContent = await fontesCss();
  const fundo = doc.createElementNS(ns, "rect");
  // margem branca em volta, para o gráfico não encostar na borda da imagem
  const M = 18;
  const vb0 = (raiz.getAttribute("viewBox") || "").split(/\s+/).map(Number);
  const w0 = vb0[2] || Number(raiz.getAttribute("width")) || LARGURA, h0 = vb0[3] || Number(raiz.getAttribute("height")) || 400;
  const vb = [(vb0[0] || 0) - M, (vb0[1] || 0) - M, w0 + 2 * M, h0 + 2 * M];
  raiz.setAttribute("viewBox", vb.join(" "));
  raiz.setAttribute("width", vb[2]); raiz.setAttribute("height", vb[3]);
  fundo.setAttribute("x", vb[0]); fundo.setAttribute("y", vb[1]);
  fundo.setAttribute("width", vb[2]); fundo.setAttribute("height", vb[3]);
  fundo.setAttribute("fill", "#FFFFFF");
  raiz.insertBefore(fundo, raiz.firstChild);
  raiz.insertBefore(estilo, raiz.firstChild);
  for (const el of doc.querySelectorAll("[data-dica]")) el.removeAttribute("data-dica");
  return { texto: new XMLSerializer().serializeToString(raiz), largura: vb[2] || LARGURA, altura: vb[3] || 400 };
}

/** Nome do arquivo a partir do título mais próximo acima do gráfico (e da subaba, se houver). */
function nomeArquivo(botao) {
  // título visível mais próximo acima do botão, dentro da mesma aba do relatório
  let titulo = null;
  const escopo = botao.closest('[data-painel][data-grupo="rel"]') || document.querySelector("#relatorio");
  for (const h of escopo.querySelectorAll(".pj-secao-titulo, .pj-secao-sub")) {
    if (h.offsetParent === null || h.closest("details")) continue; // subaba fechada ou bloco "ver tabela"
    if (h.compareDocumentPosition(botao) & Node.DOCUMENT_POSITION_FOLLOWING) titulo = h;
  }
  // aba do relatório + título mais próximo + subaba (ex.: Faixa etária · Fezes · ...)
  const partes = [];
  const abaRel = botao.closest('[data-painel][data-grupo="rel"]');
  const rotuloAba = abaRel && document.querySelector(`#relatorio .pj-aba[data-aba="${CSS.escape(abaRel.dataset.painel)}"]`);
  const tTitulo = titulo ? (titulo.childNodes[0]?.textContent || titulo.textContent) : "grafico";
  if (rotuloAba && !["rel-geral", "rel-especies"].includes(abaRel.dataset.painel)) partes.push(rotuloAba.textContent.replace("&", "e"));
  partes.push(tTitulo);
  // todas as subabas em volta do gráfico, de fora para dentro (ex.: desfecho > RP bruta)
  const subabas = [];
  for (let p = botao.closest("[data-painel]"); p && p.dataset.grupo !== "rel"; p = p.parentElement.closest("[data-painel]")) {
    const aba = document.querySelector(`.pj-aba[data-aba="${CSS.escape(p.dataset.painel)}"]`);
    if (aba) subabas.unshift(aba.textContent);
  }
  partes.push(...subabas);
  const base = semAcento(partes.join(" ")).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  const curto = base.length > 80 ? base.slice(0, 80).replace(/_[^_]*$/, "") : base;
  return `Piraja_${curto || "grafico"}`;
}

/** botao: o botão clicado (data-g, data-formato); baixar(dados, nome, tipo) vem do app. */
export async function baixarGrafico(botao, baixar) {
  const { texto, largura, altura } = await svgCompleto(botao.dataset.g);
  const nome = nomeArquivo(botao);
  if (botao.dataset.formato === "svg") {
    baixar(new Blob([texto], { type: "image/svg+xml" }), `${nome}.svg`, "image/svg+xml");
    return;
  }
  const url = URL.createObjectURL(new Blob([texto], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("não foi possível desenhar o gráfico")); img.src = url; });
    if (img.decode) await img.decode().catch(() => {});
    const cv = document.createElement("canvas");
    cv.width = Math.round(largura * ESCALA_PNG); cv.height = Math.round(altura * ESCALA_PNG);
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const { canvasParaPng } = await import("./mapa-desenho.js");
    baixar(await canvasParaPng(cv, 300), `${nome}.png`, "image/png");
  } finally { URL.revokeObjectURL(url); }
}
