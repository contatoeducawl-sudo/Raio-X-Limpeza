/* Animações do site. Os desenhos (img/anim/*.svg) foram feitos no SVGator e exportados só com CSS:
   ficam no nosso servidor e não chamam nada de fora. Este arquivo decide quando cada um toca.
   Quem pede menos movimento no aparelho (prefers-reduced-motion) vê tudo parado, já na posição final. */
'use strict';
const ANI=(()=>{
 const V='1',calmo=matchMedia('(prefers-reduced-motion:reduce)').matches;
 const $=s=>document.querySelector(s),todos=s=>[...document.querySelectorAll(s)];
 const sobe='cubic-bezier(.16,1,.3,1)',feitos=new Set(),vigiados=new WeakSet(),arq={};
 const pega=n=>arq[n]||(arq[n]=window.ANIM?Promise.resolve(window.ANIM[n]):fetch(`img/anim/${n}.svg?v=${V}`).then(r=>{if(!r.ok)throw Error(n);return r.text()}));
 const linhas=el=>el.getAnimations({subtree:true}).filter(a=>a.animationName);
 const para=el=>linhas(el).forEach(a=>{a.pause();a.currentTime=0});
 const toca=el=>linhas(el).forEach(a=>{a.currentTime=0;a.play()});
 const tocando=el=>linhas(el).some(a=>a.playState==='running');
 const fim=el=>linhas(el).forEach(a=>{try{a.finish()}catch(e){a.cancel()}});
 /* coloca o desenho no lugar; se o arquivo não chegar, fica o ícone parado que já está na página */
 const monta=el=>el._m||(el._m=pega(el.dataset.an).then(t=>{el.innerHTML=t;el.classList.add('pronto');calmo?fim(el):para(el);return el},()=>null));
 const ao=(el,f,op)=>{const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){io.disconnect();f(el)}}),op);io.observe(el)};
 const cada=(s,f)=>todos(s).forEach(el=>{if(!vigiados.has(el)){vigiados.add(el);f(el)}});

 /* números que sobem até o valor */
 function conta(el,de,ate,ms,fmt){if(calmo||de===ate)return;const t0=performance.now();const q=t=>{const p=Math.min(1,(t-t0)/ms),v=de+(ate-de)*(1-Math.pow(1-p,3));el.textContent=fmt(p<1?Math.round(v):ate);if(p<1&&el.isConnected)requestAnimationFrame(q)};q(t0)}

 /* raio-x passando na foto do condomínio: cada número acende quando o feixe chega nele */
 const pinos=new Set();
 function feixe(){const v=$('#varre');if(!v||!v._ok)return;pinos.forEach(a=>a.cancel());pinos.clear();const ref=linhas(v)[0];if(!ref)return;
  todos('#plan .hpin').forEach(p=>{const y=parseFloat(p.style.top)*6,x=(y+130)/890;/* inverso aproximado da curva de ida */const s=x<.5?Math.sqrt(x/2):1-Math.sqrt((1-x)/2),o=(600+3400*s)/7000;
   const a=p.animate([{scale:1,offset:0},{scale:1,offset:Math.max(0,o-.015)},{scale:1.32,offset:o+.015,easing:sobe},{scale:1,offset:Math.min(1,o+.13)},{scale:1,offset:1}],{duration:7000,iterations:Infinity});
   a.currentTime=ref.currentTime;if(ref.playState!=='running')a.pause();pinos.add(a)})}
 function varredura(v){monta(v).then(ok=>{if(!ok)return;if(calmo){v.remove();return}v._ok=1;
  new IntersectionObserver(es=>{const on=es[es.length-1].isIntersecting;linhas(v).forEach(a=>on?a.play():a.pause());if(on)feixe();else pinos.forEach(a=>a.pause())},{threshold:.15}).observe(v);
  new MutationObserver(feixe).observe($('#plan'),{childList:true})})}

 /* brilho de limpo: um desenho só, que vai para a foto apontada */
 let br=null,ultimo=null;
 function brilha(c){if(calmo||!c||(br&&br.isConnected&&ultimo===c&&tocando(br)))return;if(!br){br=document.createElement('div');br.className='an brilho';br.dataset.an='brilho';br.setAttribute('aria-hidden','true')}
  monta(br).then(ok=>{if(!ok||!c.isConnected)return;const f=c.querySelector('img'),s=br.style;ultimo=c;
   if(f){s.left=f.offsetLeft+'px';s.top=f.offsetTop+'px';s.width=f.offsetWidth+'px';s.height=f.offsetHeight+'px'}else{s.left=s.top='0';s.width=s.height='100%'}
   const d=br.querySelector('svg');d.setAttribute('preserveAspectRatio','xMaxYMin slice');c.appendChild(br);toca(br)})}
 const FOTO='.svc .im,.ambs figure,.who4 article,.qrph';
 document.addEventListener('pointerover',e=>{const c=e.target.closest&&e.target.closest(FOTO),de=e.relatedTarget;if(c&&!(de&&c.contains(de)))brilha(c);
  const g=e.target.closest&&e.target.closest('.flow article,.top .logo');if(g&&!(de&&g.contains(de))){const a=g.querySelector('.an');if(a&&a._m&&!calmo&&!tocando(a))toca(a)}});

 /* leitura do QR: a etiqueta é lida e a página da área abre no celular ao lado */
 let lendo=0;
 function leitura(clique){const l=$('#leitura'),f=$('#phone');if(!l||!f||lendo)return;lendo=1;const bt=$('#lerqr'),pronto=()=>{f.classList.remove('lendo');
   if(!calmo)[...f.children].forEach((c,i)=>c.animate([{opacity:0,transform:'translateY(22px)'},{opacity:1,transform:'none'}],{duration:520,delay:i*70,easing:sobe,fill:'backwards'}));
   if(clique){$('#lerst').textContent='QR lido. A página da piscina abriu no celular.';const r=f.getBoundingClientRect();if(r.top>innerHeight*.75||r.bottom<80)f.closest('.phone').scrollIntoView({behavior:calmo?'auto':'smooth',block:'center'})}
   setTimeout(()=>{if(!calmo&&l._m)para(l);lendo=0;bt.disabled=false},calmo?0:1900)};
  bt.disabled=true;$('#lerst').textContent='';(calmo?Promise.resolve():monta(l)).then(ok=>{if(!ok)return pronto();f.classList.add('lendo');toca(l);setTimeout(pronto,1750)})}
 document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('#lerqr'))leitura(true)});

 /* índice de limpeza: ponteiro sai do zero */
 function ponteiro(c,de=0){const g=c.querySelector('.gauge2');if(calmo||!g)return;const n=g.querySelector('.v'),l=g.querySelector('line'),v=+n.textContent;if(!l||isNaN(v))return;
  l.style.transformOrigin='150px 150px';l.animate([{transform:`rotate(${1.8*(de-v)}deg)`},{transform:'rotate(0deg)'}],{duration:de?800:1500,easing:'cubic-bezier(.3,1.25,.5,1)'});conta(n,de,v,de?700:1300,String)}

 /* chamada pela página sempre que o site é desenhado */
 function site(){
  cada('.an[data-an]:not(.brilho):not([data-manual])',el=>{const n=el.dataset.an;
   if(n==='varredura')return varredura(el);
   if(n==='leitura')return calmo?0:ao(el,()=>monta(el).then(()=>ao(el,()=>leitura(false),{threshold:.9})),{rootMargin:'300px'});
   ao(el,()=>monta(el).then(ok=>{if(ok&&!calmo)ao(el,()=>setTimeout(toca,(+el.dataset.ordem||0)*260,el),{threshold:.9})}),{rootMargin:'300px'})});
  if(calmo)return;
  const uma=(k,s,f,op)=>{if(!feitos.has(k))cada(s,el=>ao(el,()=>{if(feitos.has(k))return;feitos.add(k);f(el)},op))};
  uma('num','#stats',el=>el.querySelectorAll('b').forEach(b=>{const m=/^(\d+)(\D*)$/.exec(b.textContent);if(m)conta(b,0,+m[1],1100,v=>v+m[2])}),{threshold:.6});
  uma('gauge','#sitegauge',el=>ponteiro(el),{threshold:.6});
  /* os blocos sobem de leve quando aparecem */
  [['#como .flow'],['#svcgrid','article'],['#ambgrid','figure'],['#perfis .who4','article'],['#sim'],['#planos .plans','article']].forEach(([s,f])=>uma('sobe'+s,s,el=>(f?[...el.querySelectorAll(f)]:[el]).forEach((c,i)=>c.animate([{opacity:0,translate:'0 26px'},{opacity:1,translate:'0 0'}],{duration:700,delay:Math.min(i,7)*70,easing:sobe,fill:'backwards'})),{threshold:0}));
  /* no celular não existe passar o mouse: as fotos brilham quando chegam na tela */
  if(matchMedia('(hover:none)').matches)cada('.svc .im,.who4 article',el=>{const k='br'+(el.textContent||'').slice(0,30);if(!feitos.has(k))ao(el,()=>{if(feitos.has(k))return;feitos.add(k);setTimeout(brilha,250,el)},{threshold:.8})})}

 /* simulador: barras e números vão do valor antigo para o novo */
 const medidas=()=>({n:todos('#sim .big4 b').map(b=>+b.textContent.replace(/\D/g,'')),b:Object.fromEntries(todos('#sim .cbar').map(c=>[c.firstElementChild.textContent,c.querySelector('i').style.width]))});
 function simula(a){if(calmo||!a.n.length)return;todos('#sim .big4 b').forEach((b,i)=>conta(b,a.n[i],+b.textContent.replace(/\D/g,''),450,v=>v.toLocaleString('pt-BR')));
  todos('#sim .cbar').forEach(c=>{const i=c.querySelector('i'),de=a.b[c.firstElementChild.textContent]||'0%';if(de!==i.style.width)i.animate([{width:de},{width:i.style.width}],{duration:450,easing:sobe})})}
 return {site,medidas,simula,monta,toca,para,conta,brilha,ponteiro}})();
