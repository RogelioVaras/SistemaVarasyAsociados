/* Partida Doble · Remuneraciones (bloque 2): vacaciones, licencias médicas y ausencias,
   finiquitos y reportes de costo laboral. Datos en S.renta.vacaciones.registros,
   S.renta.licencias.registros y S.renta.finiquitos.lista. */

/* ---- Vacaciones ---- */
const VAC_DIAS_ANIO=15;
function vacFechaPartes(f){const s=String(f||'');return{y:+s.slice(0,4),m:+s.slice(5,7),d:+s.slice(8,10)}}
function vacUltimoDia(y,m){return new Date(Date.UTC(y,m,0)).getUTCDate()}
/* Años, meses y días completos de servicio entre ingreso y corte, y feriado devengado:
   15 días hábiles por año cumplido y 1,25 días por mes (proporcional por día) por la fracción. */
function vacServicio(ingreso,corte){
 if(!ingreso||!corte||corte<ingreso)return{anios:0,meses:0,dias:0,devengado:0};
 const a=vacFechaPartes(ingreso),b=vacFechaPartes(corte);
 let anios=b.y-a.y-((b.m<a.m||(b.m===a.m&&b.d<a.d))?1:0);if(anios<0)anios=0;
 const ay=a.y+anios,ad=Math.min(a.d,vacUltimoDia(ay,a.m));
 const start=anios===0?ingreso:`${ay}-${pad(a.m)}-${pad(ad)}`;
 const s=vacFechaPartes(start);
 let meses=(b.y-s.y)*12+(b.m-s.m)-(b.d<s.d?1:0);if(meses<0)meses=0;
 const my=s.y+Math.floor((s.m-1+meses)/12),mm=((s.m-1+meses)%12)+1,md=Math.min(s.d,vacUltimoDia(my,mm));
 const ms=`${my}-${pad(mm)}-${pad(md)}`;
 const dias=Math.max(0,Math.round((Date.parse(corte+'T12:00:00Z')-Date.parse(ms+'T12:00:00Z'))/864e5));
 const frac=Math.min(VAC_DIAS_ANIO,(meses+dias/30)*1.25);
 const devengado=Math.round((anios*VAC_DIAS_ANIO+frac)*100)/100;
 return{anios,meses,dias,devengado};
}
/* Días hábiles (lunes a sábado) entre dos fechas, contando ambas. */
function vacDiasHabiles(desde,hasta){
 if(!desde||!hasta||hasta<desde)return 0;
 let n=0;const d=new Date(desde+'T12:00:00Z'),f=new Date(hasta+'T12:00:00Z');
 while(d<=f){if(d.getUTCDay()!==0)n++;d.setUTCDate(d.getUTCDate()+1)}
 return n;
}
const vacRegs=()=>((S.renta&&S.renta.vacaciones&&S.renta.vacaciones.registros)||[]);
function vacTomados(tid,hasta){return Math.round(sum(vacRegs().filter(r=>r.tid===tid&&(!hasta||r.desde<=hasta)),r=>+r.dias||0)*100)/100}
function vacSaldo(t,hasta){const hastaF=hasta||(t&&t.termino)||hoy();const s=vacServicio(t&&t.ingreso,hastaF);const tom=vacTomados(t.id,hastaF);return{...s,tomados:tom,saldo:Math.round((s.devengado-tom)*100)/100,hasta:hastaF}}

/* ---- Licencias médicas y ausencias ---- */
const LIC_TIPOS=[['licencia','Licencia médica'],['ausencia','Ausencia'],['permiso','Permiso (no descuenta)']];
const licRegs=()=>((S.renta&&S.renta.licencias&&S.renta.licencias.registros)||[]);
const licTipoTxt=t=>((LIC_TIPOS.find(x=>x[0]===t)||['','Otro'])[1]);
/* Días de licencia/ausencia de un trabajador que caen dentro de un rango de fechas (inclusive). */
function licDiasEntre(tid,desde,hasta){let dias=0;for(const r of licRegs()){if(r.tid!==tid||r.tipo==='permiso')continue;const d=r.desde>desde?r.desde:desde,h=r.hasta<hasta?r.hasta:hasta;if(d>h)continue;dias+=Math.round((Date.parse(h+'T12:00:00Z')-Date.parse(d+'T12:00:00Z'))/864e5)+1}return dias}
/* Días que se descuentan de los días trabajados del mes: licencias y ausencias que se cruzan con el mes. */
function licDiasEnMes(tid,ym){
 const [y,m]=String(ym).split('-').map(Number);const ini=`${ym}-01`,fin=`${ym}-${pad(vacUltimoDia(y,m))}`;let dias=0;const detalle=[];
 for(const r of licRegs()){
  if(r.tid!==tid||r.tipo==='permiso')continue;
  const d=r.desde>ini?r.desde:ini,h=r.hasta<fin?r.hasta:fin;if(d>h)continue;
  const n=Math.round((Date.parse(h+'T12:00:00Z')-Date.parse(d+'T12:00:00Z'))/864e5)+1;
  dias+=n;detalle.push({id:r.id,tipo:r.tipo,desde:r.desde,hasta:r.hasta,dias:n,numero:r.numero||'',institucion:r.institucion||''});
 }
 return{dias,detalle};
}

/* ---- Finiquitos ---- */
/* [código, texto, indemnización por años legal?, aviso previo aplica?] */
const FIN_CAUSALES=[
 ['159-1','Art. 159 N°1 · Mutuo acuerdo de las partes',false,false],
 ['159-2','Art. 159 N°2 · Renuncia del trabajador',false,false],
 ['159-3','Art. 159 N°3 · Muerte del trabajador',false,false],
 ['159-4','Art. 159 N°4 · Vencimiento del plazo o conclusión de la obra',true,false],
 ['159-5','Art. 159 N°5 · Caso fortuito o fuerza mayor',true,false],
 ['160','Art. 160 · Faltas graves del trabajador',false,false],
 ['161','Art. 161 · Necesidades de la empresa',true,true]
];
const finCausal=c=>FIN_CAUSALES.find(x=>x[0]===c)||FIN_CAUSALES[0];
const finLista=()=>((S.renta&&S.renta.finiquitos&&S.renta.finiquitos.lista)||[]);
const finDe=id=>finLista().find(f=>f.id===id)||null;
/* Días trabajados del mes de término (desde el ingreso o el día 1 hasta la fecha de término, menos licencias). */
function finDiasMes(t,fin){
 if(!t||!fin)return 0;
 const ym=fin.slice(0,7);const ini=t.ingreso&&t.ingreso.slice(0,7)===ym?t.ingreso:`${ym}-01`;if(ini>fin)return 0;
 const base=Math.round((Date.parse(fin+'T12:00:00Z')-Date.parse(ini+'T12:00:00Z'))/864e5)+1;
 return Math.min(30,Math.max(0,base-licDiasEntre(t.id,ini,fin)));
}
/* Calcula el finiquito con los datos del formulario f y la ficha del trabajador.
   causal: código de FIN_CAUSALES; aviso: 'si' (se otorgaron 30 días) o 'no' (se paga aviso previo). */
function finCalc(f){
 const t=trabajadores().find(x=>x.id===(f&&f.tid));if(!t||!f||!f.fechaTermino)return null;
 const c=finCausal(f.causal);const [,txt,indemLegal,avisoAplica]=c;
 const s=vacServicio(t.ingreso,f.fechaTermino);
 const aniosFrac=Math.round((s.anios+(s.meses+s.dias/30)/12)*100)/100;
 const tope=11;const aniosIndem=indemLegal?Math.min(aniosFrac,tope):0;
 const sueldo=Math.round(+t.sueldo||0);
 const indemnAnios=indemLegal?Math.round(sueldo*aniosIndem):0;
 const aviso=avisoAplica&&f.aviso!=='si';
 const indemnAviso=aviso?sueldo:0;
 const pactada=indemLegal?0:Math.max(0,Math.round(pn(f.pactada)));
 const vs=vacSaldo(t,f.fechaTermino);
 const feriadoDias=Math.max(0,Math.round(vs.saldo*100)/100);
 const feriadoMonto=Math.round(sueldo/30*feriadoDias);
 const diasPend=(f.diasPend===''||f.diasPend===undefined||f.diasPend===null)?finDiasMes(t,f.fechaTermino):Math.max(0,Math.round(+f.diasPend||0));
 const remPend=Math.round(sueldo/30*diasPend);
 const otros=Math.round(pn(f.otrosHaberes)),desc=Math.round(pn(f.descuentos));
 const indemnTotal=indemnAnios+indemnAviso+pactada;
 const haberes=indemnTotal+feriadoMonto+remPend+otros;
 const total=haberes-desc;
 return{tid:t.id,rut:t.rut,nombre:t.nombre,cargo:t.cargo||'',ingreso:t.ingreso,fechaTermino:f.fechaTermino,causal:c[0],causalTxt:txt,
  aviso:avisoAplica?(f.aviso==='si'?'si':'no'):'no-aplica',anios:s.anios,meses:s.meses,dias:s.dias,aniosFrac,tope,indemLegal,aniosIndem,sueldo,
  indemnAnios,indemnAviso,pactada,indemnTotal,feriadoDias,feriadoMonto,diasPend,remPend,otros,haberes,descuentos:desc,total};
}
/* Asiento de la indemnización del finiquito: gasto contra indemnizaciones por pagar. */
function finAsiento(fin){
 const k=claves();const monto=fin&&fin.indemnTotal||0;if(monto<=0)return null;
 const L=[{cuenta:k.indemnizacionGasto,debe:monto,haber:0},{cuenta:k.indemnizacionPagar,debe:0,haber:monto}];
 return{id:uid(),numero:nextNum(fin.fechaTermino.slice(0,4)),fecha:fin.fechaTermino,tipo:'Egreso',glosa:`Finiquito ${fin.nombre} · ${fin.causalTxt}`.slice(0,200),lineas:L,origen:{kind:'finiquito',id:fin.id}};
}

/* ---- Reportes de remuneraciones (año) ---- */
function remuMesesAnio(anio){
 const out=[];
 for(let m=1;m<=12;m++){const ym=`${anio}-${pad(m)}`;const liqs=((S.remu[ym]||{}).liqs||[]);if(!liqs.length)continue;out.push({ym,m,liqs,T:totRemu(liqs)})}
 return out;
}
/* Costo laboral por mes (con variación contra el mes anterior y total del año anterior) y por trabajador. */
function remuCostoAnual(anio){
 const ms=remuMesesAnio(anio);
 const meses=ms.map((x,i)=>{const prev=i?ms[i-1].T.costo||0:0;const cur=x.T.costo||0;return{...x,varPct:prev>0?Math.round((cur-prev)/prev*1000)/10:null}});
 const tot=ms.reduce((a,x)=>{for(const k of ['hab','liq','aportes','costo','hx','afp','salud','afcT','afcE','mut','iu','ref','asig'])a[k]=(a[k]||0)+(x.T[k]||0);return a},{});
 const prevMs=remuMesesAnio(+anio-1);const prevCosto=sum(prevMs,x=>x.T.costo||0);
 const trab={};
 for(const {liqs} of ms)for(const l of liqs){const c=l.c||{};const g=trab[l.tid]||(trab[l.tid]={tid:l.tid,nombre:l.nombre,rut:l.rut,meses:0,liq:0,costo:0,hxHoras:0,hxMonto:0});
  g.nombre=l.nombre;g.rut=l.rut;g.meses++;g.liq+=c.liq||0;g.costo+=c.costo||0;g.hxHoras+=+l.hx||0;g.hxMonto+=c.hx||0}
 return{anio,meses,tot,trabajadores:Object.values(trab).sort((a,b)=>b.costo-a.costo),prevCosto,varAnual:prevCosto>0?Math.round(((tot.costo||0)-prevCosto)/prevCosto*1000)/10:null};
}
/* Cotizaciones por institución, mes a mes, para cuadrar con Previred. */
function remuInstitAnual(anio){
 const ms=remuMesesAnio(anio);const cols={};
 const add=(nombre,mi,v)=>{if(!v)return;const c=cols[nombre]||(cols[nombre]={meses:Array(12).fill(0),total:0});c.meses[mi]+=v;c.total+=v};
 for(const {m,liqs} of ms)for(const l of liqs){const c=l.c||{};if(!esSinAfp(l.afp)&&!l.jubilado)add('AFP '+l.afp,m-1,(c.afp||0)+(c.ref||0));add(l.salud||'Salud',m-1,c.salud||0);add('Seguro de cesantía (AFC)',m-1,(c.afcT||0)+(c.afcE||0));add('Mutual de seguridad',m-1,c.mut||0)}
 const orden=['AFP','Fonasa','Isapre','Seguro','Mutual'];
 const lista=Object.entries(cols).map(([nombre,v])=>({nombre,...v})).sort((a,b)=>{const ia=orden.findIndex(o=>a.nombre.startsWith(o)),ib=orden.findIndex(o=>b.nombre.startsWith(o));return((ia<0?9:ia)-(ib<0?9:ib))||a.nombre.localeCompare(b.nombre)});
 const meses=Array.from({length:12},(_,i)=>sum(lista,x=>x.meses[i]));
 return{anio,mesesPresentes:ms.map(x=>x.m),lista,meses,total:sum(lista,x=>x.total)};
}
