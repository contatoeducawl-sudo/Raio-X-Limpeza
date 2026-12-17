# Raio-X Limpeza

Site e protótipo do Raio-X Limpeza: gestão da faxina das áreas comuns do condomínio.

No ar em https://contatoeducawl-sudo.github.io/Raio-X-Limpeza/

## Arquivo único

`python3 tools/build-single.py raio-x-limpeza.html` gera a versão em um só arquivo HTML, com imagens, fontes e bibliotecas embutidas.

## Segurança

- Os dados ficam só no navegador (localStorage). Não há servidor nem senha: é uma demonstração.
- Backups importados passam por limpeza (`clean()` / `validState()`) antes de serem usados.
- A página tem Content-Security-Policy: só carrega scripts, fontes e imagens do próprio site e não envia dados para fora.
- Nunca coloque chaves de API, tokens ou segredos de pagamento neste repositório: ele é público.
