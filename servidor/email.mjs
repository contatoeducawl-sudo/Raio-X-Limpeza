/* Envio de e-mail pela caixa postal do site. Sem EMAIL_USUARIO e EMAIL_SENHA, nada é enviado. */
import nodemailer from 'nodemailer';
import { cfg } from './config.mjs';
const { servidor, porta, usuario, senha } = cfg.email, local = servidor === '127.0.0.1';
export const emailLigado = !!(usuario && senha);
const correio = emailLigado ? nodemailer.createTransport({ host: servidor, port: porta, secure: porta === 465, requireTLS: porta !== 465 && !local, ignoreTLS: local, auth: { user: usuario, pass: senha }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 60000 }) : null;
/* Falha da nossa caixa postal, e não do endereço de quem recebe: não adianta tentar os outros clientes agora. */
export const falhaGeral = e => e.code !== 'EENVELOPE' || /^4|quota|limit/i.test(String(e.response ?? ''));
/* O erro em palavras que a administração entende. */
export const explicar = e => e.code === 'SEM_EMAIL' ? e.message : e.code === 'EENVELOPE' && !falhaGeral(e) ? 'O endereço foi recusado. Confira se está escrito certo.' : e.code === 'EAUTH' ? 'A caixa postal recusou o e-mail ou a senha. Confira EMAIL_USUARIO e EMAIL_SENHA na Hostinger.' : 'Não deu para enviar. Tente de novo em alguns minutos.';
export async function enviarEmail({ para, assunto, texto, html, anexos = [] }) {
  if (!correio) throw Object.assign(new Error('O e-mail do site ainda não foi configurado.'), { code: 'SEM_EMAIL' });
  const r = await correio.sendMail({ from: { name: 'Raio-X Limpeza', address: usuario }, to: { name: '', address: para }, subject: assunto, text: texto, html, attachments: anexos, disableFileAccess: true, disableUrlAccess: true });
  if (!r.accepted.length) throw Object.assign(new Error('Endereço recusado'), { code: 'EENVELOPE' });
}
