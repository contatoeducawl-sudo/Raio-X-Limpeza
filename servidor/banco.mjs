import mysql from 'mysql2/promise';
import { cfg } from './config.mjs';

export const pool = mysql.createPool({ ...cfg.banco, charset: 'utf8mb4', connectionLimit: 12, waitForConnections: true, connectTimeout: 8000 });

const TABELAS = [
  `CREATE TABLE IF NOT EXISTS empresas (
    id INT AUTO_INCREMENT PRIMARY KEY, cod CHAR(12) NOT NULL UNIQUE, nome VARCHAR(160) NOT NULL,
    tipo VARCHAR(20) NOT NULL DEFAULT 'condominio', telefone VARCHAR(30) NOT NULL DEFAULT '', torres TEXT NOT NULL,
    acesso TINYINT NOT NULL DEFAULT 0, teste_usado TINYINT NOT NULL DEFAULT 0, versao BIGINT NOT NULL DEFAULT 0, criado BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY, empresa_id INT NULL, papel VARCHAR(20) NOT NULL, nome VARCHAR(160) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE, senha VARCHAR(200) NOT NULL, criado BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessoes (
    token CHAR(64) PRIMARY KEY, usuario_id INT NULL, empresa_id INT NULL, pessoa_id VARCHAR(80) NULL, expira BIGINT NOT NULL,
    KEY (empresa_id, pessoa_id), KEY (usuario_id), KEY (expira))`,
  `CREATE TABLE IF NOT EXISTS convites (
    token CHAR(64) PRIMARY KEY, tipo VARCHAR(10) NOT NULL, usuario_id INT NULL, empresa_id INT NULL, pessoa_id VARCHAR(80) NULL, expira BIGINT NOT NULL,
    KEY (empresa_id, pessoa_id))`,
  `CREATE TABLE IF NOT EXISTS pedidos (
    id INT AUTO_INCREMENT PRIMARY KEY, referencia VARCHAR(60) NOT NULL UNIQUE, codigo VARCHAR(40) NULL UNIQUE,
    empresa_id INT NOT NULL, usuario_id INT NOT NULL, itens TEXT NOT NULL, desconto DECIMAL(10,2) NOT NULL DEFAULT 0, valor DECIMAL(10,2) NOT NULL,
    forma VARCHAR(15) NOT NULL, doc_resumo CHAR(64) NOT NULL, doc_final CHAR(2) NOT NULL, sem_teste TINYINT NOT NULL DEFAULT 0,
    situacao VARCHAR(20) NOT NULL DEFAULT 'aguardando', acesso TINYINT NOT NULL DEFAULT 0, acesso_ate CHAR(10) NULL, teste_ate CHAR(10) NULL,
    vencimento CHAR(10) NULL, pago_em CHAR(10) NULL, link VARCHAR(600) NULL, estorno_link VARCHAR(600) NULL, nota_fiscal VARCHAR(600) NULL,
    criado BIGINT NOT NULL, atualizado BIGINT NOT NULL, KEY (empresa_id))`,
  `CREATE TABLE IF NOT EXISTS testes_usados (doc_resumo CHAR(64) PRIMARY KEY, criado BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS dados (
    empresa_id INT NOT NULL, tipo VARCHAR(8) NOT NULL, id VARCHAR(80) NOT NULL, json MEDIUMTEXT NOT NULL, area VARCHAR(80) NULL, dia CHAR(10) NULL,
    versao BIGINT NOT NULL, criado BIGINT NOT NULL, apagado TINYINT NOT NULL DEFAULT 0,
    PRIMARY KEY (empresa_id, tipo, id), KEY (empresa_id, versao), KEY (empresa_id, area, dia))`,
  `CREATE TABLE IF NOT EXISTS fotos (id CHAR(32) PRIMARY KEY, empresa_id INT NOT NULL, ext VARCHAR(5) NOT NULL, criado BIGINT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS cortesias (
    id INT AUTO_INCREMENT PRIMARY KEY, empresa_id INT NOT NULL, pct TINYINT NOT NULL, inicio CHAR(10) NOT NULL, ate CHAR(10) NULL, motivo VARCHAR(200) NOT NULL DEFAULT '',
    situacao VARCHAR(12) NOT NULL DEFAULT 'ativa', criado BIGINT NOT NULL, encerrado BIGINT NULL, KEY (empresa_id, situacao))`,
  `CREATE TABLE IF NOT EXISTS atividade (id INT AUTO_INCREMENT PRIMARY KEY, quando BIGINT NOT NULL, empresa_id INT NULL, acao VARCHAR(300) NOT NULL, KEY (empresa_id))`,
  `CREATE TABLE IF NOT EXISTS relatorios (empresa_id INT NOT NULL, tipo VARCHAR(4) NOT NULL, periodo CHAR(10) NOT NULL, enviado TINYINT NOT NULL, quando BIGINT NOT NULL, erro VARCHAR(200) NOT NULL DEFAULT '', PRIMARY KEY (empresa_id, tipo, periodo))`,
  `CREATE TABLE IF NOT EXISTS avisos (pedido_id INT NOT NULL, tipo VARCHAR(6) NOT NULL, dia CHAR(10) NOT NULL, enviado TINYINT NOT NULL, quando BIGINT NOT NULL, erro VARCHAR(200) NOT NULL DEFAULT '', PRIMARY KEY (pedido_id, tipo, dia))`,
  `CREATE TABLE IF NOT EXISTS emails (
    id INT AUTO_INCREMENT PRIMARY KEY, lote VARCHAR(40) NOT NULL, grupo TINYINT NOT NULL DEFAULT 0, empresa_id INT NULL, para VARCHAR(160) NOT NULL, assunto VARCHAR(600) NOT NULL, texto TEXT NOT NULL,
    cobranca TINYINT NOT NULL DEFAULT 0, situacao VARCHAR(10) NOT NULL, erro VARCHAR(200) NOT NULL DEFAULT '', quando BIGINT NOT NULL, KEY (lote), KEY (situacao, quando))`,
  `CREATE TABLE IF NOT EXISTS ajustes (chave VARCHAR(40) PRIMARY KEY, valor VARCHAR(400) NOT NULL)`
];
let pronto = null;
/* Cria as tabelas uma vez. Se o banco estiver fora, tenta de novo no próximo pedido. */
export function preparar() {
  pronto ??= (async () => { for (const t of TABELAS) await pool.query(t + ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin'); })().catch(e => { pronto = null; throw e; });
  return pronto;
}
export const q = async (sql, p = [], c = pool) => (await c.query(sql, p))[0];
export const um = async (sql, p = [], c = pool) => (await q(sql, p, c))[0] ?? null;
export async function transacao(fn) {
  const c = await pool.getConnection();
  try { await c.beginTransaction(); const r = await fn(c); await c.commit(); return r; }
  catch (e) { await c.rollback().catch(() => {}); throw e; }
  finally { c.release(); }
}
/* A empresa tem acesso se ALGUM pedido dela, novo ou antigo, ainda libera, ou se está isenta por cortesia. */
export const recalcularAcesso = (empresa, c = pool) => q(`UPDATE empresas SET acesso=GREATEST((SELECT COALESCE(MAX(acesso),0) FROM pedidos WHERE empresa_id=?),
  EXISTS(SELECT 1 FROM cortesias WHERE empresa_id=? AND situacao='ativa' AND pct=100)) WHERE id=?`, [empresa, empresa, empresa], c);
/* Fila por nome, válida mesmo com mais de um processo do servidor no ar. */
export async function comTrava(nome, fn) {
  const c = await pool.getConnection(); let ok = false;
  try {
    ok = (await um('SELECT GET_LOCK(?, 50) AS ok', [`rxl:${nome}`], c)).ok === 1;
    if (!ok) throw new Falha('Já estamos cuidando desse pedido. Tente de novo em instantes.', 503);
    return await fn();
  } finally { if (ok) await q('SELECT RELEASE_LOCK(?)', [`rxl:${nome}`], c).catch(() => {}); c.release(); }
}
/* Erro com mensagem que pode ser mostrada à pessoa. */
export class Falha extends Error { constructor(m, status = 400, extra = {}) { super(m); this.status = status; this.extra = extra; } }
