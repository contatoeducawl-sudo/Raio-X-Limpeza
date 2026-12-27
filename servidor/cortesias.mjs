/* Cortesias e descontos dados pela administração do site, com prazo.
   Desconto de 1 a 99%: muda o valor na WL Central. Isenção (100%): a central não tem isso, então o acesso é liberado aqui e nada é vendido.
   Quem controla o prazo é este servidor: no fim, o valor volta ao normal na central. */
import { randomBytes } from 'node:crypto';
import { centralPronta } from './config.mjs';
import { comTrava, Falha, q, recalcularAcesso, transacao, um } from './banco.mjs';
import * as contas from './contas.mjs';
import { acertarValor, assinaturaAtual, diaSP, encerrarNaCentral } from './cobranca.mjs';

/* Prazo: [dias, meses]. Conta a partir de hoje; "sempre" não tem fim. */
const PRAZOS = { d7: [7, 0], d15: [15, 0], m1: [0, 1], m2: [0, 2], m3: [0, 3], m6: [0, 6], m12: [0, 12], sempre: null };
export function fimDoPrazo(hoje, prazo) {
  if (!Object.hasOwn(PRAZOS, prazo)) throw new Falha('Escolha o prazo.');
  if (!PRAZOS[prazo]) return null;
  const [dias, meses] = PRAZOS[prazo], [a, m, d] = hoje.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m + meses, 0)).getUTCDate(); // 31/01 mais 1 mês é 28 ou 29/02
  return new Date(Date.UTC(a, m - 1 + meses, Math.min(d, ultimo) + dias)).toISOString().slice(0, 10);
}

const EMAIL = v => contas.texto(v, 160).toLowerCase();
const clientePorEmail = email => um("SELECT e.id, e.nome AS empresa, u.nome, u.email FROM usuarios u JOIN empresas e ON e.id=u.empresa_id WHERE u.email=? AND u.papel='responsavel'", [email]);

export async function conceder(b) {
  const pct = Number(b.pct), ate = fimDoPrazo(diaSP(), String(b.prazo ?? '')), motivo = contas.texto(b.motivo, 200), email = EMAIL(b.email);
  if (!Number.isInteger(pct) || pct < 1 || pct > 100) throw new Falha('O desconto precisa ser um número inteiro de 1 a 100.');
  let c = await clientePorEmail(email), link = null;
  if (!c) {
    if (await um('SELECT 1 AS x FROM usuarios WHERE email=?', [email])) throw new Falha('Este e-mail é da administração do site. Use o e-mail do cliente.');
    if (!contas.texto(b.empresa, 160)) throw new Falha('Este e-mail ainda não tem cadastro. Preencha também o nome do condomínio, para a conta ser criada.', 404, { semCadastro: true });
    /* Conta nova com uma senha que ninguém conhece: a pessoa cria a dela pelo link. */
    const n = await contas.cadastrar({ nome: b.nome, empresa: b.empresa, email, senha: randomBytes(24).toString('hex') });
    link = await contas.criarConvite('senha', { usuario: n.usuario }, 7); c = await clientePorEmail(email);
  }
  return comTrava(`ass:${c.id}`, async () => {
    const atual = pct === 100 ? await assinaturaAtual(c.id) : null;
    if (atual) {
      if (b.encerrar !== true) throw new Falha(`${c.empresa} já tem assinatura. Para não gerar cobrança durante a isenção, ela precisa ser cancelada. Quando a isenção terminar, a pessoa assina de novo para continuar.`, 409, { confirmar: true });
      await encerrarNaCentral(atual.codigo);
    }
    await transacao(async t => {
      await q("UPDATE cortesias SET situacao='trocada', encerrado=? WHERE empresa_id=? AND situacao='ativa'", [Date.now(), c.id], t);
      await q('INSERT INTO cortesias (empresa_id,pct,inicio,ate,motivo,criado) VALUES (?,?,?,?,?,?)', [c.id, pct, diaSP(), ate, motivo, Date.now()], t);
      await recalcularAcesso(c.id, t);
    });
    return { nome: c.nome, email: c.email, pct, ate, link, pendente: !await tentarAcertar(c.id) };
  });
}

export async function encerrar(id) {
  const x = await um("SELECT * FROM cortesias WHERE id=? AND situacao='ativa'", [Number(id) || 0]); if (!x) throw new Falha('Esta cortesia já terminou.', 409);
  return comTrava(`ass:${x.empresa_id}`, async () => {
    await terminar(x, 'encerrada'); return { pendente: !await tentarAcertar(x.empresa_id) };
  });
}
const terminar = (x, situacao) => transacao(async t => {
  await q("UPDATE cortesias SET situacao=?, encerrado=? WHERE id=? AND situacao='ativa'", [situacao, Date.now(), x.id], t); await recalcularAcesso(x.empresa_id, t);
});
/* Se a central não responder, a cortesia já vale aqui e o valor é acertado na próxima conferência. */
async function tentarAcertar(empresa) {
  try { await acertarValor(empresa); return true; } catch (e) { console.error('valor da cortesia', empresa, e.message); return false; }
}

/* De hora em hora: termina o que venceu e acerta na central o valor de quem tem, ou teve, desconto. Pode repetir sem efeito. */
export async function conferirCortesias() {
  for (const x of await q("SELECT * FROM cortesias WHERE situacao='ativa' AND ate IS NOT NULL AND ate<?", [diaSP()])) await comTrava(`ass:${x.empresa_id}`, () => terminar(x, 'terminada')).catch(e => console.error('fim da cortesia', x.id, e.message));
  if (!centralPronta) return;
  for (const { empresa_id } of await q('SELECT DISTINCT empresa_id FROM cortesias')) await comTrava(`ass:${empresa_id}`, () => tentarAcertar(empresa_id)).catch(e => console.error('cortesia', empresa_id, e.message));
}

export async function listar() {
  const l = await q(`SELECT c.*, e.nome AS empresa, u.nome, u.email FROM cortesias c JOIN empresas e ON e.id=c.empresa_id JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel'
    ORDER BY c.situacao='ativa' DESC, c.id DESC LIMIT 300`);
  return { cortesias: l.map(({ id, pct, inicio, ate, motivo, situacao, empresa, nome, email }) => ({ id, pct, inicio, ate, motivo, situacao, empresa, nome, email })) };
}

/* ---- clientes ---- */
const POR_PAGINA = 50;
export async function clientes({ busca, pagina }) {
  const b = `%${contas.texto(busca, 100).toLowerCase().replace(/[\\%_]/g, '\\$&')}%`, pg = Math.max(1, Math.trunc(Number(pagina)) || 1);
  const onde = "FROM empresas e JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' WHERE LOWER(e.nome) LIKE ? OR LOWER(u.nome) LIKE ? OR u.email LIKE ?";
  const [t, l, r] = [await um(`SELECT COUNT(*) AS n ${onde}`, [b, b, b]),
    await q(`SELECT e.id,e.nome AS empresa,e.tipo,e.telefone,e.torres,e.acesso,e.criado,u.nome,u.email ${onde} ORDER BY e.id DESC LIMIT ? OFFSET ?`, [b, b, b, POR_PAGINA, (pg - 1) * POR_PAGINA]),
    await um("SELECT COUNT(*) AS total, COALESCE(SUM(acesso),0) AS com_acesso, (SELECT COUNT(*) FROM cortesias WHERE situacao='ativa' AND pct=100) AS isentos, (SELECT COUNT(*) FROM cortesias WHERE situacao='ativa' AND pct<100) AS com_desconto FROM empresas")];
  const ids = l.map(x => x.id), por = new Map(), cort = new Map();
  if (ids.length) {
    for (const p of await q("SELECT empresa_id,situacao,valor FROM pedidos WHERE empresa_id IN (?) AND situacao<>'recusada' ORDER BY id", [ids])) por.set(p.empresa_id, p);
    for (const c of await q("SELECT empresa_id,pct,ate FROM cortesias WHERE empresa_id IN (?) AND situacao='ativa'", [ids])) cort.set(c.empresa_id, { pct: c.pct, ate: c.ate });
  }
  return {
    resumo: { total: r.total, com_acesso: Number(r.com_acesso), isentos: r.isentos, com_desconto: r.com_desconto }, total: t.n, pagina: pg, paginas: Math.max(1, Math.ceil(t.n / POR_PAGINA)),
    clientes: l.map(x => ({ empresa: x.empresa, tipo: x.tipo, nome: x.nome, email: x.email, telefone: x.telefone, torres: JSON.parse(x.torres).length, acesso: !!x.acesso, criado: x.criado,
      situacao: por.get(x.id)?.situacao ?? null, valor: por.has(x.id) ? Number(por.get(x.id).valor) : null, cortesia: cort.get(x.id) ?? null }))
  };
}
