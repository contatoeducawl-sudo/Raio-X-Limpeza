/* Interações do site público: faxina guiada, checklist dos ambientes, índice que muda e calculadora.
   Nada daqui grava dados nem mexe na demonstração. Usa as funções da página (servidor/pagina.html) e ANI (app/animacoes.js). */
'use strict';
const INT=(()=>{
 const calmo=matchMedia('(prefers-reduced-motion:reduce)').matches,q=s=>document.querySelector(s);
 const dois=n=>String(n).padStart(2,'0'),real=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});

 /* ---------- faça uma faxina agora ---------- */
 const PASSOS=[['Leia o QR Code','Ele identifica o ambiente e abre o checklist.'],['Limpe o hall','Passe o dedo ou o mouse na foto até tirar a sujeira.'],['Fotografe como ficou','A foto sai carimbada com ambiente, data e hora.'],['O zelador confere','Agora você é o zelador: aprove ou mande refazer.']];
 const fx={p:0,pct:0,ini:0,ult:null,cont:0,nota:82,canto:false};let cv,cx,mini,mx;
 const fase=p=>{fx.p=p;const r=q('#fx');r.dataset.p=p;painel()};
 function painel(){const c=fx.p,fim=c===4;
  q('#fxpassos').innerHTML=PASSOS.map(([t,d],i)=>`<li class="${i<c?'ok':i===c?'on':''}"${i===c?' aria-current="step"':''}><i>${i<c?'✓':i+1}</i><span><b>${t}</b>${i===c?`<small>${i===1&&fx.canto?'O zelador pediu para refazer: faltou o canto direito.':d}</small>`:''}</span></li>`).join('');
  q('#fxacao').innerHTML=c===0?'<button type="button" class="btn pri" data-fx="ler">Ler o QR Code</button>'
   :c===1?'<div class="fxb" role="progressbar" aria-label="Quanto já está limpo" aria-valuemin="0" aria-valuemax="100"><i></i></div><div class="row"><b id="fxpct">0% limpo</b><button type="button" class="lk" data-fx="auto">Limpar por mim</button></div>'
   :c===2?'<button type="button" class="btn pri" data-fx="foto">Tirar a foto</button>'
   :c===3?'<button type="button" class="btn okb" data-fx="aprova">Aprovar</button><button type="button" class="btn" data-fx="refaz">Mandar refazer</button>'
   :`<p class="fxfim"><b>Aprovado!</b> O índice do condomínio subiu para <b id="fxnota">${fx.nota}</b>.</p><div class="row"><a class="btn pri" href="#adm/painel" data-act="demo" data-id="adm">Ver o painel do síndico</a><button type="button" class="btn" data-fx="novo">Fazer de novo</button></div>`;
  if(c===1)barra()}
 const barra=()=>{const b=q('.fxb');if(!b)return;const v=Math.min(100,Math.round(fx.pct));b.firstElementChild.style.width=v+'%';b.setAttribute('aria-valuenow',v);q('#fxpct').textContent=v+'% limpo'};
 const fala=t=>{q('#fxst').textContent=t};
 /* poeira, manchas e pegadas desenhadas por cima da foto */
 function suja(canto){const W=cv.width=800,H=cv.height=600;cx=cv.getContext('2d');const r=rng(canto?7:3);cx.globalCompositeOperation='source-over';cx.clearRect(0,0,W,H);if(canto){cx.save();cx.beginPath();cx.ellipse(640,420,190,170,0,0,7);cx.clip()}
  cx.fillStyle='rgba(122,104,74,.5)';cx.fillRect(0,0,W,H);
  for(let i=0;i<70;i++){const x=r()*W,y=r()*H,R=20+r()*90,g=cx.createRadialGradient(x,y,0,x,y,R);g.addColorStop(0,`rgba(${80+r()*30|0},${66+r()*24|0},${44+r()*18|0},${.16+r()*.3})`);g.addColorStop(1,'rgba(90,74,50,0)');cx.fillStyle=g;cx.fillRect(x-R,y-R,2*R,2*R)}
  for(let i=0;i<500;i++){cx.fillStyle=`rgba(60,48,32,${.15+r()*.4})`;cx.beginPath();cx.arc(r()*W,r()*H,.6+r()*2.2,0,7);cx.fill()}
  [[250,560,.5],[310,500,.45],[390,520,.55],[440,455,.5],[530,480,.6],[580,410,.55],[660,440,.6]].forEach(([x,y,a],i)=>{cx.save();cx.translate(x,y);cx.rotate(a+.5);cx.fillStyle='rgba(58,44,28,.55)';cx.beginPath();cx.ellipse(0,-12,10,17,0,0,7);cx.fill();cx.beginPath();cx.ellipse(0,15,8,9,0,0,7);cx.fill();cx.restore()});
  if(canto)cx.restore();fx.ini=soma();fx.pct=0;fx.ult=null;cv.style.opacity=1}
 function soma(){mx.clearRect(0,0,48,36);mx.drawImage(cv,0,0,48,36);const d=mx.getImageData(0,0,48,36).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i];return s}
 function passa(x,y){cx.globalCompositeOperation='destination-out';cx.lineCap='round';cx.lineJoin='round';const u=fx.ult||[x-.1,y];cx.strokeStyle='rgba(0,0,0,.55)';cx.lineWidth=130;cx.beginPath();cx.moveTo(...u);cx.lineTo(x,y);cx.stroke();cx.strokeStyle='#000';cx.lineWidth=92;cx.stroke();fx.ult=[x,y];
  if(++fx.cont%4===0)mede()}
 function mede(){if(fx.p!==1)return;/* 90% da sujeira fora já conta como limpo */fx.pct=(1-soma()/fx.ini)/.9*100;barra();if(fx.pct>=100)limpo()}
 function limpo(){if(fx.p!==1)return;fx.p=1.5;cv.style.opacity=0;q('#fxrodo').hidden=true;ANI.brilha(q('#fxfoto'));fala('Hall limpo. Agora tire a foto.');setTimeout(()=>fase(2),calmo?0:700)}
 function sozinho(){if(fx.p!==1||fx.auto)return;if(calmo)return limpo();fx.auto=1;fx.ult=null;q('#fxrodo').hidden=true;let i=0;const n=90,f=()=>{if(fx.p!==1){fx.auto=0;return}const t=i/n,l=Math.floor(t*6),k=t*6-l;passa((l%2?1-k:k)*800,50+Math.min(l,5)*100);if(++i<=n)requestAnimationFrame(f);else{fx.auto=0;limpo()}};f()}
 function ponto(e){const r=cv.getBoundingClientRect();return [(e.clientX-r.left)/r.width*800,(e.clientY-r.top)/r.height*600]}
 const carimbo=()=>{const d=new Date();return `Hall de entrada · ${dois(d.getDate())}/${dois(d.getMonth()+1)}/${d.getFullYear()} ${dois(d.getHours())}:${dois(d.getMinutes())}`};
 const F={
  ler(b){b.disabled=true;const l=q('#fxler');ANI.monta(l).then(ok=>{if(ok&&!calmo)ANI.toca(l);setTimeout(()=>{fx.canto=false;fala('QR lido: Hall de entrada. Limpe a foto.');fase(1);dica()},ok&&!calmo?1800:0)})},
  auto(){sozinho()},
  foto(){const f=q('#fxfoto');q('#fxsel').textContent=carimbo();if(!calmo)q('#fxflash').animate([{opacity:0},{opacity:.95,offset:.15},{opacity:0}],{duration:700});f.classList.add('tirada');fala('Foto enviada para a conferência.');fase(3)},
  aprova(){const c=q('#fxcar');c.hidden=false;ANI.monta(c).then(ok=>{if(ok&&!calmo)ANI.toca(c)});const de=fx.nota;fx.nota=Math.min(98,de+8);fase(4);ANI.conta(q('#fxnota'),de,fx.nota,1200,String);fala(`Aprovado. O índice subiu para ${fx.nota}.`)},
  refaz(){q('#fxfoto').classList.remove('tirada');fx.canto=true;suja(true);fala('O zelador pediu para refazer o canto direito.');fase(1);dica()},
  novo(){q('#fxfoto').classList.remove('tirada');q('#fxcar').hidden=true;if(fx.nota>=98)fx.nota=82;suja(false);fx.canto=false;fase(0);const l=q('#fxler');if(l._m&&!calmo)ANI.para(l);fala('')}};
 function dica(){const d=q('#fxrodo');if(calmo)return;d.hidden=false;ANI.monta(d).then(ok=>ok&&ANI.toca(d))}
 function faxina(){cv=q('#fxcv');mini=document.createElement('canvas');mini.width=48;mini.height=36;mx=mini.getContext('2d',{willReadFrequently:true});
  q('#fxqr').innerHTML=qrSVG(BASE()+'#site');suja(false);fase(0);let baixo=false;
  /* no mouse basta passar por cima; no toque, arrastar */
  cv.addEventListener('pointerdown',e=>{if(fx.p!==1||fx.auto)return;baixo=true;fx.ult=null;q('#fxrodo').hidden=true;try{cv.setPointerCapture(e.pointerId)}catch(_){}passa(...ponto(e))});
  cv.addEventListener('pointermove',e=>{const a=q('#fxpano');if(e.pointerType==='mouse'){const r=cv.getBoundingClientRect();a.style.left=e.clientX-r.left+'px';a.style.top=e.clientY-r.top+'px'}if(fx.p!==1||fx.auto||!(baixo||e.pointerType==='mouse'))return;q('#fxrodo').hidden=true;passa(...ponto(e))});
  const solta=()=>{baixo=false;fx.ult=null;mede()};['pointerup','pointercancel','pointerleave'].forEach(t=>cv.addEventListener(t,solta));
  q('#fx').addEventListener('click',e=>{const b=e.target.closest('[data-fx]');if(b)F[b.dataset.fx](b)})}

 /* ---------- ambientes: o checklist abre ao toque ---------- */
 function ambiente(n){const m=MODELOS.find(x=>x.n===n);if(!m)return;
  modal(m.n,`<img class="amimg" src="${esc(RIMG(m.img))}" alt=""><p class="mut" style="margin:12px 0 4px">É isto que a equipe vê ao ler o QR Code. Marque os itens para experimentar.</p>${m.rots.map(([nome,cat,f,itens])=>`<section class="amr"><h3>${ciHTML(cat,1)}<span>${esc(nome)}<small>${esc(freqT(f))}</small></span><em>0 de ${itens.length}</em></h3><div class="fxb"><i></i></div>${itens.map(t=>`<label><input type="checkbox" class="amck"><span>${esc(t)}</span></label>`).join('')}</section>`).join('')}`)}
 document.addEventListener('change',e=>{if(!e.target.classList.contains('amck'))return;const s=e.target.closest('.amr'),t=s.querySelectorAll('.amck'),n=[...t].filter(c=>c.checked).length,todos=n===t.length;s.querySelector('em').textContent=todos?'Pronto ✓':`${n} de ${t.length}`;s.classList.toggle('feito',todos);s.querySelector('.fxb i').style.width=n/t.length*100+'%'});
 document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('#ambgrid figure')){e.preventDefault();ambiente(e.target.dataset.amv)}});

 /* ---------- índice: o visitante muda a situação e a nota responde ---------- */
 const IDX=[['Hall','ok'],['Elevadores','ok'],['Banheiros','ok'],['Academia','ress'],['Piscina','conf'],['Garagem','ok']],ORD=['ok','ress','conf','ref','nf'];let mexeu=false;
 const nota=()=>Math.round(IDX.reduce((s,x)=>s+SCORE[x[1]],0)/IDX.length*100);
 const indice=()=>{q('#idx').innerHTML=IDX.map(([n,s],i)=>`<button type="button" data-idx="${i}"><b>${n}</b>${stChip(s)}</button>`).join('')};
 function medidor(de){q('#idxn').textContent='Nota '+nota();q('#sitegauge').innerHTML=`<h3 style="margin:0 0 4px">Seu teste</h3><small>6 limpezas de hoje</small>${gauge2(nota())}`;ANI.ponteiro(q('#sitegauge'),de)}
 function troca(i){const de=mexeu?nota():+(q('#sitegauge .v')||{}).textContent||0;IDX[i][1]=ORD[(ORD.indexOf(IDX[i][1])+1)%ORD.length];mexeu=true;indice();q(`[data-idx="${i}"]`).focus();medidor(de)}

 /* ---------- calculadora: mesma conta de servidor/produtos.mjs ---------- */
 const FX=[[100,69.9,'até 100 unidades'],[200,99.9,'de 101 a 200 unidades'],[1/0,129.9,'acima de 200 unidades']];
 function conta(){const t=+q('#ctor').value,u=+q('#cuni').value,adm=q('#cadm').checked,k=FX.findIndex(f=>u<=f[0]),f=FX[k],cheio=Math.round(f[1]*100)*t,pct=!adm?0:t>=20?20:t>=10?15:t>=5?10:0,desc=Math.round(cheio*pct/100);
  q('#ctorv').textContent=t;q('#cuniv').textContent=u>300?'mais de 300':u;
  q('#cres').innerHTML=`<li><span>${t} ${t>1?'torres':'torre'} ${f[2]}</span><em>${t} × ${real(f[1])}</em></li>${pct?`<li><span>Desconto de administradora (${pct}%)</span><em>− ${real(desc/100)}</em></li>`:adm?'<li><span>Desconto de administradora</span><em>a partir de 5 torres</em></li>':''}<li class="t"><span>Total por mês</span><em>${real((cheio-desc)/100)}</em></li>`;
  document.querySelectorAll('#planos .plans article').forEach((a,i)=>a.classList.toggle('sua',i===k))}

 /* ---------- menu que acompanha a rolagem ---------- */
 function menu(){const l=[...document.querySelectorAll('#snav a')],s=l.map(a=>q(a.getAttribute('href'))),p=q('#lido');let n=0;
  const f=()=>{n=0;if(q('#site').hidden){p.style.transform='scaleX(0)';return}const y=innerHeight*.35;let a=-1;s.forEach((x,i)=>{if(x&&x.getBoundingClientRect().top<=y)a=i});l.forEach((x,i)=>x.classList.toggle('on',i===a));const d=document.documentElement;p.style.transform=`scaleX(${Math.min(1,scrollY/Math.max(1,d.scrollHeight-innerHeight))})`};
  const g=()=>{if(!n)n=requestAnimationFrame(f)};addEventListener('scroll',g,{passive:true});addEventListener('hashchange',g);f()}

 document.addEventListener('click',e=>{const t=e.target.closest&&e.target;if(!t)return;const i=t.closest('[data-idx]');if(i)return troca(+i.dataset.idx);const a=t.closest('#ambgrid figure');if(a)ambiente(a.dataset.amv)});
 document.addEventListener('input',e=>{if(/^c(tor|uni|adm)$/.test(e.target.id))conta()});
 let pronto=false;
 /* a página redesenha o site a cada minuto: monta uma vez e preserva o que a pessoa mexeu */
 function site(){if(mexeu)medidor(nota());if(pronto)return;pronto=true;faxina();indice();conta();menu()}
 return {site}})();
