/**
 * Pirajá · cadastro e registro de uso (Google Apps Script ligado a uma Google Planilha)
 *
 * O site envia pedidos POST com JSON (corpo text/plain). Ações:
 *   codigo     { email }                         envia um código de 6 dígitos por e-mail
 *   verificar  { email, codigo }                 confere o código e devolve uma sessão (token)
 *   cadastrar  { email, token, perfil }          grava ou atualiza a pessoa na aba Pessoas
 *   acesso     { email, token, area, quando }    registra um uso na aba Acessos
 *
 * Só e-mail, nome completo, tipo e nome da instituição e cargo são guardados.
 * A planilha de dados da coleta nunca passa por aqui: a análise continua no aparelho.
 *
 * Instalação: veja cadastro/LEIA-ME.md. Rode a função configurar() uma vez.
 */

var ABA_PESSOAS = "Pessoas";
var ABA_ACESSOS = "Acessos";
var ABA_SESSOES = "Sessoes";
var ABA_RESUMO = "Resumo";

var COLUNAS_PESSOAS = ["email", "nome_completo", "tipo_instituicao", "instituicao", "cargo",
  "cadastrado_em", "ultimo_acesso", "n_acessos", "consentimento_em"];
var COLUNAS_ACESSOS = ["data_hora", "email", "area"];
var COLUNAS_SESSOES = ["email", "token_hash", "criada_em"];

var CODIGO_VALIDADE_S = 600;      // 10 minutos
var CODIGOS_POR_HORA = 10;        // por e-mail
var TENTATIVAS_POR_CODIGO = 5;

var CARGOS = ["Pesquisador(a) ou docente", "Estudante de graduação", "Estudante de pós-graduação",
  "Técnico(a) de laboratório", "Biomédico(a)", "Farmacêutico(a)", "Biólogo(a)", "Médico(a)", "Enfermeiro(a)",
  "Técnico(a) de enfermagem", "Médico(a) veterinário(a)", "Agente Comunitário de Saúde (ACS)",
  "Agente de Combate às Endemias (ACE)", "Profissional de vigilância em saúde", "Gestor(a) de saúde",
  "Professor(a) da educação básica", "Outro"];
var TIPOS_INSTITUICAO = ["Universidade ou instituto de pesquisa", "Secretaria municipal de saúde",
  "Secretaria estadual de saúde", "LACEN", "Unidade de saúde (UBS, USF ou hospital)", "Escola", "ONG",
  "Empresa ou laboratório privado", "Outro"];

// ------------------------------------------------------------------ entrada
function doGet() {
  return resposta({ ok: true, servico: "Pirajá · cadastro" });
}

function doPost(e) {
  var d;
  try {
    d = JSON.parse(e.postData.contents);
  } catch (err) {
    return resposta({ ok: false, erro: "Pedido inválido." });
  }
  var acoes = { codigo: acaoCodigo, verificar: acaoVerificar, cadastrar: acaoCadastrar, acesso: acaoAcesso };
  var f = acoes[d && d.acao];
  if (!f) return resposta({ ok: false, erro: "Ação desconhecida." });
  try {
    return resposta(f(d));
  } catch (err) {
    console.error(err);
    return resposta({ ok: false, erro: "Erro no servidor (" + String(err && err.message || err).slice(0, 160) + "). Tente de novo em alguns minutos." });
  }
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------------------------------------------ ações
function acaoCodigo(d) {
  var email = normalizarEmail(d.email);
  if (!email) return { ok: false, erro: "Escreva um e-mail válido." };
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get("n:" + email) || 0);
  if (n >= CODIGOS_POR_HORA) return { ok: false, erro: "Muitos códigos pedidos para este e-mail. Espere uma hora e tente de novo." };
  if (MailApp.getRemainingDailyQuota() < 1) {
    return { ok: false, erro: "O limite diário de e-mails do Pirajá foi atingido. Tente de novo amanhã." };
  }
  var codigo = ("000000" + Math.floor(Math.random() * 1000000)).slice(-6);
  cache.put("c:" + email, hash(codigo), CODIGO_VALIDADE_S);
  cache.put("t:" + email, "0", CODIGO_VALIDADE_S);
  cache.put("n:" + email, String(n + 1), 3600);
  MailApp.sendEmail({
    to: email,
    name: "Pirajá",
    subject: "Seu código de acesso ao Pirajá: " + codigo,
    body: "Seu código de acesso ao Pirajá é " + codigo + ". Ele vale por 10 minutos.\n\n" +
      "Se você não pediu este código, ignore este e-mail.\n\nPirajá · LaPaHV/UFRN",
    htmlBody: '<div style="font-family:Arial,sans-serif;color:#1B2421;max-width:480px">' +
      '<p style="color:#11483D;font-size:20px;font-weight:bold;margin:0 0 12px">Pirajá</p>' +
      "<p>Seu código de acesso é:</p>" +
      '<p style="font-size:32px;letter-spacing:8px;font-weight:bold;color:#11483D;margin:8px 0 16px">' + codigo + "</p>" +
      "<p>Ele vale por 10 minutos. Se você não pediu este código, ignore este e-mail.</p>" +
      '<p style="color:#5E6963;font-size:12px;margin-top:24px">Pirajá · LaPaHV/UFRN</p></div>',
  });
  return { ok: true, novo: !acharLinha(ABA_PESSOAS, email) };
}

function acaoVerificar(d) {
  var email = normalizarEmail(d.email);
  var codigo = String(d.codigo || "").replace(/\D/g, "");
  if (!email || codigo.length !== 6) return { ok: false, erro: "Escreva os 6 números do código." };
  var cache = CacheService.getScriptCache();
  var guardado = cache.get("c:" + email);
  if (!guardado) return { ok: false, erro: "O código venceu ou não foi pedido. Peça um novo código.", vencido: true };
  var tentativas = Number(cache.get("t:" + email) || 0) + 1;
  if (tentativas > TENTATIVAS_POR_CODIGO) {
    cache.remove("c:" + email);
    return { ok: false, erro: "Muitas tentativas. Peça um novo código.", vencido: true };
  }
  cache.put("t:" + email, String(tentativas), CODIGO_VALIDADE_S);
  if (hash(codigo) !== guardado) return { ok: false, erro: "Código errado. Use o código do e-mail mais recente e tente de novo." };
  var token = Utilities.getUuid() + Utilities.getUuid();
  comTrava(function () {
    aba(ABA_SESSOES).appendRow([email, hash(token), new Date()]);
  });
  var perfil = lerPerfil(email);
  // só apaga o código depois que a sessão foi gravada (se algo falhar, o mesmo código ainda vale)
  cache.removeAll(["c:" + email, "t:" + email, "n:" + email]);
  return { ok: true, token: token, novo: !perfil, perfil: perfil };
}

function acaoCadastrar(d) {
  var email = normalizarEmail(d.email);
  if (!sessaoValida(email, d.token)) return { ok: false, erro: "Sessão vencida. Entre de novo.", sessao: false };
  var p = d.perfil || {};
  var nome = limpar(p.nome, 120);
  var tipo = limpar(p.tipo_instituicao, 80);
  var tipoOutro = limpar(p.tipo_outro, 80);
  var inst = limpar(p.instituicao, 160);
  var cargo = limpar(p.cargo, 80);
  var cargoOutro = limpar(p.cargo_outro, 80);
  if (nome.split(/\s+/).length < 2) return { ok: false, erro: "Escreva o nome completo." };
  if (TIPOS_INSTITUICAO.indexOf(tipo) < 0) return { ok: false, erro: "Escolha o tipo de instituição." };
  if (tipo === "Outro" && !tipoOutro) return { ok: false, erro: "Escreva o tipo de instituição." };
  if (!inst) return { ok: false, erro: "Escreva o nome da instituição." };
  if (CARGOS.indexOf(cargo) < 0) return { ok: false, erro: "Escolha o cargo." };
  if (cargo === "Outro" && !cargoOutro) return { ok: false, erro: "Escreva o cargo." };
  if (p.consentimento !== true) return { ok: false, erro: "Para usar o Pirajá, marque a concordância com o uso dos dados." };
  var tipoFinal = tipo === "Outro" ? "Outro: " + tipoOutro : tipo;
  var cargoFinal = cargo === "Outro" ? "Outro: " + cargoOutro : cargo;
  var agora = new Date();
  comTrava(function () {
    var sh = aba(ABA_PESSOAS);
    var linha = acharLinha(ABA_PESSOAS, email);
    if (linha) {
      sh.getRange(linha, 2, 1, 4).setValues([[nome, tipoFinal, inst, cargoFinal]]);
    } else {
      sh.appendRow([email, nome, tipoFinal, inst, cargoFinal, agora, "", 0, agora]);
    }
  });
  return { ok: true, perfil: lerPerfil(email) };
}

function acaoAcesso(d) {
  var email = normalizarEmail(d.email);
  if (!sessaoValida(email, d.token)) return { ok: false, erro: "Sessão vencida. Entre de novo.", sessao: false };
  var area = limpar(d.area, 40) || "Início";
  var quando = d.quando ? new Date(d.quando) : new Date();
  if (isNaN(quando.getTime()) || quando > new Date()) quando = new Date();
  var ok = false;
  comTrava(function () {
    var linha = acharLinha(ABA_PESSOAS, email);
    if (!linha) return;
    aba(ABA_ACESSOS).appendRow([quando, email, area]);
    var sh = aba(ABA_PESSOAS);
    var n = Number(sh.getRange(linha, 8).getValue() || 0);
    var ultimo = sh.getRange(linha, 7).getValue();
    sh.getRange(linha, 7, 1, 2).setValues([[ultimo && ultimo > quando ? ultimo : quando, n + 1]]);
    ok = true;
  });
  return ok ? { ok: true } : { ok: false, erro: "Cadastro não encontrado.", cadastro: false };
}

// ------------------------------------------------------------------ apoio
function normalizarEmail(e) {
  var s = String(e || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 254 ? s : "";
}

function limpar(v, max) {
  // tira espaços extras e impede que o texto vire fórmula na planilha
  var s = String(v === undefined || v === null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function hash(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
  return b.map(function (x) { return ("0" + (x & 0xff).toString(16)).slice(-2); }).join("");
}

/** A planilha dos cadastros: a que abriu o script ou a guardada por configurar(). */
function planilha() {
  var id = PropertiesService.getScriptProperties().getProperty("PLANILHA_ID");
  if (id) return SpreadsheetApp.openById(id);
  var ss = SpreadsheetApp.getActive();
  if (ss) return ss;
  configurar(); // script criado fora de uma planilha: cria uma no Drive
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("PLANILHA_ID"));
}

function aba(nome) {
  var sh = planilha().getSheetByName(nome);
  if (!sh) { configurar(); sh = planilha().getSheetByName(nome); } // cria as abas que faltam
  return sh;
}

/** Linha (1 = cabeçalho) do e-mail na coluna A da aba, ou 0. */
function acharLinha(nomeAba, email) {
  var sh = aba(nomeAba);
  if (sh.getLastRow() < 2) return 0;
  var achado = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(email).matchEntireCell(true).findNext();
  return achado ? achado.getRow() : 0;
}

function lerPerfil(email) {
  var linha = acharLinha(ABA_PESSOAS, email);
  if (!linha) return null;
  var v = aba(ABA_PESSOAS).getRange(linha, 1, 1, 5).getValues()[0];
  return { email: v[0], nome: v[1], tipo_instituicao: v[2], instituicao: v[3], cargo: v[4] };
}

function sessaoValida(email, token) {
  if (!email || !token) return false;
  var h = hash(token);
  var sh = aba(ABA_SESSOES);
  if (sh.getLastRow() < 2) return false;
  var achado = sh.getRange(2, 2, sh.getLastRow() - 1, 1).createTextFinder(h).matchEntireCell(true).findNext();
  return Boolean(achado) && sh.getRange(achado.getRow(), 1).getValue() === email;
}

function comTrava(f) {
  var trava = LockService.getScriptLock();
  trava.waitLock(20000);
  try { f(); } finally { trava.releaseLock(); }
}

// ------------------------------------------------------------------ instalação (rodar uma vez)
function configurar() {
  var props = PropertiesService.getScriptProperties();
  var ss = props.getProperty("PLANILHA_ID") ? SpreadsheetApp.openById(props.getProperty("PLANILHA_ID")) : SpreadsheetApp.getActive();
  // script criado fora de uma planilha: cria uma planilha nova no Drive
  if (!ss) { ss = SpreadsheetApp.create("Pirajá · cadastros"); console.log("Planilha criada: " + ss.getUrl()); }
  props.setProperty("PLANILHA_ID", ss.getId());
  var criar = function (nome, colunas, larguras) {
    var sh = ss.getSheetByName(nome) || ss.insertSheet(nome);
    if (sh.getLastRow() === 0) sh.appendRow(colunas);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, colunas.length).setFontWeight("bold").setBackground("#11483D").setFontColor("#F4F1EA");
    (larguras || []).forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
    return sh;
  };
  var p = criar(ABA_PESSOAS, COLUNAS_PESSOAS, [240, 220, 220, 260, 220, 140, 140, 90, 140]);
  p.getRange("F:G").setNumberFormat("dd/mm/yyyy hh:mm");
  p.getRange("I:I").setNumberFormat("dd/mm/yyyy hh:mm");
  var a = criar(ABA_ACESSOS, COLUNAS_ACESSOS, [150, 240, 120]);
  a.getRange("A:A").setNumberFormat("dd/mm/yyyy hh:mm");
  var s = criar(ABA_SESSOES, COLUNAS_SESSOES, [240, 420, 150]);
  s.getRange("C:C").setNumberFormat("dd/mm/yyyy hh:mm");
  s.hideSheet();

  var r = ss.getSheetByName(ABA_RESUMO) || ss.insertSheet(ABA_RESUMO, 0);
  r.clear();
  r.getRange("A1").setValue("Pirajá · uso").setFontSize(16).setFontWeight("bold").setFontColor("#11483D");
  var linhas = [
    ["Pessoas cadastradas", "=COUNTA(Pessoas!A2:A)"],
    ["Pessoas que usaram nos últimos 30 dias", '=COUNTIFS(Pessoas!G2:G,">="&(TODAY()-30))'],
    ["Acessos nos últimos 30 dias", '=COUNTIFS(Acessos!A2:A,">="&(TODAY()-30))'],
    ["Acessos no total", "=COUNTA(Acessos!A2:A)"],
  ];
  r.getRange(3, 1, linhas.length, 2).setValues(linhas);
  r.getRange("A3:A6").setFontWeight("bold");
  r.getRange("A8").setValue("Por cargo").setFontWeight("bold").setFontColor("#9C4A2F");
  r.getRange("A9").setFormula('=IFERROR(QUERY(Pessoas!A2:E,"select E, count(A) where A is not null group by E order by count(A) desc label count(A) \'Pessoas\'",0),"—")');
  r.getRange("D8").setValue("Por tipo de instituição").setFontWeight("bold").setFontColor("#9C4A2F");
  r.getRange("D9").setFormula('=IFERROR(QUERY(Pessoas!A2:E,"select C, count(A) where A is not null group by C order by count(A) desc label count(A) \'Pessoas\'",0),"—")');
  r.getRange("G8").setValue("Acessos por área").setFontWeight("bold").setFontColor("#9C4A2F");
  r.getRange("G9").setFormula('=IFERROR(QUERY(Acessos!A2:C,"select C, count(B) where B is not null group by C order by count(B) desc label count(B) \'Acessos\'",0),"—")');
  r.setColumnWidth(1, 300); r.setColumnWidth(4, 300); r.setColumnWidth(7, 160);
  try { ss.setActiveSheet(r); } catch (e) { /* fora do editor */ }
  console.log("Pronto. Planilha: " + ss.getUrl());
}

/** Libera o seu e-mail do limite de códigos por hora (rode no editor, se precisar). */
function liberarMeuEmail() {
  var eu = normalizarEmail(Session.getEffectiveUser().getEmail());
  CacheService.getScriptCache().removeAll(["c:" + eu, "t:" + eu, "n:" + eu]);
  console.log("Liberado: " + eu);
}

/** Teste rápido do envio de e-mail: rode e confira a sua caixa de entrada. */
function testarEmail() {
  var eu = Session.getEffectiveUser().getEmail();
  console.log(acaoCodigo({ email: eu }));
}
