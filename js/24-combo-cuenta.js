/* Partida Doble · Buscador en los desplegables de cuentas contables.
   Un <select class="cta-busca"> se muestra como un campo de texto con lista: al escribir se
   filtra por código o por nombre (por ejemplo "pro" deja 2101002 Proveedores y "2101" también).
   El select original queda oculto y sigue guardando el valor, así todo lo que lo lee o escucha
   su cambio funciona igual que antes. Se engancha solo en render() (50-render.js). */

/* Opciones que calzan con todo lo escrito, sin distinguir tildes ni mayúsculas.
   Cada opción es {v: valor, t: texto}. */
function ctaBuscar(opciones, texto){
  const toks=norm(texto).split(/\s+/).filter(Boolean);
  if(!toks.length)return opciones.slice();
  return opciones.filter(o=>{const hay=norm(String(o.v||'')+' '+String(o.t||''));return toks.every(t=>hay.indexOf(t)>=0)});
}

/* Valor de la opción que calza exacto con lo escrito: por código, por el texto completo o por
   el nombre sin el código. Sirve para confirmar al salir del campo. */
function ctaExacta(opciones, texto){
  const q=norm(texto);if(!q)return '';
  const iguales=opciones.filter(o=>norm(o.v)===q||norm(o.t)===q);
  if(iguales.length===1)return iguales[0].v;
  if(iguales.length>1)return '';
  const nombre=o=>{const t=String(o.t||'').trim(),v=String(o.v||'');return (v&&t.indexOf(v)===0)?t.slice(v.length).trim():t};
  const porNom=opciones.filter(o=>norm(nombre(o))===q);
  return porNom.length===1?porNom[0].v:'';
}

const CTA_CB={sel:null,inp:null,lista:null,vis:[],hi:-1,abierto:false,guardia:0};
function ctaCbEsc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function ctaCbOpciones(sel){const out=[];for(let i=0;i<sel.options.length;i++){const o=sel.options[i];out.push({v:String(o.value),t:String(o.textContent||'').trim()})}return out}
function ctaCbOpcHtml(o){
  const t=String(o.t||''),v=String(o.v||'');
  if(v&&t.indexOf(v)===0&&t.length>v.length)return `<span class="cod">${ctaCbEsc(v)}</span>${ctaCbEsc(t.slice(v.length).trim())}`;
  return ctaCbEsc(t);
}
function ctaCbSelDe(inp){const id=inp&&inp.dataset?inp.dataset.sel:'';return id?document.getElementById(id):null}

function ctaCbEngancharLista(L){
  if(L.dataset.cbWired==='1')return;L.dataset.cbWired='1';
  /* mousedown sin efecto: el campo no pierde el foco y el clic llega completo a la opción. */
  L.addEventListener('mousedown',e=>{e.preventDefault()});
  L.addEventListener('click',e=>{
    const op=e.target&&e.target.closest?e.target.closest('.cta-cb-op'):null;
    if(!op||!CTA_CB.sel)return;
    const o=CTA_CB.vis[+op.dataset.i];if(o)ctaCbElegir(CTA_CB.sel,o.v);
  });
  L.addEventListener('mousemove',e=>{
    const op=e.target&&e.target.closest?e.target.closest('.cta-cb-op'):null;if(!op)return;
    const i=+op.dataset.i;if(i!==CTA_CB.hi){CTA_CB.hi=i;ctaCbMarcar()}
  });
}
function ctaCbLista(){
  if(CTA_CB.lista&&document.body.contains(CTA_CB.lista))return CTA_CB.lista;
  const d=document.createElement('div');d.id='cta-cb-lista';d.className='cta-cb-lista';d.setAttribute('role','listbox');d.hidden=true;
  document.body.appendChild(d);ctaCbEngancharLista(d);CTA_CB.lista=d;return d;
}
function ctaCbUbicar(){
  const L=CTA_CB.lista,inp=CTA_CB.inp;if(!L||!inp)return;
  const r=inp.getBoundingClientRect();
  const ancho=Math.min(Math.max(r.width,280),Math.max(220,window.innerWidth-16));
  L.style.left=Math.min(Math.max(8,r.left),Math.max(8,window.innerWidth-ancho-8))+'px';
  L.style.width=ancho+'px';
  L.style.top=(r.bottom+3)+'px';
  const alto=L.offsetHeight||0;
  if(r.bottom+3+alto>window.innerHeight-8&&r.top-3-alto>8)L.style.top=(r.top-3-alto)+'px';
}
function ctaCbVer(){
  const L=CTA_CB.lista;if(!L||!L.querySelector)return;
  const hi=L.querySelector('.cta-cb-op.hi');if(!hi)return;
  const top=hi.offsetTop,bot=top+hi.offsetHeight;
  if(top<L.scrollTop)L.scrollTop=top;else if(bot>L.scrollTop+L.clientHeight)L.scrollTop=bot-L.clientHeight;
}
function ctaCbMarcar(){
  const L=CTA_CB.lista;if(!L||!L.querySelectorAll)return;
  L.querySelectorAll('.cta-cb-op').forEach((el,i)=>el.classList.toggle('hi',i===CTA_CB.hi));
  ctaCbVer();
}
function ctaCbPintarLista(){
  const L=CTA_CB.lista;if(!L)return;
  const vis=CTA_CB.vis,actual=CTA_CB.sel?String(CTA_CB.sel.value):'';
  L.innerHTML=vis.length
    ?vis.map((o,i)=>`<div class="cta-cb-op${i===CTA_CB.hi?' hi':''}${o.v===actual?' sel':''}" role="option" data-i="${i}" title="${ctaCbEsc(o.t)}">${ctaCbOpcHtml(o)}</div>`).join('')
    :'<div class="cta-cb-vacio">Ninguna cuenta calza con lo escrito</div>';
  L.hidden=false;
  ctaCbUbicar();
  ctaCbVer();
}
function ctaCbAbrir(sel,inp,texto){
  const L=ctaCbLista();
  const ops=ctaCbOpciones(sel);
  const vis=ctaBuscar(ops,texto||'');
  CTA_CB.sel=sel;CTA_CB.inp=inp;CTA_CB.vis=vis;CTA_CB.abierto=true;
  inp.setAttribute('aria-expanded','true');
  let hi=vis.findIndex(o=>o.v===String(sel.value));
  if(hi<0&&String(texto||'').trim()!=='')hi=vis.length?0:-1;
  CTA_CB.hi=hi;
  ctaCbPintarLista();
}
function ctaCbCerrar(){
  if(CTA_CB.lista)CTA_CB.lista.hidden=true;
  if(CTA_CB.inp&&CTA_CB.inp.setAttribute)CTA_CB.inp.setAttribute('aria-expanded','false');
  CTA_CB.sel=null;CTA_CB.inp=null;CTA_CB.vis=[];CTA_CB.hi=-1;CTA_CB.abierto=false;
}
function ctaCbMover(dir){
  const n=CTA_CB.vis.length;if(!n)return;
  let i=CTA_CB.hi+dir;if(i<0)i=n-1;if(i>=n)i=0;
  CTA_CB.hi=i;ctaCbMarcar();
}
/* Escribe en el campo visible el texto de la opción que tiene elegida el select oculto. */
function ctaCbPintar(sel){
  const inp=document.getElementById('cb-'+sel.id);if(!inp)return;
  const o=sel.options[sel.selectedIndex];
  inp.value=o?String(o.textContent||'').trim():'';
}
/* Mantiene el texto visible al día cuando otro código cambia el select (p. ej. una regla por RUT). */
function ctaComboSync(sel){if(sel&&sel.dataset&&sel.dataset.cb==='1')ctaCbPintar(sel)}
function ctaCbElegir(sel,code){
  const cambia=String(sel.value)!==String(code);
  sel.value=code;
  ctaCbPintar(sel);
  ctaCbCerrar();
  CTA_CB.guardia=Date.now()+600;
  if(cambia){
    sel.dispatchEvent(new Event('input',{bubbles:true}));
    sel.dispatchEvent(new Event('change',{bubbles:true}));
  }
}
function ctaCbSalir(inp){
  const sel=ctaCbSelDe(inp);if(!sel)return;
  const v=ctaExacta(ctaCbOpciones(sel),inp.value);
  if(v&&v!==String(sel.value)){ctaCbElegir(sel,v);return}
  ctaCbCerrar();
  ctaCbPintar(sel);
}

/* Convierte cada select.cta-busca de la vista en campo con lista. Los deshabilitados (solo
   lectura) quedan como estaban. Se llama en cada render(), al final de pintar la vista. */
function ctaCombos(){
  const cont=document.getElementById('view');if(!cont||!cont.querySelectorAll)return;
  ctaCbCerrar();
  const sels=cont.querySelectorAll('select.cta-busca');
  for(const sel of sels){
    if(sel.dataset.cb==='1'||sel.disabled||!sel.id)continue;
    sel.dataset.cb='1';
    const wrap=document.createElement('span');wrap.className='cta-cb';
    const inp=document.createElement('input');
    inp.type='text';inp.id='cb-'+sel.id;inp.className='cta-cb-in';inp.dataset.sel=sel.id;
    inp.autocomplete='off';inp.spellcheck=false;inp.placeholder='Escribe código o nombre';
    inp.setAttribute('role','combobox');inp.setAttribute('aria-expanded','false');
    inp.setAttribute('aria-autocomplete','list');inp.setAttribute('aria-label','Buscar cuenta por código o nombre');
    const flecha=document.createElement('span');flecha.className='cta-cb-flecha';flecha.setAttribute('aria-hidden','true');flecha.textContent='▾';
    sel.parentNode.insertBefore(wrap,sel);
    wrap.appendChild(inp);wrap.appendChild(flecha);wrap.appendChild(sel);
    sel.hidden=true;sel.style.display='none';
    ctaCbPintar(sel);
  }
}

document.addEventListener('focusin',e=>{
  const inp=e.target;
  if(!inp||!inp.classList||!inp.classList.contains('cta-cb-in'))return;
  const sel=ctaCbSelDe(inp);if(!sel)return;
  if(Date.now()<CTA_CB.guardia)return;
  ctaCbAbrir(sel,inp,'');
  try{inp.select()}catch(_){}
});
document.addEventListener('input',e=>{
  const inp=e.target;
  if(!inp||!inp.classList||!inp.classList.contains('cta-cb-in'))return;
  const sel=ctaCbSelDe(inp);if(!sel)return;
  ctaCbAbrir(sel,inp,inp.value);
});
document.addEventListener('keydown',e=>{
  const inp=e.target;
  if(!inp||!inp.classList||!inp.classList.contains('cta-cb-in'))return;
  const sel=ctaCbSelDe(inp);if(!sel)return;
  const ab=CTA_CB.abierto&&CTA_CB.inp===inp;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
    e.preventDefault();
    if(!ab){ctaCbAbrir(sel,inp,inp.value);return}
    ctaCbMover(e.key==='ArrowDown'?1:-1);
  }else if(e.key==='Enter'){
    if(ab&&CTA_CB.hi>=0&&CTA_CB.vis[CTA_CB.hi]){e.preventDefault();ctaCbElegir(sel,CTA_CB.vis[CTA_CB.hi].v)}
  }else if(e.key==='Escape'){
    if(ab){e.preventDefault();ctaCbCerrar();ctaCbPintar(sel)}
  }else if(e.key==='Tab'){if(ab)ctaCbCerrar()}
});
document.addEventListener('focusout',e=>{
  const inp=e.target;
  if(!inp||!inp.classList||!inp.classList.contains('cta-cb-in'))return;
  ctaCbSalir(inp);
});
document.addEventListener('click',e=>{
  const t=e.target;
  if(CTA_CB.abierto&&t&&t.closest&&!t.closest('#cta-cb-lista')&&!t.closest('.cta-cb-in'))ctaCbCerrar();
  const inp=t&&t.closest?t.closest('.cta-cb-in'):null;
  if(inp){
    if(CTA_CB.abierto&&CTA_CB.inp===inp)return;
    const sel=ctaCbSelDe(inp);if(sel)ctaCbAbrir(sel,inp,'');
  }
});
if(typeof window!=='undefined'&&window.addEventListener){
  window.addEventListener('resize',()=>{if(CTA_CB.abierto)ctaCbUbicar()});
  window.addEventListener('scroll',()=>{if(CTA_CB.abierto)ctaCbUbicar()},true);
}
