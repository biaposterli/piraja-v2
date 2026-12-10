// node tests/cadastro-gs.mjs — testa cadastro/Codigo.gs (Apps Script) com uma simulação
// da planilha, do cache e do envio de e-mail.
import { ambiente } from "./simula-gs.mjs";

let falhas = 0;
const ok = (c, msg) => { if (!c) { falhas++; console.log("FALHOU: " + msg); } };

// ---------------------------------------------------------------- casos
const A = ambiente();
const perfil = { nome: "Maria da Silva", tipo_instituicao: "Secretaria municipal de saúde", instituicao: "SMS Natal",
  cargo: "Agente de Combate às Endemias (ACE)", consentimento: true };

ok(A.abas.has("Pessoas") && A.abas.has("Acessos") && A.abas.has("Sessoes") && A.abas.has("Resumo"), "configurar cria as abas");
ok(A.post({ acao: "codigo", email: "nao-e-email" }).ok === false, "recusa e-mail inválido");

let r = A.post({ acao: "codigo", email: "  Maria@Exemplo.COM " });
ok(r.ok && r.novo === true, "pede código para e-mail novo");
ok(A.emails.length === 1 && A.emails[0].to === "maria@exemplo.com", "e-mail enviado ao endereço normalizado");
const cod = A.codigoDe("maria@exemplo.com");
ok(!JSON.stringify([...A.cache.values()]).includes(cod), "o código não fica guardado em texto");

r = A.post({ acao: "verificar", email: "maria@exemplo.com", codigo: cod === "000000" ? "111111" : "000000" });
ok(!r.ok && !r.vencido, "código errado é recusado");
r = A.post({ acao: "verificar", email: "maria@exemplo.com", codigo: cod });
ok(r.ok && r.token && r.novo === true && r.perfil === null, "código certo abre sessão de pessoa nova");
const token = r.token;
ok(!JSON.stringify(A.abas.get("Sessoes").d).includes(token), "a sessão é guardada só como hash");
ok(!A.post({ acao: "verificar", email: "maria@exemplo.com", codigo: cod }).ok, "o mesmo código não vale duas vezes");

ok(A.post({ acao: "acesso", email: "maria@exemplo.com", token, area: "Entero" }).cadastro === false, "acesso sem cadastro é recusado");
ok(!A.post({ acao: "cadastrar", email: "maria@exemplo.com", token: "errado", perfil }).ok, "cadastro com sessão errada é recusado");
ok(!A.post({ acao: "cadastrar", email: "maria@exemplo.com", token, perfil: { ...perfil, nome: "Maria" } }).ok, "exige nome completo");
ok(!A.post({ acao: "cadastrar", email: "maria@exemplo.com", token, perfil: { ...perfil, consentimento: false } }).ok, "exige concordância");
ok(!A.post({ acao: "cadastrar", email: "maria@exemplo.com", token, perfil: { ...perfil, cargo: "Outro" } }).ok, "cargo Outro exige texto");
r = A.post({ acao: "cadastrar", email: "maria@exemplo.com", token, perfil: { ...perfil, instituicao: "=HYPERLINK(1)" } });
ok(r.ok && r.perfil.nome === "Maria da Silva", "cadastro gravado");
ok(String(A.abas.get("Pessoas").d[1][3]).startsWith("'="), "texto que parece fórmula é neutralizado");
r = A.post({ acao: "cadastrar", email: "maria@exemplo.com", token, perfil: { ...perfil, cargo: "Outro", cargo_outro: "Sanitarista" } });
ok(r.ok && A.abas.get("Pessoas").d.length === 2 && A.abas.get("Pessoas").d[1][4] === "Outro: Sanitarista", "recadastro atualiza a mesma linha");

ok(A.post({ acao: "acesso", email: "maria@exemplo.com", token, area: "Entero" }).ok, "acesso registrado");
ok(A.post({ acao: "acesso", email: "maria@exemplo.com", token, area: "Início", quando: "2026-01-01T10:00:00Z" }).ok, "acesso guardado offline registrado com a data dele");
const p = A.abas.get("Pessoas").d[1];
ok(p[7] === 2 && A.abas.get("Acessos").d.length === 3, "conta 2 acessos");
ok(new Date(p[6]).getFullYear() >= 2026 && new Date(p[6]) > new Date("2026-01-02"), "último acesso não volta no tempo com acesso antigo");

// mesma pessoa em outro aparelho: e-mail conhecido, perfil devolvido
r = A.post({ acao: "codigo", email: "maria@exemplo.com" });
ok(r.ok && r.novo === false, "e-mail já cadastrado não é novo");
r = A.post({ acao: "verificar", email: "maria@exemplo.com", codigo: A.codigoDe("maria@exemplo.com") });
ok(r.ok && r.novo === false && r.perfil.instituicao, "outro aparelho recebe o perfil");
ok(A.post({ acao: "acesso", email: "maria@exemplo.com", token: r.token, area: "Entero" }).ok && A.post({ acao: "acesso", email: "maria@exemplo.com", token, area: "Entero" }).ok,
  "as duas sessões continuam valendo");
ok(A.abas.get("Pessoas").d.length === 2, "continua uma pessoa só");
ok(!A.post({ acao: "acesso", email: "outra@exemplo.com", token, area: "Entero" }).ok, "token de uma pessoa não vale para outra");

// limites
for (let i = 0; i < 10; i++) A.post({ acao: "codigo", email: "lia@exemplo.com" });
ok(!A.post({ acao: "codigo", email: "lia@exemplo.com" }).ok, "no máximo 10 códigos por hora");
A.ctx.Session.getEffectiveUser = () => ({ getEmail: () => "Lia@exemplo.com" });
A.ctx.liberarMeuEmail();
ok(A.post({ acao: "codigo", email: "lia@exemplo.com" }).ok, "liberarMeuEmail tira o limite");
// falha ao gravar a sessão: o mesmo código continua valendo
A.post({ acao: "codigo", email: "rui@exemplo.com" });
const codRui = A.codigoDe("rui@exemplo.com");

A.abas.get("Sessoes").d.push = () => { throw new Error("falha simulada"); };
ok(!A.post({ acao: "verificar", email: "rui@exemplo.com", codigo: codRui }).ok, "falha ao gravar a sessão dá erro");
delete A.abas.get("Sessoes").d.push;
ok(A.post({ acao: "verificar", email: "rui@exemplo.com", codigo: codRui }).ok, "depois da falha, o mesmo código ainda vale");

A.post({ acao: "codigo", email: "jose@exemplo.com" });
for (let i = 0; i < 5; i++) A.post({ acao: "verificar", email: "jose@exemplo.com", codigo: "999999" === A.codigoDe("jose@exemplo.com") ? "888888" : "999999" });
r = A.post({ acao: "verificar", email: "jose@exemplo.com", codigo: A.codigoDe("jose@exemplo.com") });
ok(!r.ok && r.vencido, "depois de 5 erros o código é anulado");
A.zerarCota();
r = A.post({ acao: "codigo", email: "ana@exemplo.com" });
ok(!r.ok && /limite diário/.test(r.erro), "avisa quando a cota de e-mails acaba");
ok(!A.post({ acao: "xyz" }).ok && !A.post({}).ok, "ação desconhecida");
ok(JSON.parse(A.ctx.doPost({ postData: { contents: "{" } }).texto).ok === false, "JSON inválido");

// script criado fora da planilha (sem configurar): cria a planilha e as abas sozinho
const S = ambiente({ solto: true });
r = S.post({ acao: "codigo", email: "teste@exemplo.com" });
ok(r.ok && r.novo === true && S.abas.has("Pessoas"), "script solto: cria a planilha e responde");
// abas apagadas depois de configurado: recria
const R = ambiente();
R.abas.delete("Pessoas");
ok(R.post({ acao: "codigo", email: "teste@exemplo.com" }).ok && R.abas.has("Pessoas"), "aba Pessoas apagada é recriada");

if (falhas) { console.log(`${falhas} FALHA(S)`); process.exit(1); }
console.log("TODAS AS VERIFICAÇÕES DO CADASTRO (APPS SCRIPT) PASSARAM");
