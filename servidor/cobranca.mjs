/* Pedidos do site e conversa com a WL Central. O acesso só muda pelo que a central responde. */
import { createHmac, randomBytes } from 'node:crypto';
import { cfg, centralPronta, vendaAberta } from './config.mjs';
import { CentralWL, ErroCentral } from './central-wl.mjs';
import { comTrava, Falha, q, recalcularAcesso, transacao, um } from './banco.mjs';
import { calcular, lerTorres, listaProdutos } from './produtos.mjs';
import { lerCelular } from './contas.mjs';

export const central = new CentralWL(cfg.central.url, cfg.central.chave, cfg.central.segredo);
const FORMAS = ['UNDEFINED', 'PIX', 'BOLETO', 'CREDIT_CARD'], FIM = ['cancelada', 'estornada', 'devolvendo', 'recusada'];
const DE_NOVO = 'Não conseguimos falar com o sistema de cobrança. Tente de novo em instantes.';
export const diaSP = (n = 0) => new Date(Date.now() - n * 864e5).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });

/* Traduz o erro da central: recusa vira mensagem para a pessoa; queda ou chave errada vira "tente de novo". */
export function traduzir(e) {
  if (!(e instanceof ErroCentral)) return e;
  if ([400, 404, 409, 422].includes(e.status)) return new Falha(e.message, 422);
  console.error('central', e.status, e.message); return new Falha(DE_NOVO, 503);
}
const chamar = async fn => { if (!centralPronta) throw new Falha('A cobrança ainda não está ligada.', 503); try { return await fn(); } catch (e) { throw traduzir(e); } };

/* ---- documento ---- */
export function lerDocumento(v) {
  if (/[a-z]/i.test(String(v ?? ''))) throw new Falha('Ainda não aceitamos CNPJ com letras. Use um CPF ou CNPJ só com números.', 422);
  const d = String(v ?? '').replace(/\D/g, ''), n = d.length; let ok = (n === 11 || n === 14) && !/^(\d)\1+$/.test(d);
  for (let t = n - 2; ok && t < n; t++) {
    let s = 0, p = n === 11 ? t + 1 : t - 7;
    for (let i = 0; i < t; i++) { s += d[i] * p--; if (n === 14 && p < 2) p = 9; }
    ok = (s * 10) % 11 % 10 === Number(d[t]);
  }
  if (!ok) throw new Falha('CPF ou CNPJ inválido. Confira os números.', 422); return d;
}
const resumoDoc = d => createHmac('sha256', cfg.segredoSite).update('documento:' + d).digest('hex');

/* ---- gravar o que a central respondeu ---- */
export async function gravar(r) {
  await transacao(async c => {
    const p = await um('SELECT * FROM pedidos WHERE referencia=? FOR UPDATE', [r.referencia], c);
    if (!p) throw new Error('pedido desconhecido');
    if (p.codigo && p.codigo !== r.codigo) throw new Error('código diferente do pedido');
    await q(`UPDATE pedidos SET codigo=?, situacao=?, acesso=?, acesso_ate=?, teste_ate=?, vencimento=?, pago_em=?, link=?, estorno_link=?, nota_fiscal=?, valor=?, itens=?, atualizado=? WHERE id=?`,
      [r.codigo, r.situacao, r.acesso === true ? 1 : 0, r.acesso_ate ?? null, r.teste_ate ?? null, r.vencimento ?? null, r.pago_em ?? null, r.link ?? null, r.estorno_link ?? null, r.nota_fiscal ?? null,
        r.valor ?? p.valor, JSON.stringify((r.itens ?? []).map(({ produto, quantidade }) => ({ produto, quantidade }))), Date.now(), p.id], c);
    if (r.teste_ate) { await q('INSERT IGNORE INTO testes_usados VALUES (?,?)', [p.doc_resumo, Date.now()], c); await q('UPDATE empresas SET teste_usado=1 WHERE id=?', [p.empresa_id], c); }
    await recalcularAcesso(p.empresa_id, c);
  });
}
/* Pergunta à central e grava, um de cada vez por pedido, para uma resposta velha nunca cobrir uma nova. */
export const atualizar = codigo => comTrava(`ped:${codigo}`, async () => { const r = await central.consultar(codigo); await gravar(r); return r; });

/* ---- cortesia (as regras estão em cortesias.mjs) ---- */
const cortesiaDe = empresa => um("SELECT pct,ate,situacao FROM cortesias WHERE empresa_id=? ORDER BY id DESC LIMIT 1", [empresa]);
/* Desconto que entra no valor cobrado. Isenção não passa pela central, então não conta aqui. */
export async function pctNaCobranca(empresa) { const c = await cortesiaDe(empresa); return c?.situacao === 'ativa' && c.pct < 100 ? c.pct : 0; }
/* Quem está isento só assina na última semana, para o uso não parar enquanto o pagamento é confirmado. */
const isentoAinda = c => c?.situacao === 'ativa' && c.pct === 100 && (!c.ate || c.ate > diaSP(-7));
const acharNaCentral = async referencia => (await chamar(() => central.listar({ referencia }))).vendas?.find(v => v.referencia === referencia);

/* Assinatura em vigor da empresa, com código. Se a central caiu no meio da compra, descobre se ela chegou a ser criada. */
export async function assinaturaAtual(empresa) {
  const p = await um('SELECT * FROM pedidos WHERE empresa_id=? AND situacao NOT IN (?) ORDER BY id DESC LIMIT 1', [empresa, FIM]);
  if (!p || p.codigo) return p;
  const achado = await acharNaCentral(p.referencia);
  if (!achado) { await q("UPDATE pedidos SET situacao='recusada', atualizado=? WHERE id=?", [Date.now(), p.id]); return null; }
  await chamar(() => atualizar(achado.codigo)); return um('SELECT * FROM pedidos WHERE id=? AND situacao NOT IN (?)', [p.id, FIM]);
}
export async function encerrarNaCentral(codigo) { await chamar(() => central.cancelar(codigo)); await chamar(() => atualizar(codigo)); }
/* Deixa a cobrança em aberto e as próximas com o desconto que vale agora. Só chama a central se o valor estiver diferente. */
export async function acertarValor(empresa) {
  const p = await um('SELECT * FROM pedidos WHERE empresa_id=? AND codigo IS NOT NULL AND situacao NOT IN (?) ORDER BY id DESC LIMIT 1', [empresa, FIM]); if (!p) return;
  const e = await um('SELECT tipo,torres FROM empresas WHERE id=?', [empresa]), torres = JSON.parse(e.torres); if (!torres.length) return;
  const k = calcular(torres, e.tipo, await pctNaCobranca(empresa)); if (k.desconto === Number(p.desconto)) return;
  await chamar(() => central.alterar(p.codigo, { itens: k.itens, desconto: k.desconto }));
  await q('UPDATE pedidos SET desconto=? WHERE id=?', [k.desconto, p.id]); await chamar(() => atualizar(p.codigo));
}

/* ---- assinar ---- */
/* Com a venda fechada, só quem entrou antes como administração neste navegador assina, e só enquanto a central estiver em modo de teste: nada é cobrado de verdade. */
export async function podeAssinar(quem) {
  if (vendaAberta) return true;
  if (!quem.passe || !centralPronta || cfg.segredoSite.length < 16) return false;
  return (await central.ping().catch(() => null))?.ambiente === 'teste';
}
export async function assinar(quem, b) {
  if (!await podeAssinar(quem)) throw new Falha('Em breve. As assinaturas ainda não estão abertas.', 403);
  const doc = lerDocumento(b.documento), torres = lerTorres(b.torres), resumo = resumoDoc(doc);
  const forma = FORMAS.includes(b.forma) ? b.forma : 'UNDEFINED', emp = quem.empresa, celular = lerCelular(b.telefone || emp.telefone);
  return comTrava(`ass:${emp.id}`, async () => {
    const cort = await cortesiaDe(emp.id);
    if (isentoAinda(cort)) throw new Falha('A sua conta tem isenção por cortesia. Você não precisa assinar agora.', 409);
    const k = calcular(torres, emp.tipo, await pctNaCobranca(emp.id)), itens = JSON.stringify(k.itens);
    let p = await um('SELECT * FROM pedidos WHERE empresa_id=? AND situacao NOT IN (?) ORDER BY id DESC LIMIT 1', [emp.id, FIM]);
    if (p?.codigo) return { ja: true, id: p.id, link: p.link, acesso: !!p.acesso };
    if (p && (p.doc_resumo !== resumo || p.itens !== itens || Number(p.desconto) !== k.desconto)) {
      /* A central caiu no meio da compra anterior e a pessoa mudou os dados: descobre se ela chegou a ser criada. */
      const achado = await acharNaCentral(p.referencia);
      if (achado) { await atualizar(achado.codigo); return { ja: true, id: p.id, link: achado.link, acesso: !!achado.acesso }; }
      await q("UPDATE pedidos SET situacao='recusada', atualizado=? WHERE id=?", [Date.now(), p.id]); p = null;
    }
    if (!p) {
      const e = await um('SELECT teste_usado FROM empresas WHERE id=?', [emp.id]);
      const semTeste = !!e.teste_usado || !!await um('SELECT 1 AS x FROM testes_usados WHERE doc_resumo=?', [resumo]);
      const agora = Date.now(), ref = 'rxl-' + randomBytes(9).toString('hex');
      await q('INSERT INTO pedidos (referencia,empresa_id,usuario_id,itens,desconto,valor,forma,doc_resumo,doc_final,sem_teste,criado,atualizado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        [ref, emp.id, quem.usuario.id, itens, k.desconto, k.valor, forma, resumo, doc.slice(-2), semTeste ? 1 : 0, agora, agora]);
      p = await um('SELECT * FROM pedidos WHERE referencia=?', [ref]);
    }
    if (celular !== emp.telefone) await q('UPDATE empresas SET telefone=? WHERE id=?', [celular, emp.id]);
    let v;
    try {
      v = await central.vender({
        referencia: p.referencia, itens: k.itens, desconto: k.desconto, forma: p.forma, parcelas: 1, retorno: `${cfg.site}/obrigado`,
        ...(p.sem_teste ? { sem_teste: true } : {}),
        cliente: { nome: b.nome && String(b.nome).trim().length > 2 ? String(b.nome).trim().slice(0, 160) : quem.usuario.nome, documento: doc, email: quem.usuario.email, telefone: celular }
      });
    } catch (e) {
      const f = traduzir(e);
      if (f.status === 422) await q("UPDATE pedidos SET situacao='recusada', atualizado=? WHERE id=?", [Date.now(), p.id]);
      throw f;
    }
    await gravar(v);
    await q('UPDATE empresas SET torres=? WHERE id=?', [JSON.stringify(torres), emp.id]);
    return { id: p.id, link: v.link, acesso: v.acesso === true, teste_ate: v.teste_ate ?? null };
  });
}

/* ---- mudar torres ---- */
export async function mudarTorres(quem, b) {
  if (!await podeAssinar(quem)) throw new Falha('As mudanças de plano estão pausadas no momento.', 403);
  const torres = lerTorres(b.torres), emp = quem.empresa;
  return comTrava(`ass:${emp.id}`, async () => {
    const p = await um('SELECT * FROM pedidos WHERE empresa_id=? AND codigo IS NOT NULL AND situacao NOT IN (?) ORDER BY id DESC LIMIT 1', [emp.id, FIM]);
    if (!p) throw new Falha('Não há assinatura ativa para mudar.', 409);
    const k = calcular(torres, emp.tipo, await pctNaCobranca(emp.id));
    const r = await chamar(() => central.alterar(p.codigo, { itens: k.itens, ...(k.desconto || Number(p.desconto) ? { desconto: k.desconto } : {}) }));
    if (Math.round(r.valor * 100) !== Math.round(k.valor * 100)) console.error('valor da central diferente do esperado', p.referencia, r.valor, k.valor);
    await atualizar(p.codigo);
    await q('UPDATE pedidos SET desconto=? WHERE id=?', [k.desconto, p.id]);
    await q('UPDATE empresas SET torres=? WHERE id=?', [JSON.stringify(torres), emp.id]);
    return { valor: r.valor };
  });
}

/* ---- cancelar e devolver ---- */
export const podeDevolver = p => !!p.pago_em && p.pago_em >= diaSP(7) && ['paga', 'ativa'].includes(p.situacao);
async function pedidoDe(quem, id) {
  const p = await um('SELECT * FROM pedidos WHERE id=? AND empresa_id=? AND codigo IS NOT NULL', [Number(id) || 0, quem.empresa.id]);
  if (!p) throw new Falha('Pedido não encontrado.', 404); return p;
}
export async function cancelar(quem, id) { const p = await pedidoDe(quem, id); await chamar(() => central.cancelar(p.codigo)); await chamar(() => atualizar(p.codigo)); }
export async function devolver(quem, id) {
  const p = await pedidoDe(quem, id), r = await chamar(() => atualizar(p.codigo));
  if (!podeDevolver(r)) throw new Falha('O reembolso pelo site vale até 7 dias depois do pagamento.', 409);
  await chamar(() => central.estornar(p.codigo)); await chamar(() => atualizar(p.codigo));
}

/* ---- minha assinatura ---- */
export async function minhaConta(quem) {
  const e = await um('SELECT nome,tipo,telefone,torres,acesso,teste_usado FROM empresas WHERE id=?', [quem.empresa.id]);
  const l = await q("SELECT * FROM pedidos WHERE empresa_id=? AND NOT (situacao='recusada') ORDER BY id DESC", [quem.empresa.id]);
  const torres = JSON.parse(e.torres), atual = l.find(p => p.codigo && !FIM.includes(p.situacao)), cort = await cortesiaDe(quem.empresa.id);
  return {
    empresa: e.nome, tipo: e.tipo, telefone: e.telefone, acesso: !!e.acesso, teste_usado: !!e.teste_usado, aberta: await podeAssinar(quem), torres, conta: torres.length ? calcular(torres, e.tipo, await pctNaCobranca(quem.empresa.id)) : null,
    cortesia: cort && cort.situacao !== 'trocada' ? { pct: cort.pct, ate: cort.ate, ativa: cort.situacao === 'ativa', assinar: !isentoAinda(cort) } : null, atual: atual?.id ?? null,
    pedidos: l.map(p => ({ id: p.id, codigo: p.codigo, situacao: p.situacao, acesso: !!p.acesso, acesso_ate: p.acesso_ate, teste_ate: p.teste_ate, vencimento: p.vencimento, pago_em: p.pago_em, valor: Number(p.valor), itens: JSON.parse(p.itens),
      link: p.link, estorno_link: p.estorno_link, nota_fiscal: p.nota_fiscal, doc_final: p.doc_final, criado: p.criado, cancelavel: !!p.codigo && !FIM.includes(p.situacao), devolvivel: podeDevolver(p) }))
  };
}

/* ---- administração (dono do site) ---- */
export const resumoMes = mes => chamar(() => central.resumo(/^\d{4}-\d\d$/.test(mes ?? '') ? mes : diaSP().slice(0, 7)));
export function listarVendas(f) {
  const o = {}; for (const k of ['situacao', 'email', 'referencia', 'de', 'ate', 'pagina']) if (f[k]) o[k] = String(f[k]).trim().slice(0, 160);
  return chamar(() => central.listar(o));
}
const codigoBom = c => { if (!/^WL[AC][A-Z0-9]{4,30}$/.test(c)) throw new Falha('Código inválido.'); return c; };
/* Venda feita antes por outro caminho pode não ter pedido aqui; nesse caso só a central muda. */
async function refletir(codigo) { if (await um('SELECT 1 AS x FROM pedidos WHERE codigo=?', [codigo])) await atualizar(codigo); }
export async function donoCancelar(c) { codigoBom(c); await chamar(() => central.cancelar(c)); await chamar(() => refletir(c)); }
export async function donoDevolver(c) {
  codigoBom(c); const r = await chamar(() => central.consultar(c));
  if (r.pago_em && r.pago_em < diaSP(7)) throw new Falha('Já se passaram 7 dias do pagamento. Faça este estorno na WL Central.', 409);
  await chamar(() => central.estornar(c)); await chamar(() => refletir(c));
}
export const ping = () => chamar(() => central.ping());
export const enviarProdutos = () => chamar(() => central.enviarProdutos(listaProdutos()));

/* ---- rede de segurança: uma vez por dia ---- */
export async function conferirTudo() {
  const corte = Date.now() - 40 * 864e5; let ok = 0, falhas = 0;
  for (const p of await q('SELECT referencia,codigo FROM pedidos WHERE acesso=1 OR (criado>? AND situacao NOT IN (?)) OR (codigo IS NOT NULL AND atualizado>? AND (situacao=\'devolvendo\' OR situacao NOT IN (?)))', [corte, FIM, corte, FIM])) {
    try {
      let c = p.codigo;
      if (!c) c = (await central.listar({ referencia: p.referencia })).vendas?.find(v => v.referencia === p.referencia)?.codigo;
      if (c) await atualizar(c); ok++;
    } catch (e) { falhas++; console.error('conferência', p.referencia, e.message); if (e.status === 0) break; }
  }
  return { ok, falhas };
}
const rodando = new Set();
/* Chamada a cada hora e a cada pedido ao servidor; o banco garante que só rode uma vez por dia. */
export async function talvezConferir() {
  if (!centralPronta || rodando.size) return; rodando.add(1);
  try {
    const agora = Date.now(); await q("INSERT IGNORE INTO ajustes VALUES ('conferencia','0')");
    const r = await q("UPDATE ajustes SET valor=? WHERE chave='conferencia' AND CAST(valor AS UNSIGNED)<?", [String(agora), agora - 864e5]);
    if (r.affectedRows) { const x = await conferirTudo(); if (x.falhas) await q("UPDATE ajustes SET valor=? WHERE chave='conferencia'", [String(agora - 864e5 + 36e5)]); }
  } finally { rodando.clear(); }
}
