/* Partida Doble · Cálculo de reportes: libro mayor, balance de 8 columnas y estados financieros. */
function balance8(){const [,h]=rango();const {m,prev}=acumulados(h,S.anio);const rows=[];
 for(const c of Object.keys(m).sort()){const v=m[c];const x=cm()[c]||{nombre:'Cuenta no encontrada',grupo:'AC'};const s=v.debe-v.haber;const res=RES.has(x.grupo);
  rows.push({c,n:x.nombre,d:v.debe,h:v.haber,sd:s>0?s:0,sa:s<0?-s:0,ac:!res&&s>0?s:0,pa:!res&&s<0?-s:0,pe:res&&s>0?s:0,ga:res&&s<0?-s:0})}
 const ps=prev.debe-prev.haber;if(Math.round(prev.debe)||Math.round(prev.haber))rows.push({c:'—',n:'Resultados de ejercicios anteriores sin cerrar',d:prev.debe,h:prev.haber,sd:ps>0?ps:0,sa:ps<0?-ps:0,ac:ps>0?ps:0,pa:ps<0?-ps:0,pe:0,ga:0});
 const T={};for(const k of ['d','h','sd','sa','ac','pa','pe','ga'])T[k]=sum(rows,r=>r[k]);const res=T.ga-T.pe;return{rows,T,res}}

function eeffData(){const [d,h]=rango();const A=acumulados(h,S.anio).m;const M=S.mes?acumulados(h,S.anio,d).m:null;const prev=acumulados(h,S.anio).prev;
 const cc=centroFiltroVal(S.eeffCc);
 const Af=cc===undefined?null:acumulados(h,S.anio,undefined,cc).m;
 const Mf=cc===undefined?null:(S.mes?acumulados(h,S.anio,d,cc).m:null);
 const bal=(map,c,deud)=>{const v=map[c];if(!v)return 0;return deud?v.debe-v.haber:v.haber-v.debe};
 const cuentasG=g=>plan().filter(c=>c.grupo===g&&A[c.codigo]);
 const cuentasGf=g=>{const X=Af||A;return plan().filter(c=>c.grupo===g&&X[c.codigo])};
 return{A,M,prev,bal,cuentasG,cuentasGf,Af,Mf,ccFiltro:cc}}
/* ---- Resultados por centro de costo ---- */
/* Matriz de cuentas de resultado por centro en el período elegido. Valor con signo de
   resultado: ingresos suman (+) y costos, gastos e impuesto restan (-). */
function centrosResumen(){
 const [d,h]=rango();const cs=centrosDe();const orden=cs.map(c=>String(c.codigo));
 const acc={};const movCC={};let haySin=false;
 for(const a of asientos()){
  if(a.fecha<d||a.fecha>h)continue;if(a.origen&&a.origen.kind==='cierre')continue;
  for(const l of a.lineas||[]){const c=cm()[l.cuenta];if(!c||!RES.has(c.grupo))continue;
   const v=(+l.haber||0)-(+l.debe||0);if(!v)continue;const cc=l.cc?String(l.cc):'';if(!cc)haySin=true;movCC[cc]=true;
   const row=acc[l.cuenta]||(acc[l.cuenta]={});row[cc]=(row[cc]||0)+v}}
 const grupos=['ING','COS','GAS','IMP'];
 const cols=orden.filter(k=>{const c=cs.find(x=>String(x.codigo)===k);return c&&(c.activo!==false||movCC[k])});
 for(const k of Object.keys(movCC))if(k&&!orden.includes(k))cols.push(k);
 if(haySin)cols.push('');
 const cuentas=Object.keys(acc).sort((a,b)=>{const ga=grupos.indexOf((cm()[a]||{}).grupo),gb=grupos.indexOf((cm()[b]||{}).grupo);return (ga<0?9:ga)-(gb<0?9:gb)||a.localeCompare(b)});
 const filas=cuentas.map(k=>{const vals={};let total=0;for(const col of cols){const v=acc[k][col]||0;vals[col]=v;total+=v}return{cuenta:k,nombre:ctaNom(k),grupo:(cm()[k]||{}).grupo,vals,total}});
 const bloques=grupos.map(g=>{const fs=filas.filter(f=>f.grupo===g);if(!fs.length)return null;
  const sub={vals:{},total:0};for(const col of cols){const v=sum(fs,f=>f.vals[col]||0);sub.vals[col]=v;sub.total+=v}
  return{grupo:g,titulo:GRUPOS[g],filas:fs,sub}}).filter(Boolean);
 const porCol={};for(const col of cols){let ing=0,gas=0,res=0;
  for(const f of filas){const v=f.vals[col]||0;if(!v)continue;if(f.grupo==='ING')ing+=v;else gas+=-v;res+=v}
  porCol[col]={ing,gas,res}}
 const totIng=sum(cols,c=>porCol[c].ing),totGas=sum(cols,c=>porCol[c].gas),totRes=totIng-totGas;
 for(const col of cols)porCol[col].pct=totGas?porCol[col].gas/totGas:0;
 return{cols,filas,bloques,porCol,totIng,totGas,totRes,ccNom:k=>k?centroTxt(k):'Sin centro'}}
/* Libro mayor: cuentas con movimientos (en el período o en todos los años si todosAnios),
   y movimientos de una cuenta. Con todosAnios no hay saldo inicial: el saldo corre desde el
   primer movimiento registrado. El filtro de centro (S.mayorCc) se aplica a las líneas. */
function mayorCuentas(todosAnios){
 const cc=centroFiltroVal(S.mayorCc);const pasa=l=>cc===undefined||((l.cc||'')===cc);
 if(todosAnios){const vistas=new Set(asientos().flatMap(a=>(a.lineas||[]).filter(pasa).map(l=>l.cuenta)));return plan().map(c=>c.codigo).filter(k=>vistas.has(k))}
 const [,h]=rango();const vistas=new Set(asientos().filter(a=>a.fecha<=h).flatMap(a=>(a.lineas||[]).filter(pasa).map(l=>l.cuenta)));
 return plan().map(c=>c.codigo).filter(k=>{if(!vistas.has(k))return false;const m=mayorData(k);return m.movs.length||Math.round(m.si)})}
const mayorPerTxt=()=>S.mayorTodosAnios?'Todos los años':perTxt();
function mayorNom(empresa,base,ext){const e=empresa===undefined?emp():empresa;const suf=S.mayorTodosAnios?'todos-los-anios':(S.mes?`${S.anio}-${pad(S.mes)}`:String(S.anio));
 return `${base}_${rutClean((e||{}).rut)||'empresa'}_${suf}.${ext||'csv'}`}
function mayorData(cta,todosAnios){
 const cc=centroFiltroVal(S.mayorCc);const pasa=l=>cc===undefined||((l.cc||'')===cc);
 if(todosAnios){const movs=[];for(const a of asientos())for(const l of a.lineas||[]){if(l.cuenta===cta&&pasa(l))movs.push({a,l})}return{si:0,movs}}
 const [d,h]=rango();const c=cm()[cta];const res=c&&RES.has(c.grupo);const ini=`${S.anio}-01-01`;let si=0;const movs=[];
 for(const a of asientos()){if(a.fecha>h)break;for(const l of a.lineas||[]){if(l.cuenta!==cta||!pasa(l))continue;const v=(+l.debe||0)-(+l.haber||0);
  if(a.fecha<d){if(!res||a.fecha>=ini)si+=v}else movs.push({a,l})}}
 return{si,movs}}
