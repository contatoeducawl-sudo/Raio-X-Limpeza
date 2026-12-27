/* Painel da administração do site: visão geral, clientes, prédios (torres), ficha do cliente e registro de atividade. */
import { randomBytes } from 'node:crypto';
import { comTrava, Falha, q, um } from './banco.mjs';
import * as contas from './contas.mjs';
import { diaSP } from './cobranca.mjs';
import { lerTorres } from './produtos.mjs';

const FIM = ['cancelada', 'estornada', 'devolvendo', 'recusada'], DEVE = ['atrasada', 'vencida', 'aguardando', 'aberta'];
const emDias = n => diaSP(-n);
/* Fica anotado o que a administração do site fez, inclusive quando abre os dados de um condomínio. */
export const anotar = (acao, empresa = null) => q('INSERT INTO atividade (quando,empresa_id,acao) VALUES (?,?,?)', [Date.now(), empresa, String(acao).slice(0, 300)]);
/* Cada ajuste de um condomínio aberto é um envio: anota uma vez por hora, para não encher a lista. */
export async function anotarAjuste(empresa) {
  const acao = 'Alterou dados do condomínio';
  if (!await um('SELECT 1 AS x FROM atividade WHERE empresa_id=? AND acao=? AND quando>? LIMIT 1', [empresa, acao, Date.now() - 36e5])) await anotar(acao, empresa);
}
export async function atividade(empresa = null) {
  const l = await q(`SELECT a.quando,a.acao,e.nome,e.cod FROM atividade a LEFT JOIN empresas e ON e.id=a.empresa_id ${empresa ? 'WHERE a.empresa_id=?' : ''} ORDER BY a.id DESC LIMIT 100`, empresa ? [empresa] : []);
  return l.map(x => ({ quando: x.quando, acao: x.acao, empresa: x.nome, cod: x.cod }));
}

export async function porCodigo(cod) {
  const e = /^[0-9a-f]{12}$/.test(cod ?? '') ? await um('SELECT * FROM empresas WHERE cod=?', [cod]) : null;
  if (!e) throw new Falha('Cliente não encontrado.', 404); return e;
}

/* Junta, para cada empresa, o que a administração precisa ver. Uma consulta por assunto, nunca uma por cliente. */
async function reunir(filtro = '', p = []) {
  const l = await q(`SELECT e.*, u.nome AS resp, u.email FROM empresas e JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' ${filtro}`, p);
  if (!l.length) return [];
  const ids = l.map(x => x.id), mapa = async sql => new Map((await q(sql, [ids])).map(r => [r.empresa_id, r])), sem = {};
  const [ped, cort, uso] = await Promise.all([
    q("SELECT empresa_id,situacao,valor,teste_ate,vencimento,acesso_ate FROM pedidos WHERE empresa_id IN (?) AND situacao<>'recusada' ORDER BY id", [ids]).then(r => new Map(r.map(x => [x.empresa_id, x]))),
    mapa("SELECT empresa_id,pct,ate FROM cortesias WHERE empresa_id IN (?) AND situacao='ativa'"),
    mapa(`SELECT empresa_id, SUM(tipo='area') AS areas, SUM(tipo='pessoa' AND id<>'adm') AS equipe, SUM(tipo='ex' AND dia>='${emDias(-6)}') AS semana, MAX(CASE WHEN tipo='ex' THEN dia END) AS ultimo,
      SUM(tipo='ex' AND JSON_UNQUOTE(JSON_EXTRACT(json,'$.st'))='conf') AS conferir, SUM(tipo='oc' AND JSON_UNQUOTE(JSON_EXTRACT(json,'$.st'))='aberta') AS ocorrencias
      FROM dados WHERE apagado=0 AND empresa_id IN (?) GROUP BY empresa_id`)
  ]);
  return l.map(e => {
    const o = ped.get(e.id), c = cort.get(e.id), s = uso.get(e.id) ?? sem, torres = JSON.parse(e.torres);
    return {
      cod: e.cod, empresa: e.nome, tipo: e.tipo, nome: e.resp, email: e.email, telefone: e.telefone, acesso: !!e.acesso, criado: e.criado, torres, unidades: torres.reduce((n, t) => n + t.unidades, 0),
      pedido: o ? { situacao: o.situacao, valor: Number(o.valor), teste_ate: o.teste_ate, vencimento: o.vencimento, acesso_ate: o.acesso_ate } : null, cortesia: c ? { pct: c.pct, ate: c.ate } : null,
      uso: { areas: Number(s.areas ?? 0), equipe: Number(s.equipe ?? 0), semana: Number(s.semana ?? 0), ultimo: s.ultimo ?? null, conferir: Number(s.conferir ?? 0), ocorrencias: Number(s.ocorrencias ?? 0) }
    };
  });
}

function avisos(c) {
  const l = [], p = c.pedido, poe = (cor, texto) => l.push({ cor, texto, cod: c.cod, empresa: c.empresa });
  if (p && ['atrasada', 'vencida'].includes(p.situacao)) poe('red', 'Pagamento atrasado');
  else if (p && ['aguardando', 'aberta'].includes(p.situacao)) poe('warn', 'Aguardando o pagamento');
  if (p?.situacao === 'devolvendo') poe('warn', 'Reembolso em andamento');
  if (p?.situacao === 'contestada') poe('red', 'Pagamento contestado no cartão');
  if (p?.situacao === 'teste' && p.teste_ate && p.teste_ate <= emDias(3)) poe('warn', `Teste grátis termina em ${p.teste_ate.split('-').reverse().join('/')}`);
  if (c.cortesia?.ate && c.cortesia.ate <= emDias(7)) poe('warn', `${c.cortesia.pct === 100 ? 'Isenção' : 'Desconto'} termina em ${c.cortesia.ate.split('-').reverse().join('/')}`);
  if (c.acesso && !c.uso.areas) poe('blue', 'Ainda não ligou nenhum ambiente');
  else if (c.acesso && !c.uso.semana && c.criado < Date.now() - 7 * 864e5) poe('warn', 'Nenhuma limpeza registrada nos últimos 7 dias');
  if (c.uso.ocorrencias) poe('blue', `${c.uso.ocorrencias} ${c.uso.ocorrencias === 1 ? 'ocorrência aberta' : 'ocorrências abertas'}`);
  return l;
}

export async function geral() {
  const l = await reunir('ORDER BY e.id DESC'), soma = f => l.reduce((n, c) => n + f(c), 0), ordem = { red: 0, warn: 1, blue: 2 };
  return {
    clientes: l.length, com_acesso: soma(c => +c.acesso), torres: soma(c => c.torres.length), unidades: soma(c => c.unidades),
    pagantes: soma(c => +(c.pedido?.situacao === 'ativa')), mensal: Math.round(soma(c => c.pedido?.situacao === 'ativa' ? c.pedido.valor * 100 : 0)) / 100, em_teste: soma(c => +(c.pedido?.situacao === 'teste')),
    isentos: soma(c => +(c.cortesia?.pct === 100)), com_desconto: soma(c => +!!(c.cortesia && c.cortesia.pct < 100)), devendo: soma(c => +DEVE.includes(c.pedido?.situacao)),
    limpezas: soma(c => c.uso.semana), conferir: soma(c => c.uso.conferir), ocorrencias: soma(c => c.uso.ocorrencias),
    avisos: l.flatMap(avisos).sort((a, b) => ordem[a.cor] - ordem[b.cor]).slice(0, 40), condominios: l.slice(0, 200)
  };
}

const POR_PAGINA = 50;
/* tudo=1 traz a lista inteira, para a planilha. */
export async function clientes({ busca, pagina, tudo }) {
  const b = `%${contas.texto(busca, 100).toLowerCase().replace(/[\\%_]/g, '\\$&')}%`, pg = Math.max(1, Math.trunc(Number(pagina)) || 1);
  const onde = 'WHERE LOWER(e.nome) LIKE ? OR LOWER(u.nome) LIKE ? OR u.email LIKE ? OR LOWER(e.torres) LIKE ?', p = [b, b, b, b];
  const n = (await um(`SELECT COUNT(*) AS n FROM empresas e JOIN usuarios u ON u.empresa_id=e.id AND u.papel='responsavel' ${onde}`, p)).n;
  const l = await reunir(`${onde} ORDER BY e.id DESC ${tudo ? '' : 'LIMIT ? OFFSET ?'}`, tudo ? p : [...p, POR_PAGINA, (pg - 1) * POR_PAGINA]);
  return { total: n, pagina: pg, paginas: Math.max(1, Math.ceil(n / POR_PAGINA)), clientes: l };
}

export async function ficha(cod) {
  const e = await porCodigo(cod), [c] = await reunir('WHERE e.id=?', [e.id]);
  const pedidos = await q("SELECT codigo,referencia,situacao,valor,itens,criado,pago_em,vencimento,acesso_ate,link,nota_fiscal FROM pedidos WHERE empresa_id=? AND situacao<>'recusada' ORDER BY id DESC LIMIT 50", [e.id]);
  return { ...c, assinante: pedidos.some(p => p.codigo && !FIM.includes(p.situacao)), pedidos: pedidos.map(p => ({ ...p, valor: Number(p.valor), itens: JSON.parse(p.itens) })), avisos: avisos(c),
    cortesias: await q('SELECT id,pct,inicio,ate,motivo,situacao FROM cortesias WHERE empresa_id=? ORDER BY id DESC LIMIT 50', [e.id]), atividade: await atividade(e.id) };
}

/* Conta nova com uma senha que ninguém conhece: a pessoa cria a dela pelo link. */
export async function criarConta(b) {
  const n = await contas.cadastrar({ nome: b.nome, empresa: b.empresa, email: b.email, telefone: b.telefone, tipo: b.tipo, senha: randomBytes(24).toString('hex') });
  const e = await um('SELECT id,cod,nome FROM empresas WHERE id=?', [n.empresa]);
  return { ...e, usuario: n.usuario, link: await contas.criarConvite('senha', { usuario: n.usuario }, 7) };
}
const semAssinatura = async (e, oque) => {
  if (await um('SELECT 1 AS x FROM pedidos WHERE empresa_id=? AND situacao NOT IN (?)', [e.id, FIM])) throw new Falha(`Este cliente tem assinatura. ${oque}`, 409);
};
export async function editar(cod, b) {
  const e = await porCodigo(cod), empresa = contas.texto(b.empresa, 160), nome = contas.texto(b.nome, 160), telefone = b.telefone ? contas.lerCelular(b.telefone) : '', tipo = b.tipo === 'administradora' ? 'administradora' : 'condominio';
  if (nome.length < 3) throw new Falha('Informe o nome completo do responsável.');
  if (empresa.length < 2) throw new Falha('Informe o nome do condomínio ou da empresa.');
  return comTrava(`ass:${e.id}`, async () => {
    if (tipo !== e.tipo) await semAssinatura(e, 'O tipo de conta muda o preço e não pode ser trocado agora.');
    await q('UPDATE empresas SET nome=?, telefone=?, tipo=? WHERE id=?', [empresa, telefone, tipo, e.id]);
    await q("UPDATE usuarios SET nome=? WHERE empresa_id=? AND papel='responsavel'", [nome, e.id]); await anotar('Alterou o cadastro', e.id);
  });
}
/* Com assinatura, mudar torre muda a cobrança: isso é o próprio cliente que faz, em Minha assinatura. */
export async function gravarTorres(cod, b) {
  const e = await porCodigo(cod), torres = lerTorres(b.torres);
  return comTrava(`ass:${e.id}`, async () => {
    await semAssinatura(e, 'As torres mudam o valor cobrado, então quem muda é o próprio cliente, em Minha assinatura.');
    await q('UPDATE empresas SET torres=? WHERE id=?', [JSON.stringify(torres), e.id]); await anotar('Alterou as torres', e.id);
  });
}
