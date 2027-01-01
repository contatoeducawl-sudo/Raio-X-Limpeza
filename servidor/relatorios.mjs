/* Relatórios semanal e mensal: junta o que foi registrado, monta o PDF e envia ao e-mail do cadastro. */
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import { cfg } from './config.mjs';
import { comTrava, Falha, q, um } from './banco.mjs';
import { diaSP } from './cobranca.mjs';
import { emailLigado, enviarEmail, falhaGeral } from './email.mjs';
import { reduzir } from './fotos.mjs';

/* ---- datas ---- */
export const maisDias = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const maisMeses = (mes, n) => { const [a, m] = mes.split('-').map(Number), t = a * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
export const MES = /^20\d\d-(0[1-9]|1[0-2])$/;
/* Guarda: 1 mês contado do dia do registro. O de 10/03 sai em 10/04; o de 31/03, em 30/04. aviso: dias que o painel mostra adiante. */
export const PRAZO = { meses: 1, aviso: 7 };
export const saiEm = dia => { const m = maisMeses(dia.slice(0, 7), PRAZO.meses), fim = maisDias(maisMeses(m, 1) + '-01', -1), d = m + dia.slice(7); return d < fim ? d : fim; };
/* Dia mais antigo que ainda fica guardado em `hoje`. */
export const primeiroDia = (hoje = diaSP()) => { let d = maisDias(hoje, -31 * PRAZO.meses); while (saiEm(d) <= hoje) d = maisDias(d, 1); return d; };
const br = d => d.split('-').reverse().join('/'), nomeMes = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const diaSemana = d => new Date(d + 'T12:00:00Z').getUTCDay(), limites = mes => [mes + '-01', maisDias(maisMeses(mes, 1) + '-01', -1)];
/* Segunda-feira da semana do dia. */
const segunda = d => maisDias(d, -((diaSemana(d) + 6) % 7)), DIA = d => MES.test(d.slice(0, 7)) && Number.isFinite(Date.parse(d));
/* Última semana completa, de segunda a domingo. */
const semanaPassada = () => { const h = diaSP(), dom = maisDias(h, -(diaSemana(h) || 7)); return [maisDias(dom, -6), dom]; };

/* ---- conteúdo (mesmas contas do painel, em servidor/pagina.html) ---- */
const PONTOS = { ok: 1, ress: .8, conf: .7, ref: .2, nf: 0 }, SIT = { ok: ['CONFERIDO', 'ok'], ress: ['COM RESSALVA', 'warn'], conf: ['A CONFERIR', 'blue'], ref: ['REFAZER', 'red'] };
const cai = (f, d) => f.t === 'dia' || (f.t === 'sem' && f.dias.includes(diaSemana(d))) || (f.t === 'mes' && Number(d.slice(8)) === Number(f.dia));
export async function montar(empresa, de, ate) {
  const e = await um("SELECT e.nome,e.torres,u.nome AS resp,u.email FROM empresas e JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' WHERE e.id=?", [empresa]);
  const l = await q("SELECT tipo,json FROM dados WHERE empresa_id=? AND apagado=0 AND (tipo<>'ex' OR dia BETWEEN ? AND ?) ORDER BY criado, id", [empresa, de, ate]);
  const por = t => l.filter(r => r.tipo === t).map(r => JSON.parse(r.json)), g = por('geral')[0], areas = por('area'), todas = [...areas, ...por('off')], pes = new Map(por('pessoa').map(p => [p.id, p.nome]));
  const ex = por('ex').sort((a, b) => `${a.data} ${a.ini}`.localeCompare(`${b.data} ${b.ini}`)), oc = por('oc').filter(o => o.data >= de && o.data <= ate).sort((a, b) => `${a.data} ${a.hora}`.localeCompare(`${b.data} ${b.hora}`));
  const ultimo = new Map(); for (const x of ex) if (!(ultimo.get(x.k)?.ts > x.ts)) ultimo.set(x.k, x);
  const conta = { previstos: 0, ok: 0, ress: 0, conf: 0, ref: 0, nf: 0 }, porArea = []; let pontos = 0;
  const ini = g?.inicio > de ? g.inicio : de, hoje = diaSP();
  for (const a of areas) {
    let n = 0, p = 0, feitos = 0;
    for (let d = ini; d <= ate && d <= hoje; d = maisDias(d, 1)) for (const r of a.rots) if (r.f.t !== 'per' && cai(r.f, d)) r.f.horas.forEach((h, i) => {
      const x = ultimo.get(`${r.id}|${d}|${i}`); if (!x && d === hoje) return; // o dia ainda não acabou
      const s = x?.st in PONTOS ? x.st : 'nf'; n++; p += PONTOS[s]; conta[s]++; if (['ok', 'ress', 'conf'].includes(s)) feitos++;
    });
    if (n) porArea.push({ nome: a.nome, previstos: n, feitos, indice: Math.round(p / n * 100) }); conta.previstos += n; pontos += p;
  }
  const nomeP = id => pes.get(id) ?? '—', acha = x => { const a = todas.find(o => o.id === x.area); return { area: a?.nome ?? 'Área removida', servico: a?.rots.find(r => r.id === x.rot)?.nome ?? 'Serviço removido' }; };
  const equipe = new Map(); for (const x of ex) { const p = equipe.get(x.por) ?? { nome: nomeP(x.por), registros: 0, refazer: 0 }; p.registros++; if (x.st === 'ref') p.refazer++; equipe.set(x.por, p); }
  const imagens = o => [['Antes', o.antes], ['Depois', o.depois], ['Foto', o.fotos], ['Conferência', o.conf?.fotos]].flatMap(([rotulo, l]) => Array.isArray(l) ? l.map(foto => ({ rotulo, foto })) : []), nFotos = o => imagens(o).length;
  return {
    empresa: g?.cond?.nome || e.nome, resp: e.resp, email: e.email, de, ate, indice: conta.previstos ? Math.round(pontos / conta.previstos * 100) : null, conta, areas: porArea.sort((a, b) => a.indice - b.indice), equipe: [...equipe.values()].sort((a, b) => b.registros - a.registros),
    registros: ex.map(x => ({ ...acha(x), data: x.data, ini: x.ini, fim: x.fim, por: nomeP(x.por), st: x.st, qr: !!x.viaQR, obs: x.obs || '', fotos: nFotos(x), imagens: imagens(x), itens: x.itens.filter(Boolean).length + ' de ' + x.itens.length, conf: x.conf ? { por: nomeP(x.conf.por), texto: x.conf.motivo || x.conf.nota || '' } : null })),
    ocorrencias: oc.map(o => ({ data: o.data, hora: o.hora || '', area: acha(o).area, tipo: o.tipo, desc: o.desc, por: o.por, aberta: o.st === 'aberta', nota: o.res?.nota || '', fotos: nFotos(o), imagens: imagens(o) })), fotos: [...ex, ...oc].reduce((n, o) => n + nFotos(o), 0)
  };
}

/* ---- PDF ---- */
/* A biblioteca é a mesma da página. O arquivo foi feito para navegador, por isso é aberto deste jeito. */
let JsPDF = null;
function abrirPdf() {
  if (!JsPDF) { const m = { exports: {} }; compileFunction(readFileSync(new URL('../vendor/jspdf.umd.min.js', import.meta.url), 'utf8'), ['module', 'exports']).call(globalThis, m, m.exports); JsPDF = m.exports.jsPDF; }
  return new JsPDF({ unit: 'mm', format: 'a4', compress: true });
}
const COR = { nav: [13, 34, 54], yel: [255, 214, 0], ok: [47, 140, 80], red: [190, 50, 40], warn: [200, 125, 20], blue: [40, 100, 180], gray: [96, 104, 114] };
/* As letras do PDF não têm emoji nem alguns sinais: tira o que sairia como rabisco. */
const t1 = s => String(s ?? '').replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\n\u0020-\u007e\u00a0-\u00ff]/g, '');
/* `fotos`: resultado de reduzir(); sem ele, o PDF sai só com os textos. `destino`: "baixado por Fulano" ou "enviado por e-mail a Fulano", na lateral de cada página. */
export function pdf(r, titulo, destino, fotos = null) {
  const d = abrirPdf(), M = 14, L = 210 - 2 * M; let y = 0;
  const letra = (n, c = [25, 30, 36], forte = false) => { d.setFont('helvetica', forte ? 'bold' : 'normal'); d.setFontSize(n); d.setTextColor(...c); };
  const topo = () => { d.setFillColor(...COR.nav); d.rect(0, 0, 210, 16, 'F'); d.setFillColor(...COR.yel); d.rect(0, 16, 210, 1.2, 'F'); letra(11, COR.yel, true); d.text('RAIO-X LIMPEZA', M, 10); letra(9, [255, 255, 255], true); d.text(d.splitTextToSize(t1(r.empresa), 110)[0] ?? '', 210 - M, 10, { align: 'right' }); y = 26; };
  const cabe = h => { if (y + h > 280) { d.addPage(); topo(); } };
  const secao = s => { cabe(22); y += 4; letra(12, COR.nav, true); d.text(t1(s), M, y); d.setDrawColor(218, 222, 227); d.line(M, y + 2.5, 210 - M, y + 2.5); y += 8.5; };
  const linha = (cols, larg, forte) => { letra(9, forte ? COR.gray : undefined, forte); const c = cols.map((v, i) => d.splitTextToSize(t1(v), larg[i] - 3)), h = Math.max(...c.map(v => v.length)) * 4 + 2; cabe(h); if (!forte) letra(9); let x = M; c.forEach((v, i) => { d.text(v, x, y); x += larg[i]; }); y += h; };
  const bloco = ([rotulo, cor], tit, sub) => {
    letra(9.5, undefined, true); const a = d.splitTextToSize(t1(tit), L - 36); letra(8.4); const b = d.splitTextToSize(t1(sub), L - 36), partes = Math.ceil(b.length / 40) || 1; // texto muito comprido continua em outro bloco
    for (let p = 0; p < partes; p++) { const cab = p ? [] : a, s = b.slice(p * 40, p * 40 + 40), h = 3 + cab.length * 4.4 + s.length * 3.7; cabe(h + 2); d.setFillColor(...COR[cor]); d.rect(M, y - 3.6, 1.2, h, 'F'); if (!p) { letra(7.5, COR[cor], true); d.text(rotulo, M + 4, y); } letra(9.5, undefined, true); if (cab.length) d.text(cab, M + 34, y); letra(8.4, COR.gray); if (s.length) d.text(s, M + 34, y + cab.length * 4.4); y += h + 1.6; }
  };
  /* Três por linha, inteiras, sem cortar. */
  const galeria = l => {
    const tem = fotos ? l.filter(i => fotos.imagens.has(i.foto)) : [], W = 46, H = 46;
    for (let i = 0; i < tem.length; i += 3) {
      const fila = tem.slice(i, i + 3).map(o => { const f = fotos.imagens.get(o.foto), k = Math.min(W / f.larg, H / f.alt); return { ...o, f, w: f.larg * k, h: f.alt * k }; }), alt = Math.max(...fila.map(o => o.h));
      cabe(alt + 7); fila.forEach((o, n) => { const x = M + 34 + n * (W + 3); d.addImage(o.f.dados, 'JPEG', x, y - 3, o.w, o.h, o.foto); letra(7, COR.gray); d.text(o.rotulo, x, y + o.h); }); y += alt + 5;
    }
  };
  topo(); letra(17, COR.nav, true); d.text(t1(titulo), M, y); y += 6; letra(10, COR.gray); d.text(`${br(r.de)} a ${br(r.ate)}`, M, y); y += 7;
  const c = r.conta, w = (L - 12) / 5;
  [[r.indice ?? '-', 'índice de limpeza (0 a 100)', 'nav'], [c.previstos, 'serviços previstos', 'nav'], [c.ok + c.ress + c.conf, 'feitos', 'ok'], [c.nf, 'não feitos', 'red'], [c.ref, 'para refazer', 'warn']].forEach(([v, s, cor], i) => { const x = M + i * (w + 3); d.setFillColor(244, 245, 247); d.rect(x, y, w, 18, 'F'); letra(15, COR[cor], true); d.text(String(v), x + 3, y + 8); letra(7.4, COR.gray); d.text(d.splitTextToSize(s, w - 5), x + 3, y + 12.5); }); y += 25;
  if (fotos?.fora) { letra(9, COR.warn, true); d.text(d.splitTextToSize(`${fotos.fora} de ${r.fotos} fotos não couberam neste arquivo. Elas estão no painel do site, em Relatórios, até serem apagadas.`, L), M, y); y += 8; }
  if (r.areas.length) { secao('Por área'); linha(['Área', 'Previstos', 'Feitos', 'Índice'], [100, 27, 27, 27], true); for (const a of r.areas) linha([a.nome, a.previstos, a.feitos, a.indice], [100, 27, 27, 27]); }
  if (r.equipe.length) { secao('Por pessoa'); linha(['Pessoa', 'Registros', 'Para refazer'], [100, 40, 41], true); for (const p of r.equipe) linha([p.nome, p.registros, p.refazer], [100, 40, 41]); }
  secao(`Ocorrências (${r.ocorrencias.length})`); if (!r.ocorrencias.length) linha(['Nenhuma ocorrência no período.'], [L]);
  for (const o of r.ocorrencias) { if (fotos && o.fotos) cabe(66); bloco(o.aberta ? ['ABERTA', 'red'] : ['RESOLVIDA', 'ok'], `${o.tipo} · ${o.area}`, [`${br(o.data)} ${o.hora} · ${o.por}`, o.desc, o.nota && `Solução: ${o.nota}`, o.fotos && `${o.fotos} foto(s)`].filter(Boolean).join('\n')); galeria(o.imagens); }
  secao(`Todos os registros de limpeza (${r.registros.length})`); if (!r.registros.length) linha(['Nenhum registro no período.'], [L]);
  for (const x of r.registros) { if (fotos && x.fotos) cabe(66); bloco(SIT[x.st] ?? SIT.conf, `${x.area} · ${x.servico}`, [`${br(x.data)}, ${x.ini} às ${x.fim} · ${x.por} · ${x.qr ? 'QR lido no local' : 'sem QR'} · checklist ${x.itens} · ${x.fotos} foto(s)`, x.obs && `Obs.: ${x.obs}`, x.conf && `Conferido por ${x.conf.por}${x.conf.texto ? ': ' + x.conf.texto : ''}`].filter(Boolean).join('\n')); galeria(x.imagens); }
  /* Lateral esquerda: qual relatório é, para quem foi, quando e o sistema. Mesmo texto em servidor/pagina.html (lado). */
  const agora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }), lado = t1(`${titulo} ${destino} em ${br(diaSP())} às ${agora} · Gerado pelo sistema Raio-X Limpeza · WL Educação, Tecnologia e Inovação Ltda · CNPJ 70.294.051/0001-59`);
  letra(6.5); const corpo = Math.min(6.5, 6.5 * 250 / d.getTextWidth(lado));
  const n = d.getNumberOfPages(); for (let i = 1; i <= n; i++) { d.setPage(i); letra(7.4, COR.gray); d.text(`Raio-X Limpeza · gerado em ${br(diaSP())}`, M, 290); d.text(`Página ${i} de ${n}`, 210 - M, 290, { align: 'right' }); letra(corpo, COR.gray); d.text(lado, 7.5, 276, { angle: 90 }); }
  return Buffer.from(d.output('arraybuffer'));
}
/* Primeiro dia do período que ainda está guardado: o que já foi apagado não pode contar como "não feito". */
async function desdeQuando(empresa, de, ate) {
  const corte = primeiroDia(); if (de >= corte) return de;
  const tem = new Set((await diasCom(empresa)).map(String)), mes = new Map(); let d = de;
  while (d < corte && d < ate) { // dia vencido, sem registro e de mês já enviado: ou foi apagado, ou não teve nada
    const m = d.slice(0, 7); if (!mes.has(m)) mes.set(m, await mesEnviado(empresa, m));
    if (!mes.get(m) || tem.has(d) && !await jaEnviado(empresa, d)) break; d = maisDias(d, 1);
  }
  return d;
}
const tituloMes = mes => `Relatório de ${nomeMes(mes)}`;
/* A semana leva as fotos; o mês, não: elas já foram nos relatórios das semanas. */
const fotosDaSemana = (empresa, r, limite) => reduzir(empresa, [...r.ocorrencias, ...r.registros].flatMap(o => o.imagens.map(i => i.foto)), limite);
/* Mês (2027-03) ou semana, pela segunda-feira dela (2027-03-01). */
export async function baixar(empresa, periodo, quem) {
  const mes = MES.test(periodo), sem = !mes && MES.test(periodo.slice(0, 7)) && /^.{7}-\d\d$/.test(periodo) && Number.isFinite(Date.parse(periodo)) && diaSemana(periodo) === 1;
  if (!mes && !sem) throw new Falha('Período inválido.', 404);
  const [ini, ate] = mes ? limites(periodo) : [periodo, maisDias(periodo, 6)], de = await desdeQuando(empresa, ini, ate), r = await montar(empresa, de, ate);
  if (!r.registros.length && !r.ocorrencias.length) throw new Falha('Nenhum registro nesse período.', 404);
  return pdf(r, mes ? tituloMes(periodo) : 'Relatório da semana', `baixado por ${quem}`, mes ? null : await fotosDaSemana(empresa, r));
}

/* ---- envio ---- */
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
async function enviarUm(empresa, tipo, de, ate, limite) {
  const r = await montar(empresa, de, ate), mes = de.slice(0, 7), titulo = tipo === 'mes' ? tituloMes(mes) : 'Relatório da semana', c = r.conta, abertas = r.ocorrencias.filter(o => o.aberta).length;
  const fotos = tipo === 'mes' ? null : await fotosDaSemana(empresa, r, limite), arquivo = pdf(r, titulo, `enviado por e-mail a ${r.resp}`, fotos), painelTem = 'no painel, em Relatórios';
  const guarda = tipo === 'mes' ? `Atenção: no site, cada registro e cada foto ficam por 1 mês. Os de ${nomeMes(mes)} são apagados dia a dia, de ${br(saiEm(de))} a ${br(saiEm(ate))}. Guarde este e-mail. As fotos foram nos relatórios de cada semana e ainda podem ser baixadas ${painelTem}, até serem apagadas.` : `Atenção: no site, cada registro e cada foto ficam por 1 mês. Os desta semana começam a ser apagados em ${br(saiEm(de))}. Guarde este e-mail.${fotos.fora ? ` ${fotos.fora} de ${r.fotos} fotos não couberam no arquivo: baixe ${painelTem}, antes dessa data.` : ''}`;
  const anexo = `Tudo o que foi registrado${r.fotos > (fotos?.fora ?? r.fotos) ? ', com as fotos,' : ''} está no PDF em anexo.`;
  const linhas = [['Índice de limpeza', r.indice == null ? 'sem dados' : `${r.indice} de 100`], ['Serviços previstos', c.previstos], ['Feitos', c.ok + c.ress + c.conf], ['Não feitos', c.nf], ['Para refazer', c.ref], ['Ocorrências', r.ocorrencias.length + (abertas ? ` (${abertas} em aberto)` : '')]], painel = `${cfg.site}/#adm/relat`;
  await enviarEmail({
    para: r.email, assunto: `${titulo} · ${r.empresa}`.replace(/[\r\n]+/g, ' '), anexos: [{ filename: `Limpeza ${tipo === 'mes' ? mes : `${de} a ${ate}`}.pdf`, content: arquivo, contentType: 'application/pdf' }],
    texto: `Olá, ${r.resp}.\n\n${titulo}, de ${br(de)} a ${br(ate)}, do ${r.empresa}.\n\n${linhas.map(l => l.join(': ')).join('\n')}\n\n${anexo}\n${guarda}\n\n${painel}\n`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#19212a;max-width:560px"><p>Olá, ${esc(r.resp)}.</p><h2 style="color:#0d2236;margin:0 0 4px">${esc(titulo)}</h2><p style="margin:0 0 14px">${esc(r.empresa)}, de ${br(de)} a ${br(ate)}</p><table style="border-collapse:collapse;width:100%">${linhas.map(([a, b]) => `<tr><td style="padding:7px 0;border-bottom:1px solid #dadee3">${a}</td><td style="padding:7px 0;border-bottom:1px solid #dadee3;text-align:right"><b>${esc(b)}</b></td></tr>`).join('')}</table><p>${anexo}</p><p>${guarda}</p><p><a href="${esc(painel)}" style="display:inline-block;background:#0d2236;color:#fff;padding:11px 18px;border-radius:6px;text-decoration:none">Abrir o painel</a></p></div>`
  });
}
/* Dias com registro ou ocorrência. */
const diasCom = async empresa => [...(await q("SELECT DISTINCT dia FROM dados WHERE empresa_id=? AND tipo='ex' AND apagado=0", [empresa])).map(r => r.dia), ...(await q("SELECT json FROM dados WHERE empresa_id=? AND tipo='oc' AND apagado=0", [empresa])).map(r => JSON.parse(r.json).data)];
/* O envio e a limpeza do dia começam às 6h. */
export const jaAmanheceu = () => Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'America/Sao_Paulo' })) % 24 >= 6;
const GRANDE = /\b552\b|\b523\b|size|too (big|large)/i;
/* Roda de hora em hora. O que falhou é tentado de novo depois de 3 horas; o que ainda não foi por e-mail não é apagado (guarda.mjs). */
export async function enviarPendentes() {
  if (!emailLigado || !jaAmanheceu()) return;
  await comTrava('relatorios', async () => {
    const mesAtual = diaSP().slice(0, 7), [ultima] = semanaPassada();
    for (const { id } of await q('SELECT id FROM empresas')) {
      const dias = await diasCom(id), feitos = new Map((await q('SELECT * FROM relatorios WHERE empresa_id=?', [id])).map(r => [r.tipo + r.periodo, r]));
      const fila = [...new Set(dias.map(d => String(d).slice(0, 7)))].filter(m => MES.test(m) && m < mesAtual).sort().map(m => ['mes', m, ...limites(m)]);
      for (const s of [...new Set(dias.map(String).filter(DIA).map(segunda))].filter(s => s <= ultima).sort()) fila.push(['sem', s, s, maisDias(s, 6)]);
      for (const [tipo, periodo, de, ate] of fila) {
        const f = feitos.get(tipo + periodo); if (f && (f.enviado || f.quando > Date.now() - 3 * 36e5)) continue;
        let erro = null; try { await enviarUm(id, tipo, de, ate); } catch (e) { erro = e; }
        /* Caixa que não aceita anexo grande: tenta uma vez com bem menos fotos. */
        if (tipo === 'sem' && erro && GRANDE.test(`${erro.responseCode ?? ''} ${erro.response ?? erro.message}`)) try { await enviarUm(id, tipo, de, ate, 4e6); erro = null; } catch (e) { erro = e; }
        await q('REPLACE INTO relatorios VALUES (?,?,?,?,?,?)', [id, tipo, periodo, erro ? 0 : 1, Date.now(), erro ? String(erro.message).slice(0, 200) : '']);
        if (erro) { console.error('relatório', id, periodo, erro.code ?? '', erro.message); if (falhaGeral(erro)) return; }
      }
    }
  });
}
const mesEnviado = async (empresa, mes) => !!await um("SELECT 1 AS x FROM relatorios WHERE empresa_id=? AND tipo='mes' AND periodo=? AND enviado=1", [empresa, mes]);
/* Um dia só pode ser apagado depois de enviados o relatório da semana dele, com as fotos, e o do mês dele. */
export const jaEnviado = async (empresa, dia) => (await um("SELECT COUNT(*) AS n FROM relatorios WHERE empresa_id=? AND enviado=1 AND ((tipo='mes' AND periodo=?) OR (tipo='sem' AND periodo=?))", [empresa, dia.slice(0, 7), segunda(dia)])).n === 2;
/* Para o cliente: os meses que ainda estão guardados e o que já foi enviado. */
export async function lista(empresa) {
  const dias = (await diasCom(empresa)).map(String).filter(DIA), unicos = l => [...new Set(l)].sort().reverse(), hoje = diaSP();
  const rel = await q('SELECT * FROM relatorios WHERE empresa_id=?', [empresa]), env = new Map(rel.filter(r => r.tipo === 'mes').map(r => [r.periodo, r])), semFalha = rel.filter(r => r.tipo === 'sem' && !r.enviado).map(r => r.periodo);
  const meses = []; for (const m of unicos(dias.map(d => d.slice(0, 7)))) { const [ini, ate] = limites(m), r = env.get(m), de = await desdeQuando(empresa, ini, ate); meses.push({ mes: m, de, ate, parcial: de > ini, comeca: saiEm(de), enviado: r?.enviado ? r.quando : null, falhou: (!!r && !r.enviado) || semFalha.some(s => dias.some(d => d.startsWith(m) && segunda(d) === s)) }); }
  return { ligado: emailLigado, email: (await um("SELECT email FROM usuarios WHERE empresa_id=? AND papel='responsavel'", [empresa])).email, semanas: unicos(dias.map(segunda)).filter(s => maisDias(s, 6) < hoje).slice(0, 15).map(s => ({ de: s, ate: maisDias(s, 6) })), meses };
}
/* Para a administração do site. */
export async function situacaoEmail() {
  const n = await um('SELECT SUM(enviado) AS enviados, MAX(CASE WHEN enviado=1 THEN quando END) AS ultimo FROM relatorios');
  return { ligado: emailLigado, de: cfg.email.usuario, enviados: Number(n.enviados ?? 0), ultimo: n.ultimo, falhas: await q('SELECT e.nome,e.cod,r.tipo,r.periodo,r.erro FROM relatorios r JOIN empresas e ON e.id=r.empresa_id WHERE r.enviado=0 ORDER BY r.quando DESC LIMIT 20') };
}
