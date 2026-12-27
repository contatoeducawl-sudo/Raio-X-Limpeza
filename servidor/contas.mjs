/* Contas, senhas e sessões. */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cfg } from './config.mjs';
import { Falha, q, transacao, um } from './banco.mjs';
const scrypt = promisify(scryptCb), DIA = 864e5;
export const resumoToken = t => createHash('sha256').update(String(t)).digest('hex');
const novoToken = () => randomBytes(24).toString('base64url');
export const texto = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export async function cifrar(senha) { const s = randomBytes(16); return `${s.toString('hex')}:${(await scrypt(senha, s, 32)).toString('hex')}`; }
export async function confere(senha, guardada) {
  const [s, h] = String(guardada).split(':'); const r = await scrypt(String(senha), Buffer.from(s, 'hex'), 32);
  return timingSafeEqual(r, Buffer.from(h, 'hex'));
}
function senhaBoa(s) { if (typeof s !== 'string' || s.length < 8 || s.length > 200) throw new Falha('A senha precisa ter pelo menos 8 caracteres.'); return s; }

/* A conta de administração do site nasce das variáveis secretas ADMIN_EMAIL e ADMIN_SENHA. Trocar a variável troca a senha. */
export async function prepararDono() {
  const { email, senha } = cfg.dono; if (!email || senha.length < 10) { if (email) console.error('ADMIN_SENHA precisa de pelo menos 10 caracteres.'); return; }
  const u = await um('SELECT * FROM usuarios WHERE email=?', [email]);
  if (!u) await q('INSERT INTO usuarios (empresa_id,papel,nome,email,senha,criado) VALUES (NULL,?,?,?,?,?)', ['dono', 'Administração', email, await cifrar(senha), Date.now()]);
  else if (u.papel === 'dono' && !await confere(senha, u.senha)) {
    await q('UPDATE usuarios SET senha=? WHERE id=?', [await cifrar(senha), u.id]); await q('DELETE FROM sessoes WHERE usuario_id=?', [u.id]);
  } else if (u.papel !== 'dono') console.error('ADMIN_EMAIL já pertence a um cliente. Use outro e-mail para a administração.');
}

export async function abrirSessao(res, { usuario = null, empresa = null, pessoa = null, dias = 30 }) {
  const t = novoToken(); await q('DELETE FROM sessoes WHERE expira<?', [Date.now()]); await q('DELETE FROM convites WHERE expira<?', [Date.now()]);
  await q('INSERT INTO sessoes VALUES (?,?,?,?,?)', [resumoToken(t), usuario, empresa, pessoa, Date.now() + dias * DIA]);
  res.cookie('rxl', t, { httpOnly: true, sameSite: 'lax', secure: cfg.site.startsWith('https:'), maxAge: dias * DIA, path: '/' });
}
const lerCookie = (req, nome = 'rxl') => new RegExp(`(?:^|;\\s*)${nome}=([\\w-]{20,60})`).exec(req.headers.cookie ?? '')?.[1];
/* Passe da administração, separado da sessão: com o site bloqueado, ela pode testar entrando como cliente no mesmo navegador. */
export async function darPasse(res, usuario) {
  const t = novoToken(); await q('INSERT INTO sessoes VALUES (?,?,NULL,NULL,?)', [resumoToken(t), usuario, Date.now() + DIA]);
  res.cookie('rxl_passe', t, { httpOnly: true, sameSite: 'lax', secure: cfg.site.startsWith('https:'), maxAge: DIA, path: '/' });
}
export async function temPasse(req) {
  const t = lerCookie(req, 'rxl_passe');
  return !!t && !!await um("SELECT 1 AS x FROM sessoes s JOIN usuarios u ON u.id=s.usuario_id WHERE s.token=? AND s.expira>? AND u.papel='dono'", [resumoToken(t), Date.now()]);
}
export async function sair(req, res) {
  for (const nome of ['rxl', 'rxl_passe']) { const t = lerCookie(req, nome); if (t) await q('DELETE FROM sessoes WHERE token=?', [resumoToken(t)]); res.clearCookie(nome, { path: '/' }); }
}

/* Quem está pedindo. Devolve null ou { papel, usuario, empresa, pessoa }. O papel vem sempre do banco. */
export async function quem(req) {
  const t = lerCookie(req); if (!t) return null;
  const s = await um('SELECT * FROM sessoes WHERE token=? AND expira>?', [resumoToken(t), Date.now()]); if (!s) return null;
  if (s.usuario_id) {
    const u = await um('SELECT id,empresa_id,papel,nome,email FROM usuarios WHERE id=?', [s.usuario_id]); if (!u) return null;
    if (u.papel === 'dono') return { dono: true, papel: 'dono', usuario: u };
    return { responsavel: true, papel: 'admin', usuario: u, empresa: await um('SELECT * FROM empresas WHERE id=?', [u.empresa_id]), pessoa: { id: 'adm', nome: u.nome } };
  }
  const d = await um("SELECT json FROM dados WHERE empresa_id=? AND tipo='pessoa' AND id=? AND apagado=0", [s.empresa_id, s.pessoa_id]); if (!d) return null;
  const p = JSON.parse(d.json);
  return { papel: p.papel, empresa: await um('SELECT * FROM empresas WHERE id=?', [s.empresa_id]), pessoa: { id: s.pessoa_id, nome: p.nome } };
}

/* Celular com DDD: sem ele o Asaas não devolve uma compra paga em boleto. */
export function lerCelular(v) {
  const n = String(v ?? '').replace(/\D/g, '').replace(/^55(?=\d{11}$)/, '');
  if (!/^[1-9]{2}9\d{8}$/.test(n)) throw new Falha('Informe o celular com DDD, por exemplo (14) 99999-0000.', 422); return n;
}
export async function cadastrar(b) {
  const nome = texto(b.nome, 160), empresa = texto(b.empresa, 160), email = texto(b.email, 160).toLowerCase(), telefone = b.telefone ? lerCelular(b.telefone) : '', senha = senhaBoa(b.senha);
  if (nome.length < 3) throw new Falha('Informe o seu nome completo.');
  if (empresa.length < 2) throw new Falha('Informe o nome do condomínio ou da empresa.');
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) throw new Falha('E-mail inválido.');
  const tipo = b.tipo === 'administradora' ? 'administradora' : 'condominio', hash = await cifrar(senha), agora = Date.now();
  const hoje = new Date().toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
  try {
    return await transacao(async c => {
      const cod = randomBytes(8).toString('hex').slice(0, 12);
      const e = (await q('INSERT INTO empresas (cod,nome,tipo,telefone,torres,versao,criado) VALUES (?,?,?,?,?,1,?)', [cod, empresa, tipo, telefone, '[]', agora], c)).insertId;
      const u = (await q('INSERT INTO usuarios (empresa_id,papel,nome,email,senha,criado) VALUES (?,?,?,?,?,?)', [e, 'responsavel', nome, email, hash, agora], c)).insertId;
      const poe = (t, id, j) => q('INSERT INTO dados (empresa_id,tipo,id,json,versao,criado) VALUES (?,?,?,?,1,1)', [e, t, id, JSON.stringify(j)], c);
      await poe('geral', 'geral', { cond: { nome: empresa, end: '', sind: nome }, cfg: { reqQR: false }, inicio: hoje });
      await poe('pessoa', 'adm', { id: 'adm', nome, papel: 'admin', func: 'Responsável pela conta' });
      return { usuario: u, empresa: e };
    });
  } catch (e) { if (e.code === 'ER_DUP_ENTRY') throw new Falha('Este e-mail já tem conta. Entre com a sua senha.', 409); throw e; }
}

const VAZIA = '00000000000000000000000000000000:' + '0'.repeat(64);
export async function entrar(b) {
  const u = await um('SELECT * FROM usuarios WHERE email=?', [texto(b.email, 160).toLowerCase()]);
  const ok = await confere(String(b.senha ?? '').slice(0, 200), u?.senha ?? VAZIA);
  if (!u || !ok) throw new Falha('E-mail ou senha incorretos.', 401);
  return u;
}

/* Link de acesso da equipe (sem senha) ou de nova senha. Guardamos só o resumo do código. */
export async function criarConvite(tipo, { usuario = null, empresa = null, pessoa = null }, dias) {
  const t = novoToken();
  if (tipo === 'acesso') await q("DELETE FROM convites WHERE tipo='acesso' AND empresa_id=? AND pessoa_id=?", [empresa, pessoa]);
  else await q("DELETE FROM convites WHERE tipo='senha' AND usuario_id=?", [usuario]);
  await q('INSERT INTO convites VALUES (?,?,?,?,?,?)', [resumoToken(t), tipo, usuario, empresa, pessoa, Date.now() + dias * DIA]);
  return `${cfg.site}/#${tipo === 'acesso' ? 'entrar' : 'senha'}/${t}`;
}
export async function lerConvite(tipo, t) {
  const c = await um('SELECT * FROM convites WHERE token=? AND tipo=? AND expira>?', [resumoToken(t), tipo, Date.now()]);
  if (!c) throw new Falha('Este link não vale mais. Peça um novo.', 410); return c;
}
/* O link de acesso da equipe vale uma vez só: se for encaminhado depois de usado, não abre nada. */
export async function usarConvite(tipo, t) {
  const c = await lerConvite(tipo, t), r = await q('DELETE FROM convites WHERE token=?', [c.token]);
  if (!r.affectedRows) throw new Falha('Este link não vale mais. Peça um novo.', 410); return c;
}
export async function trocarSenha(t, senha) {
  const h = await cifrar(senhaBoa(senha)), c = await usarConvite('senha', t);
  await q('UPDATE usuarios SET senha=? WHERE id=?', [h, c.usuario_id]);
  await q('DELETE FROM sessoes WHERE usuario_id=?', [c.usuario_id]);
}
/* Limite simples de tentativas, por processo. */
const conta = new Map();
export function limite(chave, max, minutos) {
  const agora = Date.now(), l = (conta.get(chave) ?? []).filter(x => x > agora - minutos * 6e4);
  if (l.length >= max) throw new Falha('Muitas tentativas. Espere alguns minutos e tente de novo.', 429);
  l.push(agora); conta.set(chave, l); if (conta.size > 5000) for (const [k, v] of conta) if (v.at(-1) < agora - 36e5) conta.delete(k);
}
