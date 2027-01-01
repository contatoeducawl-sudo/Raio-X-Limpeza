# Raio-X Limpeza

Site e protótipo do Raio-X Limpeza: gestão da faxina das áreas comuns do condomínio.

A página do site é `servidor/pagina.html`. O `index.html` da raiz é só o aviso de configuração, que também aparece no GitHub Pages.

## Arquivo único

`python3 tools/build-single.py raio-x-limpeza.html` gera a versão em um só arquivo HTML, com imagens, fontes e bibliotecas embutidas.

## Servidor

`npm install && npm start` (Node 20 ou mais novo). `servidor/index.mjs` entrega a página, guarda os dados dos clientes em MySQL e conversa com a WL Central.

| Variável | Para que serve |
|---|---|
| `ACESSO` | `aberto` libera o site para todos. Sem ela, só a administração entra, por `/administracao`; os outros veem o aviso de configuração (`index.html`) |
| `COBRANCA` | `fechada` (padrão, mostra "em breve") ou `central` |
| `CENTRAL_URL`, `CENTRAL_CHAVE`, `CENTRAL_SEGREDO` | ligação com a WL Central |
| `SEGREDO_SITE` | texto aleatório com 32 letras ou mais; não trocar depois, porque é ele que reconhece quem já usou o teste grátis |
| `SITE_URL` | endereço do site, padrão `https://raio-xlimpeza.com.br` |
| `DB_HOST`, `DB_PORT`, `DB_NOME`, `DB_USER`, `DB_SENHA` | banco MySQL; as tabelas são criadas sozinhas |
| `DATABASE_URL` | alternativa às `DB_*`: a Hostinger grava sozinha ao criar o banco pelo painel |
| `EMAIL_USUARIO`, `EMAIL_SENHA` | caixa postal que envia os relatórios; `EMAIL_SERVIDOR` e `EMAIL_PORTA` só se não for a da Hostinger (`smtp.hostinger.com`, 465) |
| `ADMIN_EMAIL`, `ADMIN_SENHA` | conta que abre o painel administrativo (senha com 10 letras ou mais) |
| `PASTA_FOTOS` | pasta das fotos, fora da pasta do site; padrão `~/raio-x-limpeza-fotos` |

- Avisos da central: `POST /api/aviso-central`, protegido pela assinatura.
- Painel administrativo (`#geral`, `#clientes`, `#cliente/CODIGO`, `#cortesias`, `#emails`, `#financeiro`, `#sistema`): só a conta de administração entra. Ela também abre a operação de qualquer condomínio (`servidor/painel.mjs`), sem registrar nem conferir limpeza, e cada abertura fica na tabela `atividade`. As regras de cortesia ficam em `servidor/cortesias.mjs`.
- Desconto de 1 a 99% é aplicado depois do desconto de administradora e vai para a central em reais; a cobrança mínima é R$ 5,00. Isenção (100%) não passa pela central: o acesso é liberado aqui, mesmo com `COBRANCA=fechada`. Uma conferência de hora em hora termina o que venceu e volta o valor ao normal.
- Preços e faixas: `servidor/produtos.mjs`. Ao mudar, reinicie o servidor (os produtos são enviados ao ligar) e ajuste o texto em `servidor/pagina.html`.
- `servidor/central-wl.mjs` veio pronto da WL Central: não alterar.
- A central de teste e os testes de integração ficam fora do repositório, porque tudo aqui é publicado.

## Tempo de guarda e relatórios

- Registros, ocorrências e fotos ficam 1 mês, contado do dia do registro (`PRAZO`, em `servidor/relatorios.mjs`): o de 10/03 é apagado em 10/04, por `servidor/guarda.mjs`, uma vez por dia, depois das 6h. Do serviço periódico fica só a data da última vez (`ult`, no cadastro da rotina).
- **Um registro só é apagado depois de enviados o relatório da semana e o do mês dele.** Sem caixa postal configurada, nada é apagado.
- Relatório semanal (segunda a domingo), com as fotos, e mensal, sem fotos, em PDF, para o e-mail do responsável. As fotos do PDF são reduzidas por `servidor/fotos.mjs`, com a biblioteca `sharp`, para o arquivo ficar abaixo de 14 MB; as que não couberem ficam só no painel. Período sem registro não gera relatório. Falha é tentada de novo depois de 3 horas. A tabela `relatorios` guarda o que já foi.
- A conferência roda de hora em hora, e também no primeiro pedido depois de o servidor ligar.
- Ao mudar o prazo, ajuste os textos em `servidor/pagina.html`, `app/nuvem.js` e o contrato.
- As fotos são reduzidas no aparelho antes do envio, para ficar entre 150 e 200 KB (`FOTO_MAX`, em `servidor/pagina.html`).
- O backup é o da hospedagem. `PASTA_FOTOS` precisa ficar dentro da conta de hospedagem para entrar nele.

## Avisos de cobrança

- `servidor/avisos.mjs` escreve ao responsável, com o link de pagamento da central: 6 e 3 dias antes, no dia, a cada 3 dias de atraso, pagamento confirmado, cancelamento e reembolso. A tabela `avisos` impede repetição. Sem caixa postal, nada sai.
- Antes de cada aviso o servidor consulta a central. Com 30 dias de atraso, pede a ela o cancelamento (`PRAZOS`, iguais aos do contrato de adesão).
- Multa e juros são calculados por quem cobra (central e Asaas), nunca aqui. Para o cliente não receber em dobro, os avisos do Asaas precisam estar desligados.
- Com `COBRANCA=fechada`, só quem entrou por `/administracao` no mesmo navegador consegue assinar, e só com a central em modo de teste. Serve para a compra de teste.

## E-mails da administração

- A página `#emails` (`servidor/correio.mjs`) envia para um cliente, um grupo ou um endereço, com texto pronto ou livre, e mostra o histórico junto com os automáticos. A tabela `emails` guarda o que foi escrito.
- Com a opção de cobrança, só recebe quem tem cobrança em aberto. A central é consultada antes de cada envio, e o botão leva ao link dela.
- A caixa da Hostinger envia 100 e-mails por dia. O que a administração escreve para em 85 nas últimas 24 horas (`LIMITE`); o que sobra de um grupo fica na fila e sai na conferência de hora em hora.

## Segurança

- Na demonstração, os dados ficam só no navegador. Para clientes, ficam no servidor, separados por empresa, e cada perfil só faz o que pode.
- O navegador nunca decide preço, desconto nem acesso. O acesso só muda pelo que a central responde.
- CPF e CNPJ não são gravados: ficam os 2 últimos números e um resumo com segredo do servidor.
- Backups importados e dados recebidos passam por limpeza antes de serem usados.
- Link de acesso da equipe vale uma vez só, por 7 dias. Gerar um novo derruba o anterior.
- Sessão da administração do site dura 1 dia. Login tem limite de tentativas por e-mail e por endereço.
- Pedidos sem conta aceitam no máximo 200 KB; aviso de morador, até 3 fotos de 1,5 MB.
- Testes de segurança ficam fora do repositório, junto com os de integração (`seguranca.mjs`).
- Administração do site: a cada entrada, depois da senha, o site manda um código de 6 números para o e-mail do `ADMIN_EMAIL` (vale 10 minutos, uma vez só). Precisa do e-mail do site ligado (`EMAIL_USUARIO` e `EMAIL_SENHA`). Enquanto o e-mail do site não estiver gravado, a entrada pede só a senha (o Sistema mostra "desligado"). Se o e-mail gravado parar de funcionar, grave `ADMIN_2FA=desligar` na Hostinger, reinicie, entre só com a senha e apague a variável quando o e-mail voltar.
- Sistema > Baixar cópia do banco: todo o banco em JSON, sem senhas, sessões nem segredos, para guardar fora da Hostinger.
- Nunca coloque chaves, senhas ou segredos neste repositório: ele é público.
