/* Código por e-mail na entrada da administração do site: depois da senha, o site manda um código de 6 números
   para o e-mail da administração (ADMIN_EMAIL), e só entra quem digitar esse código. Vale 10 minutos e uma vez só.
   Sem o e-mail do site configurado (EMAIL_USUARIO e EMAIL_SENHA), a senha sozinha basta, para ninguém ficar trancado do lado de fora.
   E-mail fora do ar: grave ADMIN_2FA=desligar na Hostinger, reinicie, entre só com a senha e apague a variável depois. */
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { cfg } from './config.mjs';
import { Falha, q, um } from './banco.mjs';
import { limite } from './contas.mjs';
import { emailLigado, enviarEmail } from './email.mjs';

const CHAVE = 'dono_codigo', VALE = 10 * 6e4, TENTATIVAS = 5;
const resumo = c => createHmac('sha256', 'codigo-entrada:' + cfg.segredoSite).update(String(c)).digest('hex');
export const ativa = () => emailLigado && process.env.ADMIN_2FA !== 'desligar';
/* Mostra só o começo e o fim do e-mail: quem errar a senha de outra pessoa não descobre o endereço todo. */
export const mascarar = e => String(e).replace(/^(.)[^@]*(.@)/, '$1***$2').replace(/^(.)@/, '$1***@');

export async function prepararDoisFatores() {
  await q("DELETE FROM ajustes WHERE chave IN ('dono_2fa', ?)", [CHAVE]); // o modelo antigo (aplicativo) não vale mais
  if (!ativa()) console.error(process.env.ADMIN_2FA === 'desligar' ? 'ADMIN_2FA=desligar: a entrada da administração aceita só a senha. Apague a variável quando o e-mail voltar.' : 'E-mail do site não configurado: a entrada da administração aceita só a senha.');
}

async function mandarCodigo(u) {
  limite('codigo:' + u.id, 5, 15);
  const codigo = String(randomInt(0, 1e6)).padStart(6, '0');
  await q('REPLACE INTO ajustes VALUES (?,?)', [CHAVE, JSON.stringify({ usuario: u.id, resumo: resumo(codigo), expira: Date.now() + VALE, erros: 0 })]);
  try {
    await enviarEmail({ para: u.email, assunto: `Código de entrada: ${codigo}`,
      texto: `Seu código para entrar na administração do Raio-X Limpeza é ${codigo}.\n\nEle vale por 10 minutos e só uma vez.\nSe não foi você que tentou entrar, troque a senha (ADMIN_SENHA na Hostinger).\n\nRaio-X Limpeza\n${cfg.site}\n`,
      html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#19212a;max-width:560px"><p>Seu código para entrar na administração do Raio-X Limpeza é:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:8px 0">${codigo}</p><p>Ele vale por 10 minutos e só uma vez.</p><p style="color:#8f2a1f">Se não foi você que tentou entrar, troque a senha (ADMIN_SENHA na Hostinger).</p></div>` });
  } catch (e) {
    console.error('código de entrada', e.code ?? '', e.message); await q('DELETE FROM ajustes WHERE chave=?', [CHAVE]);
    throw new Falha('Não deu para enviar o código para o seu e-mail. Tente de novo em alguns minutos.', 503);
  }
  throw new Falha(`Enviamos um código de 6 números para ${mascarar(u.email)}. Ele vale por 10 minutos.`, 401, { codigo: true, enviado: true });
}

/* Chamado na entrada, depois da senha certa. Sem código: manda um. Com código: confere. */
export async function conferirEntrada(u, codigo) {
  if (!ativa()) return;
  const c = String(codigo ?? '').replace(/\D/g, '');
  if (!c) return mandarCodigo(u);
  const r = await um('SELECT valor FROM ajustes WHERE chave=?', [CHAVE]), v = r ? JSON.parse(r.valor) : null;
  if (!v || v.usuario !== u.id || v.expira < Date.now() || v.erros >= TENTATIVAS) {
    await q('DELETE FROM ajustes WHERE chave=?', [CHAVE]);
    throw new Falha('Este código não vale mais. Clique em "Mandar outro código".', 401, { codigo: true });
  }
  if (c.length !== 6 || !timingSafeEqual(Buffer.from(resumo(c)), Buffer.from(v.resumo))) {
    await q('REPLACE INTO ajustes VALUES (?,?)', [CHAVE, JSON.stringify({ ...v, erros: v.erros + 1 })]);
    throw new Falha(v.erros + 1 >= TENTATIVAS ? 'Código errado muitas vezes. Clique em "Mandar outro código".' : 'Código errado. Confira o e-mail e tente de novo.', 401, { codigo: true });
  }
  /* Certo: apaga antes de liberar, para o mesmo código não entrar duas vezes. */
  if (!(await q('DELETE FROM ajustes WHERE chave=? AND valor=?', [CHAVE, r.valor])).affectedRows) throw new Falha('Este código não vale mais. Clique em "Mandar outro código".', 401, { codigo: true });
}

export const situacao = () => ({ ligada: ativa(), motivo: ativa() ? '' : process.env.ADMIN_2FA === 'desligar' ? 'desligada pela variável ADMIN_2FA' : 'falta configurar o e-mail do site', para: mascarar(cfg.dono.email) });
