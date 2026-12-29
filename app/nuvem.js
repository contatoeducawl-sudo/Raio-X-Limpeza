'use strict';
/* Parte do Raio-X Limpeza que conversa com o servidor: contas, dados na nuvem, assinatura e financeiro.
   Sem servidor (demonstração no GitHub Pages ou arquivo único), nada aqui aparece e o site segue como demonstração. */
const NV=(()=>{
 const st={demo:null,app:null,pub:null};            // os três conjuntos de dados que a página sabe mostrar
 let kind='demo',sit=null,eu=null,versao=0,cod='',carregando=null,pag='',pubK='',pubErro='',abrindo=false;
 const base=new Map(),fila=new Map();let enviando=false,avisou=false,espera=null;
 const FK=()=>'rxlimpeza.fila.'+cod+'.'+((eu&&eu.pessoa)||'');
 const brl=v=>Number(v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
 const SIT={aberta:['Aguardando pagamento','warn'],aguardando:['Aguardando pagamento','warn'],paga:['Paga','ok'],ativa:['Ativa','ok'],teste:['Teste grátis','blue'],vencida:['Vencida','red'],atrasada:['Atrasada','red'],devolvendo:['Reembolso pedido, em análise','warn'],estornada:['Reembolsada',''],contestada:['Contestada no cartão','red'],cancelada:['Cancelada','']};
 const sitChip=(s,falta)=>chip(falta&&s==='devolvendo'?'Reembolso: falta informar a conta':(SIT[s]||[s])[0],(SIT[s]||[])[1]);
 const link=(u,t,c)=>/^https?:\/\//.test(u||'')?`<a class="${c||'btn sm'}" href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`:'';

 async function api(rota,dados,metodo){
  let r,j;try{r=await fetch('/api/'+rota,{method:metodo||(dados===undefined?'GET':'POST'),headers:{'Content-Type':'application/json','X-RXL':'1'},body:dados===undefined?undefined:JSON.stringify(dados),credentials:'same-origin'});j=await r.json()}
  catch(e){throw Object.assign(new Error('Sem conexão com o servidor. Tente de novo em instantes.'),{status:0})}
  if(!r.ok)throw Object.assign(new Error(j.erro||'Algo deu errado. Tente de novo.'),{status:r.status,pausado:!!j.pausado,confirmar:!!j.confirmar});return j}
 let sitEm=''; // dia da última resposta: numa página que fica aberta, o prazo anda junto com o calendário
 async function situar(){sit=await api('situacao');sitEm=today();eu=sit.eu;document.body.classList.toggle('dono',!!(eu&&eu.dono));planos();return sit}

 /* Condomínio que a administração do site abriu. Vale para esta aba do navegador. */
 let ver='',verNome='';try{ver=sessionStorage.getItem('rxl.ver')||'';verNome=sessionStorage.getItem('rxl.verNome')||''}catch(e){}
 function escolher(c,nome){ver=c;verNome=nome||'';st.app=null;versao=0;base.clear();fila.clear();try{sessionStorage.setItem('rxl.ver',ver);sessionStorage.setItem('rxl.verNome',verNome)}catch(e){}}
 const RD=p=>{const s=new URLSearchParams(p||{});if(eu&&eu.dono)s.set('emp',ver);const t=s.toString();return 'dados'+(t?'?'+t:'')};
 /* ---- dados na nuvem ---- */
 const vazio=()=>({v:2,off:[],demo:false,touched:true,inicio:today(),cond:{nome:'',end:'',sind:''},cfg:{reqQR:false},pessoas:[],areas:[],ex:[],oc:[],sess:null});
 const LISTA={pessoa:'pessoas',area:'areas',off:'off',ex:'ex',oc:'oc'};
 function linhas(s){const m=new Map([['geral:geral',{cond:s.cond,cfg:s.cfg,inicio:s.inicio}]]);for(const t in LISTA)for(const o of s[LISTA[t]])m.set(t+':'+o.id,o);return m}
 function por(s,t,id,j){const k=t+':'+id;
  if(t==='geral'){if(j){s.cond=j.cond;s.cfg=j.cfg;s.inicio=j.inicio;base.set(k,JSON.stringify({cond:s.cond,cfg:s.cfg,inicio:s.inicio}))}return}
  const l=s[LISTA[t]];if(!l)return;const i=l.findIndex(o=>o.id===id);
  if(!j){if(i>=0)l.splice(i,1);base.delete(k);return}
  if(i>=0)l[i]=j;else l.push(j);base.set(k,JSON.stringify(j))}
 function aplicar(itens){let n=0;for(const x of itens){if(fila.has(x.t+':'+x.id))continue;const j=x.x?null:clean(x.j);if(!x.x&&base.get(x.t+':'+x.id)===JSON.stringify(j))continue;por(st.app,x.t,x.id,j);n++}return n}
 let cheio=false;const CHEIO='Este aparelho está sem espaço para guardar mais fotos. Deixe esta página aberta até a internet voltar.';
 function guardarFila(){try{cheio=false;if(fila.size)localStorage.setItem(FK(),JSON.stringify([...fila.values()]));else localStorage.removeItem(FK())}catch(e){cheio=fila.size>0;if(cheio)toast(CHEIO)}}
 async function abrir(){const r=await api(RD({desde:0}));cod=r.cod;base.clear();fila.clear();st.app=vazio();st.app.sess=eu.dono?'adm':eu.pessoa;aplicar(r.itens);versao=r.versao;
  try{for(const x of JSON.parse(localStorage.getItem(FK())||'[]')){const j=x.x?null:clean(x.j);por(st.app,x.t,x.id,j);fila.set(x.t+':'+x.id,x.x?x:{t:x.t,id:x.id,j})}}catch(e){}
  abrindo=false;if(fila.size)enviar()}
 function salvar(){
  if(kind==='pub'){const o=st.pub.oc.pop();if(o){const [c,a]=pubK.split('_');api(`publico/${c}/${encodeURIComponent(o.area||a)}/ocorrencia`,{tipo:o.tipo,desc:o.desc,fotos:o.fotos,por:(/^Morador \((.*)\)$/.exec(o.por)||[])[1]||''}).catch(e=>toast(e.message))}return}
  const at=linhas(st.app);
  for(const [k,o] of at){const s=JSON.stringify(o);if(base.get(k)!==s){const i=k.indexOf(':');fila.set(k,{t:k.slice(0,i),id:k.slice(i+1),j:JSON.parse(s)});base.set(k,s)}}
  for(const k of [...base.keys()])if(!at.has(k)){const i=k.indexOf(':');fila.set(k,{t:k.slice(0,i),id:k.slice(i+1),x:1});base.delete(k)}
  guardarFila();enviar()}
 async function enviar(){if(enviando||!fila.size||!eu)return;enviando=true;clearTimeout(espera);
  const lote=[];let tam=0;for(const x of fila.values()){const n=JSON.stringify(x).length;if(lote.length&&(tam+n>6e6||lote.length>=50))break;lote.push(x);tam+=n}
  try{const r=await api(RD(),{muda:lote});for(const x of lote){const k=x.t+':'+x.id;if(fila.get(k)===x)fila.delete(k)}aplicar(r.itens);guardarFila();avisou=false;enviando=false;if(fila.size)enviar()}
  catch(e){enviando=false;
   if(e.status===401||e.status===402){await recomecar();return}
   if(e.status===0||e.status>=500){if(!avisou){toast(cheio?CHEIO:'Sem conexão. O registro está guardado neste aparelho e será enviado sozinho.');avisou=true}espera=setTimeout(enviar,15000);return}
   for(const x of lote)fila.delete(x.t+':'+x.id);guardarFila();toast(e.message);await abrir().catch(()=>{});render()}}
 async function puxar(){if(!st.app||!eu||(eu.dono&&!ver)||enviando||document.hidden)return;
  try{const r=await api(RD({desde:versao}));const n=aplicar(r.itens);versao=r.versao;if(n&&kind==='app'){snap=null;if($('ov').hidden&&!ui.ex&&!ui.cf){const y=scrollY;render();scrollTo(0,y)}}}
  catch(e){if(e.status===401||e.status===402)recomecar()}}
 async function recomecar(){try{await situar()}catch(e){return}st.app=null;pag='';render()}

 /* ---- qual tela e quais dados mostrar ---- */
 const APP=['adm','eq','zl','exec','conf','qr'],MINHAS={entrar:entrarR,criar:criarR,conta:contaR,senha:senhaR,geral:gerR,clientes:cliR,cliente:ficR,cortesias:corR,financeiro:finR,sistema:sisR};
 function usar(k){kind=k;S=st[k];idx()}
 function mostrar(html,titulo){$('site').hidden=true;$('snav').hidden=true;$('app').hidden=false;$('app').innerHTML=html;$('who').innerHTML=whoHTML();document.querySelectorAll('.modes a').forEach(a=>a.classList.remove('on'));document.title='Raio-X Limpeza · '+titulo}
 const aviso=(t,p,extra)=>mostrar(`<div class="qp"><div class="card"><h2>${t}</h2><p>${p}</p>${extra||''}</div></div>`,t);
 function telaPausa(){if(eu&&eu.responsavel){if(location.hash!=='#conta')location.replace('#conta');else{pag='';tela(route())}return}aviso('Serviço pausado','O uso do Raio-X Limpeza está pausado neste condomínio. Fale com o responsável.')}
 /* Devolve true quando a tela já foi desenhada aqui. */
 function tela(r){
  if(MINHAS[r.m]&&sit){if(pag!==location.hash){pag=location.hash;MINHAS[r.m](r)}return true}
  if(MINHAS[r.m]){if(carregando)aviso('Carregando','Um instante.');else aviso('Em breve','As contas ainda não estão abertas neste endereço.','<a class="btn" href="#site">Ver o site</a>');return true}
  pag='';
  if(!APP.includes(r.m)){usar('demo');return false}
  if(carregando&&(r.cod||r.m!=='qr')){aviso('Carregando','Um instante.');return true}
  if(r.m==='qr'&&r.cod&&!(eu&&(eu.dono?ver:eu.cod)===r.cod)){
   const k=r.cod+'_'+r.v;
   if(pubK!==k){pubK=k;st.pub=null;pubErro='';aviso('Carregando','Um instante.');
    api(`publico/${r.cod}/${encodeURIComponent(r.v)}`).then(x=>{if(pubK!==k)return;if(x.pausado)pubErro='pausa';else{const s=clean(x.estado);if(!validState(s))throw new Error('Não foi possível abrir esta área.');st.pub=s}render()}).catch(e=>{if(pubK===k){pubErro=e.message;render();pubK=''}});return true}
   if(st.pub){usar('pub');return false}
   if(pubErro==='pausa')aviso('Serviço pausado','O serviço está pausado neste local. Fale com o responsável.');else aviso(pubErro?'Não deu para abrir':'Carregando',esc(pubErro||'Um instante.'),pubErro?'<a class="btn" href="#site">Ir para o início</a>':'');return true}
  if(!eu||(eu.dono&&r.m!=='adm'&&r.m!=='qr')){usar('demo');return false}
  if(eu.dono&&!ver){if(r.m==='qr'){usar('demo');return false}escolha(r.v);return true}
  if(!eu.dono&&!eu.acesso){telaPausa();return true}
  if(!st.app){aviso('Carregando','Buscando os dados do condomínio.');if(!abrindo){abrindo=true;abrir().then(render,e=>{abrindo=false;if(e.status===404&&eu.dono){escolher('');render()}else if(e.status===401||e.status===402)recomecar();else aviso('Não deu para abrir',esc(e.message),'<button class="btn" data-act="nv-tentar">Tentar de novo</button>')})}return true}
  usar('app');return false}
 const casa=()=>eu.dono?'#geral':!eu.acesso&&eu.responsavel?'#conta':{admin:'#adm/painel',zelador:'#zl/conf',equipe:'#eq/hoje'}[eu.papel];

 /* ---- formulários ---- */
 const campo=(n,l,o={})=>`<label class="f w">${l}<input name="${n}" type="${o.t||'text'}" value="${esc(o.v||'')}"${o.req===false?'':' required'}${o.a?` autocomplete="${o.a}"`:''}${o.m?` inputmode="${o.m}"`:''}${o.p?` placeholder="${esc(o.p)}"`:''}${o.min?` minlength="${o.min}"`:''}></label>`;
 const caixa=(t,sub,f)=>`<div class="main" style="max-width:720px;margin:0 auto"><div class="card"><h1 style="font-size:32px">${t}</h1>${sub?`<p class="mut">${sub}</p>`:''}${f}</div></div>`;
 const pe=(b,extra)=>`<p class="nverr" role="alert" hidden></p><div class="acts">${extra||''}<button class="btn pri">${b}</button></div>`;
 const enviarF={};
 document.addEventListener('submit',async e=>{const f=e.target.closest('form[data-nv]');if(!f)return;e.preventDefault();const b=f.querySelector('.acts .btn.pri'),er=f.querySelector('.nverr');if(b.disabled)return;
  const t=b.textContent;b.disabled=true;b.textContent='Um instante...';er.hidden=true;
  try{await enviarF[f.dataset.nv](Object.fromEntries(new FormData(f)),f)}catch(x){er.textContent=x.message;er.hidden=false}finally{b.disabled=false;b.textContent=t}});
 async function entrou(para){st.app=null;abrindo=false;pag='';await situar();const h=para||casa();if(location.hash===h)render();else location.hash=h}

 function entrarR(r){
  if(r.v){if(entrarR.usado===r.v)return;entrarR.usado=r.v;aviso('Entrando','Um instante.');api('entrar-link',{token:r.v}).then(()=>entrou()).catch(e=>aviso('Link inválido',esc(e.message),'<a class="btn" href="#entrar">Entrar com e-mail</a>'));return}
  if(eu){location.replace(casa());return}
  mostrar(caixa('Entrar','Para o responsável pela conta. Zelador e equipe entram pelo link que o responsável envia no WhatsApp.',`<form data-nv="entrar">${campo('email','E-mail',{t:'email',a:'username'})}${campo('senha','Senha',{t:'password',a:'current-password'})}${pe('Entrar')}</form><p class="mut" style="margin-top:14px;font-size:15px">Esqueceu a senha? Escreva para <a href="mailto:suporte@raio-xlimpeza.com.br">suporte@raio-xlimpeza.com.br</a> e enviamos um link para criar outra.${sit.cobranca==='central'?' Ainda não tem conta? <a href="#criar">Comece o teste grátis</a>.':''}</p>`),'Entrar')}
 enviarF.entrar=async d=>{await api('entrar',d);await entrou()};
 function senhaR(r){mostrar(caixa('Criar nova senha','Use pelo menos 8 caracteres.',`<form data-nv="senha"><input type="hidden" name="token" value="${esc(r.v)}">${campo('senha','Nova senha',{t:'password',a:'new-password',min:8})}${pe('Salvar senha')}</form>`),'Nova senha')}
 enviarF.senha=async d=>{await api('nova-senha',d);toast('Senha trocada. Entre com a nova senha.');location.hash='#entrar'};

 /* torres: a pessoa informa nome e unidades; o servidor decide faixa, desconto e valor */
 const linhaT=(t,i)=>`<div class="row nvt"><label class="f" style="flex:2">Nome da torre<input name="tn" value="${esc(t.nome||'')}" placeholder="Torre ${i+1}" maxlength="60"></label><label class="f" style="flex:1">Unidades<input name="tu" type="number" min="1" max="5000" inputmode="numeric" required value="${esc(t.unidades||'')}"></label><button type="button" class="lk red" data-act="nv-tdel">Tirar</button></div>`;
 const torresH=l=>`<fieldset class="w nvts"><legend>Torres</legend><div class="nvtl">${l.map(linhaT).join('')}</div><button type="button" class="btn sm" data-act="nv-tadd">Mais uma torre</button></fieldset><div class="infb nvtot" aria-live="polite">Informe as unidades de cada torre para ver o valor.</div>`;
 const lerT=f=>[...f.querySelectorAll('.nvt')].map(x=>({nome:x.querySelector('[name=tn]').value.trim(),unidades:+x.querySelector('[name=tu]').value}));
 let calcT=null;
 function recalc(f){clearTimeout(calcT);calcT=setTimeout(async()=>{const b=f.querySelector('.nvtot');if(!b)return;const torres=lerT(f);if(!torres.length||torres.some(t=>!(t.unidades>0))){b.textContent='Informe as unidades de cada torre para ver o valor.';return}
  try{const k=await api('calcular',{torres,tipo:(f.querySelector('[name=tipo]')||{}).value});b.innerHTML=`<b>${brl(k.valor)} por mês</b> · ${torres.length} torre${torres.length>1?'s':''}${k.pct?` · desconto de administradora de ${k.pct}%`:''}${k.cortesia?` · desconto especial de ${k.cortesia}%`:''}${k.desconto?` (menos ${brl(k.desconto)})`:''}`}catch(e){b.textContent=e.message}},300)}
 document.addEventListener('input',e=>{const f=e.target.closest('form[data-nv]');if(f&&f.querySelector('.nvtot')&&['tn','tu','tipo'].includes(e.target.name))recalc(f)});
 const FORMA=`<label class="f w">Como prefere pagar<select name="forma"><option value="UNDEFINED">Escolher na hora: Pix, boleto ou cartão</option><option value="PIX">Pix</option><option value="BOLETO">Boleto</option><option value="CREDIT_CARD">Cartão de crédito</option></select></label>`;
 const CEL=v=>campo('telefone','Celular com DDD',{t:'tel',a:'tel-national',m:'tel',p:'(14) 99999-0000',v});
 const DOC=()=>campo('documento','CPF ou CNPJ',{m:'numeric',p:'Só números'})+`<p class="mut" style="font-size:14px;margin:-4px 0 12px">Exigido para emitir a cobrança e a nota. Não fica gravado neste site.</p>`;

 function criarR(){
  if(eu){location.replace(casa());return}
  if(sit.cobranca!=='central'){aviso('Em breve','As assinaturas do Raio-X Limpeza ainda não estão abertas. Enquanto isso, veja a demonstração.','<a class="btn pri" href="#adm/painel" data-act="demo" data-id="adm">Ver a demonstração</a>');return}
  mostrar(caixa('Comece com 7 dias grátis','Sem cartão agora. A primeira cobrança vence no fim do teste e você pode cancelar antes.',`<form data-nv="criar">${campo('nome','Seu nome completo',{a:'name'})}${campo('empresa','Nome do condomínio ou da administradora',{a:'organization'})}<label class="f w">Você é<select name="tipo"><option value="condominio">Síndico ou condomínio</option><option value="administradora">Administradora</option></select></label>${campo('email','E-mail',{t:'email',a:'email'})}${CEL()}${campo('senha','Crie uma senha',{t:'password',a:'new-password',min:8})}${DOC()}${torresH([{}])}${FORMA}<p class="mut" style="font-size:14px">Ao continuar, você concorda com o <a href="#aviso-legal" target="_blank">aviso legal</a> e com a <a href="#privacidade" target="_blank">política de privacidade</a>.</p>${pe('Começar o teste grátis')}</form>`),'Criar conta')}
 enviarF.criar=async(d,f)=>{const torres=lerT(f);await api('cadastro',{nome:d.nome,empresa:d.empresa,tipo:d.tipo,email:d.email,telefone:d.telefone,senha:d.senha,documento:d.documento});
  try{await depois(await api('assinar',{documento:d.documento,telefone:d.telefone,torres,forma:d.forma}))}catch(e){await entrou('#conta');toast('Sua conta foi criada. '+e.message)}};
 async function depois(r){if(r.acesso){await entrou(eu?'#conta':'#adm/painel');toast(r.teste_ate?`Teste grátis até ${br(r.teste_ate)}`:'Assinatura ativa')}else if(/^https?:/.test(r.link||'')){location.href=r.link}else{await entrou('#conta')}}
 enviarF.assinar=async(d,f)=>depois(await api('assinar',{documento:d.documento,telefone:d.telefone,torres:lerT(f),forma:d.forma}));
 enviarF.torres=async(d,f)=>{const r=await api('torres',{torres:lerT(f)});close();toast('Torres atualizadas. Novo valor: '+brl(r.valor)+' por mês');pag='';render()};

 /* ---- tempo de guarda e relatórios por e-mail ---- */
 const GUARDA='Os registros e as fotos ficam no site por 1 mês, contado do dia em que foram feitos.';
 const nomeMes=m=>new Date(m+'-15T12:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'});
 let gua=null,guaEm=0;
 const veGuarda=()=>eu&&!eu.dono&&eu.papel==='admin';
 /* Busca uma vez por hora e preenche os quadros quando chega. */
 function buscaGuarda(){if(Date.now()-guaEm<36e5)return;guaEm=Date.now();api('guarda').then(r=>{gua=r;for(const [id,f] of [['nvgua',guaH],['nvrel',relH]])if($(id))$(id).innerHTML=f()}).catch(()=>{guaEm=0;if($('nvrel'))$('nvrel').innerHTML='<p class="mut">Não deu para carregar. Abra a página de novo em instantes.</p>'})}
 function guardaAviso(){if(!veGuarda())return '';buscaGuarda();return `<div id="nvgua">${guaH()}</div>`}
 const botoesG=m=>`<button class="btn sm" data-act="nv-rel" data-id="${m.mes}">Baixar relatório</button> <button class="btn sm" data-act="nv-fotos" data-id="${m.de}|${m.ate}">Baixar fotos</button>`;
 /* No painel só aparece se algum relatório do mês, o geral ou o de uma semana, não chegou: enquanto isso, o que falta enviar não é apagado. */
 function guaH(){return ((gua&&gua.meses)||[]).filter(m=>m.falhou).map(m=>`<div class="warnb"><b>Um relatório de ${nomeMes(m.mes)} ainda não foi entregue por e-mail.</b> O que falta enviar continua guardado até o envio. Confira se o e-mail do cadastro está certo: ${esc(gua.email)}.<div style="margin-top:10px">${botoesG(m)}</div></div>`).join('')}
 function relatorios(){if(!veGuarda())return '';buscaGuarda();return `<div class="card"><h2>Relatórios por e-mail</h2><div id="nvrel">${gua?relH():'<p class="mut">Carregando.</p>'}</div></div>`}
 function relH(){const linha=(t,sub,b)=>`<li><b>${t}</b><small>${sub}</small><div style="margin-top:8px">${b}</div></li>`;
  return `<p class="mut">${gua.ligado?`Toda semana e todo mês, <b>${esc(gua.email)}</b> recebe um PDF com tudo o que foi registrado. O da semana leva as fotos.`:'O envio por e-mail ainda não começou. Enquanto isso, baixe os relatórios aqui; nada é apagado.'} ${GUARDA}</p>${gua.ligado&&gua.meses.some(m=>m.de<=gua.saindo.ate)?`<div class="infb"><b>Nos próximos ${gua.prazo.aviso} dias saem as limpezas de ${br(gua.saindo.de)} a ${br(gua.saindo.ate)}.</b> Para ficar com as fotos, baixe antes.<div style="margin-top:10px"><button class="btn sm" data-act="nv-fotos" data-id="${gua.saindo.de}|${gua.saindo.ate}">Baixar essas fotos</button></div></div>`:''}${gua.meses.length?`<h3>Por mês</h3><ul class="al">${gua.meses.map(m=>linha(nomeMes(m.mes),`${m.mes===today().slice(0,7)?'mês em andamento':m.enviado?'enviado em '+new Date(m.enviado).toLocaleDateString('pt-BR'):'ainda não enviado'} · ${m.parcial?`no site, só de ${br(m.de)} em diante`:`começa a sair em ${br(m.comeca)}`}`,botoesG(m))).join('')}</ul>`:'<p class="empty">Os relatórios aparecem aqui depois do primeiro registro.</p>'}${gua.semanas.length?`<h3 style="margin-top:16px">Por semana</h3><div class="row" style="flex-wrap:wrap">${gua.semanas.map(w=>`<button class="btn sm ghost" data-act="nv-rel" data-id="${w.de}">${br(w.de).slice(0,5)} a ${br(w.ate).slice(0,5)}</button>`).join('')}</div>`:''}`}
 async function baixarRel(p){let r;try{r=await fetch('/api/relatorios/'+p,{credentials:'same-origin'})}catch(e){throw new Error('Sem conexão com o servidor. Tente de novo em instantes.')}
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).erro||'Não deu para baixar agora. Tente de novo em instantes.');dlBlob(`Limpeza ${p}.pdf`,await r.blob())}
 const guardaForm=()=>!veGuarda()?'':`<form data-nv="fotos" style="margin-top:16px"><h3 style="margin:0 0 6px">Baixar as fotos</h3><div class="row"><label class="f" style="flex:1">De<input name="de" type="date" required value="${addD(today(),-29)}"></label><label class="f" style="flex:1">Até<input name="ate" type="date" required value="${today()}"></label></div>${pe('Baixar fotos (ZIP)')}</form>`;
 /* Confere antes, para mostrar o erro na tela em vez de abrir uma página em branco. */
 async function baixarFotos(de,ate){if(!de||!ate||de>ate)throw new Error('Escolha as duas datas do período.');
  let r;try{r=await fetch(`/api/guarda/fotos.zip?de=${de}&ate=${ate}`,{method:'HEAD',headers:{'X-RXL':'1'},credentials:'same-origin'})}catch(e){throw new Error('Sem conexão com o servidor. Tente de novo em instantes.')}
  if(!r.ok)throw new Error(r.status===404?'Nenhuma foto nesse período.':r.status===413?'São fotos demais para um arquivo só. Escolha um período menor.':r.status===429?'Muitos pedidos seguidos. Espere alguns minutos e tente de novo.':'Não deu para baixar agora. Tente de novo em instantes.');
  const a=document.createElement('a');a.href=`/api/guarda/fotos.zip?de=${de}&ate=${ate}`;a.download='';document.body.append(a);a.click();a.remove();toast('Baixando as fotos')}
 enviarF.fotos=d=>baixarFotos(d.de,d.ate);
 enviarF.mail=async d=>{const r=await api('admin/email-teste',{para:d.para});toast('Enviado para '+r.para)};

 /* ---- minha assinatura ---- */
 let conta=null;
 async function contaR(r){
  if(!eu){location.replace('#entrar');return}
  if(!eu.responsavel){location.replace(casa());return}
  const volta=r.v==='obrigado',h=location.hash;aviso('Minha assinatura','Carregando.');
  try{conta=await api('conta'+(volta?'?conferir=1':''));if(conta.acesso!==eu.acesso){await situar();st.app=null}}catch(e){aviso('Minha assinatura',esc(e.message),'<button class="btn" data-act="nv-tentar">Tentar de novo</button>');return}
  if(location.hash!==h)return;desenharConta(volta);
  if(volta&&!conta.pedidos[0]?.pago_em){let n=0;const t=setInterval(async()=>{if(location.hash!==h||++n>12){clearInterval(t);return}try{const c=await api('conta?conferir=1');if(c.pedidos[0]?.pago_em){clearInterval(t);conta=c;await situar();st.app=null;desenharConta(true)}}catch(e){}},5000)}}
 const nomeItem=i=>{const f=sit.faixas.find(x=>x.codigo===i.produto);return `${i.quantidade} × ${esc(f?f.nome:i.produto)}`};
 function desenharConta(volta){const c=conta,a=c.pedidos.find(p=>p.id===c.atual),u=c.pedidos[0];
  const topo=volta?(u&&u.pago_em?'<div class="okb2"><b>Pagamento confirmado.</b> Obrigado! O acesso já está liberado.</div>':'<div class="infb"><b>Esperando a confirmação do pagamento.</b> Pix e cartão costumam levar poucos minutos; boleto, até 2 dias úteis. Esta página se atualiza sozinha.</div>'):'';
  const x=c.cortesia,isento=x&&x.ativa&&x.pct===100,cort=!x?'':isento?`<div class="okb2"><b>A sua conta tem isenção por cortesia${x.ate?` até ${br(x.ate)}`:''}.</b> Use à vontade: nada é cobrado.${x.ate?' Depois dessa data, para continuar, é só assinar aqui.':''}</div>`:x.ativa?`<div class="okb2"><b>Você tem ${x.pct}% de desconto${x.ate?` até ${br(x.ate)}`:''}.</b>${x.ate?' Depois dessa data, a mensalidade volta ao valor normal.':''}</div>`:!u&&!c.acesso?`<div class="infb"><b>A sua cortesia terminou.</b> O seu cadastro e as suas áreas estão guardados e voltam quando você assinar. ${GUARDA}</div>`:'';
  const semAcesso=!c.acesso&&u?`<div class="redb2"><b>O uso está pausado.</b> O seu cadastro e as suas áreas estão guardados e voltam assim que o pagamento for confirmado. ${GUARDA}</div>`:'';
  const dev=c.pedidos.filter(p=>p.estorno_link).map(p=>`<div class="warnb"><b>Falta um passo para o seu reembolso.</b> Como o pagamento foi por boleto, informe a conta bancária que vai receber o dinheiro.<div style="margin-top:10px">${link(p.estorno_link,'Informar a conta para o reembolso','btn pri')}</div></div>`).join('')+(c.pedidos.some(p=>p.situacao==='devolvendo'&&!p.estorno_link)?'<div class="infb"><b>Reembolso pedido, em análise.</b> Assim que a devolução for autorizada, o valor volta pela mesma forma de pagamento.</div>':'');
  const atual=a?`<div class="card"><div class="phd" style="margin:0 0 8px"><h2 style="margin:0">${esc(c.empresa)}</h2>${sitChip(a.situacao)}</div><ul class="pxr">${c.torres.map(t=>`<li><span>${esc(t.nome)} · ${t.unidades} unidades</span></li>`).join('')}<li class="t"><span>Total por mês</span><em>${brl(a.valor)}</em></li></ul>
   ${a.teste_ate&&a.situacao==='teste'?`<p>Teste grátis até <b>${br(a.teste_ate)}</b>. Se não quiser continuar, cancele até essa data e nada é cobrado.</p>`:''}${a.vencimento&&a.link?`<p>Próximo vencimento: <b>${br(a.vencimento)}</b></p>`:a.acesso_ate?`<p>Período pago até <b>${br(a.acesso_ate)}</b></p>`:''}
   <div class="row">${a.link?link(a.link,'Pagar agora','btn pri'):''}${c.aberta?'<button class="btn" data-act="nv-torres">Mudar torres</button>':''}${a.devolvivel?`<button class="btn ghost" data-act="nv-dev" data-id="${a.id}">Pedir reembolso</button>`:''}<button class="lk red" data-act="nv-canc" data-id="${a.id}">Cancelar assinatura</button></div></div>`
   :isento&&!x.assinar?''
   :!c.aberta?isento?'':'<div class="card"><h2>Assinatura</h2><p>Em breve. As assinaturas ainda não estão abertas.</p></div>'
   :`<div class="card"><h2>${u?'Assinar de novo':'Ative a sua assinatura'}</h2><p class="mut">${c.teste_usado?'O teste grátis já foi usado, então o acesso é liberado assim que o pagamento for confirmado.':'7 dias grátis, sem cartão. A primeira cobrança vence no fim do teste.'}</p><form data-nv="assinar">${DOC()}${CEL(c.telefone)}${torresH(c.torres.length?c.torres:[{}])}${FORMA}${pe(c.teste_usado?'Ir para o pagamento':'Começar o teste grátis')}</form></div>`;
  const hist=c.pedidos.length?`<div class="card"><h2>Compras</h2><table class="stack"><thead><tr><th>Data</th><th>Assinatura</th><th>Valor</th><th>Situação</th><th></th></tr></thead><tbody>${c.pedidos.map(p=>`<tr><td>${new Date(p.criado).toLocaleDateString('pt-BR')}</td><td>${p.itens.map(nomeItem).join('<br>')}<br><small>CPF ou CNPJ final ${esc(p.doc_final)}</small></td><td>${brl(p.valor)}</td><td>${sitChip(p.situacao,p.estorno_link)}${p.acesso&&p.acesso_ate&&p.situacao==='cancelada'?`<br><small>acesso até ${br(p.acesso_ate)}</small>`:''}${p.pago_em?`<br><small>pago em ${br(p.pago_em)}</small>`:''}</td><td>${p.link?link(p.link,'Pagar'):''} ${link(p.nota_fiscal,'Nota fiscal','btn sm ghost')} ${p.devolvivel&&p.id!==c.atual?`<button class="btn sm ghost" data-act="nv-dev" data-id="${p.id}">Pedir reembolso</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'';
  mostrar(`<div class="main" style="max-width:900px;margin:0 auto"><div class="phd"><h1>Minha assinatura</h1>${c.acesso?'<a class="btn" href="#adm/painel">Abrir o painel</a>':''}</div>${topo}${cort}${semAcesso}${guardaAviso()}${dev}${atual}${hist}${c.acesso?'':relatorios()}</div>`,'Minha assinatura');
  const f=document.querySelector('form[data-nv=assinar]');if(f)recalc(f)}
 function perguntar(titulo,texto,botao,fn,soFn){modal(titulo,`<p>${texto}</p><form data-nv="confirma"><p class="nverr" role="alert" hidden></p><div class="acts"><button type="button" class="btn ghost" data-act="close">Voltar</button><button class="btn pri">${botao}</button></div></form>`);enviarF.confirma=async()=>{if(soFn){close();try{await fn()}catch(e){toast(e.message)}return}await fn();close();await situar();st.app=null;pag='';render()}}

 /* ---- painel da administração do site ---- */
 const PG={geral:['Visão geral','<path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z"/>'],clientes:['Clientes e prédios','<path d="M4 21V5l8-3v19M12 8h8v13M2 21h20M7 8h2M7 12h2M7 16h2M15 12h2M15 16h2"/>'],cortesias:['Cortesias e descontos','<path d="M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C9 9 7 7.5 7 6s3-2.5 5 3c2-5.5 5-4.5 5-3s-2 3-5 3"/>'],financeiro:['Financeiro','<path d="M3 6h18v12H3zM3 10h18M7 15h4"/>'],sistema:['Sistema e atividade','<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>']};
 /* Menu lateral da administração. Para os outros perfis devolve null, e a página usa o menu do condomínio. */
 function lateral(on,nOc){if(!eu||!eu.dono)return null;
  const li=(h,t,ic,a,x)=>`<a href="#${h}"${a?' class="on" aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg>${t}${x||''}</a>`;
  return `<nav class="side" aria-label="Painel administrativo"><div class="cond"><b>Administração do site</b>Todos os clientes</div><div class="gl">CLIENTES</div>${Object.entries(PG).map(([k,[t,ic]])=>li(k,t,ic,k===on)).join('')}<div class="cond nvcd"><b>${ver?esc(verNome||'Condomínio aberto'):'Nenhum condomínio aberto'}</b>${ver?'<button type="button" class="lk" data-act="nv-fechar">Fechar</button>':'Escolha um para ver a operação dele'}</div>${AN.map(([k,l])=>l?li('adm/'+k,k==='painel'?'Limpeza de hoje':l,SI[k],'adm/'+k===on,k==='ocorr'&&nOc?chip(nOc,'red'):''):`<div class="gl">${k}</div>`).join('')}</nav>`}
 const faixa=()=>eu&&eu.dono&&kind==='app'?`<div class="infb nvfx"><span>Você abriu <b>${esc(S.cond.nome)}</b> como administração do site. O que mudar aqui aparece para o cliente. Registrar e conferir limpeza continua só com a equipe dele.</span><button type="button" class="btn sm" data-act="nv-fechar">Voltar à ficha</button></div>`:'';
 function painel(p,html,titulo){if(!eu){location.replace('#entrar');return false}if(!eu.dono){location.replace(casa());return false}
  mostrar(`<div class="adm">${lateral(p)}<div class="main">${html}</div></div>`,titulo||PG[p][0]);return true}
 const ateT=a=>a?'até '+br(a):'sem prazo final',pctT=n=>n===100?'Isenção (100%)':n+'% de desconto',nu=(n,s,p)=>`${Number(n).toLocaleString('pt-BR')} ${n===1?s:p}`;
 const TIPO=v=>`<label class="f w">Tipo de cliente<select name="tipo"><option value="condominio">Condomínio que contrata direto</option><option value="administradora"${v==='administradora'?' selected':''}>Administradora</option></select></label>`;
 const quando=t=>new Date(t).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}),dia=t=>new Date(t).toLocaleDateString('pt-BR');
 const kpi=l=>l.map(([k,n,t,h])=>`<${h?`a href="#${h}"`:'div'} class="kpi ${k}"><b>${esc(n)}</b>${t}</${h?'a':'div'}>`).join('');
 const contrato=c=>c.pedido?`${sitChip(c.pedido.situacao)}<br><small>${brl(c.pedido.valor)} por mês</small>`:'<small>Sem assinatura</small>';
 const cortT=c=>c.cortesia?`${chip(pctT(c.cortesia.pct),'blue')}<br><small>${ateT(c.cortesia.ate)}</small>`:'';
 const avisosH=(l,nome)=>l.length?`<ul class="al">${l.map(a=>`<li class="${a.cor}">${nome?`<a href="#cliente/${a.cod}">${esc(a.empresa)}</a><small>${esc(a.texto)}</small>`:esc(a.texto)}</li>`).join('')}</ul>`:'<p class="empty">Tudo em dia.</p>';
 const ativH=(l,nome)=>l.length?`<ul class="al">${l.map(a=>`<li>${esc(a.acao)}${nome&&a.empresa?` · <a href="#cliente/${a.cod}">${esc(a.empresa)}</a>`:''}<small>${quando(a.quando)}</small></li>`).join('')}</ul>`:'<p class="empty">Nada registrado ainda.</p>';
 const vazioCli='Nenhum cliente cadastrado ainda. Use "Cadastrar cliente", ou dê uma cortesia para alguém testar: a conta é criada na hora.';
 const abrirB=(c,k)=>`<button class="btn sm${k||''}" data-act="nv-abrir" data-id="${c.cod}" data-nome="${esc(c.empresa)}">Abrir operação</button>`;
 function linkSenha(titulo,texto,nome,url){const t=`Olá, ${first(nome)}! Crie a sua senha do Raio-X Limpeza por este link: ${url}`;
  modal(titulo,`<p>${esc(texto)}</p><p style="overflow-wrap:anywhere"><b>${esc(url)}</b></p><div class="acts"><button class="btn" data-act="copy" data-id="${esc(url)}">Copiar</button><a class="btn pri" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">Enviar no WhatsApp</a></div>`)}
 async function abrirCond(c,nome,pagina){if(enviando||fila.size){toast('Ainda estou salvando o condomínio anterior. Tente de novo em instantes.');enviar();return}escolher(c,nome);const h='#adm/'+(pagina||'painel');if(location.hash===h){pag='';render()}else location.hash=h}
 async function carregar(id,fn){try{await fn()}catch(e){const b=$(id);if(b)b.innerHTML=`<p class="mut">${esc(e.message)}</p>`;if(e.status===401)recomecar()}}

 /* visão geral */
 function gerR(){if(painel('geral','<div class="phd"><div><small>'+esc(longDate(today()))+'</small><h1>Visão geral</h1></div><div class="row"><button class="btn" data-act="nv-novo">Cadastrar cliente</button><a class="btn pri" href="#cortesias">Dar cortesia ou desconto</a></div></div><div id="nvger"><p class="mut">Carregando.</p></div>'))carregar('nvger',async()=>{const r=await api('admin/geral'),b=$('nvger');if(!b)return;
  b.innerHTML=`<div class="kpis nvk4">${kpi([['ok',`${r.com_acesso} de ${r.clientes}`,'clientes com acesso','clientes'],['',r.torres,`prédios (torres) · ${nu(r.unidades,'unidade','unidades')}`,'clientes'],['ok',brl(r.mensal),`mensalidades por mês · ${nu(r.pagantes,'pagante','pagantes')}`,'financeiro'],[r.devendo?'red':'',r.devendo,'com pagamento pendente','financeiro'],['blue',r.em_teste,'em teste grátis','clientes'],['blue',r.isentos+r.com_desconto,`cortesias · ${nu(r.isentos,'isento','isentos')}`,'cortesias'],['',r.limpezas,'limpezas registradas em 7 dias'],[r.ocorrencias?'red':'',r.ocorrencias,'ocorrências abertas']])}</div>
  <div class="g3"><div class="card"><h2>Operação dos condomínios</h2>${r.condominios.length?`<table class="stack"><thead><tr><th>Condomínio</th><th>Áreas</th><th>Equipe</th><th>Limpezas em 7 dias</th><th>A conferir</th><th>Último registro</th><th></th></tr></thead><tbody>${r.condominios.map(c=>`<tr><td><a href="#cliente/${c.cod}"><b>${esc(c.empresa)}</b></a>${c.acesso?'':'<br>'+chip('Sem acesso','')}</td><td data-l="Áreas">${c.uso.areas}</td><td data-l="Equipe">${c.uso.equipe}</td><td data-l="Limpezas em 7 dias">${c.uso.semana}</td><td data-l="A conferir">${c.uso.conferir}</td><td data-l="Último registro">${br(c.uso.ultimo)}</td><td>${abrirB(c,' ghost')}</td></tr>`).join('')}</tbody></table>${r.clientes>r.condominios.length?'<p class="mut">Mostrando os 200 mais novos.</p>':''}`:`<p class="empty">${vazioCli}</p>`}</div><div class="card"><h2>Precisa de atenção</h2>${avisosH(r.avisos,1)}</div></div>`})}

 /* clientes e prédios */
 const cli={busca:'',pagina:1};
 function cliR(){if(painel('clientes',`<div class="phd"><div><h1>Clientes e prédios</h1><p class="mut" style="margin:4px 0 0">O cliente é quem assina: um condomínio ou uma administradora. Cada torre é um prédio.</p></div><div class="row"><button class="btn" data-act="nv-csv">Baixar planilha</button><button class="btn pri" data-act="nv-novo">Cadastrar cliente</button></div></div><div class="card"><form data-nv="buscar" class="nvbusca"><label class="f">Nome, e-mail, condomínio ou torre<input name="busca" type="search" value="${esc(cli.busca)}"></label><p class="nverr" role="alert" hidden></p><div class="acts"><button class="btn pri">Buscar</button></div></form></div><div id="nvcli"><p class="mut">Carregando.</p></div>`))carregar('nvcli',listaCli)}
 enviarF.buscar=async d=>{cli.busca=d.busca.trim();cli.pagina=1;await listaCli()};
 async function listaCli(){const r=await api('admin/clientes?'+new URLSearchParams(cli)),b=$('nvcli');if(!b)return;const pr=r.clientes.flatMap(c=>c.torres.map(t=>({...t,c}))),nada=`<p class="empty">${cli.busca?'Nada encontrado com essa busca.':vazioCli}</p>`;
  b.innerHTML=`<div class="card"><h2>Clientes <small>${r.total}</small></h2>${r.clientes.length?`<table class="stack"><thead><tr><th>Cliente</th><th>Responsável</th><th>Prédios</th><th>Contrato</th><th>Acesso</th><th></th></tr></thead><tbody>${r.clientes.map(c=>`<tr><td><a href="#cliente/${c.cod}"><b>${esc(c.empresa)}</b></a><br><small>${c.tipo==='administradora'?'Administradora':'Condomínio'} · desde ${dia(c.criado)}</small></td><td>${esc(c.nome)}<br><small>${esc(c.email)}${c.telefone?'<br>'+esc(c.telefone):''}</small></td><td>${c.torres.length?`${nu(c.torres.length,'torre','torres')}<br><small>${nu(c.unidades,'unidade','unidades')}</small>`:'<small>Sem torres</small>'}</td><td>${contrato(c)}${c.cortesia?'<br>'+cortT(c):''}</td><td>${c.acesso?chip('Liberado','ok'):chip('Sem acesso','')}</td><td><div class="row"><a class="btn sm" href="#cliente/${c.cod}">Ficha</a>${abrirB(c,' ghost')}</div></td></tr>`).join('')}</tbody></table>${r.paginas>1?`<div class="row" style="margin-top:12px"><small>página ${r.pagina} de ${r.paginas}</small>${r.pagina>1?'<button class="btn sm ghost" data-act="nv-cpag" data-id="-1">Anterior</button>':''}${r.pagina<r.paginas?'<button class="btn sm ghost" data-act="nv-cpag" data-id="1">Próxima</button>':''}</div>`:''}`:nada}</div>
  <div class="card"><h2>Prédios <small>${pr.length}${r.paginas>1?' nesta página':''}</small></h2>${pr.length?`<table class="stack"><thead><tr><th>Prédio</th><th>Condomínio</th><th>Unidades</th><th>Faixa de preço</th></tr></thead><tbody>${pr.map(t=>{const f=sit.faixas.find(x=>x.ate===null||t.unidades<=x.ate);return `<tr><td><b>${esc(t.nome)}</b></td><td><a href="#cliente/${t.c.cod}">${esc(t.c.empresa)}</a></td><td>${nu(t.unidades,'unidade','unidades')}</td><td>${esc(f.nome)}<br><small>${brl(f.valor)} por mês</small></td></tr>`}).join('')}</tbody></table>`:'<p class="empty">Nenhum prédio cadastrado. As torres entram quando o cliente assina ou pela ficha dele.</p>'}</div>`}
 async function planilha(){try{const r=await api('admin/clientes?tudo=1&busca='+encodeURIComponent(cli.busca)),q=v=>{v=String(v??'');if(/^[=+\-@\t]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'},d=n=>String(n).replace('.',',');
  const l=[['Cliente','Tipo','Responsável','E-mail','Telefone','Cliente desde','Torres','Unidades','Situação','Valor por mês','Cortesia','Cortesia até','Acesso','Áreas','Equipe','Limpezas em 7 dias','Último registro'],...r.clientes.map(c=>[c.empresa,c.tipo==='administradora'?'Administradora':'Condomínio',c.nome,c.email,c.telefone,dia(c.criado),c.torres.map(t=>`${t.nome} (${t.unidades})`).join('; '),c.unidades,c.pedido?(SIT[c.pedido.situacao]||[c.pedido.situacao])[0]:'Sem assinatura',c.pedido?d(c.pedido.valor):'',c.cortesia?c.cortesia.pct+'%':'',c.cortesia?c.cortesia.ate?br(c.cortesia.ate):'sem prazo':'',c.acesso?'Liberado':'Sem acesso',c.uso.areas,c.uso.equipe,c.uso.semana,c.uso.ultimo?br(c.uso.ultimo):''])];
  dlBlob('clientes-raio-x-limpeza-'+today()+'.csv',new Blob(['\ufeff'+l.map(x=>x.map(q).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))}catch(e){toast(e.message)}}
 enviarF.novocli=async d=>{const r=await api('admin/clientes',d);close();
  /* Trocar de página fecha a janela aberta, então o link só aparece depois da troca. */
  addEventListener('hashchange',()=>linkSenha('Cliente cadastrado: '+r.nome,'O link vale por 7 dias e serve uma vez só.',r.nome,r.link),{once:true});location.hash='#cliente/'+r.cod};

 /* ficha do cliente */
 let fi=null;
 function ficR(r){if(painel('clientes','<div id="nvfic"><p class="mut">Carregando.</p></div>','Ficha do cliente'))carregar('nvfic',async()=>{const c=await api('admin/clientes/'+encodeURIComponent(r.v)),b=$('nvfic');if(!b||route().v!==r.v)return;fi=c;
  b.innerHTML=`<p style="margin:0 0 8px"><a href="#clientes">Clientes e prédios</a></p><div class="phd"><div><h1>${esc(c.empresa)}</h1><p class="mut" style="margin:4px 0 0">${c.tipo==='administradora'?'Administradora':'Condomínio'} · cliente desde ${dia(c.criado)} ${c.acesso?chip('Acesso liberado','ok'):chip('Sem acesso','')}</p></div><div class="row"><button class="btn" data-act="nv-cort">${c.cortesia?'Trocar cortesia':'Dar cortesia ou desconto'}</button>${abrirB(c,' pri').replace('btn sm','btn')}</div></div>
  <div class="kpis nvk4">${kpi([['',c.torres.length,`${c.torres.length===1?'torre':'torres'} · ${nu(c.unidades,'unidade','unidades')}`],['',c.uso.areas,`áreas · ${nu(c.uso.equipe,'pessoa','pessoas')} na equipe`],['ok',c.uso.semana,`limpezas em 7 dias · ${c.uso.conferir} a conferir`],[c.uso.ocorrencias?'red':'',c.uso.ocorrencias,'ocorrências abertas']])}</div>
  <div class="g2"><div class="card"><div class="phd" style="margin:0 0 8px"><h2 style="margin:0">Cadastro</h2><button class="btn sm ghost" data-act="nv-edit">Editar</button></div><p><b>${esc(c.nome)}</b><br>${esc(c.email)}<br>${c.telefone?esc(c.telefone):'<span class="mut">Sem telefone</span>'}</p><button class="btn sm" data-act="nv-senhacli">Gerar link de nova senha</button></div>
  <div class="card"><h2>Precisa de atenção</h2>${avisosH(c.avisos)}</div></div>
  <div class="g2"><div class="card"><div class="phd" style="margin:0 0 8px"><h2 style="margin:0">Prédios</h2>${c.assinante?'':'<button class="btn sm ghost" data-act="nv-torcli">Editar torres</button>'}</div>${c.torres.length?`<ul class="pxr">${c.torres.map(t=>`<li><span>${esc(t.nome)}</span><em>${nu(t.unidades,'unidade','unidades')}</em></li>`).join('')}</ul>`:'<p class="empty">Nenhuma torre cadastrada.</p>'}${c.assinante?'<p class="mut">Como há assinatura, quem muda as torres é o cliente, em Minha assinatura.</p>':''}</div>
  <div class="card"><h2>Contrato</h2>${c.pedido?`<p>${sitChip(c.pedido.situacao)} <b>${brl(c.pedido.valor)}</b> por mês</p><p class="mut">${c.pedido.situacao==='teste'?`Teste grátis até ${br(c.pedido.teste_ate)}`:c.pedido.vencimento&&c.assinante?`Próximo vencimento: ${br(c.pedido.vencimento)}`:c.pedido.acesso_ate?`Período pago até ${br(c.pedido.acesso_ate)}`:''}</p>`:'<p class="empty">Este cliente ainda não assinou.</p>'}${c.cortesia?`<p>${chip(pctT(c.cortesia.pct),'blue')} ${ateT(c.cortesia.ate)}</p>`:''}</div></div>
  <div class="card"><h2>Compras</h2>${c.pedidos.length?`<table class="stack"><thead><tr><th>Data</th><th>Assinatura</th><th>Valor</th><th>Situação</th><th></th></tr></thead><tbody>${c.pedidos.map(p=>`<tr><td>${dia(p.criado)}</td><td>${p.itens.map(nomeItem).join('<br>')}<br><small>${esc(p.referencia)}</small></td><td>${brl(p.valor)}</td><td>${sitChip(p.situacao)}${p.pago_em?`<br><small>pago em ${br(p.pago_em)}</small>`:''}</td><td>${link(p.link,'Pagamento','btn sm ghost')} ${link(p.nota_fiscal,'Nota','btn sm ghost')}</td></tr>`).join('')}</tbody></table>`:'<p class="empty">Nenhuma compra.</p>'}</div>
  <div class="g2"><div class="card"><h2>Cortesias e descontos</h2>${c.cortesias.length?`<ul class="al">${c.cortesias.map(x=>`<li class="${x.situacao==='ativa'?'ok':''}">${pctT(x.pct)}, ${ateT(x.ate)}<small>${CSIT[x.situacao][0]} · desde ${br(x.inicio)}${x.motivo?' · '+esc(x.motivo):''}</small></li>`).join('')}</ul>`:'<p class="empty">Nenhuma até agora.</p>'}</div><div class="card"><h2>O que a administração fez</h2>${ativH(c.atividade.slice(0,15))}</div></div>`})}
 const refazer=()=>{close();pag='';render()};
 enviarF.editcli=async d=>{await api('admin/clientes/'+fi.cod,d);refazer();toast('Cadastro salvo')};
 enviarF.torcli=async(d,f)=>{await api(`admin/clientes/${fi.cod}/torres`,{torres:lerT(f)});refazer();toast('Torres salvas')};

 /* operação: escolher o condomínio */
 function escolha(pagina){if(pag===location.hash)return;pag=location.hash;const nome=(AN.find(x=>x[0]===pagina)||[])[1]||'Operação';
  mostrar(`<div class="adm">${lateral('adm/'+(pagina||'painel'))}<div class="main"><h1>${esc(nome)}</h1><p class="mut">Escolha o condomínio que você quer ver.</p><div class="card" id="nvesc"><p class="mut">Carregando.</p></div></div></div>`,nome);
  carregar('nvesc',async()=>{const r=await api('admin/geral'),b=$('nvesc');if(!b)return;b.innerHTML=r.condominios.length?`<div class="lgpick">${r.condominios.map(c=>`<button type="button" data-act="nv-abrirp" data-id="${c.cod}" data-nome="${esc(c.empresa)}"><span class="av">${esc(ini(c.empresa))}</span><span style="flex:1"><b>${esc(c.empresa)}</b><small>${nu(c.uso.areas,'área','áreas')} · ${nu(c.uso.semana,'limpeza','limpezas')} em 7 dias</small></span></button>`).join('')}</div>`:`<p class="empty">${vazioCli}</p>`})}

 /* sistema */
 const tamT=b=>b>=1e9?(b/1e9).toFixed(1).replace('.',',')+' GB':Math.ceil(b/1e6)+' MB';
 const armH=r=>`<h2>Armazenamento e backup</h2><ul class="al"><li class="ok">${r.fotos===1?'1 foto guardada':r.fotos.toLocaleString('pt-BR')+' fotos guardadas'}${r.fotos?`, ${tamT(r.bytes)}<small>a mais antiga é de ${br(r.desde)}</small>`:''}</li><li class="ok">Registros e fotos por 1 mês, contado do dia em que foram feitos<small>nada é apagado antes de o relatório da semana e o do mês terem sido enviados; o painel do cliente mostra o que sai nos próximos ${r.prazo.aviso} dias</small></li><li class="${r.ultima&&r.ultima.falhas?'red':r.ultima?'ok':''}">${!r.ultima?'A limpeza automática ainda não rodou':`Limpeza automática de ${br(r.ultima.dia)}: ${r.ultima.textos} registro${r.ultima.textos===1?'':'s'} e ${r.ultima.fotos} foto${r.ultima.fotos===1?'':'s'} apagados`}${r.ultima&&r.ultima.falhas?`<small>${r.ultima.falhas} cliente(s) com erro; tenta de novo amanhã</small>`:''}</li></ul><p class="mut">O backup é da Hostinger, todo dia, com arquivos e banco de dados: guarda 7 dias e mais uma cópia por semana, por 7 semanas. ${link('https://hpanel.hostinger.com/websites/raio-xlimpeza.com.br/files/backups','Ver os backups','lk')}</p>`;
 const mailH=m=>`<h2>Relatórios por e-mail</h2><ul class="al"><li class="${m.ligado?'ok':'red'}">${m.ligado?`Enviando por ${esc(m.de)}<small>${m.enviados} relatório${m.enviados===1?'':'s'} enviado${m.enviados===1?'':'s'}${m.ultimo?', o último em '+new Date(m.ultimo).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):''}</small>`:'Falta a caixa postal<small>grave EMAIL_USUARIO e EMAIL_SENHA na Hostinger; até lá, nada é enviado nem apagado</small>'}</li>${m.falhas.map(f=>`<li class="red">${esc(f.nome)}: não enviado<small>${f.tipo==='mes'?nomeMes(f.periodo):'semana de '+br(f.periodo)} · ${esc(f.erro)}</small></li>`).join('')}</ul>${m.ligado?`<form data-nv="mail"><label class="f">Enviar um e-mail de teste para<input name="para" type="email" required maxlength="160" autocomplete="off"></label>${pe('Enviar teste')}</form>`:''}`;
 function sisR(){if(painel('sistema',`<div class="phd"><h1>Sistema e atividade</h1></div><div class="g2"><div><div class="card" id="nvlig"><p class="mut">Carregando.</p></div><div class="card" id="nvmail"><p class="mut">Carregando.</p></div><div class="card" id="nvarm"><p class="mut">Carregando.</p></div></div><div class="card"><h2>O que a administração fez</h2><p class="mut">Últimas 100 ações, inclusive cada vez que os dados de um condomínio foram abertos.</p><div id="nvati"></div></div></div>`)){ligacao();carregar('nvarm',async()=>{const r=await api('admin/guarda');if($('nvarm')){$('nvarm').innerHTML=armH(r);$('nvmail').innerHTML=mailH(r.email)}});carregar('nvati',async()=>{const l=await api('admin/atividade');if($('nvati'))$('nvati').innerHTML=ativH(l,1)})}}

 /* cortesias e descontos */
 const PRAZO=[['d7','7 dias'],['d15','15 dias'],['m1','1 mês'],['m2','2 meses'],['m3','3 meses'],['m6','6 meses'],['m12','1 ano'],['sempre','Sem prazo final']];
 const CSIT={ativa:['Valendo','ok'],terminada:['Terminou',''],encerrada:['Encerrada',''],trocada:['Trocada por outra','']};
 let para=null,corts=[];
 function corR(){const p=para||{};para=null;
  if(painel('cortesias',`<div class="phd"><div><h1>Cortesias e descontos</h1><p class="mut" style="margin:4px 0 0">Dê desconto ou isenção a uma pessoa e escolha por quanto tempo vale. Quando o prazo termina, o valor volta ao normal.</p></div></div><div class="card"><form data-nv="conceder"><div class="nv2">${campo('nome','Nome da pessoa',{v:p.nome})}${campo('email','E-mail do cadastro',{t:'email',v:p.email})}<label class="f w">Condomínio<input name="empresa" value="${esc(p.empresa||'')}"><small>Só é preciso se a pessoa ainda não tem cadastro. A conta é criada na hora.</small></label><label class="f w">Desconto (%)<input name="pct" type="number" min="1" max="100" step="1" inputmode="numeric" required value="100"><small>De 1 a 100. Com 100, a pessoa fica isenta. A cobrança mínima é R$ 5,00.</small><span class="nvpct">${[25,50,75,100].map(n=>`<button type="button" class="btn sm" data-act="nv-pct" data-id="${n}">${n===100?'Isenção (100%)':n+'%'}</button>`).join('')}</span></label><label class="f w">Prazo<select name="prazo">${PRAZO.map(([k,n])=>`<option value="${k}"${k==='m1'?' selected':''}>${n}</option>`).join('')}</select><small>Conta a partir de hoje.</small></label>${campo('motivo','Motivo (opcional)',{req:false,p:'Exemplo: parceria, teste, cortesia'})}</div>${pe('Conceder')}</form></div><div class="card"><h2>Cortesias concedidas</h2><div id="nvcor"></div></div>`))listaCor()}
 async function listaCor(){const b=$('nvcor');try{corts=(await api('admin/cortesias')).cortesias;
   b.innerHTML=corts.length?`<table class="stack"><thead><tr><th>Pessoa</th><th>Desconto</th><th>Prazo</th><th>Motivo</th><th>Situação</th><th></th></tr></thead><tbody>${corts.map(c=>`<tr><td><b>${esc(c.nome)}</b><br><small>${esc(c.empresa)}<br>${esc(c.email)}</small></td><td>${pctT(c.pct)}</td><td>${ateT(c.ate)}<br><small>desde ${br(c.inicio)}</small></td><td>${esc(c.motivo)||'—'}</td><td>${chip(...CSIT[c.situacao])}</td><td>${c.situacao==='ativa'?`<button class="btn sm ghost" data-act="nv-cfim" data-id="${c.id}">Encerrar</button>`:''}</td></tr>`).join('')}</tbody></table>`:'<p class="empty">Nenhuma cortesia concedida. Preencha o formulário acima para conceder a primeira.</p>'}catch(e){b.innerHTML=`<p class="mut">${esc(e.message)}</p>`}}
 const PEND='A WL Central não respondeu. O valor da cobrança será acertado sozinho assim que ela voltar.';
 async function conceder(d){const r=await api('admin/cortesias',{...d,pct:+d.pct});pag='';render();
  if(r.link)linkSenha('Conta criada para '+r.nome,`${pctT(r.pct)}, ${ateT(r.ate)}. O link vale por 7 dias e serve uma vez só.`,r.nome,r.link);
  else toast(r.pendente?PEND:`${pctT(r.pct)} para ${r.nome}, ${ateT(r.ate)}`)}
 enviarF.conceder=async d=>{try{await conceder(d)}catch(e){if(!e.confirmar)throw e;perguntar('Cancelar a assinatura e isentar',esc(e.message),'Cancelar e isentar',()=>conceder({...d,encerrar:true}),true)}};

 /* financeiro */
 const fin={mes:'',f:{situacao:'',email:'',referencia:'',de:'',ate:'',pagina:1}};
 function finR(){fin.mes=fin.mes||today().slice(0,7);
  if(!painel('financeiro',`<div class="phd"><div><h1>Financeiro</h1><p class="mut" style="margin:4px 0 0">O que foi vendido, recebido e devolvido, direto da WL Central.</p></div><label class="mut" style="font-size:14px">Mês<input type="month" id="nvmes" value="${fin.mes}"></label></div><div id="nvkpi" class="kpis"></div><div class="card"><h2>Vendas</h2><form data-nv="filtro" class="flt"><label>Situação<select name="situacao"><option value="">Todas</option>${Object.entries(SIT).map(([k,v])=>`<option value="${k}">${v[0]}${k==='aberta'?' (compra)':k==='aguardando'?' (assinatura)':''}</option>`).join('')}</select></label><label>E-mail<input name="email" type="email"></label><label>Pedido<input name="referencia"></label><label>De<input name="de" type="date"></label><label>Até<input name="ate" type="date"></label><p class="nverr" role="alert" hidden></p><div class="acts" style="margin:0"><button class="btn pri sm">Filtrar</button></div></form><div id="nvven" style="margin-top:14px"></div></div>`))return;
  $('nvmes').onchange=e=>{fin.mes=e.target.value;kpis()};kpis();vendas()}
 async function kpis(){const b=$('nvkpi');try{const r=await api('admin/resumo?mes='+fin.mes);if($('nvkpi'))b.innerHTML=[['ok',brl(r.recebido),'recebido no mês'],['',brl(r.depois_das_taxas),'depois das taxas'],['blue',brl(r.a_receber),'a receber'],[r.vencido?'red':'',brl(r.vencido),'vencido'],['',brl(r.estornado),'estornado'],['ok',r.assinantes_com_acesso,'assinantes com acesso']].map(([k,n,l])=>`<div class="kpi ${k}"><b style="font-size:26px">${esc(n)}</b>${l}</div>`).join('')}catch(e){b.innerHTML=`<p class="mut">${esc(e.message)}</p>`}}
 async function vendas(){const b=$('nvven');b.innerHTML='<p class="mut">Carregando.</p>';const p=new URLSearchParams(Object.entries(fin.f).filter(x=>x[1]));
  try{const r=await api('admin/vendas?'+p);b.innerHTML=r.vendas.length?`<table class="stack"><thead><tr><th>Cliente</th><th>Produto</th><th>Valor</th><th>Situação</th><th>Acesso</th><th></th></tr></thead><tbody>${r.vendas.map(v=>{const fim=['cancelada','estornada','devolvendo'].includes(v.situacao),pagoJa=['paga','ativa'].includes(v.situacao);return `<tr><td><b>${esc(v.cliente)}</b><br><small>${esc(v.email)}<br>${esc(v.referencia)}</small></td><td>${(v.itens||[]).length?v.itens.map(i=>`${esc(i.quantidade)} × ${esc(i.nome)}`).join('<br>'):esc(v.descricao)}</td><td>${brl(v.valor)}</td><td>${sitChip(v.situacao,v.estorno_link)}${v.pago_em?`<br><small>pago em ${br(v.pago_em)}</small>`:v.vencimento?`<br><small>vence em ${br(v.vencimento)}</small>`:''}</td><td>${v.acesso?chip('Liberado','ok'):chip('Sem acesso','')}${v.acesso&&v.acesso_ate?`<br><small>até ${br(v.acesso_ate)}</small>`:''}</td><td><div class="row">${link(v.link,'Pagamento','btn sm ghost')}${link(v.nota_fiscal,'Nota','btn sm ghost')}${!fim&&(v.tipo==='assinatura'||!pagoJa)?`<button class="btn sm ghost" data-act="nv-acanc" data-id="${esc(v.codigo)}">Cancelar</button>`:''}${pagoJa?`<button class="btn sm ghost" data-act="nv-aest" data-id="${esc(v.codigo)}">Estornar</button>`:''}</div></td></tr>`}).join('')}</tbody></table><div class="row" style="margin-top:12px"><small>${r.total} venda(s) · página ${r.pagina} de ${Math.max(1,r.paginas)}</small>${r.pagina>1?'<button class="btn sm ghost" data-act="nv-pag" data-id="-1">Anterior</button>':''}${r.pagina<r.paginas?'<button class="btn sm ghost" data-act="nv-pag" data-id="1">Próxima</button>':''}</div>`:'<p class="empty">Nenhuma venda com esse filtro.</p>'}catch(e){b.innerHTML=`<p class="mut">${esc(e.message)}</p>`}}
 async function ligacao(){const b=$('nvlig');if(!b)return;try{const r=await api('admin/ligacao');b.innerHTML=`<h2>Ligação com a WL Central</h2><ul class="al"><li class="${r.central?'ok':'red'}">${r.central?`Ligada como ${esc(r.central.site)}`:esc(r.erro)}${r.central?`<small>ambiente: ${esc(r.central.ambiente)} · cobrança ${r.central.cobranca_pronta?'pronta':'ainda não pronta'}</small>`:''}</li><li class="${r.aberta?'ok':''}">Venda no site: ${r.aberta?'aberta':'fechada (mostra "Em breve")'}</li></ul><p class="mut" style="overflow-wrap:anywhere">Endereço dos avisos: <b>${esc(r.aviso)}</b></p><table class="stack"><thead><tr><th>Código</th><th>Produto</th><th>Preço</th></tr></thead><tbody>${r.produtos.map(p=>`<tr><td>${esc(p.codigo)}</td><td>${esc(p.nome)}</td><td>${brl(p.valor)}</td></tr>`).join('')}</tbody></table><button class="btn sm" data-act="nv-prod">Enviar produtos à central</button>`}catch(e){b.innerHTML=`<p>${esc(e.message)}</p>`}}
 enviarF.filtro=async d=>{Object.assign(fin.f,d,{pagina:1});await vendas()};

 /* ---- botões ---- */
 const acoes={
  'nv-tentar'(){pag='';render()},
  'nv-tadd'(x,el){const f=el.closest('form'),l=f.querySelector('.nvtl');l.insertAdjacentHTML('beforeend',linhaT({},l.children.length));recalc(f)},
  'nv-tdel'(x,el){const f=el.closest('form');if(f.querySelectorAll('.nvt').length<2)return toast('Precisa ter pelo menos uma torre.');el.closest('.nvt').remove();recalc(f)},
  'nv-torres'(){modal('Mudar torres',`<p class="mut">O valor novo entra na cobrança em aberto e nas próximas, sem cobrança proporcional.</p><form data-nv="torres">${torresH(conta.torres)}<input type="hidden" name="tipo" value="${esc(conta.tipo)}">${pe('Salvar torres','<button type="button" class="btn ghost" data-act="close">Voltar</button>')}</form>`);recalc(document.querySelector('form[data-nv=torres]'))},
  'nv-canc'(id){const p=conta.pedidos.find(x=>x.id===+id);perguntar('Cancelar assinatura',p.pago_em?`Você continua usando até ${br(p.acesso_ate)}, fim do período já pago. Depois o acesso para. O cadastro fica guardado. Os registros e as fotos ficam por 1 mês, contado do dia em que foram feitos.`:`O acesso para agora e nada mais é cobrado. O cadastro fica guardado. Os registros e as fotos ficam por 1 mês, contado do dia em que foram feitos.`,'Cancelar assinatura',()=>api(`pedidos/${+id}/cancelar`,{}))},
  'nv-dev'(id){perguntar('Pedir reembolso',`A assinatura é encerrada, o acesso para agora e o valor pago é devolvido. O cadastro fica guardado. Os registros e as fotos ficam por 1 mês, contado do dia em que foram feitos.`,'Pedir reembolso',()=>api(`pedidos/${+id}/devolver`,{}))},
  'nv-acanc'(id){perguntar('Cancelar venda','A cobrança em aberto é cancelada. Em assinatura já paga, o cliente usa até o fim do período.','Cancelar venda',()=>api(`admin/vendas/${encodeURIComponent(id)}/cancelar`,{}))},
  'nv-aest'(id){perguntar('Estornar venda','O dinheiro volta para o cliente e o acesso é cortado. Vale até 7 dias depois do pagamento; depois disso, use a WL Central.','Estornar',()=>api(`admin/vendas/${encodeURIComponent(id)}/estornar`,{}))},
  'nv-cpag'(d){cli.pagina=Math.max(1,cli.pagina+ +d);carregar('nvcli',listaCli)},
  'nv-cort'(){para=fi;location.hash='#cortesias'},
  'nv-abrir'(c,el){abrirCond(c,el.dataset.nome)},
  'nv-fechar'(){const c=ver;escolher('');location.hash=c?'#cliente/'+c:'#clientes'},
  'nv-abrirp'(c,el){abrirCond(c,el.dataset.nome,route().v)},
  'nv-csv'(){planilha()},
  'nv-novo'(){modal('Cadastrar cliente',`<p class="mut">A conta é criada na hora e aparece um link para o cliente criar a senha. O uso só é liberado com assinatura ou cortesia.</p><form data-nv="novocli">${campo('nome','Nome do responsável')}${campo('email','E-mail',{t:'email'})}${campo('telefone','Celular com DDD (opcional)',{t:'tel',req:false,p:'(14) 99999-0000'})}${campo('empresa','Nome do condomínio ou da administradora')}${TIPO()}${pe('Cadastrar','<button type="button" class="btn ghost" data-act="close">Voltar</button>')}</form>`)},
  'nv-edit'(){modal('Editar cadastro',`<form data-nv="editcli">${campo('nome','Nome do responsável',{v:fi.nome})}${campo('telefone','Celular com DDD (opcional)',{t:'tel',req:false,v:fi.telefone})}${campo('empresa','Nome do condomínio ou da administradora',{v:fi.empresa})}${TIPO(fi.tipo)}${pe('Salvar','<button type="button" class="btn ghost" data-act="close">Voltar</button>')}</form>`)},
  'nv-torcli'(){modal('Torres de '+fi.empresa,`<form data-nv="torcli">${torresH(fi.torres.length?fi.torres:[{}])}<input type="hidden" name="tipo" value="${esc(fi.tipo)}">${pe('Salvar torres','<button type="button" class="btn ghost" data-act="close">Voltar</button>')}</form>`);recalc(document.querySelector('form[data-nv=torcli]'))},
  async 'nv-senhacli'(){try{const r=await api('admin/nova-senha',{email:fi.email});linkSenha('Nova senha para '+fi.nome,'O link vale por 2 dias e serve uma vez só.',fi.nome,r.link)}catch(e){toast(e.message)}},
  'nv-pct'(n,el){el.closest('form').elements.pct.value=n},
  'nv-cfim'(id){const c=corts.find(x=>x.id===+id);perguntar('Encerrar cortesia',c.pct===100?`A isenção de ${esc(c.nome)} termina agora. Se não houver assinatura paga, o acesso para, sem apagar os dados.`:`O desconto de ${esc(c.nome)} termina agora e a mensalidade volta ao valor normal.`,'Encerrar',async()=>{const r=await api(`admin/cortesias/${+id}/encerrar`,{});if(r.pendente)toast(PEND)})},
  'nv-pag'(d){fin.f.pagina=Math.max(1,fin.f.pagina+ +d);vendas()},
  async 'nv-rel'(p){try{await baixarRel(p)}catch(e){toast(e.message)}},
  async 'nv-fotos'(p){try{await baixarFotos(...p.split('|'))}catch(e){toast(e.message)}},
  async 'nv-prod'(){try{const r=await api('admin/produtos',{});toast(`${r.gravados} produtos enviados`)}catch(e){toast(e.message)}},
  async 'nv-link'(id){const p=S.pessoas.find(x=>x.id===id);try{if(fila.size)await enviar();const r=await api('acessos',{pessoa:id});const t=`Olá, ${first(p.nome)}! Este é o seu acesso ao Raio-X Limpeza. Abra no seu celular: ${r.link}`;
   modal('Link de acesso de '+p.nome,`<p>Envie este link só para ${esc(first(p.nome))}. Ele vale por 7 dias para entrar, e o celular continua conectado depois. Um link novo desconecta os aparelhos anteriores.</p><p style="overflow-wrap:anywhere"><b>${esc(r.link)}</b></p><div class="acts"><button class="btn" data-act="copy" data-id="${esc(r.link)}">Copiar</button><a class="btn pri" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(t)}">Enviar no WhatsApp</a></div>`)}catch(e){toast(e.message)}}
 };
 async function sair(){if(fila.size)await enviar();if(fila.size){toast('Há registros esperando conexão para enviar. Tente sair de novo quando a internet voltar.');return}try{await api('sair',{})}catch(e){toast(e.message);return}eu=null;gua=null;guaEm=0;if(sit)sit.eu=null;escolher('');cod='';pag='';ui.ex=null;ui.cf=null;location.hash='#site';render()}

 /* ---- site ---- */
 function planos(){const aberta=sit&&sit.cobranca==='central';document.querySelectorAll('[data-plano]').forEach(b=>{b.textContent=aberta?'Começar 7 dias grátis':'Assinatura em breve';if(aberta){b.href='#criar';b.removeAttribute('aria-disabled')}else{b.removeAttribute('href');b.setAttribute('aria-disabled','true')}})}
 function quem(){ // canto do topo; null deixa a página usar o texto da demonstração
  if(eu)return `${eu.dono?'<a class="btn sm" href="#geral">Administração</a>':`<span class="av" style="width:30px;height:30px;font-size:12px">${esc(ini(eu.nome))}</span><span>${esc(first(eu.nome))}</span>${eu.responsavel?'<a class="lk" href="#conta">Assinatura</a>':''}`}<button type="button" class="lk" data-act="logout">Sair</button>`;
  return sit&&!(kind==='demo'&&st.demo&&S===st.demo&&S.sess)?'<a class="btn sm" href="#entrar">Entrar</a>':null}
 /* Liga tudo. Enquanto o servidor não responde, a página de apresentação já aparece. */
 function iniciar(primeira){st.demo=S;Object.assign(A,acoes);
  const r=route();if(r.m==='qr'&&r.cod&&primeira)ui.viaQR=r.v;
  if(!/^https?:$/.test(location.protocol))return;
  carregando=Promise.race([situar(),new Promise((_,no)=>setTimeout(()=>no(new Error('tempo')),8000))]).catch(()=>{sit=null;eu=null}).then(()=>{carregando=null;pag='';render()});
  setInterval(puxar,30000);window.addEventListener('online',enviar);document.addEventListener('visibilitychange',()=>{if(!document.hidden){enviar();puxar()}})}
 return {tela,iniciar,salvar,sair,quem,lateral,faixa,get kind(){return kind},get eu(){return eu},get cod(){return cod},guardaAviso,guardaForm,relatorios,get desde(){return sit&&sit.guarda?addD(sit.guarda.desde,diffD(sitEm,today())):''},guardar(){st[kind]=S},
  prefixo:()=>kind==='app'?cod+'_':''}
})();
