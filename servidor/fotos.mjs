/* Fotos reduzidas para o PDF da semana. A foto guardada no site não muda. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { cfg } from './config.mjs';

/* Sem a biblioteca (hospedagem que não a instalou), as fotos entram do tamanho em que foram guardadas, até o limite. */
const sharp = await import('sharp').then(m => m.default, e => { console.error('fotos do relatório sem redução:', e.code ?? e.message); return null; });
if (sharp) { sharp.cache(false); sharp.concurrency(1); }

/* O e-mail cresce cerca de 37% no envio, e as caixas postais costumam recusar acima de 25 MB. */
const LIMITE = 14e6, TAMANHOS = [[1000, 72], [760, 68], [560, 62], [420, 55]];
const NOME = /^fotos\/([0-9a-f]{32}\.(?:jpg|png|webp))$/;
/* Largura e altura escritas no próprio JPEG. */
function medidas(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xff;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { alt: b.readUInt16BE(i + 5), larg: b.readUInt16BE(i + 7) }; i += 2 + b.readUInt16BE(i + 2); }
  return null;
}
async function umaFoto(arquivo, tam) {
  if (!sharp) { const dados = await readFile(arquivo), m = medidas(dados); return m?.larg && m.alt ? { dados, ...m } : null; }
  const { data, info } = await sharp(arquivo, { limitInputPixels: 3e7 }).rotate().resize(tam[0], tam[0], { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: tam[1], mozjpeg: false }).toBuffer({ resolveWithObject: true });
  return { dados: data, larg: info.width, alt: info.height };
}
/* Escolhe o maior tamanho em que todas cabem; se nem no menor couberem, `fora` diz quantas ficaram de fora. */
export async function reduzir(empresa, nomes, limite = LIMITE) {
  const lista = [...new Set(nomes)].filter(n => NOME.test(n)), arq = n => path.join(cfg.fotos, String(empresa), NOME.exec(n)[1]);
  const abrir = async (n, tam) => { try { return await umaFoto(arq(n), tam); } catch (e) { console.error('foto do relatório', e.code ?? e.message); return null; } };
  let qual = 0;
  if (sharp && lista.length) { // mede em algumas fotos espalhadas, para não refazer todas a cada tamanho
    const passo = Math.max(1, Math.floor(lista.length / 8)), prova = lista.filter((_, i) => i % passo === 0).slice(0, 8);
    for (; qual < TAMANHOS.length - 1; qual++) { let soma = 0, n = 0; for (const p of prova) { const f = await abrir(p, TAMANHOS[qual]); if (f) { soma += f.dados.length; n++; } } if (!n || soma / n * lista.length * 1.1 <= limite) break; }
  }
  const imagens = new Map(); let total = 0;
  for (const n of lista) { const f = await abrir(n, TAMANHOS[qual]); if (f && total + f.dados.length <= limite) { imagens.set(n, f); total += f.dados.length; } }
  return { imagens, fora: nomes.filter(n => !imagens.has(n)).length };
}
