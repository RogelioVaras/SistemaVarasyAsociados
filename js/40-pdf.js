/* Partida Doble · Generador de PDF propio (sin librerías externas) e informes en PDF. */
/* ============ PDF ============ */
const HW='278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'.split(',').map(Number);
const HB='278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584'.split(',').map(Number);
const WSP={'°':400,'º':365,'ª':370,'¿':611,'¡':333,'·':278,'–':556,'—':1000,'…':1000,'€':556,'“':333,'”':333,'‘':222,'’':222};
function charW(ch,b){const T=b?HB:HW;let c=ch.charCodeAt(0);if(c>=32&&c<=126)return T[c-32];if(WSP[ch])return WSP[ch];const base=ch.normalize('NFD')[0];c=base.charCodeAt(0);return c>=32&&c<=126?T[c-32]:556}
const WIN={'–':'\x96','—':'\x97','…':'\x85','“':'\x93','”':'\x94','‘':'\x91','’':'\x92','€':'\x80','−':'-'};
function pdfEsc(s){let o='';for(const ch of String(s)){let c=WIN[ch]||ch;if(c.charCodeAt(0)>255)c='?';o+=c==='\\'||c==='('||c===')'?'\\'+c:c}return o}
class MiniPDF{constructor(land){this.W=land?841.89:595.28;this.H=land?595.28:841.89;this.pages=[];this.newPage()}
 newPage(){this.c=[];this.pages.push(this.c)}
 tw(s,size,b){let w=0;for(const ch of String(s))w+=charW(ch,b);return w*size/1000}
 fit(s,maxW,size,b){s=String(s??'');if(this.tw(s,size,b)<=maxW)return s;while(s.length>1&&this.tw(s+'…',size,b)>maxW)s=s.slice(0,-1);return s+'…'}
 text(x,y,s,o={}){s=String(s??'');if(!s)return;const size=o.size||9,b=o.bold?1:0;const w=this.tw(s,size,b);if(o.align==='right')x-=w;else if(o.align==='center')x-=w/2;const col=o.color||[0.08,0.13,0.11];
  this.c.push(`BT ${col.map(v=>v.toFixed(3)).join(' ')} rg /F${b+1} ${size} Tf ${x.toFixed(2)} ${(this.H-y).toFixed(2)} Td (${pdfEsc(s)}) Tj ET`)}
 line(x1,y1,x2,y2,w=0.5,g=0.6){this.c.push(`${g} G ${w} w ${x1.toFixed(2)} ${(this.H-y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.H-y2).toFixed(2)} l S`)}
 rect(x,y,w,h,rgb){this.c.push(`${rgb.map(v=>v.toFixed(3)).join(' ')} rg ${x.toFixed(2)} ${(this.H-y-h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`)}
 out(){const o=[];const add=s=>{o.push(s);return o.length};add('<< /Type /Catalog /Pages 2 0 R >>');add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids=[];for(const pg of this.pages){const st=pg.join('\n');const cn=add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`);kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cn} 0 R >>`))}
  o[1]=`<< /Type /Pages /Kids [${kids.map(k=>k+' 0 R').join(' ')}] /Count ${kids.length} >>`;
  let out='%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';const offs=[];o.forEach((b,i)=>{offs.push(out.length);out+=`${i+1} 0 obj\n${b}\nendobj\n`});const xr=out.length;
  out+=`xref\n0 ${o.length+1}\n0000000000 65535 f \n`+offs.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${o.length+1} /Root 1 0 R /Info << /Producer (Partida Doble) >> >>\nstartxref\n${xr}\n%%EOF`;
  const u=new Uint8Array(out.length);for(let i=0;i<out.length;i++)u[i]=out.charCodeAt(i)&255;return u}}
const GRAY=[0.38,0.45,0.41];
function pdfReport({title,sub,cols,rows,land,firmas,nota}){const pdf=new MiniPDF(land);const M=36;const e=emp()||{};const usable=pdf.W-2*M;const tw=sum(cols,c=>c.w);const xs=[];let x=M;const ws=cols.map(c=>c.w/tw*usable);cols.forEach((c,i)=>{xs.push(x);x+=ws[i]});let y;
 const header=withHead=>{y=M;pdf.text(M,y+9,e.razon||'',{bold:1,size:11});pdf.text(M,y+21,`RUT ${rutFmt(e.rut)}${e.giro?' · '+e.giro:''}`,{size:7.5,color:GRAY});if(e.direccion)pdf.text(M,y+31,`${e.direccion}${e.comuna?', '+e.comuna:''}`,{size:7.5,color:GRAY});
  pdf.text(pdf.W-M,y+9,title,{bold:1,size:12,align:'right'});if(sub)pdf.text(pdf.W-M,y+21,sub,{size:7.5,align:'right',color:GRAY});y+=40;pdf.line(M,y,pdf.W-M,y,0.8,0.2);y+=6;
  if(withHead&&cols.some(c=>c.h)){pdf.rect(M,y,usable,15,[0.9,0.93,0.91]);cols.forEach((c,i)=>{if(!c.h)return;pdf.text(c.align==='right'?xs[i]+ws[i]-4:xs[i]+4,y+10,pdf.fit(c.h.toUpperCase(),ws[i]-6,6.5,1),{size:6.5,bold:1,align:c.align,color:GRAY})});y+=17}};
 header(true);const bottom=pdf.H-M-24;
 for(const r of rows){const st=r.style||'';const cells=r.cells||r;const fs=r.size||7.5;const h=st==='gap'?8:(r.h||13);if(y+h>bottom){pdf.newPage();header(true)}if(st==='gap'){y+=h;continue}
  if(st==='title'){pdf.text(M,y+10,cells[0],{bold:1,size:10});y+=h+2;continue}
  if(st==='sub'||st==='tot')pdf.rect(M,y,usable,h,[0.95,0.965,0.955]);if(st==='tot')pdf.line(M,y,pdf.W-M,y,0.8,0.15);
  cells.forEach((v,i)=>{const c=cols[i];if(!c||v==null||v==='')return;const ind=r.indent&&c.align!=='right'?10:0;const cw=ws[i]-8-ind;const s=pdf.fit(v,cw,fs,st||r.bold?1:0);pdf.text(c.align==='right'?xs[i]+ws[i]-4:xs[i]+4+ind,y+h-4,s,{size:fs,bold:!!st||!!r.bold,align:c.align})});
  if(!st)pdf.line(M,y+h,pdf.W-M,y+h,0.3,0.86);y+=h}
 if(nota){const size=6.6;const lins=[];let lin='';for(const w of String(nota).split(/\s+/)){const t=lin?lin+' '+w:w;if(pdf.tw(t,size,0)>usable&&lin){lins.push(lin);lin=w}else lin=t}if(lin)lins.push(lin);
  if(y+lins.length*(size+2.5)+10>bottom){pdf.newPage();header(false)}y+=8;for(const l of lins){pdf.text(M,y+size,l,{size,color:GRAY});y+=size+2.5}}
 if(firmas&&firmas.length){if(y+80>bottom){pdf.newPage();header(false)}y+=60;const fw=usable/firmas.length;firmas.forEach((f,i)=>{const cx=M+fw*i+fw/2;pdf.line(cx-75,y,cx+75,y,0.6,0.25);pdf.text(cx,y+11,f[0],{size:8,bold:1,align:'center'});if(f[1])pdf.text(cx,y+21,f[1],{size:7.5,align:'center',color:GRAY})})}
 const n=pdf.pages.length;pdf.pages.forEach((pg,i)=>{pdf.c=pg;pdf.text(M,pdf.H-M+8,`Emitido el ${fd(hoy())} con Partida Doble`,{size:6.5,color:GRAY});pdf.text(pdf.W-M,pdf.H-M+8,`Página ${i+1} de ${n}`,{size:6.5,align:'right',color:GRAY})});
 return pdf.out()}
const F=n=>fmt(n),FZ=n=>fz(n);
/* Arma el informe de una liquidación y su nombre de archivo: sirve para verla, imprimirla
   o enviarla por correo, sin pasar por el diálogo de descarga. */
function repLiq(ym,id){const per=perTxt();const e=emp()||{};
const l=((S.remu[ym]||{}).liqs||[]).find(x=>x.tid===id);if(!l)return null;const c=l.c;const t=trabajadores().find(x=>x.id===id)||{};const rows=[];const r=(a,b,st)=>{if(b||st)rows.push({style:st,cells:[a,typeof b==='number'?F(b):b]})};
  rows.push({cells:[`Trabajador: ${l.nombre}`,`RUT ${rutFmt(l.rut)}`]});r('Cargo',l.cargo||'—');r('Fecha de ingreso',t.ingreso?fd(t.ingreso):'—');r('Contrato',l.contrato==='plazo_fijo'?'Plazo fijo':'Indefinido');r('Previsión',`${l.jubilado?'Jubilado (sin AFP)':esSinAfp(l.afp)?SIN_AFP:'AFP '+l.afp} · ${l.salud}`);r('Días trabajados',String(c.dias));if(l.licencias&&l.licencias.dias)rows.push({cells:[`Licencia o ausencia: ${l.licencias.dias} día(s) descontados de los días trabajados`,'']});rows.push({style:'gap'});
  r('Haberes imponibles','', 'sub');r('Sueldo base proporcional',c.prop);r(`Horas extra (${l.hx||0} h)`,c.hx);r('Bonos',c.bonos);r('Gratificación legal',c.grat);r('Total imponible',c.imp,'sub');
  r('Haberes no imponibles','','sub');r('Colación',c.col);r('Movilización',c.mov);r(`Asignación familiar (tramo ${c.tramo})`,c.asig);r('Otros haberes',c.onI);r('Total haberes',c.hab,'tot');rows.push({style:'gap'});
  r('Descuentos','','sub');r(afpEtq(l.afp,c.afpT,l.jubilado),c.afp);r(`Salud ${l.salud} (7%)`,c.leg);r('Adicional de salud',c.adic);r('Seguro de cesantía',c.afcT);r('Impuesto único',c.iu);r('Anticipos',c.ant);r('Otros descuentos',c.od);r('Total descuentos',c.desc,'sub');
  r('Líquido a pagar',c.liq,'tot');rows.push({cells:[`Son: ${numPalabras(c.liq).replace(/veintiuno$/,'veintiún').replace(/uno$/,'un')} pesos.`,'']});rows.push({style:'gap'});
  rows.push({cells:[`Base tributable ${F(c.trib)} · UTM ${F(c.utm)} · UF ${new Intl.NumberFormat('es-CL',{maximumFractionDigits:2}).format(c.uf)}`,'']});rows.push({cells:[`Aportes del empleador: reforma previsional ${F(c.ref)}, cesantía ${F(c.afcE)}, mutual ${F(c.mut)}`,'']});
  const rep={title:'Liquidación de remuneraciones',sub:per,cols:[{h:'',w:5},{h:'',w:1.6,align:'right'}],rows,firmas:[['Empleador',e.repLegal||e.razon],['Trabajador',`${l.nombre} · ${rutFmt(l.rut)}`]]};
const nombre=`liquidacion_${rutClean(l.rut)||id}_${ym}.pdf`;
 return {rep,nombre}}
/* Comprobante de vacaciones y finiquito en PDF (respaldo del cálculo). */
function repVac(tid){
 const e=emp()||{};const t=trabajadores().find(x=>x.id===tid);if(!t)return null;const s=vacSaldo(t,hoy());
 const rows=[];const r=(a,b,st)=>{if(b||st)rows.push({style:st,cells:[a,b==null?'':String(b)]})};
 r('Trabajador',`${t.nombre} · RUT ${rutFmt(t.rut)}`);r('Cargo',t.cargo||'—');r('Fecha de ingreso',t.ingreso?fd(t.ingreso):'—');r('Fecha de corte',fd(s.hasta));
 r('Antigüedad',`${s.anios} año(s) ${s.meses} mes(es) ${s.dias} día(s)`);r('Días devengados',String(s.devengado).replace('.',','));r('Días tomados',String(s.tomados).replace('.',','));r('Saldo de feriado',`${String(s.saldo).replace('.',',')} día(s) hábiles`,'tot');
 rows.push({style:'gap'});
 rows.push({style:'sub',cells:['Feriados tomados','Desde','Hasta','Días']});
 for(const g of vacRegs().filter(x=>x.tid===tid).sort((a,b)=>a.desde<b.desde?-1:1)) rows.push({cells:[g.nota||'Feriado',fd(g.desde),fd(g.hasta),String(g.dias).replace('.',',')]});
 const rep={title:'Comprobante de vacaciones',sub:`Al ${fd(s.hasta)}`,cols:[{h:'',w:4},{h:'',w:1.6},{h:'',w:1.6},{h:'',w:.8,align:'right'}],rows,firmas:[['Empleador',e.repLegal||e.razon],['Trabajador',`${t.nombre} · ${rutFmt(t.rut)}`]],nota:'Feriado legal: 15 días hábiles por año con más de un año de servicio (art. 67 del Código del Trabajo). No se compensa en dinero salvo al término del contrato (art. 73).'};
 return{rep,nombre:`vacaciones_${rutClean(t.rut)||tid}.pdf`};
}
function repFin(fin){
 if(!fin)return null;const e=emp()||{};const rows=[];const r=(a,b,st)=>{if(b||st)rows.push({style:st,cells:[a,b==null?'':String(b)]})};
 r('Trabajador',`${fin.nombre} · RUT ${rutFmt(fin.rut)}`);r('Cargo',fin.cargo||'—');r('Fecha de ingreso',fin.ingreso?fd(fin.ingreso):'—');r('Fecha de término',fd(fin.fechaTermino));r('Causal',fin.causalTxt);r('Aviso previo',fin.aviso==='si'?'Sí, se otorgaron 30 días':(fin.aviso==='no'?'No se otorgó (sustitutiva)':'No aplica'));
 r('Servicio',`${fin.anios} año(s) ${fin.meses} mes(es) ${fin.dias} día(s)`);r('Años para indemnización',`${String(fin.aniosFrac).replace('.',',')}${fin.indemLegal&&fin.aniosFrac>fin.tope?' (tope '+fin.tope+' años)':''}`);
 rows.push({style:'gap'});
 rows.push({style:'sub',cells:['Haberes','Monto']});
 r('Indemnización por años de servicio',fmt(fin.indemnAnios));r('Indemnización sustitutiva del aviso previo',fmt(fin.indemnAviso));r('Indemnización pactada',fmt(fin.pactada));r(`Feriado legal y proporcional (${String(fin.feriadoDias).replace('.',',')} días)`,fmt(fin.feriadoMonto));r(`Remuneración pendiente (${fin.diasPend} días)`,fmt(fin.remPend));r('Otros haberes',fmt(fin.otros));r('Total haberes',fmt(fin.haberes),'sub');r('Descuentos',fmt(fin.descuentos));r('Total a pagar',fmt(fin.total),'tot');
 rows.push({style:'gap'});rows.push({cells:[`Son: ${numPalabras(fin.total)} pesos.`,'']});
 const rep={title:'Finiquito de trabajo',sub:`Término ${fd(fin.fechaTermino)}`,cols:[{h:'Concepto',w:5},{h:'Monto',w:1.6,align:'right'}],rows,firmas:[['Empleador',e.repLegal||e.razon],['Trabajador',`${fin.nombre} · ${rutFmt(fin.rut)}`]],nota:'Documento de respaldo del cálculo. Revise los montos antes de la firma y pague en el plazo legal.'};
 return{rep,nombre:`finiquito_${rutClean(fin.rut)||fin.id}_${fin.fechaTermino}.pdf`};
}
function exportPDF(w,id){const e=emp();if(!e)return;const R=rango();const per=perTxt();let rep,nombreFijo='';
 if(w==='diario'){const rows=[];let D=0,H=0;for(const a of asientos().filter(a=>enRango(a.fecha,R))){rows.push({style:'sub',cells:[String(a.numero),`${fd(a.fecha)} · ${a.tipo||''} · ${a.glosa}`,'','']});for(const l of a.lineas){D+=+l.debe||0;H+=+l.haber||0;rows.push({indent:1,cells:[l.cuenta,ctaNom(l.cuenta)+(l.rut?` · ${rutFmt(l.rut)}`:'')+(l.glosa?` · ${l.glosa}`:''),FZ(l.debe),FZ(l.haber)]})}}
  rows.push({style:'tot',cells:['','Totales del período',F(D),F(H)]});rep={title:'Libro diario',sub:per,cols:[{h:'N° / Cuenta',w:1},{h:'Detalle',w:4.6},{h:'Debe',w:1.3,align:'right'},{h:'Haber',w:1.3,align:'right'}],rows}}
 else if(w==='mayor'){
  const todosAnios=!!S.mayorTodosAnios;const perMayor=mayorPerTxt();const ccTxt=centroFiltroVal(S.mayorCc)!==undefined?' · Centro: '+centroFiltroTxt(S.mayorCc):'';
  const colsMayor=[{h:'Fecha',w:1},{h:'N°',w:.6},{h:'Glosa',w:4},{h:'Debe',w:1.2,align:'right'},{h:'Haber',w:1.2,align:'right'},{h:'Saldo',w:1.3,align:'right'}];
  if(todosAnios)nombreFijo=`libro_mayor_${rutClean(e.rut)}_${S.mayorCta===MAYOR_TODAS?'todas_las_cuentas_':''}todos_los_anios.pdf`;
  if(S.mayorCta===MAYOR_TODAS){const rows=[];for(const k of mayorCuentas(todosAnios)){const {si,movs}=mayorData(k,todosAnios);let s=si;let D=0,H=0;rows.push({style:'sub',cells:['','',`${k} · ${ctaNom(k)}`,'','',F(si)]});for(const {a,l} of movs){s+=(+l.debe||0)-(+l.haber||0);D+=+l.debe||0;H+=+l.haber||0;rows.push([fd(a.fecha),String(a.numero),a.glosa+(l.glosa?' · '+l.glosa:''),FZ(l.debe),FZ(l.haber),F(s)])}
   rows.push({style:'tot',cells:['','','Totales y saldo final',F(D),F(H),F(s)]});rows.push(['','','','','',''])}
   rep={title:'Libro mayor',sub:`Todas las cuentas · ${perMayor}${ccTxt}`,cols:colsMayor,rows}}
  else{const {si,movs}=mayorData(S.mayorCta,todosAnios);let s=si;const rows=[{style:'sub',cells:['','','Saldo inicial','','',F(si)]}];let D=0,H=0;for(const {a,l} of movs){s+=(+l.debe||0)-(+l.haber||0);D+=+l.debe||0;H+=+l.haber||0;rows.push([fd(a.fecha),String(a.numero),a.glosa+(l.glosa?' · '+l.glosa:''),FZ(l.debe),FZ(l.haber),F(s)])}
   rows.push({style:'tot',cells:['','','Totales y saldo final',F(D),F(H),F(s)]});rep={title:'Libro mayor',sub:`${ctaTxt(S.mayorCta)} · ${perMayor}${ccTxt}`,cols:colsMayor,rows}}}
 else if(w==='compras'||w==='ventas'){const sg=d=>+d.tipo===61?-1:1;const docs=docsDe(w).filter(d=>enRango(d.fecha,R)).sort((a,b)=>a.fecha<b.fecha?-1:1);const rows=docs.map(d=>[CORTO[d.tipo]||String(d.tipo),d.folio,fd(d.fecha),rutFmt(d.rut),d.razon,FZ(d.exento),FZ(d.neto),FZ((+d.iva||0)+(+d.ivaUC||0)),F(d.total)]);
  rows.push({style:'tot',cells:['','','','',`Totales (${docs.length} documentos; notas de crédito restan)`,F(sum(docs,d=>sg(d)*d.exento)),F(sum(docs,d=>sg(d)*d.neto)),F(sum(docs,d=>sg(d)*((+d.iva||0)+(+d.ivaUC||0)))),F(sum(docs,d=>sg(d)*d.total))]});
  rep={title:w==='compras'?'Libro de compras':'Libro de ventas',sub:per,land:1,cols:[{h:'Tipo',w:.7},{h:'Folio',w:1},{h:'Fecha',w:.9},{h:'RUT',w:1.1},{h:'Razón social',w:3.2},{h:'Exento',w:1,align:'right'},{h:'Neto',w:1.1,align:'right'},{h:'IVA',w:1,align:'right'},{h:'Total',w:1.2,align:'right'}],rows}}
 else if(w==='balance'){const {rows:B,T,res}=balance8();const k=['d','h','sd','sa','ac','pa','pe','ga'];const rows=B.map(r=>[r.c,r.n,...k.map(x=>FZ(r[x]))]);rows.push({style:'sub',cells:['','Sumas',...k.map(x=>F(T[x]))]});
  rows.push(['',res>=0?'Utilidad del ejercicio':'Pérdida del ejercicio','','','','',res<0?F(-res):'',res>0?F(res):'',res>0?F(res):'',res<0?F(-res):'']);
  rows.push({style:'tot',cells:['','Totales',F(T.d),F(T.h),F(T.sd),F(T.sa),F(T.ac+(res<0?-res:0)),F(T.pa+(res>0?res:0)),F(T.pe+(res>0?res:0)),F(T.ga+(res<0?-res:0))]});
  rep={title:'Balance de 8 columnas',sub:`Del 01-01-${S.anio} al ${fd(R[1])}`,land:1,cols:[{h:'Código',w:.8},{h:'Cuenta',w:2.6},...['Debe','Haber','Deudor','Acreedor','Activo','Pasivo','Pérdida','Ganancia'].map(h=>({h,w:1,align:'right'}))],rows,firmas:[['Representante legal',e.repLegal||''],['Contador','']],nota:AVISO_INFORME}}
 else if(w==='eeff'){const {A,M,prev,bal,cuentasG}=eeffData();const tot=(map,g,d)=>map?sum(cuentasG(g),c=>bal(map,c.codigo,d)):0;const colM=!!M;const rows=[{style:'title',cells:['Estado de resultados']}];
  const sec=(g,t,d)=>{rows.push({style:'sub',cells:[t,colM?F(tot(M,g,d)):'',F(tot(A,g,d))]});cuentasG(g).forEach(c=>rows.push({indent:1,cells:[`${c.codigo} ${c.nombre}`,colM?F(bal(M,c.codigo,d)):'',F(bal(A,c.codigo,d))]}))};
  const ing=tot(A,'ING',0),cos=tot(A,'COS',1),gas=tot(A,'GAS',1),imp=tot(A,'IMP',1),mi=tot(M,'ING',0),mc=tot(M,'COS',1),mg=tot(M,'GAS',1),mim=tot(M,'IMP',1);
  sec('ING','Ingresos de explotación',0);sec('COS','Costo de ventas',1);rows.push({bold:1,cells:['Margen bruto',colM?F(mi-mc):'',F(ing-cos)]});sec('GAS','Gastos de administración y ventas',1);rows.push({bold:1,cells:['Resultado antes de impuesto',colM?F(mi-mc-mg):'',F(ing-cos-gas)]});if(cuentasG('IMP').length)sec('IMP','Impuesto a la renta',1);
  const resA=ing-cos-gas-imp;rows.push({style:'tot',cells:[resA>=0?'Utilidad del ejercicio':'Pérdida del ejercicio',colM?F(mi-mc-mg-mim):'',F(resA)]});rows.push({style:'gap'});rows.push({style:'title',cells:['Balance general clasificado']});
  const bs=(g,t,d)=>{rows.push({style:'sub',cells:[t,'',F(tot(A,g,d))]});cuentasG(g).forEach(c=>rows.push({indent:1,cells:[`${c.codigo} ${c.nombre}`,'',F(bal(A,c.codigo,d))]}))};
  bs('AC','Activo corriente',1);bs('ANC','Activo no corriente',1);rows.push({style:'tot',cells:['Total activos','',F(tot(A,'AC',1)+tot(A,'ANC',1))]});bs('PC','Pasivo corriente',0);bs('PNC','Pasivo no corriente',0);
  const ant=prev.haber-prev.debe;rows.push({style:'sub',cells:['Patrimonio','',F(tot(A,'PAT',0)+ant+resA)]});cuentasG('PAT').forEach(c=>rows.push({indent:1,cells:[`${c.codigo} ${c.nombre}`,'',F(bal(A,c.codigo,0))]}));if(Math.round(ant))rows.push({indent:1,cells:['Resultados de ejercicios anteriores sin cerrar','',F(ant)]});rows.push({indent:1,cells:['Resultado del ejercicio','',F(resA)]});
  rows.push({style:'tot',cells:['Total pasivos y patrimonio','',F(tot(A,'PC',0)+tot(A,'PNC',0)+tot(A,'PAT',0)+ant+resA)]});
  rep={title:'Estados financieros',sub:`Al ${fd(R[1])}`,cols:[{h:'Concepto',w:4.5},{h:colM?MESES[S.mes-1]:'',w:1.2,align:'right'},{h:'Acumulado',w:1.3,align:'right'}],rows,firmas:[['Representante legal',e.repLegal?`${e.repLegal}${e.repRut?' · '+rutFmt(e.repRut):''}`:''],['Contador','']],nota:AVISO_INFORME}}
 else if(w==='f29'){const x=ivaMes(ymSel());const L=(c,t,n,m,st)=>({style:st,cells:[c,t,n===''||n==null?'':String(n),m===''?'':F(m)]});
  const rows=[{style:'title',cells:['Débitos']},L('503 / 502','Facturas emitidas',x.V.f33.n,x.V.f33.iva),L('110 / 111','Boletas',x.V.b39.n,x.V.b39.iva),L('512 / 513','Notas de débito emitidas',x.V.nd.n,x.V.nd.iva),L('509 / 510','Notas de crédito emitidas',x.V.nc.n,x.V.nc.iva),L('538','Total débitos','',x.debito,'tot'),
   {style:'title',cells:['Créditos']},L('519 / 520','Facturas recibidas del giro',x.C.f33.n,x.C.f33.iva),L('531 / 532','Notas de débito recibidas',x.C.nd.n,x.C.nd.iva),L('527 / 528','Notas de crédito recibidas',x.C.nc.n,x.C.nc.iva)];
  if(x.C.fc46.n)rows.push(L('—','Facturas de compra emitidas',x.C.fc46.n,x.C.fc46.iva));if(x.C.din.n)rows.push(L('534 / 535','Importaciones del giro (DIN)',x.C.din.n,x.C.din.iva));if(x.uc)rows.push(L('—','IVA uso común (proporcional)','',x.ucRec));
  rows.push(L('504','Remanente crédito fiscal mes anterior','',x.remAnt),L('537','Total créditos','',x.credito+x.remAnt,'tot'),{style:'title',cells:['Determinación']},L('89','IVA determinado a pagar','',x.ivaPagar),L('77','Remanente para el período siguiente','',x.remSig),L('563','Base imponible PPM','',x.base),{cells:['115','Tasa PPM (%)','',String(x.tasa).replace('.',',')]},L('62','PPM neto determinado','',x.ppm),L('48','Impuesto único remuneraciones','',x.iu),L('151','Retención honorarios','',x.ret));
  if(x.ret46)rows.push(L('—','IVA retenido facturas de compra','',x.ret46));rows.push(L('91','Total a pagar dentro del plazo legal','',x.total,'tot'));
  rep={title:'Propuesta Formulario 29',sub:per,cols:[{h:'Código',w:1},{h:'Concepto',w:5},{h:'Cant.',w:.8,align:'right'},{h:'Monto',w:1.4,align:'right'}],rows}}
 else if(w==='remu'){const liqs=((S.remu[ymSel()]||{}).liqs||[]).slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));const T=totRemu(liqs);const rows=liqs.map(l=>{const c=l.c;return [`${l.nombre} · ${rutFmt(l.rut)}`,String(c.dias),F(c.imp),FZ(c.noImp),F(c.afp),F(c.salud),FZ(c.afcT),FZ(c.iu),FZ(c.ant+c.od),F(c.liq),F(c.costo)]});
  rows.push({style:'tot',cells:['Totales','',F(T.imp),F(T.noImp),F(T.afp),F(T.salud),F(T.afcT),F(T.iu),F((T.ant||0)+(T.od||0)),F(T.liq),F(T.costo)]});
  rep={title:'Libro de remuneraciones',sub:per,land:1,cols:[{h:'Trabajador',w:3.2},{h:'Días',w:.5,align:'right'},...['Imponible','No imponible','AFP','Salud','Cesantía','Imp. único','Otros desc.','Líquido','Costo empresa'].map(h=>({h,w:1,align:'right'}))],rows,firmas:[['Representante legal',e.repLegal||'']]}}
 else if(w==='liq'){const r=repLiq(ymSel(),id);if(!r)return;rep=r.rep;nombreFijo=r.nombre}
 else if(w==='vac'){const r=repVac(id);if(!r)return;rep=r.rep;nombreFijo=r.nombre}
 else if(w==='fin'){const r=repFin(finDe(id));if(!r)return;rep=r.rep;nombreFijo=r.nombre}
 else if(w==='comprobante'){const a=asientos().find(x=>x.id===id);if(!a)return;const L=a.lineas||[];const D=sum(L,l=>+l.debe||0),H=sum(L,l=>+l.haber||0);const rows=[];
  const meta=(k,v)=>rows.push({cells:[`${k}: ${v}`,'','']});
  meta('Comprobante N°',String(a.numero));meta('Fecha',fd(a.fecha));meta('Tipo',a.tipo||'—');meta('Glosa',a.glosa||'—');if(a.origen)meta('Documento de origen',ORIGEN_TXT[a.origen.kind]||a.origen.kind);
  rows.push({style:'gap'});
  for(const l of L){const extra=[l.glosa,l.rut?`RUT ${rutFmt(l.rut)}`:'',l.ref?`Doc ${l.ref}`:''].filter(Boolean).join(' · ');
   rows.push({indent:1,cells:[`${l.cuenta} ${ctaNom(l.cuenta)}${extra?' · '+extra:''}`,FZ(l.debe),FZ(l.haber)]})}
  rows.push({style:'tot',cells:['Totales del comprobante',F(D),F(H)]});rows.push({style:'gap'});
  rows.push({cells:[`Son: ${numPalabras(D)} pesos.`,'','']});
  const autor=a.creadoPor?quien(a.creadoPor):(S.email||'');
  nombreFijo=`comprobante_${String(a.numero)}_${a.fecha}.pdf`;
  rep={title:'Comprobante contable',sub:`N° ${a.numero} · ${fd(a.fecha)}`,cols:[{h:'Cuenta y detalle',w:4.6},{h:'Debe',w:1.2,align:'right'},{h:'Haber',w:1.2,align:'right'}],rows,
   firmas:[['Confeccionado por',autor],['Revisado por',''],['Representante legal',e.repLegal||e.razon||'']]}}
 else if(w==='cobrar'||w==='pagar'){const {f,esCob,plazo,ver}=facturasFiltradas(w);
  const rows=ver.map(r=>[r.rut==='SINRUT'?'':rutFmt(r.rut),r.razon,CORTO[r.tipo]||String(r.tipo),String(r.folio),fd(r.fecha),fd(r.vence),F(r.total),FZ(r.pagado),FZ(r.pend),String(r.dias)]);
  rows.push({style:'tot',cells:['','Totales','','','','',F(sum(ver,r=>r.total)),F(sum(ver,r=>r.pagado)),F(sum(ver,r=>r.pend)),'']});
  const cab=esCob?'Cobrado':'Pagado';
  rep={title:esCob?'Facturas por cobrar':'Facturas por pagar',sub:`Del ${fd(f.desde)} al ${fd(f.hasta)} · vencimiento a ${plazo} días · el pendiente ya tiene aplicadas las notas de crédito y los abonos`,land:1,
   cols:[{h:'RUT',w:1.1},{h:'Razón social',w:3},{h:'Tipo',w:.7},{h:'Folio',w:.9},{h:'Fecha',w:.9},{h:'Vence',w:.9},{h:'Total',w:1.2,align:'right'},{h:cab,w:1.1,align:'right'},{h:'Pendiente',w:1.2,align:'right'},{h:'Días',w:.6,align:'right'}],rows}}
 else if(w==='honorarios'){const list=honDe().filter(h=>enRango(h.fecha,R)).sort((a,b)=>a.fecha<b.fecha?-1:1);const ret=h=>h.retenida===false?0:h.ret;
  const rows=list.map(h=>[fd(h.fecha),String(h.numero),rutFmt(h.rut),h.nombre,F(h.bruto),FZ(ret(h)),F(h.bruto-ret(h))]);
  rows.push({style:'tot',cells:['Totales','','','',F(sum(list,h=>h.bruto)),F(sum(list,ret)),F(sum(list,h=>h.bruto-ret(h)))]});
  rep={title:'Libro de honorarios',sub:`${per} · ${list.length} boletas`,land:1,cols:[{h:'Fecha',w:.9},{h:'N° boleta',w:1},{h:'RUT',w:1.1},{h:'Prestador',w:3.4},{h:'Bruto',w:1.2,align:'right'},{h:'Retención',w:1.2,align:'right'},{h:'Líquido',w:1.2,align:'right'}],rows}}
 else if(w==='honPagar'){const {ver,plazo}=honsFiltradas();
  const rows=ver.map(r=>[r.rut==='SINRUT'?'':rutFmt(r.rut),r.razon,String(r.folio),fd(r.fecha),fd(r.vence),F(r.bruto),FZ(r.ret),F(r.total),FZ(r.pagado),FZ(r.pend),String(r.dias)]);
  rows.push({style:'tot',cells:['','Totales','','','',F(sum(ver,r=>r.bruto)),F(sum(ver,r=>r.ret)),F(sum(ver,r=>r.total)),F(sum(ver,r=>r.pagado)),F(sum(ver,r=>r.pend)),'']});
  rep={title:'Boletas de honorarios por pagar',sub:`${per} · plazo ${plazo} días · la deuda es el líquido (bruto menos retención)`,land:1,
   cols:[{h:'RUT',w:1.1},{h:'Prestador',w:3},{h:'N° boleta',w:.8},{h:'Fecha',w:.9},{h:'Vence',w:.9},{h:'Bruto',w:1.1,align:'right'},{h:'Retención',w:1.1,align:'right'},{h:'Líquido',w:1.1,align:'right'},{h:'Pagado',w:1.1,align:'right'},{h:'Pendiente',w:1.2,align:'right'},{h:'Días',w:.6,align:'right'}],rows}}
 else if(w==='ccostos'){const r=centrosResumen();const rows=[];
  for(const b of r.bloques){rows.push({style:'sub',cells:[b.titulo,...r.cols.map(()=>''),'']});
   for(const f of b.filas)rows.push({indent:1,cells:[`${f.cuenta} ${f.nombre}`,...r.cols.map(c=>FZ(f.vals[c]||0)),FZ(f.total)]});
   rows.push({style:'sub',cells:[`Total ${b.titulo}`,...r.cols.map(c=>FZ(b.sub.vals[c]||0)),F(b.sub.total)]})}
  rows.push({style:'tot',cells:['Resultado por centro',...r.cols.map(c=>F(r.porCol[c].res)),F(r.totRes)]});
  const pctP=v=>v?(v*100).toFixed(1).replace('.',',')+'%':'—';
  rows.push({cells:['Participación en costos y gastos',...r.cols.map(c=>pctP(r.porCol[c].pct)),'100,0%']});
  rep={title:'Resultados por centro de costo',sub:`Del 01-01-${S.anio} al ${fd(R[1])} · ingresos suman, costos y gastos restan (entre paréntesis)`,land:1,
   cols:[{h:'Cuenta',w:2.8},...r.cols.map(c=>({h:r.ccNom(c),w:1.2,align:'right'})),{h:'Total',w:1.2,align:'right'}],rows,firmas:[['Representante legal',e.repLegal||''],['Contador','']]}}
 else if(w==='semanal'){const r=repSemanalPDF(id);if(!r){toast('No hay datos en ese corte.','err');return}return saveFile(r.nombre,r.bytes)}
if(!rep)return;const bytes=pdfReport(rep);const name=nombreFijo||(w==='liq'?`liquidacion_${(((S.remu[ymSel()]||{}).liqs||[]).find(x=>x.tid===id)||{}).rut||''}_${ymSel()}.pdf`:nomArchivo(rep.title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'_')).replace(/\.csv$/,'.pdf'));
 return saveFile(name,bytes)}

