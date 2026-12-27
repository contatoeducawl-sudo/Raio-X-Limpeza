/* Cortesias e descontos dados pela administração do site, com prazo.
   Desconto de 1 a 99%: muda o valor na WL Central. Isenção (100%): a central não tem isso, então o acesso é liberado aqui e nada é vendido.
   Quem controla o prazo é este servidor: no fim, o valor volta ao normal na central. */
import { centralPronta } from './config.mjs';
import { comTrava, Falha, q, recalcularAcesso, transacao, um } from './banco.mjs';
import * as contas from './contas.mjs';
import { anotar, criarConta } from './painel.mjs';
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
    link = (await criarConta({ nome: b.nome, empresa: b.empresa, email })).link; c = await clientePorEmail(email);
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
    await anotar(pct === 100 ? 'Deu isenção' + (ate ? ` até ${ate.split('-').reverse().join('/')}` : ' sem prazo final') : `Deu ${pct}% de desconto` + (ate ? ` até ${ate.split('-').reverse().join('/')}` : ' sem prazo final'), c.id);
    return { nome: c.nome, email: c.email, pct, ate, link, pendente: !await tentarAcertar(c.id) };
  });
}

export async function encerrar(id) {
  const x = await um("SELECT * FROM cortesias WHERE id=? AND situacao='ativa'", [Number(id) || 0]); if (!x) throw new Falha('Esta cortesia já terminou.', 409);
  return comTrava(`ass:${x.empresa_id}`, async () => {
    await terminar(x, 'encerrada'); await anotar('Encerrou a cortesia', x.empresa_id); return { pendente: !await tentarAcertar(x.empresa_id) };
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
