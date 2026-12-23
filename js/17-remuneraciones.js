/* Partida Doble · Remuneraciones: parámetros previsionales, cálculo de liquidaciones, centralización y DJ 1887. */
/* ---- Remuneraciones ---- */
const PREV_BASE={imm:553553,topeAFP:90,topeAFC:135.2,reforma:3.5,mutual:0.93,afcTrab:0.6,afcEmp:2.4,afcFijo:3.0,jornada:42,recargoHE:50,desviosPct:20,
 afp:{Capital:11.44,Cuprum:11.44,Habitat:11.27,PlanVital:11.16,ProVida:11.45,Modelo:10.58,Uno:10.46},
 asig:[[649039,22601],[947990,13870],[1478539,4382]]};
/* Jornada máxima semanal según la Ley 40 horas (Ley 21.561), por año de entrada en vigencia. */
const JORNADA_MAX=[[2023,45],[2024,44],[2026,42],[2028,40]];
function jornadaMaxAnio(anio){let m=45;for(const [a,h] of JORNADA_MAX)if(+anio>=a)m=h;return m}
/* Nombre legible de cada parámetro previsional para el Historial de cambios. */
const PREV_NOM={imm:'Ingreso mínimo mensual',topeAFP:'Tope imponible AFP y salud (UF)',topeAFC:'Tope seguro de cesantía (UF)',reforma:'Aporte empleador reforma, incluye SIS (%)',mutual:'Mutual de seguridad (%)',afcTrab:'Cesantía trabajador indefinido (%)',afcEmp:'Cesantía empleador indefinido (%)',afcFijo:'Cesantía empleador plazo fijo (%)',jornada:'Jornada por defecto (horas)',recargoHE:'Recargo horas extra (%)',desviosPct:'Aviso de variación entre meses (%)'};
function prevNom(k,afp){return afp?`AFP ${k} (% trabajador)`:(PREV_NOM[k]||k)}
function mesYmTxt(ym){const s=String(ym||'');const m=+s.slice(5,7);return (MESES[m-1]||'')+' '+s.slice(0,4)}
const IUT=[[13.5,0,0],[30,0.04,0.54],[50,0.08,1.74],[70,0.135,4.49],[90,0.23,11.14],[120,0.304,17.8],[310,0.35,23.32],[Infinity,0.4,38.82]];
const SIN_AFP='Sin AFP';
/* Trabajadores sin AFP (p. ej. no afiliados): no cotizan AFP y el libro antiguo los nombra "no está en AFP". */
const esSinAfp=a=>{const n=norm(a||'');return n.includes('sin afp')||n.includes('no esta en afp')};
const afpEtq=(a,pct,jub)=>jub?'AFP (jubilado, no cotiza)':esSinAfp(a)?SIN_AFP:`AFP ${a} (${String(pct).replace('.',',')}%)`;
const esJub=v=>v===true||v==='true'||v===1||v==='1'||norm(v)==='si'||norm(v)==='x';
const prevP=()=>{const p=Object.assign({},PREV_BASE,clone((S.ind||{}).prev||{}));p.afp=Object.assign({},PREV_BASE.afp,((S.ind||{}).prev||{}).afp||{});return p};
const ufMes=ym=>+(((S.ind||{}).uf||{})[ym]||0);
function impUnico(base,U){for(const [lim,f,reb] of IUT){if(base<=lim*U)return Math.max(0,Math.round(base*f-reb*U))}return 0}
const trabajadores=()=>((S.renta.personal||{}).trabajadores)||[];
async function guardarTrab(list){const prev=trabajadores();await putE('renta/personal',{...clone(S.renta.personal||{}),trabajadores:list});const r=t=>`${rutFmt(t.rut)} · sueldo ${fmt(t.sueldo)} · ${t.contrato} · AFP ${t.afp} · ${t.salud}`;for(const x of prev)if(!list.some(y=>y.id===x.id))await audit('eliminar','Trabajador',x.nombre,r(x),null);for(const x of list){const o=prev.find(y=>y.id===x.id);if(!o||JSON.stringify(o)!==JSON.stringify(x))await audit(o?'modificar':'crear','Trabajador',x.nombre,o&&r(o),r(x))}}
/* ---- Importación masiva de trabajadores (CSV pegado o subido) ---- */
const TRAB_CSV_EJEMPLO=['RUT;Nombre completo;Correo;Cargo;Fecha de ingreso;Fecha de término;Contrato;Jornada semanal (horas);Sueldo base mensual;Gratificación;AFP;Salud;Isapre;Plan pactado (UF);Colación mensual;Movilización mensual;Cargas familiares;Tramo asignación familiar',
'12.345.678-5;Ana Pérez Soto;ana.perez@correo.cl;Vendedora;01-12-2026;;indefinido;42;650000;art50;Habitat;Fonasa;;;50000;30000;1;'].join('\r\n');
/* Lee el listado pegado o subido (CSV con encabezados) y devuelve
   { trabajadores, omitidos, errores:[{fila,motivo}] } o { error } si falta lo básico. */
function parseTrabajadoresCSV(texto,existentes){
 const filas=parseCSV(texto).filter(r=>r.some(c=>String(c).trim()));
 if(filas.length<2)return{error:'El archivo no trae filas: revisa que tenga la fila de encabezados y al menos un trabajador.'};
 const cab=filas[0].map(c=>norm(c).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim());
 const cl=s=>norm(s).replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
 const col=(...ns)=>{for(const n of ns){const i=cab.indexOf(cl(n));if(i>=0)return i}return -1};
 const c={rut:col('rut','rut trabajador'),nombre:col('nombre completo','nombre','nombre trabajador'),email:col('correo','correo electronico','email'),cargo:col('cargo'),ingreso:col('fecha de ingreso','ingreso','fecha ingreso'),termino:col('fecha de termino','termino','fecha termino'),contrato:col('contrato','tipo de contrato'),jornada:col('jornada semanal (horas)','jornada semanal','jornada'),sueldo:col('sueldo base mensual','sueldo base','sueldo'),grat:col('gratificacion'),afp:col('afp'),salud:col('salud'),isapre:col('isapre'),plan:col('plan pactado (uf)','plan pactado','plan uf'),colacion:col('colacion mensual','colacion'),mov:col('movilizacion mensual','movilizacion'),cargas:col('cargas familiares','cargas'),tramo:col('tramo asignacion familiar','tramo'),jub:col('jubilado')};
 if(c.rut<0||c.nombre<0||c.sueldo<0)return{error:'Faltan columnas obligatorias: RUT, Nombre completo y Sueldo base mensual.'};
 const P=prevP();const afps=Object.keys(P.afp);const defAfp=afps.includes('Habitat')?'Habitat':afps[0];
 const usados=new Set((existentes||[]).map(t=>rutClean(t.rut)));const nuevos=[];const errores=[];let omitidos=0;
 const val=(r,i)=>i>=0?String(r[i]??'').trim():'';
 const num=v=>Math.round(pn(v));
 for(let k=1;k<filas.length;k++){
  const r=filas[k];const fila=k+1;const rutRaw=val(r,c.rut);const nombre=val(r,c.nombre).replace(/\s+/g,' ');
  if(!rutOk(rutRaw)){errores.push({fila,motivo:`RUT inválido (${rutRaw||'vacío'})`});continue}
  const rut=rutClean(rutRaw);
  if(usados.has(rut)){omitidos++;continue}
  if(!nombre){errores.push({fila,motivo:'Falta el nombre'});continue}
  const sueldo=num(val(r,c.sueldo));
  if(sueldo<=0){errores.push({fila,motivo:'El sueldo base debe ser mayor que cero'});continue}
  const email=val(r,c.email).toLowerCase();
  if(email&&!emailOk(email)){errores.push({fila,motivo:`Correo inválido (${email})`});continue}
  const ingTxt=val(r,c.ingreso);const ingreso=ingTxt?parseFecha(ingTxt):hoy();
  if(!ingreso){errores.push({fila,motivo:`Fecha de ingreso inválida (${ingTxt})`});continue}
  const terTxt=val(r,c.termino);const termino=terTxt?parseFecha(terTxt):'';
  if(terTxt&&!termino){errores.push({fila,motivo:`Fecha de término inválida (${terTxt})`});continue}
  const conTxt=norm(val(r,c.contrato));
  const contrato=!conTxt||conTxt.includes('indef')?'indefinido':(conTxt.includes('plazo')||conTxt.includes('fijo'))?'plazo_fijo':'';
  if(!contrato){errores.push({fila,motivo:'Contrato no reconocido: usa indefinido o plazo_fijo'});continue}
  const jornada=+String(val(r,c.jornada)).replace(',','.')||P.jornada;
  const gratTxt=norm(val(r,c.grat));const grat=(gratTxt.includes('ning')||gratTxt.includes('no paga'))?'ninguna':'art50';
  const afpTxt=val(r,c.afp);let afp='';
  if(!afpTxt)afp=defAfp;else if(esSinAfp(afpTxt))afp=SIN_AFP;else{const nv=norm(afpTxt);afp=afps.find(a=>norm(a)===nv)||afps.find(a=>nv.includes(norm(a))||norm(a).includes(nv))||''}
  if(!afp){errores.push({fila,motivo:`AFP no reconocida (${afpTxt})`});continue}
  const salTxt=norm(val(r,c.salud));const salud=!salTxt||salTxt.includes('fon')?'fonasa':salTxt.includes('isa')?'isapre':'';
  if(!salud){errores.push({fila,motivo:'Salud no reconocida: usa Fonasa o Isapre'});continue}
  const planUF=salud==='isapre'?(+String(val(r,c.plan)).replace(',','.')||0):0;
  const tramo=val(r,c.tramo).toUpperCase();
  if(tramo&&!['A','B','C','D'].includes(tramo)){errores.push({fila,motivo:`Tramo inválido (${tramo}): usa A, B, C o D`});continue}
  nuevos.push({id:uid(),rut,nombre,email,cargo:val(r,c.cargo),ingreso,termino,contrato,jornada,sueldo,grat,afp,salud,isapre:salud==='isapre'?val(r,c.isapre):'',planUF,colacion:num(val(r,c.colacion)),movilizacion:num(val(r,c.mov)),cargas:num(val(r,c.cargas)),tramo,...(esJub(norm(val(r,c.jub)))?{jubilado:true}:{})});
  usados.add(rut);
 }
 return{trabajadores:nuevos,omitidos,errores};
}
/* ---- Importación desde un libro de remuneraciones antiguo (Excel .xlsx) ---- */
/* Cabecera del libro: empresa y período (filas de título arriba de la tabla). */
function trabLibroMeta(rows){
 let empresa='',periodo='';
 for(const r of (rows||[]).slice(0,15))for(const c of (r||[])){
  const s=String(c==null?'':c).trim();
  let m=s.match(/^PERIODO\s+TRIBUTARIO\s*:\s*(.+)$/i);if(m)periodo=m[1].trim();
  m=s.match(/^EMPRESA\s*:\s*(.+)$/i);if(m)empresa=m[1].trim();
 }
 return{empresa,periodo};
}
/* Fecha del libro: dd/mm/aaaa (o dd-mm-aaaa) o número de serie de Excel. */
function trabFechaCelda(v){
 const s=String(v==null?'':v).trim();if(!s)return '';
 if(/^\d{5}([.,]\d+)?$/.test(s)){const n=Math.floor(+s.replace(',','.'));if(n>20000&&n<80000)return new Date(Date.UTC(1899,11,30)+n*86400000).toISOString().slice(0,10)}
 return parseFecha(s);
}
/* Busca la fila de encabezados del libro, arma una ficha por trabajador y devuelve
   { trabajadores, omitidos, errores:[{fila,motivo}], avisos:[{fila,motivo}], meta }.
   fila = número de fila real de la planilla (encabezado incluido). Salta las filas sin RUT (títulos y totales). */
function parseTrabajadoresLibro(rows,existentes){
 const filas=(rows||[]).map(r=>Array.isArray(r)?r:[]);
 const clv=s=>norm(s).replace(/[^a-z0-9]+/g,'');
 let hi=-1,cab=null;
 for(let i=0;i<Math.min(filas.length,40);i++){const h=filas[i].map(clv);if(h.indexOf('rut')>=0&&(h.indexOf('nombres')>=0||h.indexOf('nombre')>=0||h.indexOf('nombrecompleto')>=0||h.indexOf('apellidopaterno')>=0)){hi=i;cab=h;break}}
 if(hi<0)return{error:'No encontré la fila de encabezados del libro. Debe traer las columnas R.U.T. y NOMBRES (o NOMBRE COMPLETO).'};
 const col=(...ns)=>{for(const n of ns){const i=cab.indexOf(clv(n));if(i>=0)return i}return -1};
 const c={rut:col('R.U.T.','RUT','RUT trabajador'),nombres:col('NOMBRES','NOMBRE'),apP:col('APELLIDO PATERNO','APELLIDOS'),apM:col('APELLIDO MATERNO'),nombre:col('NOMBRE COMPLETO','NOMBRE TRABAJADOR'),cargo:col('CARGO'),contrato:col('TIPO DE CONTRATO','CONTRATO'),ingreso:col('FECHA DE INICIO CONTRATO','FECHA INGRESO','FECHA DE INGRESO','INGRESO'),termino:col('FECHA DE TERMINO CONTRATO','FECHA TERMINO','FECHA DE TERMINO','TERMINO'),jornada:col('JORNADA SEMANAL (HORAS)','JORNADA SEMANAL','JORNADA','HORAS SEMANALES'),tipoJornada:col('TIPO DE JORNADA'),afp:col('N. AFP','N AFP','AFP'),salud:col('N. SALUD','N SALUD','SALUD'),isapre:col('ISAPRE'),plan:col('PLAN PACTADO (UF)','PLAN PACTADO','PLAN UF'),sueldo:col('SUELDO BASE CONTRATO','SUELDO BASE MENSUAL','SUELDO BASE','SUELDO'),colacion:col('COLACION CONTRATO','COLACION MENSUAL','COLACION'),mov:col('MOVILIZACION CONTRATO','MOVILIZACION MENSUAL','MOVILIZACION'),cargas:col('CARGAS FAMILIARES','CARGAS'),tramo:col('TRAMO ASIGNACION FAMILIAR','TRAMO'),email:col('CORREO','CORREO ELECTRONICO','EMAIL'),grat:col('GRATIFICACION'),jub:col('JUBILADO')};
 if(c.rut<0||c.sueldo<0||(c.nombres<0&&c.nombre<0))return{error:'Faltan columnas obligatorias: R.U.T., NOMBRES (o NOMBRE COMPLETO) y SUELDO BASE CONTRATO.'};
 const P=prevP();const afps=Object.keys(P.afp);const defAfp=afps.includes('Habitat')?'Habitat':afps[0];
 const usados=new Set((existentes||[]).map(t=>rutClean(t.rut)));const nuevos=[];const errores=[];const avisos=[];let omitidos=0;
 const val=(r,i)=>i>=0?String(r[i]==null?'':r[i]).trim():'';
 for(let k=hi+1;k<filas.length;k++){
  const r=filas[k];const fila=k+1;const rutRaw=val(r,c.rut);
  if(!rutRaw)continue;
  if(!rutOk(rutRaw)){errores.push({fila,motivo:`RUT inválido (${rutRaw})`});continue}
  const rut=rutClean(rutRaw);
  if(usados.has(rut)){omitidos++;continue}
  let nombre=[val(r,c.nombres),val(r,c.apP),val(r,c.apM)].filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
  if(!nombre)nombre=val(r,c.nombre).replace(/\s+/g,' ');
  if(!nombre){errores.push({fila,motivo:'Falta el nombre'});continue}
  const sueldo=Math.round(pn(val(r,c.sueldo)));
  if(sueldo<=0){errores.push({fila,motivo:'El sueldo base de contrato debe ser mayor que cero'});continue}
  const email=val(r,c.email).toLowerCase();
  if(email&&!emailOk(email)){errores.push({fila,motivo:`Correo inválido (${email})`});continue}
  const ingTxt=val(r,c.ingreso);const ingreso=ingTxt?trabFechaCelda(ingTxt):'';
  if(ingTxt&&!ingreso){errores.push({fila,motivo:`Fecha de ingreso inválida (${ingTxt})`});continue}
  const terTxt=val(r,c.termino);const termino=terTxt?trabFechaCelda(terTxt):'';
  if(terTxt&&!termino){errores.push({fila,motivo:`Fecha de término inválida (${terTxt})`});continue}
  const conTxt=norm(val(r,c.contrato));
  const contrato=!conTxt?'indefinido':conTxt.includes('indef')?'indefinido':(conTxt.includes('plazo')||conTxt.includes('fijo')||conTxt.includes('obra'))?'plazo_fijo':'';
  if(!contrato){errores.push({fila,motivo:`Contrato no reconocido (${val(r,c.contrato)})`});continue}
  const notas=[];if(!ingTxt)notas.push('sin fecha de ingreso en el libro: complétala en la ficha');
  let jornada=+String(val(r,c.jornada)).replace(',','.')||0;
  if(!jornada){jornada=+String(P.jornada);if(norm(val(r,c.tipoJornada)).includes('parcial'))notas.push(`jornada parcial: quedó con ${P.jornada} horas por defecto, revísala`)}
  const gratTxt=norm(val(r,c.grat));const grat=(gratTxt.includes('ning')||gratTxt.includes('no paga'))?'ninguna':'art50';
  const afpTxt=val(r,c.afp);let afp='';
  if(!afpTxt){afp=defAfp;notas.push(`sin AFP en el libro: quedó ${defAfp}, revísala`)}
  else if(esSinAfp(afpTxt))afp=SIN_AFP;
  else{const nv=norm(afpTxt);afp=afps.find(a=>norm(a)===nv)||afps.find(a=>nv.includes(norm(a))||norm(a).includes(nv))||'';
   if(!afp){afp=defAfp;notas.push(`AFP "${afpTxt}" no reconocida: quedó ${defAfp}, revísala`)}}
  const salTxt=val(r,c.salud);let salud='fonasa',isapre='',planUF=0;
  if(salTxt&&!norm(salTxt).includes('fon')){salud='isapre';isapre=val(r,c.isapre)||salTxt;planUF=+String(val(r,c.plan)).replace(',','.')||0;if(!planUF)notas.push('Isapre sin plan pactado (UF) en el libro: ingrésalo en la ficha')}
  const tramo=val(r,c.tramo).toUpperCase();
  if(tramo&&!['A','B','C','D'].includes(tramo)){errores.push({fila,motivo:`Tramo inválido (${tramo}): usa A, B, C o D`});continue}
  nuevos.push({id:uid(),rut,nombre,email,cargo:val(r,c.cargo),ingreso,termino,contrato,jornada,sueldo,grat,afp,salud,isapre:salud==='isapre'?isapre:'',planUF,colacion:Math.round(pn(val(r,c.colacion))),movilizacion:Math.round(pn(val(r,c.mov))),cargas:Math.round(pn(val(r,c.cargas))),tramo,...(esJub(norm(val(r,c.jub)))?{jubilado:true}:{})});
  for(const n of notas)avisos.push({fila,motivo:`${nombre}: ${n}`});
  usados.add(rut);
 }
 return{trabajadores:nuevos,omitidos,errores,avisos,meta:trabLibroMeta(filas)};
}
function tramoAuto(renta){const a=prevP().asig;for(let i=0;i<a.length;i++)if(renta<=a[i][0])return 'ABC'[i];return 'D'}
const asigMonto=t=>{const a=prevP().asig;const i='ABC'.indexOf(t);return i>=0&&a[i]?a[i][1]:0};
function calcLiq(t,l,ym){const P=prevP();const UF=ufMes(ym),UTM=utm(ym);const jub=esJub(t.jubilado);
 const dias=Math.max(0,Math.min(30,l.dias===''||l.dias==null?30:+l.dias));const base=Math.round(+t.sueldo||0);const prop=Math.round(base*dias/30);
 const jor=+t.jornada||P.jornada;const vh=base/30*28/(jor*4);const rec=+P.recargoHE!==undefined?+P.recargoHE:50;const hx=Math.round(vh*(1+rec/100)*(+l.hx||0));const bonos=Math.round(+l.bonos||0);
 const gBase=prop+hx+bonos;const grat=t.grat==='art50'?Math.min(Math.round(gBase*0.25),Math.round(4.75*P.imm/12)):0;
 const imp=gBase+grat;const iA=Math.min(imp,Math.round(P.topeAFP*UF)),iC=Math.min(imp,Math.round(P.topeAFC*UF));
 const afpT=(jub||esSinAfp(t.afp))?0:+(P.afp[t.afp]??11.27);const afp=Math.round(iA*afpT/100);
 const leg=Math.round(iA*0.07);const salud=t.salud==='isapre'?Math.max(leg,Math.round((+t.planUF||0)*UF)):leg;
 const indef=t.contrato!=='plazo_fijo';const afcT=(jub||!indef)?0:Math.round(iC*P.afcTrab/100);
 const trib=Math.max(0,imp-afp-leg-afcT);const iu=impUnico(trib,UTM);
 const tramo=t.tramo||tramoAuto(imp);const asig=Math.round((+t.cargas||0)*asigMonto(tramo));
 const col=Math.round(+t.colacion||0),mov=Math.round(+t.movilizacion||0),onI=Math.round(+l.otrosNoImp||0);
 const noImp=col+mov+asig+onI;const hab=imp+noImp;const ant=Math.round(+l.anticipos||0),od=Math.round(+l.otrosDesc||0);
 const desc=afp+salud+afcT+iu+ant+od;const ref=jub?0:Math.round(iA*P.reforma/100);const afcE=jub?0:Math.round(iC*(indef?P.afcEmp:P.afcFijo)/100);const mut=Math.round(iA*P.mutual/100);
 return{dias,base,prop,hx,bonos,grat,imp,iA,iC,afpT,afp,leg,salud,adic:salud-leg,afcT,trib,iu,tramo,asig,col,mov,onI,noImp,hab,ant,od,desc,liq:hab-desc,ref,afcE,mut,aportes:ref+afcE+mut,costo:hab+ref+afcE+mut,uf:UF,utm:UTM,jornada:jor,recargo:rec,vh:Math.round(vh)}}
function liqFromTrab(t,ym,prev){
 const [y,m]=ym.split('-').map(Number);const last=new Date(y,m,0).getDate();
 const ini=t.ingreso&&t.ingreso.slice(0,7)===ym?+t.ingreso.slice(8,10):1;const fin=t.termino&&t.termino.slice(0,7)===ym?+t.termino.slice(8,10):last;
 let baseDias=30;if(ini>1||fin<last)baseDias=Math.max(0,Math.min(30,fin-ini+1));
 const lic=licDiasEnMes(t.id,ym);const autoDias=Math.max(0,Math.min(30,baseDias-lic.dias));
 const l=prev?{dias:(lic.dias>0&&!prev.diasManual)?autoDias:prev.dias,hx:prev.hx,bonos:prev.bonos,otrosNoImp:prev.otrosNoImp,anticipos:prev.anticipos,otrosDesc:prev.otrosDesc,...(prev.diasManual?{diasManual:true}:{})}:{dias:autoDias,hx:0,bonos:0,otrosNoImp:0,anticipos:0,otrosDesc:0};
 return{tid:t.id,rut:t.rut,nombre:t.nombre,cargo:t.cargo||'',afp:t.afp,salud:t.salud==='isapre'?(t.isapre||'Isapre'):'Fonasa',contrato:t.contrato,jubilado:!!t.jubilado,...l,licencias:lic,c:calcLiq(t,l,ym)}}
const trabActivos=ym=>{const [y,m]=ym.split('-').map(Number);const ini=`${ym}-01`,fin=`${ym}-${pad(new Date(y,m,0).getDate())}`;return trabajadores().filter(t=>(!t.ingreso||t.ingreso<=fin)&&(!t.termino||t.termino>=ini))};
function totRemu(liqs){const T={};for(const l of liqs)for(const [k,v] of Object.entries(l.c||{}))if(typeof v==='number')T[k]=(T[k]||0)+v;return T}
function asientoRemu(ym,liqs,ex){const k=claves();const T=totRemu(liqs);const [y,m]=ym.split('-').map(Number);
 const L=[{cuenta:k.remGasto,debe:T.hab-T.asig,haber:0},{cuenta:k.leyesGasto,debe:T.aportes,haber:0},{cuenta:k.remPagar,debe:0,haber:T.liq},{cuenta:k.leyesPagar,debe:0,haber:T.afp+T.salud+T.afcT+T.aportes-T.asig}];
 if(T.iu)L.push({cuenta:k.iuPagar,debe:0,haber:T.iu});if(T.ant)L.push({cuenta:k.antRem,debe:0,haber:T.ant});if(T.od)L.push({cuenta:k.otrosDescRem,debe:0,haber:T.od});
 return{id:ex?ex.id:uid(),numero:ex?ex.numero:nextNum(String(y)),fecha:`${ym}-${pad(new Date(y,m,0).getDate())}`,tipo:'Traspaso',glosa:`Centralización remuneraciones ${MESES[m-1].toLowerCase()} ${y}`,lineas:L.filter(l=>l.debe||l.haber),origen:{kind:'remu',ym}}}
function dj1887(anio){const by={};for(const [ym,d] of Object.entries(S.remu)){if(!ym.startsWith(anio+'-'))continue;for(const l of (d.liqs||[])){const g=by[l.tid]||(by[l.tid]={rut:l.rut,nombre:l.nombre,trib:0,iu:0,mes:Array(12).fill(0),iuMes:Array(12).fill(0)});const i=+ym.slice(5,7)-1;g.trib+=l.c.trib;g.iu+=l.c.iu;g.mes[i]+=l.c.trib;g.iuMes[i]+=l.c.iu}}return Object.values(by).sort((a,b)=>a.nombre.localeCompare(b.nombre))}
/* Revisión previa al cierre: cada punto del checklist con ok (true/false), texto y detalle. */
function remuChecklist(ym){
 const P=prevP(),anio=+String(ym).slice(0,4),liqs=((S.remu[ym]||{}).liqs||[]),out=[];
 const add=(ok,txt,det)=>out.push({ok:!!ok,txt,det:det||''});
 const ex=asientos().find(a=>a.origen&&a.origen.kind==='remu'&&a.origen.ym===ym);
 const activos=trabActivos(ym);
 add(ufMes(ym)>0,'UF del mes cargada',ufMes(ym)>0?fmt(ufMes(ym)):'Falta la UF de '+mesYmTxt(ym));
 add(utm(ym)>0,'UTM del mes cargada',utm(ym)>0?fmt(utm(ym)):'Falta la UTM de '+mesYmTxt(ym));
 const rev=((S.ind||{}).auto||{}).prevRevisado||{};
 add(+rev.anio===anio,'Parámetros previsionales revisados en '+anio,+rev.anio===anio?('Confirmados el '+String(rev.fecha||'').slice(0,10)+(rev.por?' por '+rev.por:'')):'Abre Parámetros previsionales y confírmalos');
 const jmax=jornadaMaxAnio(anio);
 const malosJ=activos.filter(t=>(+t.jornada||P.jornada)>jmax);
 add(!malosJ.length,'Jornada semanal dentro del máximo legal ('+jmax+' horas en '+anio+')',malosJ.map(t=>`${t.nombre} (${t.jornada} h)`).join(', '));
 const bajoMin=activos.filter(t=>Math.round(+t.sueldo||0)<Math.round(P.imm*Math.min(+t.jornada||P.jornada,jmax)/P.jornada)-1);
 add(!bajoMin.length,'Sueldos no inferiores al ingreso mínimo ('+fmt(P.imm)+')',bajoMin.map(t=>`${t.nombre} ${fmt(t.sueldo)}`).join(', '));
 const plazoSin=activos.filter(t=>t.contrato==='plazo_fijo'&&!t.termino);
 add(!plazoSin.length,'Contratos a plazo fijo con fecha de término',plazoSin.map(t=>t.nombre).join(', '));
 const faltan=activos.filter(t=>!liqs.some(l=>l.tid===t.id));
 add(activos.length===0||!faltan.length,'Liquidaciones de todos los trabajadores activos',activos.length===0?'Sin trabajadores activos en el mes':(faltan.length?('Faltan: '+faltan.map(x=>x.nombre).join(', ')):(liqs.length+' de '+activos.length)));
 const trabMap=Object.fromEntries(trabajadores().map(t=>[t.id,t]));
 const sinMail=liqs.filter(l=>!emailOk((trabMap[l.tid]||{}).email));
 add(!sinMail.length,'Liquidaciones con correo para enviar',sinMail.length?sinMail.map(l=>l.nombre).join(', '):(liqs.length?liqs.length+' con correo':'Aún sin liquidaciones'));
 if(liqs.length){
  const T=totRemu(liqs);const a=asientoRemu(ym,liqs,ex);const D=sum(a.lineas,l=>+l.debe||0),H=sum(a.lineas,l=>+l.haber||0);
  const igual=ex&&Math.round(sum(ex.lineas,l=>+l.debe||0))===Math.round(D)&&Math.round(D)===Math.round(H);
  add(igual,'Centralización contable al día',ex?(igual?('Asiento N°'+ex.numero):('El asiento N°'+ex.numero+' no coincide con los totales: actualízalo')):'Sin asiento de centralización: usa Cerrar mes de remuneraciones');
 }else add(false,'Centralización contable al día','Aún no hay liquidaciones en el mes');
 add(TASA_HON[anio]!=null,'Retención de honorarios del año ('+tasaHon(anio).toString().replace('.',',')+'%)',TASA_HON[anio]!=null?'Según calendario del SII':'Revisa la tasa del año');
 const desv=remuDesvios(ym);
 add(!desv.length,'Sin variaciones sobre el umbral respecto de los meses anteriores',desv.length?desv.map(x=>x.txt).join(' · '):`Umbral ${P.desviosPct}%`);
 return out;
}

/* Variaciones importantes del mes contra los 2 meses anteriores con liquidaciones (costo empresa,
   horas extra y líquido por trabajador). Devuelve [{tipo, txt, pct}]. */
function remuDesvios(ym){
 const P=prevP();const umbral=Math.max(1,+P.desviosPct||20);
 const actual=((S.remu[ym]||{}).liqs||[]);if(!actual.length)return[];
 const ant=Object.keys(S.remu).filter(k=>k<ym&&((S.remu[k]||{}).liqs||[]).length).sort().slice(-2);
 if(!ant.length)return[];
 const out=[];
 const prom=f=>ant.reduce((a,k)=>a+f((S.remu[k]||{}).liqs||[]),0)/ant.length;
 const cmp=(tipo,cur,prev)=>{if(!(prev>0))return;const v=Math.abs(cur-prev)/prev*100;if(v>umbral)out.push({tipo,pct:v,txt:`${tipo}: ${fmt(cur)} contra un promedio de ${fmt(Math.round(prev))} (${v.toFixed(0)}% de variación)`})};
 const T=totRemu(actual);
 cmp('Costo empresa',T.costo||0,prom(ls=>sum(ls,l=>+((l.c||{}).costo)||0)));
 cmp('Horas extra',T.hx||0,prom(ls=>sum(ls,l=>+((l.c||{}).hx)||0)));
 for(const l of actual){
  const prevLiq=ant.map(k=>((S.remu[k]||{}).liqs||[]).find(x=>x.tid===l.tid)).filter(Boolean);if(!prevLiq.length)continue;
  const p=sum(prevLiq,x=>+((x.c||{}).liq)||0)/prevLiq.length,cur=+((l.c||{}).liq)||0;
  if(p>0){const v=Math.abs(cur-p)/p*100;if(v>umbral)out.push({tipo:'Líquido',pct:v,txt:`Líquido de ${l.nombre}: ${fmt(cur)} contra un promedio de ${fmt(Math.round(p))} (${v.toFixed(0)}% de variación)`})}
 }
 return out;
}
function numPalabras(n){n=Math.round(Math.abs(n));if(n===0)return 'cero';const U=['','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince','dieciséis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidós','veintitrés','veinticuatro','veinticinco','veintiséis','veintisiete','veintiocho','veintinueve'];
 const D=['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'];const C=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos'];
 const c99=x=>x<30?U[x]:D[Math.floor(x/10)]+(x%10?' y '+U[x%10]:'');const c999=x=>x===100?'cien':(x>=100?C[Math.floor(x/100)]+(x%100?' '+c99(x%100):''):c99(x));
 const ap=t=>t.replace(/veintiuno$/,'veintiún').replace(/uno$/,'un');const mil=x=>{const m=Math.floor(x/1000),r=x%1000;return (m?(m===1?'mil':ap(c999(m))+' mil')+(r?' ':''):'')+(r?c999(r):'')};
 const mill=Math.floor(n/1e6),r=n%1e6;return ((mill?(mill===1?'un millón':ap(mil(mill))+' millones')+(r?' ':''):'')+(r?mil(r):'')).trim()}

