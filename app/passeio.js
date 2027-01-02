/* Mais interações do site público: lente de raio-X, um dia no condomínio, etiqueta com o nome, aviso do morador e teste rápido.
   Nada daqui grava nem envia dados: o que a pessoa digita ou responde fica só na tela. */
'use strict';
const PAS=(()=>{
 const calmo=matchMedia('(prefers-reduced-motion:reduce)').matches,q=s=>document.querySelector(s);
 const dois=n=>String(n).padStart(2,'0'),hora=m=>dois(Math.floor(m/60))+':'+dois(Math.floor(m%60));

 /* ---------- lente de raio-X na foto do condomínio ---------- */
 const SIT={ok:'em dia',blue:'aguardando o zelador',warn:'com ressalva ou vencendo',red:'atrasado ou para refazer','':'sem serviço hoje'};
 function lente(){const f=q('.pframe'),l=q('#lente'),t=q('#lentet');let some=0;l.querySelector('img').src=RIMG('img/condominio.jpg');
  const mostra=e=>{const r=l.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;if(x<0||y<0||x>r.width||y>r.height)return esconde();clearTimeout(some);
   l.style.setProperty('--x',x+'px');l.style.setProperty('--y',y+'px');f.classList.add('comlente');
   let m=null,d=.16;for(const id in PINS){const v=Math.hypot(PINS[id][0]/100-x/r.width,(PINS[id][1]/100-y/r.height)*.75);if(v<d&&areaOf(id)){d=v;m=id}}
   t.hidden=!m;if(m){const a=areaOf(m),k=pinK(a);t.innerHTML=`<i style="background:${PCOL[k]}"></i><b>${esc(a.nome)}</b> ${SIT[k]}`;
    const R=l.querySelector('.la').offsetWidth/2,w=t.offsetWidth/2,cima=y+R+44>r.height;t.style.left=Math.max(w,Math.min(r.width-w,x))+10+'px';t.style.top=(cima?y-R-30:y+R+18)+'px'}};
  const esconde=()=>f.classList.remove('comlente');
  f.addEventListener('pointermove',mostra);f.addEventListener('pointerdown',mostra);
  f.addEventListener('pointerleave',e=>{clearTimeout(some);if(e.pointerType==='mouse')esconde();else some=setTimeout(esconde,1800)})}

 /* ---------- um dia no condomínio ---------- */
 /* [começo, fim, conferência, lugar, serviço, resultado] em minutos desde a meia-noite */
 const h=(a,b=0)=>a*60+b,DIA=[
  [h(6,30),h(7,10),h(7,30),'a-hla','Piso e balcão','ok'],
  [h(8),h(8,45),h(9),'a-pis','Deck e espreguiçadeiras','ok'],
  [h(9,15),h(10),h(10,20),'a-aca','Aparelhos e colchonetes','ok'],
  [h(10,30),h(11,15),h(11,30),'a-hlb','Vidros da entrada','ref'],
  [h(13),h(13,30),h(13,45),'a-hlb','Vidros da entrada, de novo','ok'],
  [h(14),h(14,45),h(15),'a-jog','Mesas e piso','ok'],
  [h(15,15),h(16),h(16,15),'a-jar','Caminhos do jardim','ok'],
  [h(17),h(17,45),h(18),'a-chu','Bancada e churrasqueira','ok'],
  [h(19),h(19,40),h(20),'a-aca','Segunda limpeza do dia','ok']],FIM=h(22),INI=h(6);
 const COR={vai:'#8a94a0',faz:'#c89600',conf:'#2864b4',ok:'#2f8c50',ref:'#be3228'},TXT={faz:'Limpando agora',conf:'Aguardando o zelador',ok:'Aprovado pelo zelador',ref:'O zelador mandou refazer'};
 const est=(e,m)=>m<e[0]?'vai':m<e[1]?'faz':m<e[2]?'conf':e[5];
 let min=INI,roda=0,visto=false,chave='';
 const clip=[[INI,.97],[h(8),1],[h(16,30),1],[h(18),.82],[h(19,40),.5],[FIM,.46]];
 const luz=m=>{const i=clip.findIndex(c=>c[0]>=m);if(i<1)return clip[0][1];const [a,x]=clip[i-1],[b,y]=clip[i];return x+(y-x)*(m-a)/(b-a)};
 function dia(m){min=m=Math.max(INI,Math.min(FIM,m));const s=q('#diasl');s.value=m;s.setAttribute('aria-valuetext',hora(m));q('#diah').textContent=hora(m);s.style.setProperty('--p',(m-INI)/(FIM-INI)*100+'%');
  q('#diaceu').getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=Math.min(15999,(m-INI)/(FIM-INI)*16000)});
  q('#diafoto').style.filter=`brightness(${luz(m).toFixed(3)})`;q('#dialuz').style.opacity=Math.max(0,Math.min(1,(m-h(17,45))/75));
  const es=DIA.map(e=>est(e,m)),k=es.join();if(k===chave)return;chave=k;
  const pin={};DIA.forEach((e,i)=>{if(!pin[e[3]]||es[i]!=='vai')pin[e[3]]=es[i]});
  document.querySelectorAll('#diapins span').forEach(p=>{const n=pin[p.dataset.a];if(p.dataset.e===n)return;const antes=p.dataset.e;p.dataset.e=n;p.style.setProperty('--c',COR[n]);p.textContent={ok:'✓',ref:'!'}[n]||'';if(antes&&!calmo&&n!=='vai')p.animate([{scale:.7},{scale:1.35,offset:.45},{scale:1}],{duration:480,easing:'cubic-bezier(.16,1,.3,1)'})});
  const l=DIA.map((e,i)=>[e,es[i]]).filter(x=>x[1]!=='vai').reverse(),bons=l.filter(x=>x[1]==='ok').length;
  q('#dian').textContent=`${bons} de 8 limpezas aprovadas`;q('#diab').style.width=bons/8*100+'%';
  q('#dialista').innerHTML=l.length?l.slice(0,4).map(([e,t])=>`<li style="--c:${COR[t]}"><small>${hora(t==='faz'?e[0]:t==='conf'?e[1]:e[2])}</small><span><b>${esc((areaOf(e[3])||{}).nome||'')}</b>${e[4]}<em>${TXT[t]}</em></span></li>`).join(''):'<li style="--c:#8a94a0"><small>06:00</small><span><b>O dia começa</b>A equipe abre a lista de tarefas no celular.<em>Primeira limpeza às 06:30</em></span></li>'}
 const bot=()=>{q('#diapl').textContent=roda?'Pausar':min>=FIM?'Ver o dia de novo':min>INI?'Continuar':'Passar o dia'};
 function anda(){if(roda)return;if(min>=FIM)dia(INI);let u=performance.now();const f=t=>{if(!roda)return;dia(min+(t-u)*.04);u=t;if(min>=FIM){roda=0;bot()}else roda=requestAnimationFrame(f)};roda=requestAnimationFrame(f);bot()}
 function para(){cancelAnimationFrame(roda);roda=0;bot()}
 function umDia(){q('#diafoto img').src=RIMG('img/condominio-recorte.webp');q('#diapins').innerHTML=[...new Set(DIA.map(e=>e[3]))].map(a=>`<span data-a="${a}" style="left:${PINS[a][0]}%;top:${PINS[a][1]}%"></span>`).join('');
  q('#diasl').addEventListener('input',e=>{visto=true;para();dia(+e.target.value);bot()});q('#diapl').addEventListener('click',()=>{visto=true;roda?para():anda()});
  dia(INI);bot();new IntersectionObserver((es,io)=>{if(es.some(e=>e.isIntersecting)){io.disconnect();ANI.monta(q('#diaceu')).then(()=>dia(min))}},{rootMargin:'400px'}).observe(q('#diapalco'));
  /* anda sozinho na primeira vez que aparece e para quando sai da tela */
  new IntersectionObserver(es=>{const r=es[es.length-1].intersectionRatio;if(r>=.6&&!visto&&!calmo){visto=true;anda()}else if(r<.1&&roda)para()},{threshold:[0,.1,.6]}).observe(q('#diapalco'))}

 /* ---------- etiqueta com o nome do condomínio ---------- */
 let nome='';
 function etiqueta(){const n=nome||'Residencial Jardim das Palmeiras';q('#etn').textContent=n;const p=q('#phone .ph2 small');if(p)p.textContent=nome||S.cond.nome;q('#dianome').textContent=nome}

 /* ---------- aviso do morador ---------- */
 const AV=[['Lixo no chão','Espaço gourmet','img/gourmet.jpg','Recolhido e piso lavado.'],['Piso molhado','Hall de entrada','img/hall.jpg','Piso seco e sinalizado.'],['Falta papel','Banheiro comum','img/banheiro.jpg','Papel reposto e lixeira esvaziada.'],['Espelho sujo','Academia','img/academia.jpg','Espelho limpo e sem marcas.']];let avT=[];
 function aviso(i){const [p,l,img,r]=AV[i];avT.forEach(clearTimeout);avT=[];document.querySelectorAll('[data-av]').forEach((b,j)=>b.setAttribute('aria-pressed',j===i));
  const et=[['Morador',`Leu o QR do local (${l.toLowerCase()}) e avisou: ${p.toLowerCase()}.`,`<img src="${esc(RIMG(img))}" alt="">`],['Zelador','Recebeu o aviso na lista de ocorrências.','<div class="an" id="avsino" data-an="sino" data-manual aria-hidden="true"></div>'],['Equipe',r,'<span class="avok" aria-hidden="true">✓</span>'],['Síndico','Vê no painel o que foi avisado, quem resolveu e quando.','<span class="avok" aria-hidden="true">✓</span>']];
  const o=q('#avpas');o.innerHTML=et.map(([t,d,f])=>`<li><div class="avf">${f}</div><b>${t}</b><p>${esc(d)}</p></li>`).join('');const li=[...o.children],s=q('#avsino'),m=ANI.monta(s);
  li.forEach((x,j)=>avT.push(setTimeout(()=>{x.classList.add('on');if(j===1)m.then(ok=>ok&&!calmo&&ANI.toca(s));if(j===3)q('#avst').textContent=`${p}: avisado pelo morador, recebido pelo zelador e resolvido pela equipe.`},calmo?0:80+j*1100)))}

 /* ---------- teste rápido ---------- */
 const PER=[['Cada ambiente tem uma lista do que precisa ser limpo?','Comece pelo checklist: são 20 ambientes prontos.','#servicos'],['Você sabe a que horas cada local foi limpo hoje?','O QR Code na parede mostra a última limpeza e o responsável.','#qr'],['Alguém confere a limpeza no próprio local?','O zelador aprova ou manda refazer pelo celular.','#experimente'],['O morador tem um jeito simples de avisar um problema?','O aviso sai do QR Code do local, sem cadastro.','#avise'],['Na assembleia, você mostra fotos e números da limpeza?','O índice de 0 a 100 e o PDF com fotos fazem isso.','#indice']],RES=[['Sim',20],['Às vezes',10],['Não',0]];let resp=[];
 function teste(foco){const c=q('#teste'),i=resp.length;
  if(i<PER.length)c.innerHTML=`<div class="tsb" aria-hidden="true">${PER.map((_,j)=>`<i class="${j<i?'ok':j===i?'on':''}"></i>`).join('')}</div><small>Pergunta ${i+1} de ${PER.length}</small><h3 tabindex="-1">${PER[i][0]}</h3><div class="row">${RES.map(([t],j)=>`<button type="button" class="btn" data-ts="${j}">${t}</button>`).join('')}${i?'<button type="button" class="lk" data-tsv>Voltar</button>':''}</div>`;
  else{const t=resp.reduce((s,r)=>s+RES[r][1],0),f=PER.filter((_,j)=>resp[j]);c.innerHTML=`<div class="tsr"><div class="tsn"><b id="tsn">${t}</b><small>de 100</small></div><div><h3 tabindex="-1">${t>=90?'Seu controle da limpeza está ótimo':t>=60?'Você está no caminho, com pontos para fechar':'A limpeza depende demais da memória das pessoas'}</h3>${f.length?`<p>O que mudaria primeiro:</p><ul>${f.map(x=>`<li><a href="${x[2]}">${x[1]}</a></li>`).join('')}</ul>`:'<p>O Raio-X Limpeza junta tudo isso em um lugar só, com histórico e relatório.</p>'}<div class="row"><a class="btn pri" href="#adm/painel" data-act="demo" data-id="adm">Ver a demonstração</a><button type="button" class="btn" data-tsn>Responder de novo</button></div></div></div>`;ANI.conta(q('#tsn'),0,t,1100,String)}
  if(foco){c.querySelector('h3').focus({preventScroll:true});if(!calmo)c.animate([{opacity:0,translate:'24px 0'},{opacity:1,translate:'0 0'}],{duration:380,easing:'cubic-bezier(.16,1,.3,1)'})}}

 document.addEventListener('click',e=>{const t=e.target.closest&&e.target.closest('[data-av],[data-ts],[data-tsv],[data-tsn]');if(!t)return;const d=t.dataset;
  if(d.av)aviso(+d.av);else if(d.ts){resp.push(+d.ts);teste(1)}else if('tsv' in d){resp.pop();teste(1)}else{resp=[];teste(1)}});
 document.addEventListener('input',e=>{if(e.target.id==='etnome'){nome=e.target.value.trim();etiqueta()}});
 let pronto=false;
 function site(){etiqueta();if(pronto)return;pronto=true;lente();umDia();teste();
  q('#avops').innerHTML=AV.map((a,i)=>`<button type="button" class="btn sm" data-av="${i}" aria-pressed="false">${a[0]}</button>`).join('');
  new IntersectionObserver((es,io)=>{if(es.some(e=>e.isIntersecting)){io.disconnect();if(!q('#avpas').children.length)aviso(0)}},{threshold:.4}).observe(q('#avise'))}
 return {site}})();
