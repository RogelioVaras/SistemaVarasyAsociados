/* Partida Doble · Remuneraciones (bloque 3): LRE de la Dirección del Trabajo, nómina Previred
   (formato estándar largo variable, 105 campos separados por ";"), DJ 1887 formato SII,
   cuadre con el F29 código 48 y respaldos ZIP por período. */

/* Separa el nombre completo en nombres y apellidos (las dos últimas palabras son apellidos). */
function partirNombre(nombre){
 const w=String(nombre||'').trim().split(/\s+/).filter(Boolean);
 if(w.length<=1)return{nombres:w[0]||'',apPat:'',apMat:''};
 if(w.length===2)return{nombres:w[0],apPat:w[1],apMat:''};
 return{nombres:w.slice(0,w.length-2).join(' '),apPat:w[w.length-2],apMat:w[w.length-1]};
}
const RUT_PARTES=r=>{const c=String(r||'').replace(/[.\s]/g,'').toUpperCase();const i=c.lastIndexOf('-');if(i>=0)return{num:c.slice(0,i).replace(/\D/g,''),dv:c.slice(i+1)};const d=c.replace(/[^0-9K]/g,'');return{num:d.length>1?d.slice(0,-1):d,dv:d.length>1?d.slice(-1):''}};
const AFP_COD={Cuprum:'03',Habitat:'05',Provida:'08',PlanVital:'29',Capital:'33',Modelo:'34',Uno:'35'};
const SALUD_COD=[['Cruz Blanca','05'],['Cruz del Norte','25'],['Banmédica','01'],['Banmedica','01'],['Consalud','02'],['VidaTres','03'],['Vida Tres','03'],['Colmena','04'],['Nueva Masvida','10'],['Masvida','10'],['Codelco','11'],['Banco Estado','12']];
function saludCod(l){if(/fonasa/i.test(l.salud||''))return '07';const s=String(l.salud||'').toLowerCase();const h=SALUD_COD.find(([k])=>s.includes(k.toLowerCase()));return h?h[1]:'07'}
const csvPlano=rows=>rows.map(r=>r.map(c=>{c=c==null?'':String(c);return /[;"\n]/.test(c)?'"'+c.replace(/"/g,'""')+'"':c}).join(';')).join('\r\n')+'\r\n';
const fddmy=f=>f?f.slice(8,10)+'/'+f.slice(5,7)+'/'+f.slice(0,4):'';

/* ---- Libro de Remuneraciones Electrónico (DT) ---- */
/* Columnas con los nombres del Suplemento LRE (códigos 11xx, 21xx y 5xxx). */
const LRE_COLS=['Rut trabajador','Fecha inicio contrato','Fecha de término de contrato','Causal de término del contrato','Región de prestación de los servicios','Comuna de prestación de los servicios','Tipo de impuesto a la renta','Técnico extranjero exención de cotizaciones previsionales (Ley 18.156)','Número de días trabajados en el mes','Número días de licencia médica en el mes','Número días de vacaciones en el mes','Subsidio trabajador Joven','Ahorro previsional voluntario individual','Ahorro previsional voluntario colectivo','Indemnización a todo evento (art 164)','Sueldo','Sobresueldo','Gratificación (mensual)','Bonos u otras remuneraciones fijas mensuales','Total haberes','Total haberes imponibles y tributables','Total haberes imponibles no tributables','Total haberes no imponibles y no tributables','Total haberes no imponibles y tributables','Total descuentos','Total descuentos impuestos a las remuneraciones','Total descuentos por cotizaciones del trabajador','Total otros descuentos','Total aportes empleador','Total líquido','Total indemnizaciones tributables'];
function lreArchivo(ym){
 const liqs=((S.remu||{})[ym]||{}).liqs||[];if(!liqs.length)return null;
 const e=emp()||{};const ts=Object.fromEntries(trabajadores().map(t=>[t.id,t]));
 const filas=liqs.map(l=>{
  const c=l.c||{},t=ts[l.tid]||{};const rp=RUT_PARTES(l.rut);const rut=rp.num+(rp.dv?'-'+rp.dv:'');const lic=(l.licencias&&l.licencias.dias)||0;
  return [rut,fddmy(t.ingreso||''),fddmy(t.termino||''),'',String(e.region||'13'),String(e.comuna||'13101'),'1','0',c.dias||0,lic,'','0','0','0','0',c.prop||0,c.hx||0,c.grat||0,c.bonos||0,c.hab||0,c.imp||0,0,c.noImp||0,0,c.desc||0,c.iu||0,(c.afp||0)+(c.salud||0)+(c.afcT||0),(c.ant||0)+(c.od||0),c.aportes||0,c.liq||0,0];
 });
 return{nombre:`${rutClean(e.rut)||'empresa'}_${ym.replace('-','')}.csv`,contenido:csvPlano([LRE_COLS,...filas])};
}

/* ---- Nómina Previred (formato estándar largo variable, 105 campos) ---- */
function previredArchivo(ym){
 const liqs=((S.remu||{})[ym]||{}).liqs||[];if(!liqs.length)return null;
 const e=emp()||{};const [ay,am]=ym.split('-');const mm=pad(+am);const ts=Object.fromEntries(trabajadores().map(t=>[t.id,t]));const faltan=[];
 const lineas=liqs.map(l=>{
  const c=l.c||{},t=ts[l.tid]||{};const rp=RUT_PARTES(l.rut);const nm=partirNombre(l.nombre);
  const sexo=(t.sexo||'').toUpperCase();if(sexo!=='M'&&sexo!=='F')faltan.push('Sexo de '+l.nombre);
  const codSal=saludCod(l);if(/isapre/i.test(t.salud||'')&&codSal==='07')faltan.push('Isapre de '+l.nombre);
  const esIng=t.ingreso&&t.ingreso.slice(0,7)===ym,esTer=t.termino&&t.termino.slice(0,7)===ym;
  const mov=esIng?(String(t.contrato)==='plazo_fijo'?'7':'1'):(esTer?'2':'0');
  const f=Array(105).fill('0');const set=(n,v)=>{f[n-1]=String(v==null?'':v)};
  set(1,rp.num);set(2,rp.dv);set(3,nm.apPat.slice(0,30));set(4,nm.apMat.slice(0,30));set(5,nm.nombres.slice(0,30));
  set(6,sexo);set(7,'0');set(8,'01');set(9,mm+ay);set(10,'');set(11,'AFP');set(12,'0');set(13,c.dias||0);set(14,'00');set(15,mov);set(16,'');set(17,'');
  set(18,c.tramo||'D');set(19,+t.cargas||0);set(20,'0');set(21,'0');set(22,c.asig||0);set(23,'0');set(24,'0');set(25,'N');
  set(26,AFP_COD[t.afp]||'00');set(27,c.iA||0);set(28,c.afp||0);set(29,c.ref||0);set(30,'0');set(31,'0');set(32,'0');set(33,'0');set(34,'0');set(35,'');set(36,'');set(37,'');set(38,'0');set(39,'0');
  set(41,'');set(46,'');set(48,'0');set(49,'0');set(60,'0');set(61,'0');
  set(70,codSal==='07'?(c.salud||0):0);
  set(71,c.mut||0);
  set(75,codSal);set(76,'');
  if(codSal!=='07'){set(77,c.iA||0);set(78,'1');set(79,c.salud||0);set(80,c.leg||0);set(81,c.adic||0)}
  set(83,'00');set(96,'00');set(97,c.iA||0);set(98,'0');set(99,'');
  set(100,c.iC||0);set(101,c.afcT||0);set(102,c.afcE||0);set(103,'0');set(104,'');set(105,'');
  return f.map(x=>String(x).replace(/;/g,' ')).join(';');
 });
 return{nombre:`previred_${rutClean(e.rut)||'empresa'}_${ym.replace('-','')}.txt`,contenido:lineas.join('\r\n')+'\r\n',faltan};
}

/* ---- DJ 1887 formato SII (simple, sin encabezado, separado por ";") ---- */
function dj1887Sii(anio){
 const gs=dj1887(anio);if(!gs.length)return null;const e=emp()||{};
 const filas=gs.map((g,i)=>{const rp=RUT_PARTES(g.rut);const meses=MESES.map((m,j)=>g.mes[j]?'C':'');return [rp.num,rp.dv,Math.round(g.trib||0),Math.round(g.iu||0),0,0,0,...meses,i+1].join(';')});
 return{nombre:`DJ1887_${rutClean(e.rut)||'empresa'}_${anio}.csv`,contenido:filas.join('\r\n')+'\r\n'};
}

/* ---- Cuadre del impuesto único de remuneraciones con el F29 código 48 ---- */
function cuadreF29Iu(ym){
 const remu=Math.round(sum(((S.remu||{})[ym]||{}).liqs||[],l=>(l.c||{}).iu||0));
 const s29=((S.rcvsii||{})[ym]||{});const cods=Array.isArray((s29.f29||{}).codigos)?s29.f29.codigos:[];const c=cods.find(x=>String(x.codigo)==='48'&&x.valor!==null&&x.valor!==undefined);
 const tieneSii=cods.length>0;const f29=tieneSii?Math.round(+((c||{}).valor||0)):null;
 const app=Math.round((ivaMes(ym)||{}).iu||0);const ref=f29===null?app:f29;
 return{ym,remu,app,f29,fuente:f29===null?'F29 estimado por la app':'F29 según el SII',dif:remu-ref,ok:Math.abs(remu-ref)<1};
}

/* ---- Libro en Excel con la empresa y el RUT en la esquina superior izquierda ---- */
function libroTituloRows(rows,e){e=e||emp()||{};return [[e.razon||''],[e.rut?'RUT '+rutFmt(e.rut):''],[],...rows]}
function xlsxLibroRemu(rows,e){return xlsxBytes(libroTituloRows(rows,e),'Libro de remuneraciones')}
/* ---- Respaldos ZIP por período ---- */
function respaldoMes(ym){
 const e=emp()||{};const doc=(S.remu||{})[ym]||{};const liqs=doc.liqs||[];if(!liqs.length)return null;
 const archivos=[];const hdr=['RUT','Nombre','Días','Sueldo','Horas extra','Bonos','Gratificación','Imponible','No imponible','AFP','Salud','Cesantía','Impuesto único','Anticipos','Otros descuentos','Líquido','Aportes empleador','Costo empresa'];
 const rows=[hdr,...liqs.map(l=>{const c=l.c||{};return [rutFmt(l.rut),l.nombre,c.dias,c.prop,c.hx,c.bonos,c.grat,c.imp,c.noImp,c.afp,c.salud,c.afcT,c.iu,c.ant,c.od,c.liq,c.aportes,c.costo]})];
 archivos.push([`libro_remuneraciones_${ym}.csv`,csvPlano(rows)]);
 archivos.push([`libro_remuneraciones_${ym}.xlsx`,xlsxLibroRemu(rows,e)]);
 for(const l of liqs){const r=(typeof repLiq==='function')?repLiq(ym,l.tid):null;if(r)archivos.push([`liquidaciones/${rutClean(l.rut)}_${ym}.pdf`,pdfReport(r.rep)])}
 archivos.push([`datos_remuneraciones_${ym}.json`,JSON.stringify({empresa:{razon:e.razon||'',rut:e.rut||''},periodo:ym,generado:new Date().toISOString(),uf:ufMes(ym),utm:utm(ym),parametros:prevP(),documento:doc},null,1)]);
 const ex=asientos().find(a=>a.origen&&a.origen.kind==='remu'&&a.origen.ym===ym);
 if(ex){const ar=[['Cuenta','Nombre','Debe','Haber'],...ex.lineas.map(x=>[x.cuenta,ctaNom(x.cuenta),x.debe||0,x.haber||0]),['Total','',sum(ex.lineas,x=>+x.debe||0),sum(ex.lineas,x=>+x.haber||0)]];
  archivos.push([`asiento_contable_${ym}.csv`,csvPlano([[`Asiento N° ${ex.numero} · ${ex.fecha} · ${ex.glosa}`],...ar])])}
 const inst={};for(const l of liqs){const c=l.c||{};if(!esSinAfp(l.afp)&&!l.jubilado)inst['AFP '+l.afp]=(inst['AFP '+l.afp]||0)+c.afp+c.ref;inst[l.salud]=(inst[l.salud]||0)+c.salud;inst['Seguro de cesantía (AFC)']=(inst['Seguro de cesantía (AFC)']||0)+c.afcT+c.afcE;inst['Mutual de seguridad']=(inst['Mutual de seguridad']||0)+c.mut}
 archivos.push([`cotizaciones_${ym}.csv`,csvPlano([['Institución','Monto'],...Object.entries(inst).filter(([,v])=>v).map(([k,v])=>[k,Math.round(v)])])]);
 const bytes=zipArmar(archivos);
 return{nombre:`respaldo_remuneraciones_${rutClean(e.rut)||'empresa'}_${ym}.zip`,bytes,archivos:archivos.map(a=>a[0])};
}
function respaldoAnio(anio){
 const e=emp()||{};const meses=remuMesesAnio(anio);if(!meses.length)return null;
 const archivos=[];const hdr=['Mes','RUT','Nombre','Días','Sueldo base proporcional','Horas extra','Bonos','Gratificación','Imponible','No imponible','AFP','Salud','Cesantía','Impuesto único','Anticipos','Otros descuentos','Líquido','Aportes empleador','Costo empresa'];
 const rows=[hdr];for(const {m,liqs} of meses)for(const l of liqs){const c=l.c||{};rows.push([MESES[m-1],rutFmt(l.rut),l.nombre,c.dias,c.prop,c.hx,c.bonos,c.grat,c.imp,c.noImp,c.afp,c.salud,c.afcT,c.iu,c.ant,c.od,c.liq,c.aportes,c.costo])}
 archivos.push([`libro_remuneraciones_${anio}.csv`,csvPlano(rows)]);
 archivos.push([`libro_remuneraciones_${anio}.xlsx`,xlsxLibroRemu(rows,e)]);
 const d=remuCostoAnual(anio);const cr=[['Mes','Trabajadores','Haberes','Líquido','Aportes empleador','Horas extra','Costo empresa','Var. % mes anterior']];d.meses.forEach(x=>cr.push([MESES[x.m-1],x.liqs.length,x.T.hab||0,x.T.liq||0,x.T.aportes||0,x.T.hx||0,x.T.costo||0,x.varPct==null?'':x.varPct]));archivos.push([`costo_laboral_${anio}.csv`,csvPlano(cr)]);
 const inst=remuInstitAnual(anio);const ir=[['Institución',...inst.mesesPresentes.map(m=>MESES[m-1]),'Total año']];inst.lista.forEach(x=>ir.push([x.nombre,...inst.mesesPresentes.map(m=>x.meses[m-1]),x.total]));ir.push(['Total',...inst.mesesPresentes.map(m=>inst.meses[m]),inst.total]);archivos.push([`instituciones_${anio}.csv`,csvPlano(ir)]);
 const gs=dj1887(anio);const dr=[['RUT','Nombre',...MESES,'Renta neta','Impuesto único']];gs.forEach(g=>dr.push([rutFmt(g.rut),g.nombre,...g.mes.map(v=>Math.round(v)),g.trib,g.iu]));archivos.push([`dj1887_${anio}.csv`,csvPlano(dr)]);
 archivos.push([`respaldo_remuneraciones_${anio}.json`,JSON.stringify({empresa:{razon:e.razon||'',rut:e.rut||''},anio,generado:new Date().toISOString(),remu:Object.fromEntries(meses.map(x=>[x.ym,S.remu[x.ym]])),vacaciones:vacRegs(),licencias:licRegs(),finiquitos:finLista()},null,1)]);
 const bytes=zipArmar(archivos);
 return{nombre:`respaldo_remuneraciones_${rutClean(e.rut)||'empresa'}_${anio}.zip`,bytes,archivos:archivos.map(a=>a[0])};
}
