/* Configuração do servidor. Tudo vem das variáveis secretas da hospedagem; nada é gravado no repositório. */
import os from 'node:os';
import path from 'node:path';
const e = process.env;
export const cfg = {
  porta: Number(e.PORT || 3000),
  site: String(e.SITE_URL || 'https://raio-xlimpeza.com.br').replace(/\/+$/, ''),
  cobranca: e.COBRANCA === 'central' ? 'central' : 'fechada',
  /* Enquanto não for "aberto", só a administração entra; os outros veem o aviso de configuração. */
  aberto: e.ACESSO === 'aberto',
  central: { url: e.CENTRAL_URL || '', chave: e.CENTRAL_CHAVE || '', segredo: e.CENTRAL_SEGREDO || '' },
  segredoSite: e.SEGREDO_SITE || '',
  banco: { host: e.DB_HOST || '127.0.0.1', port: Number(e.DB_PORT || 3306), user: e.DB_USER || '', password: e.DB_SENHA || '', database: e.DB_NOME || '' },
  fotos: e.PASTA_FOTOS || path.join(os.homedir(), 'raio-x-limpeza-fotos'),
  dono: { email: String(e.ADMIN_EMAIL || '').trim().toLowerCase(), senha: e.ADMIN_SENHA || '' }
};
export const centralPronta = !!(cfg.central.url && cfg.central.chave && cfg.central.segredo);
/* Só vende com a chave em "central" e a configuração completa. Qualquer outra coisa é "fechada". */
export const vendaAberta = cfg.cobranca === 'central' && centralPronta && cfg.segredoSite.length >= 16;
if (cfg.cobranca === 'central' && !vendaAberta) console.error('COBRANCA=central, mas falta CENTRAL_URL, CENTRAL_CHAVE, CENTRAL_SEGREDO ou SEGREDO_SITE (mínimo 16 letras). A venda fica fechada.');
