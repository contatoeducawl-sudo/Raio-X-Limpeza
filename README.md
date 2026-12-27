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
| `ADMIN_EMAIL`, `ADMIN_SENHA` | conta que abre o painel administrativo (senha com 10 letras ou mais) |
| `PASTA_FOTOS` | pasta das fotos, fora da pasta do site; padrão `~/raio-x-limpeza-fotos` |

- Avisos da central: `POST /api/aviso-central`, protegido pela assinatura.
- Painel administrativo (`#geral`, `#clientes`, `#cliente/CODIGO`, `#cortesias`, `#financeiro`, `#sistema`): só a conta de administração entra. Ela também abre a operação de qualquer condomínio (`servidor/painel.mjs`), sem registrar nem conferir limpeza, e cada abertura fica na tabela `atividade`. As regras de cortesia ficam em `servidor/cortesias.mjs`.
- Desconto de 1 a 99% é aplicado depois do desconto de administradora e vai para a central em reais; a cobrança mínima é R$ 5,00. Isenção (100%) não passa pela central: o acesso é liberado aqui, mesmo com `COBRANCA=fechada`. Uma conferência de hora em hora termina o que venceu e volta o valor ao normal.
- Preços e faixas: `servidor/produtos.mjs`. Ao mudar, reinicie o servidor (os produtos são enviados ao ligar) e ajuste o texto em `servidor/pagina.html`.
- `servidor/central-wl.mjs` veio pronto da WL Central: não alterar.
- A central de teste e os testes de integração ficam fora do repositório, porque tudo aqui é publicado.

## Tempo de guarda

- Fotos por 90 dias e textos por 1 ano, em `servidor/guarda.mjs` (`PRAZO`). Uma vez por dia o servidor apaga de vez o que venceu. Ficam as ocorrências abertas e a última vez de cada serviço periódico.
- O painel do condomínio avisa 15 dias antes, com botão para baixar as fotos em ZIP. O responsável baixa mesmo com o uso pausado.
- Ao mudar o prazo, ajuste o texto de privacidade em `servidor/pagina.html`.
- O backup é o da hospedagem. `PASTA_FOTOS` precisa ficar dentro da conta de hospedagem para entrar nele.

## Segurança

- Na demonstração, os dados ficam só no navegador. Para clientes, ficam no servidor, separados por empresa, e cada perfil só faz o que pode.
- O navegador nunca decide preço, desconto nem acesso. O acesso só muda pelo que a central responde.
- CPF e CNPJ não são gravados: ficam os 2 últimos números e um resumo com segredo do servidor.
- Backups importados e dados recebidos passam por limpeza antes de serem usados.
- Link de acesso da equipe vale uma vez só, por 7 dias. Gerar um novo derruba o anterior.
- Sessão da administração do site dura 1 dia. Login tem limite de tentativas por e-mail e por endereço.
- Pedidos sem conta aceitam no máximo 200 KB; aviso de morador, até 3 fotos de 1,5 MB.
- Testes de segurança ficam fora do repositório, junto com os de integração (`seguranca.mjs`).
- Nunca coloque chaves, senhas ou segredos neste repositório: ele é público.
