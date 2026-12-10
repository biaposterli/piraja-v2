# Cadastro do Pirajá (login por e-mail)

O site pede um login por e-mail com código de 6 números. Os cadastros e o uso ficam numa
Google Planilha, gravados por um Apps Script (`Codigo.gs`). Não tem custo nem servidor.

Enquanto `site/js/cadastro-config.js` estiver com `URL_CADASTRO = ""`, o login fica
desligado e o site abre como antes.

## O que a planilha guarda

| Aba | Conteúdo |
|---|---|
| **Resumo** | pessoas cadastradas, pessoas ativas e acessos nos últimos 30 dias, por cargo, por tipo de instituição e por área |
| **Pessoas** | uma linha por e-mail: nome completo, tipo de instituição, instituição, cargo, data do cadastro, último acesso, nº de acessos, data da concordância |
| **Acessos** | uma linha por uso: data e hora, e-mail, área (Início, Entero…) |
| Sessoes (oculta) | sessões abertas em cada aparelho, guardadas só como código embaralhado (hash) |

A mesma área aberta de novo pelo mesmo aparelho em menos de 30 minutos não conta outro
acesso. Sem internet, o acesso fica guardado no aparelho e é enviado quando a rede volta.

## Instalação (uma vez, uns 5 minutos)

1. No Google Drive, crie uma planilha nova, por exemplo **Pirajá · cadastros**.
2. Na planilha, abra **Extensões → Apps Script**.
3. Apague o que estiver no editor, cole todo o conteúdo de `cadastro/Codigo.gs` e clique em **Salvar**.
4. No alto do editor, escolha a função **configurar** e clique em **Executar**.
   - O Google pede autorização. Escolha sua conta. Se aparecer "O Google não verificou este app",
     clique em **Avançado → Acessar (não seguro)**: o app é o seu próprio script.
   - A planilha ganha as abas Resumo, Pessoas e Acessos.
5. Escolha a função **testarEmail** e clique em **Executar**. Deve chegar um código no seu e-mail.
6. Clique em **Implantar → Nova implantação**. Em "Selecionar tipo", escolha **App da Web**.
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
   - Clique em **Implantar** e copie o **URL do app da Web** (termina em `/exec`).
7. Ponha esse endereço em `site/js/cadastro-config.js` (`URL_CADASTRO`) e o e-mail de contato
   para pedidos de correção ou exclusão de dados (`CONTATO`). Publique o site.

## Bom saber

- Os e-mails com o código saem da conta Google de quem instalou o script, com o nome "Pirajá".
- Limite gratuito: 100 e-mails por dia numa conta Gmail comum (1.500 numa conta Google Workspace).
  Quem já entrou não precisa de código de novo no mesmo aparelho.
- Se o script foi criado fora de uma planilha (em script.google.com), a função **configurar**
  cria a planilha "Pirajá · cadastros" no seu Drive e mostra o endereço no registro de execução.
- Ao mudar o `Codigo.gs`, use **Implantar → Gerenciar implantações → editar (lápis) → Versão: Nova versão**.
  Assim o endereço continua o mesmo.
- A planilha tem dados pessoais (LGPD): não compartilhe com quem não é da equipe. Para apagar
  alguém, apague a linha da pessoa em **Pessoas** e as dela em **Acessos** e **Sessoes**.
- Testes: `node tests/cadastro-gs.mjs` (o script, com a planilha simulada) e
  `node tests/login-navegador.mjs <pasta do playwright>` (o login no navegador, de ponta a ponta).
