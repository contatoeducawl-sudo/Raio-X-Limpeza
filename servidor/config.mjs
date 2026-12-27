/* Configuração do servidor. Tudo vem das variáveis secretas da hospedagem; nada é gravado no repositório. */
import os from 'node:os';
import path from 'node:path';
const e = process.env;
/* A Hostinger cria o banco e grava sozinha a DATABASE_URL (mysql://usuario:senha@servidor:porta/banco). As variáveis DB_* valem mais, se existirem. */
function lerUrl(t) {
  const m = /^(?:mysql|mariadb)2?:\/\/([^:/]+):(.*)@([^@:/]+)(?::(\d+))?\/([^?]+)/.exec(String(t || '').trim()); if (!m) return {};
  const d = x => { try { return decodeURIComponent(x); } catch { return x; } };
  return { user: d(m[1]), password: d(m[2]), host: m[3] === 'localhost' ? '127.0.0.1' : m[3], port: m[4], database: d(m[5]) };
}
const u = lerUrl(e.DATABASE_URL);
if (e.DATABASE_URL && !u.user) console.error('DATABASE_URL em formato desconhecido.');
export const cfg = {
  porta: Number(e.PORT || 3000),
  site: String(e.SITE_URL || 'https://raio-xlimpeza.com.br').replace(/\/+$/, ''),
  cobranca: e.COBRANCA === 'central' ? 'central' : 'fechada',
  /* Enquanto não for "aberto", só a administração entra; os outros veem o aviso de configuração. */
  aberto: e.ACESSO === 'aberto',
  central: { url: e.CENTRAL_URL || '', chave: e.CENTRAL_CHAVE || '', segredo: e.CENTRAL_SEGREDO || '' },
  segredoSite: e.SEGREDO_SITE || '',
  banco: { host: e.DB_HOST || u.host || '127.0.0.1', port: Number(e.DB_PORT || u.port || 3306), user: e.DB_USER || u.user || '', password: e.DB_SENHA || u.password || '', database: e.DB_NOME || u.database || '' },
  fotos: e.PASTA_FOTOS || path.join(os.homedir(), 'raio-x-limpeza-fotos'),
  /* Caixa postal que envia os relatórios. O padrão é o servidor de e-mail da Hostinger. */
  email: { servidor: e.EMAIL_SERVIDOR || 'smtp.hostinger.com', porta: Number(e.EMAIL_PORTA || 465), usuario: String(e.EMAIL_USUARIO || '').trim(), senha: e.EMAIL_SENHA || '' },
  dono: { email: String(e.ADMIN_EMAIL || '').trim().toLowerCase(), senha: e.ADMIN_SENHA || '' }
};
export const centralPronta = !!(cfg.central.url && cfg.central.chave && cfg.central.segredo);
/* Só vende com a chave em "central" e a configuração completa. Qualquer outra coisa é "fechada". */
export const vendaAberta = cfg.cobranca === 'central' && centralPronta && cfg.segredoSite.length >= 16;
if (cfg.cobranca === 'central' && !vendaAberta) console.error('COBRANCA=central, mas falta CENTRAL_URL, CENTRAL_CHAVE, CENTRAL_SEGREDO ou SEGREDO_SITE (mínimo 16 letras). A venda fica fechada.');
