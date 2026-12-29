/* E-mails escritos pela administração do site: para um cliente, um grupo ou um endereço, e o histórico de tudo o que saiu.
   Os automáticos continuam em avisos.mjs (cobrança) e relatorios.mjs; aqui eles só aparecem no histórico. */
import { cfg, centralPronta } from './config.mjs';
import { comTrava, Falha, q, um } from './banco.mjs';
import { texto } from './contas.mjs';
import { atualizar, diaSP } from './cobranca.mjs';
import { emailLigado, enviarEmail, explicar, falhaGeral } from './email.mjs';
import { anotar } from './painel.mjs';
import { NOMES } from './avisos.mjs';

/* A caixa da Hostinger envia 100 por dia. O que a administração escreve para em 85, para sobrar para os avisos e relatórios automáticos. */
export const LIMITE = { dia: 100, escritos: 85 };
const FIM = ['cancelada', 'estornada', 'devolvendo', 'recusada'], EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const br = d => d.split('-').reverse().join('/'), real = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\u00a0/g, ' ');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const emAberto = p => !!(p?.codigo && p.vencimento && /^https?:\/\//.test(p.link ?? '') && !FIM.includes(p.situacao));
const atrasado = p => emAberto(p) && p.vencimento < diaSP();

/* ---- quem recebe ---- */
async function clientes(onde = '', p = []) {
  const l = await q(`SELECT e.id,e.cod,e.nome AS empresa,e.acesso,u.nome,u.email FROM empresas e JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' ${onde} ORDER BY e.nome,e.id`, p);
  if (!l.length) return [];
  const ped = new Map((await q("SELECT empresa_id,codigo,situacao,valor,vencimento,link FROM pedidos WHERE empresa_id IN (?) AND situacao<>'recusada' ORDER BY id", [l.map(c => c.id)])).map(x => [x.empresa_id, x]));
  return l.map(c => ({ ...c, pedido: ped.get(c.id) ?? null }));
}
const GRUPOS = { todos: () => true, acesso: c => !!c.acesso, abertos: c => emAberto(c.pedido), atrasados: c => atrasado(c.pedido) };
async function destinos(b) {
  if (b.tipo === 'endereco') { const email = texto(b.para, 160).toLowerCase(); if (!EMAIL.test(email)) throw new Falha('Confira o endereço de e-mail.'); return [{ id: null, email, nome: '', empresa: '', pedido: null }]; }
  if (b.tipo === 'cliente') { const l = /^[0-9a-f]{12}$/.test(b.para ?? '') ? await clientes('WHERE e.cod=?', [b.para]) : []; if (!l.length) throw new Falha('Escolha o cliente.'); return l; }
  if (b.tipo !== 'grupo' || !Object.hasOwn(GRUPOS, String(b.para))) throw new Falha('Escolha quem vai receber.');
  return (await clientes()).filter(GRUPOS[b.para]);
}

/* ---- o que vai escrito ---- */
function lerCarta(b) {
  const assunto = texto(b.assunto, 150), corpo = String(b.texto ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim(), cobranca = b.cobranca === true;
  if (assunto.length < 3) throw new Falha('Escreva o assunto.');
  if (corpo.length < 5) throw new Falha('Escreva a mensagem.');
  if (corpo.length > 5000) throw new Falha('A mensagem passou de 5.000 letras. Encurte um pouco.');
  const usadas = [...`${assunto}\n${corpo}`.matchAll(/\{[^{}\n]{1,30}\}/g)].map(m => m[0]), errada = usadas.find(u => !['{nome}', '{condominio}', '{valor}', '{vencimento}'].includes(u));
  if (errada) throw new Falha(`Não conheço ${errada}. Use {nome}, {condominio}, {valor} ou {vencimento}.`);
  if (!cobranca && usadas.some(u => ['{valor}', '{vencimento}'].includes(u))) throw new Falha('Para usar {valor} ou {vencimento}, marque a opção de incluir a cobrança.');
  if (b.tipo === 'endereco' && (cobranca || usadas.length)) throw new Falha(cobranca ? 'A cobrança só pode ir para um cliente cadastrado.' : 'Para um endereço sem cadastro, tire {nome} e {condominio} da mensagem.');
  return { assunto, corpo, cobranca };
}
function montar(c, d) {
  const p = c.cobranca ? d.pedido : null, v = { '{nome}': d.nome, '{condominio}': d.empresa, '{valor}': p ? real(p.valor) : '', '{vencimento}': p ? br(p.vencimento) : '' };
  const troca = s => s.replace(/\{(?:nome|condominio|valor|vencimento)\}/g, k => v[k]), assunto = troca(c.assunto), corpo = troca(c.corpo), ola = d.nome ? `Olá, ${d.nome}.` : 'Olá.', botao = p ? 'Ver boleto, Pix ou cartão' : null;
  return {
    para: d.email, assunto, corpo, ola, botao, link: p?.link ?? null, texto: `${ola}\n\n${corpo}\n${p ? `\n${botao}: ${p.link}\n` : ''}\nRaio-X Limpeza\n${cfg.site}\n`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#19212a;max-width:560px"><p>${esc(ola)}</p>${corpo.split(/\n{2,}/).map(t => `<p>${esc(t).replace(/\n/g, '<br>')}</p>`).join('')}${p ? `<p><a href="${esc(p.link)}" style="display:inline-block;background:#0d2236;color:#fff;padding:11px 18px;border-radius:6px;text-decoration:none">${botao}</a></p>` : ''}<p style="border-top:1px solid #dadee3;padding-top:12px;color:#606872;font-size:14px">Raio-X Limpeza<br><a href="${esc(cfg.site)}" style="color:#606872">${esc(cfg.site.replace(/^https?:\/\//, ''))}</a></p></div>`
  };
}
async function preparar(b) {
  const carta = lerCarta(b), todos = await destinos(b), vao = carta.cobranca ? todos.filter(d => emAberto(d.pedido)) : todos;
  if (!vao.length) throw new Falha(!todos.length ? 'Nenhum cliente nesse grupo.' : b.tipo === 'cliente' ? 'Este cliente não tem cobrança em aberto na WL Central.' : 'Ninguém desse grupo tem cobrança em aberto.', 422);
  return { carta, vao, fora: todos.length - vao.length };
}
/* Mostra como fica antes de enviar. */
export async function ver(b) {
  const { carta, vao, fora } = await preparar(b), { para, assunto, corpo, ola, botao } = montar(carta, vao[0]);
  return { total: vao.length, fora, exemplo: { para, assunto, corpo, ola, botao }, ...await uso() };
}

/* ---- envio ---- */
/* Quantos saíram nas últimas 24 horas, somando os automáticos. */
async function uso() {
  const d = Date.now() - 864e5, r = await um('SELECT (SELECT COUNT(*) FROM emails WHERE situacao IN (\'enviado\',\'enviando\') AND quando>?) + (SELECT COUNT(*) FROM avisos WHERE enviado=1 AND quando>?) + (SELECT COUNT(*) FROM relatorios WHERE enviado=1 AND quando>?) AS n', [d, d, d]);
  return { usados: Number(r.n), limite: LIMITE };
}
const cheio = async () => (await uso()).usados >= LIMITE.escritos;
const fechar = (id, situacao, erro = '') => q('UPDATE emails SET situacao=?, erro=?, quando=? WHERE id=?', [situacao, String(erro).slice(0, 200), Date.now(), id]);
/* Envia uma linha da tabela. Quem troca "fila" por "enviando" é quem envia: a mesma linha nunca sai duas vezes. */
async function enviarLinha(x) {
  if (!(await q("UPDATE emails SET situacao='enviando', quando=? WHERE id=? AND situacao='fila'", [Date.now(), x.id])).affectedRows) return;
  try {
    let d = { email: x.para, nome: '', empresa: '', pedido: null };
    if (x.empresa_id) {
      const ler = async () => (await clientes('WHERE e.id=?', [x.empresa_id]))[0]; d = await ler();
      if (!d) { await fechar(x.id, 'pulado', 'Cliente não encontrado'); return; }
      /* Antes de cobrar, pergunta à central: quem acabou de pagar não recebe cobrança. */
      if (x.cobranca) {
        if (emAberto(d.pedido)) { if (!centralPronta) throw Object.assign(new Error('A cobrança ainda não está ligada.'), { central: true }); try { await atualizar(d.pedido.codigo); } catch (e) { throw Object.assign(e, { central: true }); } d = await ler(); }
        if (!emAberto(d?.pedido)) { await fechar(x.id, 'pulado', 'Sem cobrança em aberto'); return; }
      }
    }
    const m = montar({ assunto: x.assunto, corpo: x.texto, cobranca: !!x.cobranca }, d);
    await enviarEmail(m); await q("UPDATE emails SET situacao='enviado', erro='', quando=?, para=?, assunto=?, texto=? WHERE id=?", [Date.now(), m.para, m.assunto, m.corpo, x.id]);
  } catch (e) {
    console.error('e-mail da administração', e.code ?? '', e.message);
    /* Problema da nossa caixa ou da central: quem é de um grupo volta para a fila e sai mais tarde. */
    const nosso = e.central || falhaGeral(e), frase = e.central ? 'A WL Central não respondeu. Tente de novo em instantes.' : explicar(e);
    await fechar(x.id, nosso && x.grupo ? 'fila' : 'falhou', frase); throw Object.assign(new Falha(frase, 502), { parar: nosso });
  }
}
export async function enviar(b) {
  if (!emailLigado) throw new Falha('O e-mail do site ainda não foi configurado.', 503);
  const lote = String(b.lote ?? ''); if (!/^[\w-]{16,40}$/.test(lote)) throw new Falha('Pedido inválido.');
  const { carta, vao } = await preparar(b), grupo = b.tipo === 'grupo' ? 1 : 0;
  if (!grupo && await cheio()) throw new Falha('O limite de e-mails de hoje foi atingido. Tente de novo amanhã.', 429);
  await comTrava('emails', async () => {
    /* A internet caiu e a pessoa clicou de novo: o mesmo envio não entra duas vezes. */
    if (await um('SELECT 1 AS x FROM emails WHERE lote=? LIMIT 1', [lote])) throw new Falha('Este envio já foi feito. Veja no histórico.', 409);
    await q('INSERT INTO emails (lote,grupo,empresa_id,para,assunto,texto,cobranca,situacao,erro,quando) VALUES ?', [vao.map(d => [lote, grupo, d.id, d.email, carta.assunto, carta.corpo, carta.cobranca ? 1 : 0, 'fila', '', Date.now()])]);
  });
  await anotar(grupo ? `Enviou e-mail para ${vao.length} cliente(s): ${carta.assunto}` : vao[0].id ? `Enviou e-mail: ${carta.assunto}` : `Enviou e-mail para ${vao[0].email}: ${carta.assunto}`, grupo ? null : vao[0].id);
  if (grupo) { enviarFila().catch(e => console.error('fila de e-mails', e.message)); return { total: vao.length, fila: true }; }
  await enviarLinha(await um('SELECT * FROM emails WHERE lote=?', [lote]));
  const r = await um('SELECT situacao,para FROM emails WHERE lote=?', [lote]);
  if (r.situacao === 'pulado') throw new Falha('Este cliente não tem mais cobrança em aberto. Nada foi enviado.', 409);
  return { total: 1, para: r.para };
}
/* Envia o que está na fila, um por vez. Roda logo depois do pedido e de hora em hora, para o que passou do limite do dia. */
export async function enviarFila() {
  if (!emailLigado) return;
  await q("UPDATE emails SET situacao='falhou', erro='O servidor reiniciou no meio do envio. Não dá para saber se chegou.' WHERE (situacao='enviando' OR (situacao='fila' AND grupo=0)) AND quando<?", [Date.now() - 6e5]);
  if (!await um("SELECT 1 AS x FROM emails WHERE situacao='fila' LIMIT 1")) return;
  await comTrava('fila-emails', async () => {
    for (;;) {
      const x = await um("SELECT * FROM emails WHERE situacao='fila' AND grupo=1 ORDER BY id LIMIT 1"); if (!x || await cheio()) return;
      try { await enviarLinha(x); } catch (e) { if (e.parar) return; }
    }
  });
}
export async function cancelarFila() { const n = (await q("UPDATE emails SET situacao='cancelado', quando=? WHERE situacao='fila'", [Date.now()])).affectedRows; if (n) await anotar(`Cancelou ${n} e-mail(s) que estavam na fila`); return { cancelados: n }; }
/* O e-mail de teste de Sistema também entra no histórico e na conta do dia. */
export const registrarTeste = (para, assunto) => q("INSERT INTO emails (lote,grupo,empresa_id,para,assunto,texto,cobranca,situacao,erro,quando) VALUES ('teste',0,NULL,?,?,'',0,'enviado','',?)", [para, assunto, Date.now()]);

/* ---- a página ---- */
export async function situacao() {
  const daqui = await q("SELECT m.quando,m.para,m.assunto,m.texto,m.situacao,m.erro,e.nome AS empresa,e.cod FROM emails m LEFT JOIN empresas e ON e.id=m.empresa_id ORDER BY m.id DESC LIMIT 100");
  /* "fim" ao lado de "corta" só marca que não precisa sair: aquele e-mail não existiu. */
  const cobr = await q("SELECT a.tipo,a.enviado,a.quando,a.erro,e.nome AS empresa,e.cod,u.email AS para FROM avisos a JOIN pedidos p ON p.id=a.pedido_id JOIN empresas e ON e.id=p.empresa_id JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' WHERE NOT (a.tipo='fim' AND EXISTS(SELECT 1 FROM avisos b WHERE b.pedido_id=a.pedido_id AND b.tipo='corta')) ORDER BY a.quando DESC LIMIT 100");
  const rel = await q("SELECT r.tipo,r.periodo,r.enviado,r.quando,r.erro,e.nome AS empresa,e.cod,u.email AS para FROM relatorios r JOIN empresas e ON e.id=r.empresa_id JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' ORDER BY r.quando DESC LIMIT 100");
  const auto = (x, assunto) => ({ quando: x.quando, para: x.para, assunto, texto: '', situacao: x.enviado ? 'enviado' : 'falhou', erro: x.erro, empresa: x.empresa, cod: x.cod, auto: true }), maiuscula = s => s[0].toUpperCase() + s.slice(1);
  const historico = [...daqui, ...cobr.map(x => auto(x, maiuscula(NOMES[x.tipo[0]] ?? 'aviso de cobrança'))), ...rel.map(x => auto(x, x.tipo === 'mes' ? `Relatório do mês ${x.periodo.split('-').reverse().join('/')}` : `Relatório da semana de ${br(x.periodo)}`))];
  return {
    ligado: emailLigado, de: cfg.email.usuario, ...await uso(), fila: (await um("SELECT COUNT(*) AS n FROM emails WHERE situacao='fila' OR (situacao='enviando' AND quando>?)", [Date.now() - 6e5])).n,
    clientes: (await clientes()).map(c => ({ cod: c.cod, empresa: c.empresa, nome: c.nome, email: c.email, acesso: !!c.acesso, aberto: emAberto(c.pedido), atrasado: atrasado(c.pedido) })), historico: historico.sort((a, b) => b.quando - a.quando).slice(0, 100)
  };
}
