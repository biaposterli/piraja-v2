// Login no navegador, de ponta a ponta, com o Apps Script simulado (tests/simula-gs.mjs).
// Uso: node tests/login-navegador.mjs <pasta com playwright> [chrome]
// Copia o site para uma pasta temporária com URL_CADASTRO ligado, serve com o _headers
// (a CSP precisa deixar passar o script.google.com) e percorre: cadastro novo, volta,
// outro aparelho com o mesmo e-mail, sair, acesso guardado sem internet.
import { cpSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { ambiente } from "./simula-gs.mjs";

const require = createRequire(path.resolve(process.argv[2] || "/opt/npm-tools/node_modules") + "/");
const { chromium } = require("playwright");
const URL_TESTE = "https://script.google.com/macros/s/TESTE/exec";

const raiz = mkdtempSync(path.join(tmpdir(), "piraja-login-"));
cpSync("site", path.join(raiz, "site"), { recursive: true, filter: (f) => !f.includes(`${path.sep}geo${path.sep}`) });
mkdirSync(path.join(raiz, "tests"), { recursive: true });
cpSync("tests/servidor.mjs", path.join(raiz, "tests/servidor.mjs"));
const cfg = path.join(raiz, "site/js/cadastro-config.js");
writeFileSync(cfg, readFileSync(cfg, "utf8").replace(/URL_CADASTRO = "[^"]*"/, `URL_CADASTRO = "${URL_TESTE}"`).replace(/CONTATO = "[^"]*"/, 'CONTATO = "lapahv@exemplo.org"'));
const porta = 8790 + Math.floor(Math.random() * 100);
const srv = spawn(process.execPath, ["tests/servidor.mjs", String(porta)], { cwd: raiz, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const BASE = `http://localhost:${porta}`;

let falhas = 0;
const ok = (c, msg) => { if (!c) { falhas++; console.log("FALHOU: " + msg); } };
const G = ambiente();
const pedidos = [];

const browser = await chromium.launch({ executablePath: process.argv[3] || "/usr/bin/google-chrome" });
async function aparelho() {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 }, serviceWorkers: "block" });
  await ctx.route(URL_TESTE, async (route) => {
    const corpo = JSON.parse(route.request().postData() || "{}");
    pedidos.push(corpo.acao);
    if (ctx.semRede) return route.abort("internetdisconnected");
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(G.post(corpo)) });
  });
  const page = await ctx.newPage();
  page.erros = [];
  page.on("pageerror", (e) => page.erros.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon/.test(m.text())) page.erros.push(m.text()); });
  return { ctx, page };
}
const esperarDialogo = (page) => page.waitForSelector("dialog.pj-login[open]", { timeout: 10000 });
const mensagem = (page) => page.$eval("dialog.pj-login .pj-login-msg", (e) => e.textContent.trim());

// ---- 1. primeiro acesso, pela página inicial
const A = await aparelho();
await A.page.goto(`${BASE}/index.html`);
await esperarDialogo(A.page);
await A.page.screenshot({ path: path.join(raiz, "01-email.png") });
await A.page.fill('dialog input[name="email"]', "Ana.Souza@Exemplo.org");
await A.page.click('dialog button[type="submit"]');
await A.page.waitForSelector('dialog input[name="codigo"]');
await A.page.fill('dialog input[name="codigo"]', "000000" === G.codigoDe("ana.souza@exemplo.org") ? "111111" : "000000");
await A.page.click('dialog button[type="submit"]');
await A.page.waitForFunction(() => document.querySelector("dialog.pj-login .pj-login-msg").textContent.includes("errado"));
ok((await mensagem(A.page)).includes("errado"), "código errado avisa");
await A.page.fill('dialog input[name="codigo"]', G.codigoDe("ana.souza@exemplo.org"));
await A.page.click('dialog button[type="submit"]');
await A.page.waitForSelector('dialog select[name="cargo"]');
await A.page.fill('dialog input[name="nome"]', "Ana Souza");
await A.page.selectOption('dialog select[name="tipo_instituicao"]', "Secretaria municipal de saúde");
await A.page.fill('dialog input[name="instituicao"]', "SMS de Natal");
await A.page.selectOption('dialog select[name="cargo"]', "Outro");
ok(await A.page.isVisible('dialog input[name="cargo_outro"]'), "cargo Outro abre o campo de texto");
await A.page.click('dialog button[type="submit"]');
ok((await mensagem(A.page)).includes("cargo"), "pede o cargo escrito");
await A.page.selectOption('dialog select[name="cargo"]', "Agente de Combate às Endemias (ACE)");
await A.page.click('dialog button[type="submit"]');
ok((await mensagem(A.page)).includes("concord"), "pede a concordância");
await A.page.click("dialog details.pj-privacidade summary");
ok((await A.page.textContent("dialog details.pj-privacidade")).includes("lapahv@exemplo.org"), "aviso de privacidade traz o contato");
await A.page.screenshot({ path: path.join(raiz, "02-cadastro.png") });
await A.page.check('dialog input[name="consentimento"]');
await A.page.click('dialog button[type="submit"]');
await A.page.waitForSelector("dialog.pj-login", { state: "detached" });
await A.page.waitForFunction(() => !document.getElementById("sessao").hidden);
ok((await A.page.textContent("#sessao")).includes("Ana"), "mostra quem está conectado");
await (await A.page.$("#sessao")).evaluate((e) => e.parentElement.scrollIntoView());
await A.page.screenshot({ path: path.join(raiz, "03-inicio-rodape.png") });
await A.page.waitForTimeout(500);
const pessoas = G.abas.get("Pessoas").d;
ok(pessoas.length === 2 && pessoas[1][0] === "ana.souza@exemplo.org" && pessoas[1][4] === "Agente de Combate às Endemias (ACE)", "cadastro gravado na planilha");
ok(G.abas.get("Acessos").d.length === 2 && G.abas.get("Acessos").d[1][2] === "Início", "acesso à página inicial registrado");

// ---- 2. abre o Entero no mesmo aparelho: sem login, conta um acesso
await A.page.goto(`${BASE}/entero.html`);
await A.page.waitForTimeout(1200);
ok(!(await A.page.$("dialog.pj-login[open]")), "o aparelho lembra a pessoa");
await (await A.page.$(".pj-barra")).screenshot({ path: path.join(raiz, "03-barra.png") });
ok(G.abas.get("Acessos").d.at(-1)[2] === "Entero", "acesso ao Entero registrado");
const nAcessos = G.abas.get("Acessos").d.length;
await A.page.reload(); await A.page.waitForTimeout(800);
ok(G.abas.get("Acessos").d.length === nAcessos, "recarregar em seguida não conta outro acesso");

// ---- 3. sem internet: acesso fica guardado e vai quando a rede volta
await A.page.evaluate(() => localStorage.removeItem("piraja.ultimoAcesso.Início"));
A.ctx.semRede = true;
await A.page.goto(`${BASE}/index.html`); await A.page.waitForTimeout(800);
ok(!(await A.page.$("dialog.pj-login[open]")), "sem internet, quem já entrou continua usando");
ok((await A.page.evaluate(() => JSON.parse(localStorage.getItem("piraja.filaAcessos") || "[]").length)) === 1, "acesso guardado na fila");
A.ctx.semRede = false;
await A.page.evaluate(() => dispatchEvent(new Event("online")));
await A.page.waitForTimeout(800);
ok((await A.page.evaluate(() => JSON.parse(localStorage.getItem("piraja.filaAcessos") || "[]").length)) === 0, "fila enviada quando a rede volta");
ok(G.abas.get("Acessos").d.length === nAcessos + 1, "acesso guardado chegou à planilha");

// ---- 4. outro aparelho, mesmo e-mail: não pede cadastro de novo
const B = await aparelho();
await B.page.goto(`${BASE}/entero.html`);
await esperarDialogo(B.page);
await B.page.fill('dialog input[name="email"]', "ana.souza@exemplo.org");
await B.page.click('dialog button[type="submit"]');
await B.page.waitForSelector('dialog input[name="codigo"]');
await B.page.fill('dialog input[name="codigo"]', G.codigoDe("ana.souza@exemplo.org"));
await B.page.click('dialog button[type="submit"]');
await B.page.waitForSelector("dialog.pj-login", { state: "detached" });
ok(G.abas.get("Pessoas").d.length === 2, "mesmo e-mail em outro aparelho = mesma pessoa");

// ---- 5. sair
await B.page.click("#sessao .pj-sessao-sair");
await esperarDialogo(B.page);
ok(true, "sair volta para o login");

// ---- 6. primeiro acesso sem internet
const C = await aparelho();
C.ctx.semRede = true;
await C.page.goto(`${BASE}/index.html`);
await esperarDialogo(C.page);
await C.page.fill('dialog input[name="email"]', "jose@exemplo.org");
await C.page.click('dialog button[type="submit"]');
await C.page.waitForFunction(() => document.querySelector("dialog.pj-login .pj-login-msg").textContent.length > 0);
ok(/servidor|internet/.test(await mensagem(C.page)), "sem conexão, explica o problema");

for (const p of [A.page, B.page, C.page]) ok(!p.erros.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::/.test(e)).length, "sem erros no console: " + p.erros.join(" | "));
await browser.close();
srv.kill();
console.log("capturas em " + raiz);
if (falhas) { console.log(`${falhas} FALHA(S)`); process.exit(1); }
console.log("TODAS AS VERIFICAÇÕES DO LOGIN NO NAVEGADOR PASSARAM");
