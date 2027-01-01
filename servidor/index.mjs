/* Servidor do Raio-X Limpeza: entrega a página, guarda os dados dos clientes e conversa com a WL Central. */
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cfg, centralPronta, vendaAberta } from './config.mjs';
import { Falha, preparar, q, um } from './banco.mjs';
import * as contas from './contas.mjs';
import * as cob from './cobranca.mjs';
import * as cort from './cortesias.mjs';
import * as painel from './painel.mjs';
import * as dados from './dados.mjs';
import * as guarda from './guarda.mjs';
import * as relatorios from './relatorios.mjs';
import * as avisos from './avisos.mjs';
import * as correio from './correio.mjs';
import * as df from './dois-fatores.mjs';
import { baixarCopia } from './copia.mjs';
import { enviarEmail, explicar } from './email.mjs';
import { calcular, FAIXAS, lerTorres, listaProdutos } from './produtos.mjs';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express(); app.set('trust proxy', 1); app.disable('x-powered-by'); app.use(compression());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': "frame-ancestors 'none'", 'Permissions-Policy': 'geolocation=(), microphone=(), payment=(), usb=()', 'X-Frame-Options': 'DENY', 'Cross-Origin-Opener-Policy': 'same-origin' });
  if (cfg.site.startsWith('https:')) res.set('Strict-Transport-Security', 'max-age=15552000'); next();
});

/* ---- página: só estes arquivos e pastas são públicos ---- */
/* Os endereços de compartilhamento da página apontam para o GitHub Pages; aqui passam a apontar para o domínio do site. */
const AVISO = readFileSync(path.join(RAIZ, 'index.html'), 'utf8'), ENTRADA = readFileSync(path.join(RAIZ, 'servidor/entrada.html'), 'utf8');
const HTML = readFileSync(path.join(RAIZ, 'servidor/pagina.html'), 'utf8').replaceAll('https://contatoeducawl-sudo.github.io/Raio-X-Limpeza', cfg.site);
const pagina = (req, res) => res.set('Cache-Control', 'no-cache').type('html').send(HTML);
/* ---- bloqueio durante a configuração: ACESSO=aberto libera o site para todos ---- */
const LIVRES = new Set(['/api/aviso-central', '/api/entrar', '/administracao', '/img/icon.png']);
app.get('/administracao', (req, res) => res.set('Cache-Control', 'no-store').type('html').send(ENTRADA));
app.use(async (req, res, next) => {
  if (cfg.aberto || LIVRES.has(req.path)) return next();
  /* Na dúvida (banco fora do ar, por exemplo), continua bloqueado. */
  try { if (/rxl_passe=/.test(req.headers.cookie ?? '')) { await preparar(); if (await contas.temPasse(req)) return next(); } } catch (e) { console.error('bloqueio', e.code ?? e.message); }
  res.set('Cache-Control', 'no-store');
  if (req.path.startsWith('/api/')) return res.status(503).json({ erro: 'O Raio-X Limpeza está em configuração. O acesso será aberto em breve.' });
  res.type('html').send(AVISO);
});
app.get(['/', '/index.html'], pagina);
app.get('/obrigado', (req, res) => res.redirect(302, '/#conta/obrigado'));
for (const p of ['img', 'fonts', 'vendor', 'app']) app.use('/' + p, express.static(path.join(RAIZ, p), { maxAge: p === 'app' ? 0 : '7d', index: false, dotfiles: 'ignore' }));

/* ---- avisos da central: público, protegido pela assinatura ---- */
let conferiuEm = 0;
const conferir = () => cort.conferirCortesias().catch(e => console.error('cortesias', e.message)).then(cob.talvezConferir).catch(e => console.error('conferência', e.message)).then(avisos.enviarAvisos).catch(e => console.error('avisos', e.message)).then(correio.enviarFila).catch(e => console.error('fila de e-mails', e.message)).then(relatorios.enviarPendentes).catch(e => console.error('relatórios', e.message)).then(guarda.apagarVencidos).catch(e => console.error('guarda', e.message));
app.all('/api/aviso-central', express.text({ type: () => true, limit: '1mb' }), async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  let a = null; try { a = await cob.central.lerAviso(typeof req.body === 'string' ? req.body : '', req.headers); } catch { /* corpo que não é JSON */ }
  if (!a) return res.status(401).end();
  if (a.evento === 'ligacao_teste') return res.send('ok');
  try { await preparar(); await cob.atualizar(a.codigo); res.send('ok'); avisos.enviarAvisos().catch(e => console.error('avisos', e.message)); }
  catch (e) { console.error('aviso da central', e.message); res.status(500).end(); }
});

/* ---- API ---- */
const api = express.Router(); app.use('/api', api);
api.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  /* Cabeçalho próprio: outro site não consegue mandar pedidos em nome da pessoa. */
  if (req.method !== 'GET' && req.headers['x-rxl'] !== '1') throw new Falha('Pedido recusado.', 403); next();
});
/* Pedidos pequenos por padrão. Só o envio de registros com fotos pode ser grande; o aviso de morador, sem conta, tem limite menor. */
const jsonPequeno = express.json({ limit: '200kb' }), jsonFotos = express.json({ limit: '25mb' }), jsonMorador = express.json({ limit: '6mb' });
api.use((req, res, next) => (req.path === '/dados' ? jsonFotos : /^\/publico\/[^/]+\/[^/]+\/ocorrencia$/.test(req.path) ? jsonMorador : jsonPequeno)(req, res, next));
api.use(async (req, res, next) => {
  try { await preparar(); } catch (e) { console.error('banco', e.code ?? e.message); throw new Falha('O sistema está em manutenção. Tente de novo em instantes.', 503); }
  if (Date.now() - conferiuEm > 36e5) { conferiuEm = Date.now(); conferir(); }
  req.quem = await contas.quem(req); next();
});
const pessoa = (req, res, next) => { if (!req.quem || req.quem.dono) throw new Falha('Entre na sua conta.', 401); next(); };
const responsavel = async (req, res, next) => { if (!req.quem) throw new Falha('Entre na sua conta.', 401); if (!req.quem.responsavel) throw new Falha('Só o responsável pela conta pode fazer isso.', 403); req.quem.passe = await contas.temPasse(req); next(); };
const dono = (req, res, next) => { if (!req.quem) throw new Falha('Entre na sua conta.', 401); if (!req.quem.dono) throw new Falha('Área só para a administração do site.', 403); next(); };
const comAcesso = async (req, res, next) => { if (!req.quem.suporte && !req.quem.empresa.acesso) throw new Falha('Serviço pausado. Fale com o responsável.', 402, { pausado: true }); next(); };
const eu = k => !k ? null : { papel: k.papel, dono: !!k.dono, responsavel: !!k.responsavel, nome: k.dono ? k.usuario.nome : k.pessoa.nome, pessoa: k.pessoa?.id ?? null, empresa: k.empresa?.nome ?? null, tipo: k.empresa?.tipo ?? null, cod: k.empresa?.cod ?? null, acesso: !!k.empresa?.acesso };

api.get('/situacao', (req, res) => res.json({ cobranca: vendaAberta ? 'central' : 'fechada', guarda: { ...relatorios.PRAZO, desde: relatorios.primeiroDia() }, faixas: FAIXAS.map(({ codigo, nome, valor, ate }) => ({ codigo, nome, valor, ate: Number.isFinite(ate) ? ate : null })), eu: eu(req.quem) }));

api.post('/calcular', async (req, res) => res.json(calcular(lerTorres(req.body?.torres), req.quem?.empresa?.tipo ?? req.body?.tipo, req.quem?.responsavel ? await cob.pctNaCobranca(req.quem.empresa.id) : 0)));

api.post('/cadastro', async (req, res) => {
  if (!vendaAberta) throw new Falha('Em breve. Os cadastros ainda não estão abertos.', 403);
  contas.limite('cad:' + req.ip, 10, 60);
  if (req.body?.documento != null) cob.lerDocumento(req.body.documento); // confere antes de criar a conta; não grava
  const c = await contas.cadastrar(req.body ?? {}); await contas.abrirSessao(res, { usuario: c.usuario }); res.json({ ok: true });
});
api.post('/entrar', async (req, res) => {
  contas.limite('ent:' + req.ip, 30, 15); contas.limite('ent:' + String(req.body?.email).toLowerCase().slice(0, 160), 10, 15);
  const u = await contas.entrar(req.body ?? {});
  /* Administração do site: com a verificação em duas etapas ligada, a senha sozinha não basta. */
  if (u.papel === 'dono') { await df.conferirEntrada(req.body?.codigo); await contas.darPasse(res, u.id); }
  else if (!cfg.aberto && !await contas.temPasse(req)) throw new Falha('O Raio-X Limpeza está em configuração. O acesso será aberto em breve.', 503);
  /* A administração do site mexe no Financeiro: a sessão dela dura 1 dia. */
  await contas.abrirSessao(res, { usuario: u.id, dias: u.papel === 'dono' ? 1 : 30 });
  /* Ao entrar, confere os pedidos da pessoa na central, sem fazer a pessoa esperar. */
  if (u.empresa_id && centralPronta) q('SELECT codigo FROM pedidos WHERE empresa_id=? AND codigo IS NOT NULL ORDER BY id DESC LIMIT 5', [u.empresa_id]).then(async l => { for (const p of l) await cob.atualizar(p.codigo); }).catch(e => console.error('conferência ao entrar', e.message));
  res.json({ ok: true, dono: u.papel === 'dono' });
});
api.post('/sair', async (req, res) => { await contas.sair(req, res); res.json({ ok: true }); });
api.post('/entrar-link', async (req, res) => {
  contas.limite('lnk:' + req.ip, 30, 15); const c = await contas.usarConvite('acesso', String(req.body?.token));
  await contas.abrirSessao(res, { empresa: c.empresa_id, pessoa: c.pessoa_id, dias: 180 }); res.json({ ok: true });
});
api.post('/nova-senha', async (req, res) => { contas.limite('sen:' + req.ip, 10, 15); await contas.trocarSenha(String(req.body?.token), req.body?.senha); res.json({ ok: true }); });

/* dados do app */
/* A administração do site abre um condomínio pelo código dele (?emp=). Vê tudo e ajusta o cadastro, mas não registra nem confere limpeza. */
api.use('/dados', async (req, res, next) => {
  if (req.quem?.dono && req.query.emp) {
    req.quem = { suporte: true, papel: 'admin', usuario: req.quem.usuario, empresa: await painel.porCodigo(String(req.query.emp)), pessoa: { id: 'adm', nome: 'Administração do site' } };
    if (req.method === 'POST') await painel.anotarAjuste(req.quem.empresa.id);
    else if (!(Number(req.query.desde) > 0)) await painel.anotar('Abriu os dados do condomínio', req.quem.empresa.id);
  } next();
});
api.get('/dados', pessoa, comAcesso, async (req, res) => res.json(await dados.ler(req.quem, Math.max(0, Number(req.query.desde) || 0))));
api.post('/dados', pessoa, comAcesso, async (req, res) => res.json(await dados.gravarDados(req.quem, req.body?.muda)));
api.post('/acessos', pessoa, comAcesso, async (req, res) => {
  if (req.quem.papel !== 'admin') throw new Falha('Só a administração pode criar acessos.', 403);
  const id = String(req.body?.pessoa ?? ''); if (id === 'adm') throw new Falha('O responsável entra com e-mail e senha.');
  if (!await um("SELECT 1 AS x FROM dados WHERE empresa_id=? AND tipo='pessoa' AND id=? AND apagado=0", [req.quem.empresa.id, id])) throw new Falha('Pessoa não encontrada.', 404);
  await q('DELETE FROM sessoes WHERE empresa_id=? AND pessoa_id=?', [req.quem.empresa.id, id]);
  res.json({ link: await contas.criarConvite('acesso', { empresa: req.quem.empresa.id, pessoa: id }, 7) });
});
app.get('/fotos/:nome', async (req, res) => {
  await preparar(); const k = await contas.quem(req), f = k?.dono ? await dados.acharFoto(await dados.empresaDaFoto(req.params.nome), req.params.nome) : k?.empresa?.acesso ? await dados.acharFoto(k.empresa.id, req.params.nome) : null;
  if (!f) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=604800').sendFile(f, { dotfiles: 'allow' }, e => { if (e && !res.headersSent) res.status(404).end(); });
});
api.get('/publico/:cod/:area', async (req, res) => res.json(await dados.publico(req.params.cod, req.params.area)));
api.post('/publico/:cod/:area/ocorrencia', async (req, res) => { contas.limite('oc:' + req.ip, 6, 15); await dados.avisoMorador(req.params.cod, req.params.area, req.body ?? {}); res.json({ ok: true }); });

/* tempo de guarda: o responsável baixa as próprias fotos mesmo com o uso pausado */
const daGuarda = [pessoa, (req, res, next) => { if (req.quem.papel !== 'admin') throw new Falha('Só a administração do condomínio pode fazer isso.', 403); next(); }, (req, res, next) => req.quem.responsavel ? next() : comAcesso(req, res, next)];
api.get('/guarda', daGuarda, async (req, res) => res.json(await guarda.aviso(req.quem.empresa.id)));
api.get('/guarda/fotos.zip', daGuarda, async (req, res) => { contas.limite('zip:' + req.quem.empresa.id, 20, 60); await guarda.baixarFotos(req.quem.empresa.id, String(req.query.de), String(req.query.ate), res); });
api.get('/relatorios/:periodo', daGuarda, async (req, res) => {
  contas.limite('rel:' + req.quem.empresa.id, 30, 60); const p = String(req.params.periodo), b = await relatorios.baixar(req.quem.empresa.id, p, req.quem.pessoa.nome);
  res.set('Content-Disposition', `attachment; filename="limpeza-${p}.pdf"`).type('pdf').send(b);
});

/* minha assinatura */
api.get('/conta', responsavel, async (req, res) => {
  if (req.query.conferir && centralPronta) {
    const p = await um('SELECT codigo FROM pedidos WHERE empresa_id=? AND codigo IS NOT NULL ORDER BY id DESC LIMIT 1', [req.quem.empresa.id]);
    if (p) await cob.atualizar(p.codigo).catch(e => console.error('conferência da volta', e.message));
  }
  res.json(await cob.minhaConta(req.quem));
});
api.post('/assinar', responsavel, async (req, res) => { contas.limite('ass:' + req.quem.empresa.id, 20, 15); res.json(await cob.assinar(req.quem, req.body ?? {})); });
api.post('/torres', responsavel, async (req, res) => res.json(await cob.mudarTorres(req.quem, req.body ?? {})));
api.post('/pedidos/:id/cancelar', responsavel, async (req, res) => { await cob.cancelar(req.quem, req.params.id); res.json({ ok: true }); });
api.post('/pedidos/:id/devolver', responsavel, async (req, res) => { await cob.devolver(req.quem, req.params.id); res.json({ ok: true }); });

/* painel da administração do site: clientes, cortesias e financeiro */
api.use('/admin', dono);
api.get('/admin/clientes', async (req, res) => res.json(await painel.clientes(req.query)));
api.get('/admin/geral', async (req, res) => res.json(await painel.geral()));
api.get('/admin/atividade', async (req, res) => res.json(await painel.atividade()));
api.post('/admin/clientes', async (req, res) => { const c = await painel.criarConta(req.body ?? {}); await painel.anotar('Cadastrou o cliente', c.id); res.json({ cod: c.cod, nome: contas.texto(req.body.nome, 160), link: c.link }); });
api.get('/admin/clientes/:cod', async (req, res) => res.json(await painel.ficha(req.params.cod)));
api.post('/admin/clientes/:cod', async (req, res) => { await painel.editar(req.params.cod, req.body ?? {}); res.json({ ok: true }); });
api.post('/admin/clientes/:cod/torres', async (req, res) => { await painel.gravarTorres(req.params.cod, req.body ?? {}); res.json({ ok: true }); });
api.get('/admin/cortesias', async (req, res) => res.json(await cort.listar()));
api.post('/admin/cortesias', async (req, res) => res.json(await cort.conceder(req.body ?? {})));
api.post('/admin/cortesias/:id/encerrar', async (req, res) => res.json(await cort.encerrar(req.params.id)));
api.get('/admin/resumo', async (req, res) => res.json(await cob.resumoMes(req.query.mes)));
api.get('/admin/vendas', async (req, res) => res.json(await cob.listarVendas(req.query)));
api.get('/admin/ligacao', async (req, res) => {
  let central = null, erro = null; try { central = await cob.ping(); } catch (e) { erro = e.message; }
  /* ip: confere na hospedagem que o limite de tentativas vê o endereço real de quem acessa. */
  res.json({ cobranca: cfg.cobranca, aberta: vendaAberta, central, erro, aviso: `${cfg.site}/api/aviso-central`, produtos: listaProdutos(), ip: req.ip });
});
const empresaDe = async codigo => (await um('SELECT empresa_id FROM pedidos WHERE codigo=?', [codigo]))?.empresa_id ?? null;
api.get('/admin/guarda', async (req, res) => res.json(await guarda.situacao()));
api.post('/admin/email-teste', async (req, res) => {
  contas.limite('mail', 5, 15); const para = contas.texto(req.body?.para, 160).toLowerCase() || req.quem.usuario.email;
  if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(para)) throw new Falha('Confira o endereço de e-mail.');
  try { await enviarEmail({ para, assunto: 'Teste do Raio-X Limpeza', texto: 'O e-mail do site está funcionando.', html: '<p>O e-mail do site está funcionando.</p>' }); }
  catch (e) { console.error('e-mail de teste', e.code, e.message); throw new Falha(explicar(e), 502); }
  await correio.registrarTeste(para, 'Teste do Raio-X Limpeza'); await painel.anotar(`Enviou um e-mail de teste para ${para}`); res.json({ para });
});
api.get('/admin/emails', async (req, res) => res.json(await correio.situacao()));
api.post('/admin/emails/ver', async (req, res) => res.json(await correio.ver(req.body ?? {})));
api.post('/admin/emails', async (req, res) => { contas.limite('emails', 60, 15); res.json(await correio.enviar(req.body ?? {})); });
api.post('/admin/emails/cancelar', async (req, res) => res.json(await correio.cancelarFila()));
/* verificação em duas etapas e cópia do banco */
api.get('/admin/2fa', async (req, res) => res.json(await df.situacao()));
api.post('/admin/2fa/ligar', async (req, res) => res.json(await df.iniciar(req.quem.usuario.email)));
api.post('/admin/2fa/confirmar', async (req, res) => { contas.limite('2fa:' + req.quem.usuario.id, 10, 15); await df.confirmar(req.body?.codigo); await painel.anotar('Ligou a verificação em duas etapas'); res.json({ ok: true }); });
api.post('/admin/2fa/desligar', async (req, res) => { contas.limite('2fa:' + req.quem.usuario.id, 10, 15); await df.desligar(req.body?.codigo); await painel.anotar('Desligou a verificação em duas etapas'); res.json({ ok: true }); });
api.get('/admin/copia.json', async (req, res) => { contas.limite('copia', 6, 60); await painel.anotar('Baixou a cópia de segurança do banco'); await baixarCopia(res); });
api.post('/admin/produtos', async (req, res) => res.json(await cob.enviarProdutos()));
api.post('/admin/vendas/:codigo/cancelar', async (req, res) => { await cob.donoCancelar(req.params.codigo); await painel.anotar(`Cancelou a venda ${req.params.codigo}`, await empresaDe(req.params.codigo)); res.json({ ok: true }); });
api.post('/admin/vendas/:codigo/estornar', async (req, res) => { await cob.donoDevolver(req.params.codigo); await painel.anotar(`Estornou a venda ${req.params.codigo}`, await empresaDe(req.params.codigo)); res.json({ ok: true }); });
api.post('/admin/nova-senha', async (req, res) => {
  const u = await um("SELECT id,empresa_id FROM usuarios WHERE email=? AND papel='responsavel'", [contas.texto(req.body?.email, 160).toLowerCase()]); if (!u) throw new Falha('Nenhum cliente com esse e-mail.', 404);
  await painel.anotar('Gerou link de nova senha', u.empresa_id); res.json({ link: await contas.criarConvite('senha', { usuario: u.id }, 2) });
});

api.use(() => { throw new Falha('Endereço não encontrado.', 404); });
app.use((req, res) => res.status(404).type('html').send('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Página não encontrada</title><p>Página não encontrada. <a href="/">Voltar ao início</a></p>'));
app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const s = e instanceof Falha ? e.status : e.type === 'entity.too.large' ? 413 : e.status >= 400 && e.status < 500 ? 400 : 500;
  if (s === 500) console.error('falha', req.method, req.path, e.message);
  res.status(s).json({ erro: e instanceof Falha ? e.message : s === 413 ? 'Arquivo grande demais.' : s === 400 ? 'Pedido inválido.' : 'Algo deu errado. Tente de novo em instantes.', ...(e.extra ?? {}) });
});

app.listen(cfg.porta, () => console.log(`Raio-X Limpeza na porta ${cfg.porta}, cobrança ${vendaAberta ? 'central' : 'fechada'}, acesso ${cfg.aberto ? 'aberto' : 'bloqueado'}`));

/* Ao ligar: cria as tabelas, a conta de administração e envia os produtos. Se falhar, o site segue no ar e tenta de novo. */
let donoOk = false, produtosOk = false;
async function aoLigar() {
  try { await preparar(); if (!donoOk) { await contas.prepararDono(); await df.prepararDoisFatores(); donoOk = true; } } catch (e) { console.error('banco', e.code ?? e.message); }
  if (centralPronta && !produtosOk) try { await cob.enviarProdutos(); produtosOk = true; console.log('produtos enviados à central'); } catch (e) { console.error('produtos', e.message); }
}
aoLigar(); setInterval(() => { if (!donoOk || (centralPronta && !produtosOk)) aoLigar(); }, 6e4).unref();
setInterval(conferir, 36e5).unref();
