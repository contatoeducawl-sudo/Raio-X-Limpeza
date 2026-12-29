/* Avisos de cobrança por e-mail: antes do vencimento, no dia, no atraso, pagamento confirmado e fim da assinatura.
   Quem cobra é a WL Central; aqui só sai o recado, com o link dela. Prazos do contrato de adesão, cláusula 4. */
import { central, atualizar, diaSP } from './cobranca.mjs';
import { cfg, centralPronta } from './config.mjs';
import { comTrava, q, um } from './banco.mjs';
import { emailLigado, enviarEmail, falhaGeral } from './email.mjs';
import { anotar } from './painel.mjs';
import { maisDias } from './relatorios.mjs';

export const PRAZOS = { suspende: 10, cancela: 30, repete: 3 };
const DEVE = ['aberta', 'aguardando', 'vencida', 'atrasada'], ACABOU = ['cancelada', 'estornada', 'devolvendo'];
const dias = (de, ate) => Math.round((Date.parse(ate + 'T12:00:00Z') - Date.parse(de + 'T12:00:00Z')) / 864e5);
const br = d => d.split('-').reverse().join('/'), real = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');

/* Qual aviso cabe hoje a este pedido: [tipo, dia de referência]. Cada par sai uma vez só. */
export function qualAviso(p, hoje = diaSP()) {
  if (ACABOU.includes(p.situacao)) return ['fim', ''];
  if (p.vencimento && DEVE.includes(p.situacao) && p.vencimento < hoje) { const n = dias(p.vencimento, hoje); return n >= PRAZOS.cancela ? ['corta', p.vencimento] : ['a' + Math.floor((n - 1) / PRAZOS.repete), p.vencimento]; }
  if (p.vencimento && p.link && p.vencimento >= hoje) { const n = dias(hoje, p.vencimento); if (n <= 6) return [n === 0 ? 'v0' : n <= 3 ? 'v3' : 'v6', p.vencimento]; }
  if (p.pago_em && ['paga', 'ativa'].includes(p.situacao) && p.pago_em >= maisDias(hoje, -3)) return ['pago', p.pago_em];
  return null;
}
function carta(tipo, p, hoje) {
  const valor = real(p.valor), pagar = p.link ? [p.link, 'Ver boleto, Pix ou cartão'] : null, conta = [`${cfg.site}/#conta`, 'Abrir a minha assinatura'];
  if (tipo[0] === 'v') {
    const n = dias(hoje, p.vencimento), quando = n === 0 ? 'vence hoje' : n === 1 ? 'vence amanhã' : `vence em ${n} dias`;
    return { titulo: `A sua mensalidade ${quando}`, linhas: [['Valor', valor], ['Vencimento', br(p.vencimento)]], frases: [p.situacao === 'teste' ? 'O teste grátis termina nessa data. Para continuar usando, pague até o vencimento.' : 'Você escolhe na página se paga por boleto, Pix ou cartão.', 'Se você já pagou, não precisa fazer nada.'], botao: pagar };
  }
  if (tipo[0] === 'a') {
    const suspende = maisDias(p.vencimento, p.pago_em ? PRAZOS.suspende : 1), cancela = maisDias(p.vencimento, PRAZOS.cancela);
    return { titulo: 'A sua mensalidade está em atraso', linhas: [['Valor da mensalidade', valor], ['Venceu em', br(p.vencimento)], ...(p.acesso ? [['Uso suspenso a partir de', br(suspende < hoje ? hoje : suspende)]] : []), ['Data-limite para pagar', br(maisDias(cancela, -1))]],
      frases: [p.acesso ? 'Depois da suspensão, a equipe não consegue registrar a limpeza.' : 'O uso está suspenso. Ele volta assim que o pagamento for confirmado.', `Sem o pagamento, a assinatura é cancelada em ${br(cancela)}.`, 'Se você já pagou, aguarde a confirmação do banco.'], botao: pagar ?? conta };
  }
  if (tipo === 'corta') return { titulo: 'A sua assinatura foi cancelada', linhas: [['Mensalidade vencida em', br(p.vencimento)]], frases: [`O pagamento não foi confirmado em ${PRAZOS.cancela} dias, por isso a assinatura foi cancelada.`, 'Para voltar a usar, é só assinar de novo na sua conta.'], botao: conta };
  if (tipo === 'pago') return { titulo: 'Pagamento confirmado', linhas: [['Valor', valor], ['Pago em', br(p.pago_em)]], frases: ['Obrigado. O uso do Raio-X Limpeza está liberado.'], botao: p.nota_fiscal ? [p.nota_fiscal, 'Ver a nota fiscal'] : conta };
  const boleto = p.estorno_link, devolve = p.situacao !== 'cancelada' || boleto;
  return { titulo: devolve ? 'Recebemos o seu pedido de reembolso' : 'A sua assinatura foi cancelada', linhas: [], frases: [boleto ? 'Para receber o dinheiro de volta, informe a sua conta bancária no botão abaixo.' : devolve ? 'O valor volta pelo mesmo meio de pagamento.' : p.acesso && p.acesso_ate ? `Você ainda pode usar até ${br(p.acesso_ate)}.` : 'Nenhuma nova mensalidade será cobrada.'], botao: boleto ? [boleto, 'Informar a conta bancária'] : conta };
}
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
async function mandar(p, tipo, hoje) {
  const c = carta(tipo, p, hoje), [url, rotulo] = c.botao;
  await enviarEmail({
    para: p.email, assunto: `${c.titulo} · Raio-X Limpeza`,
    texto: `Olá, ${p.resp}.\n\n${c.titulo}.\n${p.empresa}\n\n${c.linhas.map(l => l.join(': ')).join('\n')}\n\n${c.frases.join('\n')}\n\n${rotulo}: ${url}\n`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#19212a;max-width:560px"><p>Olá, ${esc(p.resp)}.</p><h2 style="color:#0d2236;margin:0 0 4px">${esc(c.titulo)}</h2><p style="margin:0 0 14px">${esc(p.empresa)}</p><table style="border-collapse:collapse;width:100%">${c.linhas.map(([a, b]) => `<tr><td style="padding:7px 0;border-bottom:1px solid #dadee3">${a}</td><td style="padding:7px 0;border-bottom:1px solid #dadee3;text-align:right"><b>${esc(b)}</b></td></tr>`).join('')}</table>${c.frases.map(f => `<p>${esc(f)}</p>`).join('')}<p><a href="${esc(url)}" style="display:inline-block;background:#0d2236;color:#fff;padding:11px 18px;border-radius:6px;text-decoration:none">${esc(rotulo)}</a></p></div>`
  });
}
export const NOMES = { v: 'lembrete de vencimento', a: 'aviso de atraso', c: 'assinatura cancelada por falta de pagamento', p: 'pagamento confirmado', f: 'fim da assinatura' };
const ler = id => um("SELECT p.*, e.nome AS empresa, u.nome AS resp, u.email FROM pedidos p JOIN empresas e ON e.id=p.empresa_id JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' WHERE p.id=?", [id]);

/* Roda de hora em hora e a cada aviso da central, das 8h às 20h. O que falhou é tentado de novo depois de 3 horas. */
export async function enviarAvisos() {
  const hora = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' }));
  if (!emailLigado || !centralPronta || hora < 8 || hora >= 20) return;
  await comTrava('avisos', async () => {
    const hoje = diaSP(), recente = Date.now() - 3 * 864e5;
    for (const { id, codigo } of await q("SELECT id,codigo FROM pedidos WHERE codigo IS NOT NULL AND situacao<>'recusada' AND (situacao NOT IN (?) OR atualizado>?)", [ACABOU, recente])) {
      let p = await ler(id), a = qualAviso(p, hoje); if (!a) continue;
      const jaFoi = async ([tipo, dia]) => { const f = await um('SELECT enviado,quando FROM avisos WHERE pedido_id=? AND tipo=? AND dia=?', [id, tipo, dia]); return f && (f.enviado || f.quando > Date.now() - 3 * 36e5); };
      if (await jaFoi(a)) continue;
      /* Antes de escrever, pergunta à central: quem acabou de pagar não recebe cobrança. */
      try {
        await atualizar(codigo); p = await ler(id); a = qualAviso(p, hoje); if (!a || await jaFoi(a)) continue;
        if (a[0] === 'corta') { await central.cancelar(codigo); await q("INSERT IGNORE INTO avisos VALUES (?,'fim','',1,?,'')", [id, Date.now()]); await atualizar(codigo); await anotar('Assinatura cancelada automaticamente: 30 dias de atraso', p.empresa_id); }
      } catch (e) { console.error('avisos', codigo, e.message); if (e.status === 0) return; continue; }
      let erro = null; try { await mandar(p, a[0], hoje); } catch (e) { erro = e; }
      await q('REPLACE INTO avisos VALUES (?,?,?,?,?,?)', [id, a[0], a[1], erro ? 0 : 1, Date.now(), erro ? String(erro.message).slice(0, 200) : '']);
      if (!erro) await anotar(`E-mail automático: ${NOMES[a[0][0]]}`, p.empresa_id);
      else { console.error('aviso por e-mail', codigo, erro.code ?? '', erro.message); if (falhaGeral(erro)) return; await anotar(`E-mail recusado pelo destinatário: ${NOMES[a[0][0]]}`, p.empresa_id); }
    }
  });
}
