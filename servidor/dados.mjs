/* Dados de cada empresa cliente: áreas, pessoas, registros, ocorrências e fotos. */
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cfg } from './config.mjs';
import { Falha, q, transacao, um } from './banco.mjs';
import { texto } from './contas.mjs';

const TIPOS = new Set(['geral', 'pessoa', 'area', 'off', 'ex', 'oc']), PAPEIS = ['admin', 'zelador', 'equipe'];
const hojeSP = (n = 0) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
const FOTO = /^fotos\/[0-9a-f]{32}\.(jpg|png|webp)$/, NOVA = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;

/* ---- limpeza: só entra o formato esperado (mesmas regras do clean() da página) ---- */
const RUIM = new Set(['__proto__', 'constructor', 'prototype']), IDS = new Set(['id', 'area', 'rot', 'resp', 'k']), HORA = new Set(['ini', 'fim', 'hora', 'prazo']), DATA = new Set(['data', 'inicio', 'ult']), CURTO = new Set(['st', 'papel', 'cat', 't']), IMGS = new Set(['antes', 'depois', 'fotos']);
function limpar(v, k = '', n = 0) {
  if (n > 8) return null;
  if (Array.isArray(v)) {
    if (IMGS.has(k)) return v.filter(x => typeof x === 'string' && (FOTO.test(x) || NOVA.test(x))).slice(0, 8);
    if (k === 'horas') return v.map(x => String(x).replace(/[^\d:]/g, '').slice(0, 5)).slice(0, 48);
    return v.slice(0, 300).map(x => limpar(x, '', n + 1));
  }
  if (v && typeof v === 'object') { const o = {}; for (const c of Object.keys(v).slice(0, 60)) if (!RUIM.has(c)) o[c] = limpar(v[c], c, n + 1); return o; }
  if (typeof v === 'string') {
    if (IDS.has(k)) return v.replace(/[^\w|.:-]/g, '').slice(0, 80);
    if (HORA.has(k)) return v.replace(/[^\d:]/g, '').slice(0, 5);
    if (DATA.has(k)) return v.replace(/[^\d-]/g, '').slice(0, 10);
    if (CURTO.has(k)) return v.replace(/\W/g, '').slice(0, 20);
    if (k === 'img') return /^img\/[\w-]+\.(jpg|png|webp)$/.test(v) ? v : 'img/hall.jpg';
    return v.slice(0, 5000);
  }
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  return typeof v === 'boolean' ? v : null;
}
function formaCerta(t, j) {
  const s = x => typeof x === 'string', a = Array.isArray, freq = f => f && (f.t === 'per' ? f.cada >= 1 : a(f.horas) && f.horas.length && (f.t === 'dia' || (f.t === 'sem' && a(f.dias)) || (f.t === 'mes' && f.dia >= 1)));
  if (t === 'geral') return j.cond && s(j.cond.nome) && j.cfg && typeof j.cfg === 'object' && !a(j.cfg);
  if (t === 'pessoa') return s(j.nome) && PAPEIS.includes(j.papel);
  if (t === 'area' || t === 'off') return s(j.nome) && s(j.img) && a(j.rots) && j.rots.every(r => r && s(r.id) && s(r.nome) && ['limp', 'lav', 'vid', 'san', 'hig'].includes(r.cat) && a(r.itens) && freq(r.f));
  if (t === 'ex') return s(j.k) && s(j.area) && s(j.rot) && /^\d{4}-\d\d-\d\d$/.test(j.data) && a(j.itens) && a(j.antes) && a(j.depois);
  return s(j.tipo) && s(j.desc) && s(j.area) && ['aberta', 'resolvida'].includes(j.st);
}

/* ---- fotos: ficam em arquivo, fora da pasta do site ---- */
async function guardarFoto(empresa, dado, max = 1.5e6) {
  const m = NOVA.exec(dado), b = Buffer.from(m[2], 'base64'); if (b.length > max) throw new Falha('Foto grande demais.', 413);
  const ext = b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.subarray(1, 4).toString() === 'PNG' ? 'png' : b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null;
  if (!ext) throw new Falha('Arquivo de foto inválido.');
  const id = randomBytes(16).toString('hex'), pasta = path.join(cfg.fotos, String(empresa));
  await mkdir(pasta, { recursive: true }); await writeFile(path.join(pasta, `${id}.${ext}`), b);
  await q('INSERT INTO fotos VALUES (?,?,?,?)', [id, empresa, ext, Date.now()]); return `fotos/${id}.${ext}`;
}
async function trocarFotos(empresa, j, max) {
  for (const o of [j, j.conf]) if (o && typeof o === 'object') for (const k of IMGS) if (Array.isArray(o[k])) {
    const l = []; for (const f of o[k]) l.push(f.startsWith('data:') ? await guardarFoto(empresa, f, max) : f); o[k] = l;
  }
}
/* Para a administração do site, que pode abrir qualquer condomínio. */
export async function empresaDaFoto(nome) { return (await um('SELECT empresa_id FROM fotos WHERE id=?', [String(nome).slice(0, 32)]))?.empresa_id ?? 0; }
export async function acharFoto(empresa, nome) {
  const m = /^([0-9a-f]{32})\.(jpg|png|webp)$/.exec(nome), f = m && await um('SELECT * FROM fotos WHERE id=? AND empresa_id=?', [m[1], empresa]);
  return f ? path.join(cfg.fotos, String(empresa), `${f.id}.${f.ext}`) : null;
}

/* ---- ler e gravar ---- */
export async function ler(quem, desde) {
  const e = await um('SELECT versao,cod FROM empresas WHERE id=?', [quem.empresa.id]);
  const l = await q('SELECT tipo,id,json,apagado FROM dados WHERE empresa_id=? AND versao>? AND versao<=? AND (apagado=0 OR ?>0) ORDER BY criado, id', [quem.empresa.id, desde, e.versao, desde]);
  return { versao: Number(e.versao), cod: e.cod, itens: l.map(r => r.apagado ? { t: r.tipo, id: r.id, x: 1 } : { t: r.tipo, id: r.id, j: JSON.parse(r.json) }) };
}
const proibido = () => { throw new Falha('O seu acesso não permite essa mudança.', 403); };

/* O que cada perfil pode fazer. "velho" é o que está no banco, ou null. Devolve o que será gravado. */
function regra(quem, t, id, novo, velho) {
  const p = quem.papel, eu = quem.pessoa.id;
  if (t === 'ex') {
    if (quem.suporte) throw new Falha('Registrar e conferir limpeza é só para a equipe do condomínio.', 403);
    if (!novo) proibido();
    if (!velho) {
      if (p !== 'equipe') proibido();
      if (novo.data > hojeSP(-1)) throw new Falha('Data do registro inválida.');
      const { conf, ...r } = novo; return { ...r, id, por: eu, st: 'conf', ts: Math.min(Number(r.ts) || Date.now(), Date.now()) };
    }
    if (p === 'equipe') { if (velho.por === eu && velho.st === 'conf') return velho; proibido(); }
    if (!['ok', 'ress', 'ref'].includes(novo.st) || !novo.conf || typeof novo.conf !== 'object') proibido();
    return { ...velho, st: novo.st, conf: { ...novo.conf, por: velho.conf && velho.st === novo.st ? velho.conf.por : eu, fotos: Array.isArray(novo.conf.fotos) ? novo.conf.fotos : [] } };
  }
  if (t === 'oc') {
    if (!novo) proibido();
    if (!velho) { const { res, ...r } = novo; return { ...r, data: r.data > hojeSP(60) && r.data <= hojeSP(-1) ? r.data : hojeSP(), id, por: quem.pessoa.nome, st: 'aberta' }; }
    if (p === 'equipe') proibido();
    return { ...velho, st: novo.st, ...(novo.res && typeof novo.res === 'object' ? { res: { ...novo.res, por: quem.pessoa.nome } } : {}) };
  }
  if (p !== 'admin') proibido();
  if (t === 'geral' && (!novo || id !== 'geral')) proibido();
  if (t === 'pessoa' && id === 'adm') { if (!novo) proibido(); return { ...novo, id, papel: 'admin' }; }
  /* A data da última vez do serviço periódico é do servidor (guarda.mjs): um aparelho desatualizado não a apaga. */
  if (t === 'area' && novo && velho) for (const r of novo.rots) { const v = velho.rots.find(o => o.id === r.id)?.ult; if (v && !(r.ult >= v)) r.ult = v; }
  return novo && t !== 'geral' ? { ...novo, id } : novo;
}

export async function gravarDados(quem, lista) {
  if (!Array.isArray(lista) || !lista.length || lista.length > 200) throw new Falha('Pedido inválido.');
  const emp = quem.empresa.id, prontos = [];
  for (const m of lista) {
    const t = m?.t, id = String(m?.id ?? ''); if (!TIPOS.has(t) || !/^[\w.-]{1,80}$/.test(id)) throw new Falha('Pedido inválido.');
    const novo = m.x ? null : limpar(m.j); if (!m.x && (!novo || typeof novo !== 'object' || Array.isArray(novo) || !formaCerta(t, novo))) throw new Falha('Dados em formato inválido.');
    const r = await um('SELECT json,apagado FROM dados WHERE empresa_id=? AND tipo=? AND id=?', [emp, t, id]);
    regra(quem, t, id, novo && structuredClone(novo), r && !r.apagado ? JSON.parse(r.json) : null); // confere a permissão antes de guardar fotos
    /* Aviso de morador (sem conta): fotos menores, para ninguém encher o disco. */
    if (novo) await trocarFotos(emp, novo, quem.pessoa.id ? 4e6 : 1.5e6); prontos.push({ t, id, novo });
  }
  return transacao(async c => {
    await q('UPDATE empresas SET versao=versao+1 WHERE id=?', [emp], c); // trava a empresa: um gravador por vez
    const v = Number((await um('SELECT versao FROM empresas WHERE id=?', [emp], c)).versao), itens = [];
    for (const { t, id, novo } of prontos) {
      const r = await um('SELECT json,apagado FROM dados WHERE empresa_id=? AND tipo=? AND id=?', [emp, t, id], c), velho = r && !r.apagado ? JSON.parse(r.json) : null;
      const fim = regra(quem, t, id, novo, velho);
      if (!fim) {
        if (r) await q('UPDATE dados SET apagado=1, versao=? WHERE empresa_id=? AND tipo=? AND id=?', [v, emp, t, id], c);
        if (t === 'pessoa') { await q('DELETE FROM sessoes WHERE empresa_id=? AND pessoa_id=?', [emp, id], c); await q('DELETE FROM convites WHERE empresa_id=? AND pessoa_id=?', [emp, id], c); }
        itens.push({ t, id, x: 1 }); continue;
      }
      const j = JSON.stringify(fim); if (j.length > 300000) throw new Falha('Dados grandes demais.', 413);
      await q(`INSERT INTO dados (empresa_id,tipo,id,json,area,dia,versao,criado,apagado) VALUES (?,?,?,?,?,?,?,?,0)
        ON DUPLICATE KEY UPDATE criado=IF(apagado=1,VALUES(criado),criado), json=VALUES(json), area=VALUES(area), dia=VALUES(dia), versao=VALUES(versao), apagado=0`,
        [emp, t, id, j, t === 'ex' ? fim.area : null, t === 'ex' ? fim.data : null, v, v], c);
      itens.push({ t, id, j: fim });
    }
    return { versao: v, itens };
  });
}

/* ---- página pública do QR Code ---- */
export async function publico(cod, area) {
  const e = await um('SELECT * FROM empresas WHERE cod=?', [String(cod)]); if (!e) throw new Falha('Este QR Code não corresponde a nenhuma área cadastrada.', 404);
  if (!e.acesso) return { pausado: true };
  const uma = async (t, id) => { const r = await um('SELECT json FROM dados WHERE empresa_id=? AND tipo=? AND id=? AND apagado=0', [e.id, t, id]); return r && JSON.parse(r.json); };
  const a = await uma('area', String(area)); if (!a) throw new Falha('Este QR Code não corresponde a nenhuma área cadastrada.', 404);
  const g = await uma('geral', 'geral'), corte = hojeSP(1), vistos = new Set(), ex = [];
  for (const r of await q("SELECT json FROM dados WHERE empresa_id=? AND area=? AND tipo='ex' AND apagado=0 ORDER BY dia DESC, criado DESC LIMIT 1000", [e.id, a.id])) {
    const x = JSON.parse(r.json), per = a.rots.find(o => o.id === x.rot)?.f.t === 'per', ultimo = per && x.st !== 'ref' && !vistos.has(x.rot);
    if (x.data < corte && !ultimo) continue; if (ultimo) vistos.add(x.rot);
    ex.push({ id: x.id, k: x.k, area: x.area, rot: x.rot, data: x.data, slot: x.slot, prazo: x.prazo, por: x.por, ini: x.ini, fim: x.fim, ts: x.ts, itens: [], antes: [], depois: [], obs: '', st: x.st, ...(x.conf ? { conf: { por: x.conf.por, motivo: '', nota: '', fotos: [] } } : {}) });
  }
  /* Para quem é de fora, só o primeiro nome da pessoa e a função dela. */
  const usados = new Set([...a.rots.map(r => r.resp), ...ex.flatMap(x => [x.por, x.conf?.por])]), pessoas = [];
  for (const id of usados) if (id) { const p = await uma('pessoa', id); if (p) pessoas.push({ id, nome: p.terc ? p.nome : String(p.nome).split(/\s+/)[0], papel: p.papel, func: '' }); }
  return { estado: { v: 2, off: [], inicio: g.inicio, cond: { nome: g.cond.nome, end: '', sind: '' }, cfg: { reqQR: false }, pessoas, areas: [a], ex, oc: [], sess: null } };
}
export async function avisoMorador(cod, area, b) {
  const e = await um('SELECT * FROM empresas WHERE cod=? AND acesso=1', [String(cod)]); if (!e) throw new Falha('Serviço pausado. Fale com o responsável.', 409);
  if (!await um("SELECT 1 AS x FROM dados WHERE empresa_id=? AND tipo='area' AND id=? AND apagado=0", [e.id, String(area)])) throw new Falha('Área não encontrada.', 404);
  const desc = texto(b.desc, 1000), agora = new Date(); if (!desc) throw new Falha('Conte o que aconteceu.');
  const nome = texto(b.por, 80), oc = { data: hojeSP(), hora: agora.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }), area: String(area), tipo: texto(b.tipo, 60) || 'Reclamação de morador', desc, fotos: (Array.isArray(b.fotos) ? b.fotos : []).slice(0, 3), st: 'aberta' };
  await gravarDados({ papel: 'equipe', empresa: e, pessoa: { id: '', nome: nome ? `Morador (${nome})` : 'Morador' } }, [{ t: 'oc', id: 'oc-' + randomBytes(6).toString('hex'), j: oc }]);
}
