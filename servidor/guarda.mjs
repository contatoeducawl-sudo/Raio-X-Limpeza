/* Tempo de guarda: apaga as fotos e os textos que passaram do prazo, avisa antes e entrega as fotos em um arquivo só. */
import { once } from 'node:events';
import { readdir, readFile, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { cfg } from './config.mjs';
import { comTrava, Falha, q, transacao, um } from './banco.mjs';
import { diaSP } from './cobranca.mjs';

/* Prazos escolhidos em 27/12/2026. Ao mudar, ajuste também o texto de privacidade em servidor/pagina.html. */
export const PRAZO = { fotos: 90, textos: 365, aviso: 15 };
/* Um dia conta inteiro: a foto do dia D sai no dia D + 91. */
const inicioDoDia = dia => Date.parse(`${dia}T00:00:00-03:00`), corteFotos = (folga = 0) => inicioDoDia(diaSP(PRAZO.fotos - folga));
const diaDe = ms => new Date(ms).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
const maisDias = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const arquivo = f => path.join(cfg.fotos, String(f.empresa_id), `${f.id}.${f.ext}`);
const LISTAS = ['antes', 'depois', 'fotos'], codigoDa = f => /^fotos\/([0-9a-f]{32})\./.exec(f)?.[1];

/* ---- apagar o que venceu ---- */
/* Tira do registro as fotos vencidas e anota quantas eram, para a tela explicar por que não aparecem. */
function tirarFotos(j, vencidas) {
  let n = 0;
  for (const o of [j, j.conf]) if (o && typeof o === 'object') for (const k of LISTAS) if (Array.isArray(o[k])) {
    const ficam = o[k].filter(f => !vencidas.has(codigoDa(f))); n += o[k].length - ficam.length; o[k] = ficam;
  }
  if (n) j.fotosApagadas = (Number(j.fotosApagadas) || 0) + n;
  return n > 0;
}
async function fotosDaEmpresa(empresa) {
  const l = await q('SELECT * FROM fotos WHERE empresa_id=? AND criado<?', [empresa, corteFotos()]); if (!l.length) return 0;
  const vencidas = new Set(l.map(f => f.id));
  await transacao(async c => {
    await q('UPDATE empresas SET versao=versao+1 WHERE id=?', [empresa], c); // mesma trava de quem grava registros
    const v = (await um('SELECT versao FROM empresas WHERE id=?', [empresa], c)).versao;
    for (const r of await q("SELECT tipo,id,json FROM dados WHERE empresa_id=? AND tipo IN ('ex','oc') AND json LIKE '%fotos/%'", [empresa], c)) {
      const j = JSON.parse(r.json); if (tirarFotos(j, vencidas)) await q('UPDATE dados SET json=?, versao=? WHERE empresa_id=? AND tipo=? AND id=?', [JSON.stringify(j), v, empresa, r.tipo, r.id], c);
    }
  });
  /* O arquivo sai antes da linha: se algo falhar no meio, a próxima passada termina. */
  let n = 0;
  for (const f of l) {
    try { await unlink(arquivo(f)); } catch (e) { if (e.code !== 'ENOENT') { console.error('guarda', e.code); continue; } }
    await q('DELETE FROM fotos WHERE id=?', [f.id]); n++;
  }
  return n;
}
/* Ficam, mesmo antigos: a última vez de cada serviço periódico (marca quando vence o próximo) e ocorrência ainda aberta. */
async function textosDaEmpresa(empresa) {
  const corte = diaSP(PRAZO.textos), sai = [];
  const ex = await q("SELECT id,json FROM dados WHERE empresa_id=? AND tipo='ex' AND apagado=0 AND dia<?", [empresa, corte]);
  if (ex.length) {
    const per = new Set((await q("SELECT json FROM dados WHERE empresa_id=? AND tipo IN ('area','off') AND apagado=0", [empresa])).flatMap(r => JSON.parse(r.json).rots.filter(o => o.f.t === 'per').map(o => o.id))), ultima = new Map();
    if (per.size) for (const r of await q("SELECT id,json FROM dados WHERE empresa_id=? AND tipo='ex' AND apagado=0", [empresa])) {
      const j = JSON.parse(r.json); if (per.has(j.rot) && j.st !== 'ref' && !(ultima.get(j.rot)?.data > j.data)) ultima.set(j.rot, { id: r.id, data: j.data });
    }
    const ficam = new Set([...ultima.values()].map(x => x.id)); sai.push(...ex.filter(r => !ficam.has(r.id)).map(r => ['ex', r.id]));
  }
  for (const r of await q("SELECT id,json FROM dados WHERE empresa_id=? AND tipo='oc' AND apagado=0", [empresa])) {
    const j = JSON.parse(r.json); if (j.st === 'resolvida' && /^\d{4}-\d\d-\d\d$/.test(j.data) && j.data < corte) sai.push(['oc', r.id]);
  }
  if (sai.length) await transacao(async c => {
    await q('UPDATE empresas SET versao=versao+1 WHERE id=?', [empresa], c);
    const v = (await um('SELECT versao FROM empresas WHERE id=?', [empresa], c)).versao;
    for (const [t, id] of sai) await q("UPDATE dados SET apagado=1, json='{}', versao=? WHERE empresa_id=? AND tipo=? AND id=?", [v, empresa, t, id], c);
  });
  return sai.length;
}
/* Uma vez por dia. Erro em um cliente não para os outros. */
export async function apagarVencidos() {
  const lerUltima = async () => JSON.parse((await um("SELECT valor FROM ajustes WHERE chave='guarda'"))?.valor ?? 'null'), hoje = diaSP();
  if ((await lerUltima())?.dia === hoje) return;
  await comTrava('guarda', async () => {
    if ((await lerUltima())?.dia === hoje) return;
    let fotos = 0, textos = 0, falhas = 0;
    for (const { id } of await q('SELECT id FROM empresas')) try { fotos += await fotosDaEmpresa(id); textos += await textosDaEmpresa(id); } catch (e) { falhas++; console.error('guarda', id, e.message); }
    await q("REPLACE INTO ajustes VALUES ('guarda',?)", [JSON.stringify({ dia: hoje, fotos, textos, falhas })]);
  });
}

/* ---- avisar ---- */
/* Para o cliente: o que sai nos próximos dias. "de" e "ate" são os dias das fotos; "sai" é quando a primeira é apagada. */
export async function aviso(empresa) {
  const r = await um('SELECT COUNT(*) AS n, MIN(criado) AS de, MAX(criado) AS ate FROM fotos WHERE empresa_id=? AND criado<?', [empresa, corteFotos(PRAZO.aviso)]);
  const total = (await um('SELECT COUNT(*) AS n FROM fotos WHERE empresa_id=?', [empresa])).n;
  return { prazo: PRAZO, total, saindo: r.n ? { n: r.n, de: diaDe(r.de), ate: diaDe(r.ate), sai: maisDias(diaDe(r.de), PRAZO.fotos + 1) } : null };
}
/* Para a administração do site. O espaço é somado nos arquivos, no máximo a cada 10 minutos. */
let espaco = { em: 0, bytes: 0 };
export async function situacao() {
  if (Date.now() - espaco.em > 6e5) {
    let bytes = 0;
    for (const p of await readdir(cfg.fotos, { recursive: true, withFileTypes: true }).catch(() => [])) if (p.isFile()) bytes += (await stat(path.join(p.parentPath ?? p.path, p.name)).catch(() => ({ size: 0 }))).size;
    espaco = { em: Date.now(), bytes };
  }
  const f = await um('SELECT COUNT(*) AS n, MIN(criado) AS de FROM fotos'), u = await um("SELECT valor FROM ajustes WHERE chave='guarda'");
  return { prazo: PRAZO, fotos: f.n, desde: f.de ? diaDe(f.de) : null, bytes: espaco.bytes, ultima: u ? JSON.parse(u.valor) : null };
}

/* ---- baixar as fotos ---- */
const limpo = (s, n) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, n);
async function nomes(empresa) {
  const m = new Map(), area = new Map(), rot = new Map();
  for (const r of await q("SELECT json FROM dados WHERE empresa_id=? AND tipo IN ('area','off') AND apagado=0", [empresa])) { const a = JSON.parse(r.json); area.set(a.id, a.nome); for (const o of a.rots) rot.set(o.id, o.nome); }
  for (const r of await q("SELECT tipo,json FROM dados WHERE empresa_id=? AND tipo IN ('ex','oc') AND json LIKE '%fotos/%'", [empresa])) {
    const j = JSON.parse(r.json), base = [j.data, limpo(area.get(j.area), 40) || 'area', limpo(r.tipo === 'ex' ? rot.get(j.rot) : 'ocorrencia', 40) || 'servico'].join('_');
    for (const [o, pre] of [[j, ''], [j.conf, 'conferencia']]) if (o && typeof o === 'object') for (const k of LISTAS) if (Array.isArray(o[k])) for (const f of o[k]) { const id = codigoDa(f); if (id) m.set(id, `${base}_${pre || (k === 'fotos' ? 'foto' : k)}`); }
  }
  return m;
}
/* ZIP sem compressão, porque foto já vem comprimida. Vai saindo aos poucos, sem ocupar a memória do servidor. */
export async function baixarFotos(empresa, de, ate, res) {
  if (![de, ate].every(d => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(inicioDoDia(d))) || de > ate) throw new Falha('Escolha as duas datas do período.');
  const l = await q('SELECT * FROM fotos WHERE empresa_id=? AND criado>=? AND criado<? ORDER BY criado', [empresa, inicioDoDia(de), inicioDoDia(ate) + 864e5]), itens = []; let soma = 0;
  for (const f of l) { const s = await stat(arquivo(f)).catch(() => null); if (s) { itens.push(f); soma += s.size + 400; } }
  if (!itens.length) throw new Falha('Nenhuma foto nesse período.', 404);
  if (itens.length > 60000 || soma > 3.9e9) throw new Falha('São fotos demais para um arquivo só. Escolha um período menor.', 413);
  if (res.req.method === 'HEAD') return res.end(); // a página confere antes de baixar
  const nome = await nomes(empresa), usados = new Map(), indice = []; let pos = 0;
  const manda = async b => { if (res.destroyed) throw new Error('download interrompido'); pos += b.length; if (!res.write(b)) await Promise.race([once(res, 'drain'), once(res, 'close')]); };
  res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="fotos-limpeza-${de}-a-${ate}.zip"` });
  try {
    for (const f of itens) {
      const b = await readFile(arquivo(f)).catch(() => null); if (!b) continue;
      const base = nome.get(f.id) ?? `${diaDe(f.criado)}_foto`, n = (usados.get(base) ?? 0) + 1; usados.set(base, n);
      const nm = Buffer.from(`${base}_${n}.${f.ext}`), h = Buffer.alloc(26), [a, m, d] = diaDe(f.criado).split('-').map(Number);
      h.writeUInt16LE(20, 0); h.writeUInt16LE(((a - 1980) << 9) | (m << 5) | d, 8); h.writeUInt32LE(crc32(b), 10); h.writeUInt32LE(b.length, 14); h.writeUInt32LE(b.length, 18); h.writeUInt16LE(nm.length, 22);
      const fim = Buffer.alloc(14); fim.writeUInt32LE(pos, 10);
      indice.push(Buffer.from('504b01021400', 'hex'), h, fim, nm);
      await manda(Buffer.concat([Buffer.from('504b0304', 'hex'), h, nm, b]));
    }
    const ini = pos, dir = Buffer.concat(indice), f = Buffer.alloc(22), n = indice.length / 4;
    f.writeUInt32BE(0x504b0506, 0); f.writeUInt16LE(n, 8); f.writeUInt16LE(n, 10); f.writeUInt32LE(dir.length, 12); f.writeUInt32LE(ini, 16);
    await manda(dir); res.end(f);
  } catch (e) { console.error('fotos em zip', e.message); res.destroy(); }
}
