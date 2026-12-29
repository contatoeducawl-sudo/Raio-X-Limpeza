/* Verificação em duas etapas da administração do site: além da senha, um código de 6 números do aplicativo
   autenticador do celular (Google Authenticator, Microsoft Authenticator, Authy e outros). Padrão TOTP, RFC 6238.
   O segredo fica no banco, cifrado com SEGREDO_SITE. Celular perdido: grave ADMIN_2FA=desligar na Hostinger,
   reinicie, entre só com a senha, ligue de novo e apague a variável. */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cfg } from './config.mjs';
import { Falha, q, um } from './banco.mjs';

const CHAVE = 'dono_2fa', B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const chave = () => createHash('sha256').update('2fa:' + cfg.segredoSite).digest();
function cifrar(t) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', chave(), iv), x = Buffer.concat([c.update(t, 'utf8'), c.final()]); return [iv, c.getAuthTag(), x].map(b => b.toString('base64')).join('.'); }
function decifrar(t) { const [iv, tag, x] = String(t).split('.').map(b => Buffer.from(b, 'base64')), d = createDecipheriv('aes-256-gcm', chave(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(x), d.final()]).toString('utf8'); }
const base32 = b => { let bits = '', s = ''; for (const x of b) bits += x.toString(2).padStart(8, '0'); for (let i = 0; i + 5 <= bits.length; i += 5) s += B32[parseInt(bits.slice(i, i + 5), 2)]; return s; };
const deBase32 = s => { let bits = ''; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, '0'); const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out); };
function codigoDe(segredo, passo) {
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(passo)); const h = createHmac('sha1', deBase32(segredo)).update(m).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/* Aceita o código do momento e os de 30 segundos antes e depois (relógio do celular um pouco fora). Devolve o passo usado. */
function achaPasso(segredo, codigo) {
  const c = String(codigo ?? '').replace(/\D/g, ''); if (c.length !== 6) return null; const agora = Math.floor(Date.now() / 30000);
  for (const p of [agora, agora - 1, agora + 1]) if (timingSafeEqual(Buffer.from(codigoDe(segredo, p)), Buffer.from(c))) return p;
  return null;
}

async function ler() { const r = await um('SELECT valor FROM ajustes WHERE chave=?', [CHAVE]); if (!r) return null; try { return JSON.parse(decifrar(r.valor)); } catch { console.error('2fa: segredo ilegível (SEGREDO_SITE mudou?)'); return { ilegivel: true }; } }
const gravar = v => q('REPLACE INTO ajustes VALUES (?,?)', [CHAVE, cifrar(JSON.stringify(v))]);

/* Ao ligar o servidor. */
export async function prepararDoisFatores() {
  if (process.env.ADMIN_2FA === 'desligar') { await q('DELETE FROM ajustes WHERE chave=?', [CHAVE]); console.error('ADMIN_2FA=desligar: verificação em duas etapas desligada. Ligue de novo no painel e apague a variável.'); }
}
export const ligada = async () => !!(await ler())?.ligado;
/* Na entrada da administração. Sem a verificação ligada, só a senha basta. Um código não vale duas vezes. */
export async function conferirEntrada(codigo) {
  const v = await ler(); if (!v?.ligado && !v?.ilegivel) return;
  if (v.ilegivel) throw new Falha('A verificação em duas etapas não pôde ser lida. Veja as instruções em servidor/dois-fatores.mjs.', 503);
  if (!codigo) throw new Falha('Digite o código de 6 números do aplicativo autenticador.', 401, { codigo: true });
  const p = achaPasso(v.segredo, codigo);
  if (p === null || p <= (v.ultimo ?? 0)) throw new Falha('Código errado ou já usado. Espere o próximo e tente de novo.', 401, { codigo: true });
  await gravar({ ...v, ultimo: p });
}

/* ---- painel ---- */
export async function situacao() { return { ligada: await ligada() }; }
export async function iniciar(email) {
  if (cfg.segredoSite.length < 16) throw new Falha('Grave SEGREDO_SITE na Hostinger antes de ligar a verificação.', 503);
  if (await ligada()) throw new Falha('A verificação já está ligada.', 409);
  const segredo = base32(randomBytes(20)); await gravar({ segredo, ligado: false });
  const rotulo = encodeURIComponent(`Raio-X Limpeza:${email}`);
  return { segredo, url: `otpauth://totp/${rotulo}?secret=${segredo}&issuer=${encodeURIComponent('Raio-X Limpeza')}&algorithm=SHA1&digits=6&period=30` };
}
export async function confirmar(codigo) {
  const v = await ler(); if (!v || v.ilegivel) throw new Falha('Comece de novo: clique em "Ligar".', 409); if (v.ligado) return;
  const p = achaPasso(v.segredo, codigo); if (p === null) throw new Falha('Código errado. Confira o relógio do celular e tente o próximo.');
  await gravar({ ...v, ligado: true, ultimo: p });
}
export async function desligar(codigo) {
  const v = await ler(); if (!v?.ligado) return;
  const p = achaPasso(v.segredo, codigo); if (p === null || p <= (v.ultimo ?? 0)) throw new Falha('Código errado ou já usado.');
  await q('DELETE FROM ajustes WHERE chave=?', [CHAVE]);
}
export const _teste = { codigoDe };
