// Simulação do Apps Script (planilha, cache, e-mail) para testar cadastro/Codigo.gs.
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import vm from "node:vm";

// ---------------------------------------------------------------- simulação
const enfeite = () => new Proxy({}, { get: () => () => enfeite() }); // formatação: não faz nada
function planilhaSimulada() {
  const abas = new Map();
  const novaAba = (nome) => {
    const d = []; // linhas (arrays)
    const sh = {
      d, nome,
      appendRow: (l) => { d.push([...l]); },
      getLastRow: () => d.length,
      getRange: (a, b, nr = 1, nc = 1) => {
        if (typeof a === "string") return enfeite();
        const r = a, c = b;
        const rg = {
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (d[r - 1 + i] || [])[c - 1 + j] ?? "")),
          getValue: () => (d[r - 1] || [])[c - 1] ?? "",
          setValues: (v) => { v.forEach((l, i) => l.forEach((x, j) => { d[r - 1 + i] ||= []; d[r - 1 + i][c - 1 + j] = x; })); return rg; },
          createTextFinder: (t) => ({ matchEntireCell: () => ({ findNext: () => {
            for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (String((d[r - 1 + i] || [])[c - 1 + j]) === t) return { getRow: () => r + i };
            return null;
          } }) }),
        };
        return new Proxy(rg, { get: (o, k) => (k in o ? o[k] : () => enfeite()) });
      },
    };
    return new Proxy(sh, { get: (o, k) => (k in o ? o[k] : () => enfeite()) });
  };
  const ss = {
    getId: () => "PLANILHA-TESTE", getUrl: () => "https://docs.google.com/spreadsheets/d/PLANILHA-TESTE",
    getSheetByName: (n) => abas.get(n) || null,
    insertSheet: (n) => { const s = novaAba(n); abas.set(n, s); return s; },
    setActiveSheet: () => {},
  };
  return { ss, abas };
}

export function ambiente({ solto = false } = {}) {
  const { ss, abas } = planilhaSimulada();
  const props = new Map();
  const cache = new Map();
  const emails = [];
  let cota = 100;
  const ctx = {
    console,
    SpreadsheetApp: { getActive: () => (solto ? null : ss), openById: (id) => (id === ss.getId() ? ss : null), create: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k), removeAll: (ks) => ks.forEach((k) => cache.delete(k)) }) },
    MailApp: { getRemainingDailyQuota: () => cota, sendEmail: (m) => { cota--; emails.push(m); } },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
      computeDigest: (_, s) => [...createHash("sha256").update(s, "utf8").digest()].map((x) => (x > 127 ? x - 256 : x)),
      getUuid: () => randomUUID(),
    },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ setMimeType: () => ({ texto: t }) }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => "bia@exemplo.com" }) },
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL("../cadastro/Codigo.gs", import.meta.url), "utf8"), ctx);
  if (!solto) ctx.configurar();
  const post = (d) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(d) } }).texto);
  const codigoDe = (email) => emails.filter((m) => m.to === email).at(-1).subject.match(/(\d{6})/)[1];
  return { ctx, abas, emails, post, codigoDe, cache, zerarCota: () => { cota = 0; } };
}

