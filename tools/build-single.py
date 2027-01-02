#!/usr/bin/env python3
"""Gera a versão em arquivo único (raio-x-limpeza.html) a partir de servidor/pagina.html.

Uso: python3 tools/build-single.py SAIDA.html
Imagens, fontes e bibliotecas de vendor/ entram embutidas no próprio HTML.
"""
import base64, json, mimetypes, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'raio-x-limpeza.html')
html = (ROOT / 'servidor/pagina.html').read_text(encoding='utf-8')

def data_url(rel):
    p = ROOT / rel
    mime = mimetypes.guess_type(p.name)[0] or ('font/woff2' if p.suffix == '.woff2' else 'application/octet-stream')
    return f'data:{mime};base64,' + base64.b64encode(p.read_bytes()).decode()

def js(rel):
    return (ROOT / rel).read_text(encoding='utf-8').replace('</script', '<\\/script')

# bibliotecas
for lib in ('vendor/qrcode.min.js', 'vendor/jspdf.umd.min.js', 'app/nuvem.js', 'app/animacoes.js', 'app/interacoes.js', 'app/passeio.js'):
    tag = f'<script src="{lib}"></script>'
    assert tag in html, tag
    html = html.replace(tag, '<script>' + js(lib) + '</script>')
# animações: no arquivo único não há de onde buscar, então vão junto
anim = {p.stem: p.read_text(encoding='utf-8') for p in sorted((ROOT / 'img/anim').glob('*.svg'))}
html = html.replace('<script>/* Animações do site.', '<script>window.ANIM=' + json.dumps(anim, ensure_ascii=False).replace('</', '<\\/') + '</script>\n<script>/* Animações do site.', 1)
assert 'window.ANIM=' in html
# leitor de QR: carregado só quando a câmera abre
html = html.replace('<script>\n\'use strict\';', '<script type="text/plain" id="jsqr-src">' + js('vendor/jsQR.min.js') + '</script>\n<script>\n\'use strict\';', 1)
old = "const s=document.createElement('script');s.src='vendor/jsQR.min.js';"
assert old in html
html = html.replace(old, "const s=document.createElement('script');s.text=document.getElementById('jsqr-src').textContent;document.head.appendChild(s);ok();return;")
# mapa de imagens usado pelo app (RIMG)
imgs = sorted(p.name for p in (ROOT / 'img').iterdir() if p.suffix in ('.jpg', '.png', '.webp'))
imgmap = 'const IMG={' + ','.join(f"'img/{n}':'{data_url('img/' + n)}'" for n in imgs) + '};'
html = html.replace("\n'use strict';\n", "\n'use strict';\n" + imgmap + '\n', 1)
# referências diretas em HTML e CSS (não mexe nas URLs absolutas de compartilhamento)
html = re.sub(r'(src|href)="((?:img|fonts)/[\w.-]+)"', lambda m: f'{m.group(1)}="{data_url(m.group(2))}"', html)
html = re.sub(r"url\(['\"]?((?:img|fonts)/[\w.-]+)['\"]?\)", lambda m: f'url({data_url(m.group(1))})', html)
out.write_text(html, encoding='utf-8')
print(out, len(html))
