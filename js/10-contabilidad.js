/* Partida Doble · Contabilidad: bloqueo de períodos, asientos, documentos de compras y ventas, e IVA. */
/* ============ Cálculos contables ============ */
/* ---- Bloqueo de períodos ---- */
const cerrado=()=>(emp()||{}).cerradoHasta||'';
const cerradoTxt=()=>{const c=cerrado();return c?`${MESES[+c.slice(5,7)-1].toLowerCase()} ${c.slice(0,4)}`:''};
const bloq=f=>!!f&&!!cerrado()&&String(f).slice(0,7)<=cerrado();
function chkBloq(...fs){if(fs.some(bloq)){toast(`Los períodos hasta ${cerradoTxt()} están cerrados. Ábrelos en Cierre y apertura para modificarlos.`,'err');throw new Error('bloq')}}
function acumulados(hasta,anio,desde,cc){const ini=`${anio}-01-01`;const m={};const prev={debe:0,haber:0};
 for(const a of asientos()){if(a.fecha>hasta)break;if(desde&&a.fecha<desde)continue;if(a.origen&&a.origen.kind==='cierre'&&a.fecha>=ini)continue;
  for(const l of a.lineas||[]){if(cc!==undefined&&((l.cc||'')!==cc))continue;const c=cm()[l.cuenta];const res=c?RES.has(c.grupo):false;const d=+l.debe||0,h=+l.haber||0;
   if(!desde&&res&&a.fecha<ini){prev.debe+=d;prev.haber+=h;continue}
   const x=m[l.cuenta]||(m[l.cuenta]={debe:0,haber:0});x.debe+=d;x.haber+=h}}
 return{m,prev}}
const cuadra=a=>Math.round(sum(a.lineas||[],l=>l.debe))===Math.round(sum(a.lineas||[],l=>l.haber));
function nextNum(anio){return asientos().filter(a=>a.fecha.startsWith(anio+'-')).reduce((m,a)=>Math.max(m,a.numero||0),0)+1}
const LIM=200000;const bytes=o=>JSON.stringify(o||{}).length;
const partesDe=(keys,ym)=>[...new Set(keys)].filter(k=>k===ym||k.startsWith(ym+'.')).sort((a,b)=>a.length-b.length||(a<b?-1:1));
function parteLibre(get,keys,ym,extra){const ks=partesDe(keys,ym);for(const k of ks)if(bytes(get(k))+extra<LIM)return k;return ks.length?`${ym}.${ks.length+1}`:ym}
async function guardarAsiento(a,oldYm){const y=a.fecha.slice(0,7);const cur=ymDeAsiento(a.id);chkBloq(a.fecha,oldYm,cur);const prevA=clone(asientos().find(x=>x.id===a.id)||null);Object.assign(a,sello(prevA));
 let target;if(cur&&cur.slice(0,7)===y)target=cur;else{if(cur){const o=clone(S.diario[cur]);o.asientos=(o.asientos||[]).filter(x=>x.id!==a.id);await putE(`diario/${cur}`,o)}target=parteLibre(k=>S.diario[k],Object.keys(S.diario),y,bytes(a))}
 const n=clone(S.diario[target]||{asientos:[]});n.asientos=(n.asientos||[]).filter(x=>x.id!==a.id);n.asientos.push(a);await putE(`diario/${target}`,n);
 if(!prevA||sumA(prevA)!==sumA(a))await audit(prevA?'modificar':'crear','Asiento',`N°${a.numero} ${a.glosa}`,prevA&&sumA(prevA),sumA(a))}
function ymDeAsiento(id){for(const [k,v] of Object.entries(S.diario)){if((v.asientos||[]).some(a=>a.id===id))return k}return null}
async function borrarAsiento(id){const y=ymDeAsiento(id);if(!y)return;chkBloq(y);const prevA=asientos().find(a=>a.id===id);const o=clone(S.diario[y]);o.asientos=o.asientos.filter(a=>a.id!==id);await putE(`diario/${y}`,o);if(prevA)await audit('eliminar','Asiento',`N°${prevA.numero} ${prevA.glosa}`,sumA(prevA),null)}
/* ---- Centros de costo ---- */
/* Catálogo por empresa: empresa.centros = [{codigo, nombre, activo}]. Cada línea de asiento
   puede llevar cc (código del centro de costo). Solo las cuentas de resultado (ingresos,
   costos, gastos e impuesto a la renta) admiten centro de costo. */
const centrosDe=()=>{const e=emp();return Array.isArray(e&&e.centros)?e.centros.filter(c=>c&&String(c.codigo||'').trim()):[]};
const centrosActivos=()=>centrosDe().filter(c=>c.activo!==false);
const centroNom=c=>{const x=centrosDe().find(y=>String(y.codigo)===String(c));return x?x.nombre:''};
const centroTxt=c=>!c?'':`${c}${centroNom(c)?' '+centroNom(c):''}`;
const centroValido=c=>!!c&&centrosDe().some(x=>String(x.codigo)===String(c)&&x.activo!==false);
const grupoRes=c=>{const x=cm()[c];return !!x&&RES.has(x.grupo)};
const exigirCentro=()=>!!(emp()||{}).exigirCentro;
const centroOpciones=(sel='',vacio='Sin centro')=>`<option value="">${esc(vacio)}</option>`+centrosActivos().map(c=>`<option value="${esc(c.codigo)}" ${String(sel)===String(c.codigo)?'selected':''}>${esc(c.codigo)} · ${esc(c.nombre)}</option>`).join('');
/* Filtros de reportes por centro: valor de selección '' o '__todos__' = todos; '__sin__' = líneas sin centro. */
const centroFiltroVal=v=>!v||v==='__todos__'?undefined:(v==='__sin__'?'':String(v));
const centroFiltroTxt=v=>{const x=centroFiltroVal(v);return x===undefined?'Todos los centros':x===''?'Sin centro':centroTxt(x)};
const centroFiltroOpts=actual=>`<option value="">Todos los centros</option><option value="__sin__" ${actual==='__sin__'?'selected':''}>Sin centro</option>`+centrosDe().map(c=>`<option value="${esc(c.codigo)}" ${String(actual)===String(c.codigo)?'selected':''}>${esc(c.codigo)} · ${esc(c.nombre)}${c.activo===false?' (inactivo)':''}</option>`).join('');
function asientoDeDoc(kind,d,numero){const k=claves();const s=+d.tipo===61?-1:1;const L=[];const cc=d.cc?String(d.cc):'';
 const add=(cuenta,monto,lado,aux)=>{monto=Math.round(monto||0);if(!monto)return;let debe=0,haber=0;if((lado==='D')===(s>0))debe=monto;else haber=monto;L.push({cuenta,debe,haber,...(aux&&d.rut?{rut:rutClean(d.rut),ref:String(d.folio)}:{}),...(cc&&grupoRes(cuenta)?{cc}:{})})};
 const total=Math.round(+d.total||0),iva=Math.round(+d.iva||0);
 if(kind==='compras'){const uc=Math.round(+d.ivaUC||0);const cf=iva+uc;add(d.cuenta||k.compras,total-cf,'D');add(k.ivaCF,cf,'D');if(+d.tipo===46){add(k.proveedores,total-iva,'H',1);add(k.ivaRet,iva,'H')}else add(k.proveedores,total,'H',1)}
 else{const ex=Math.round(+d.exento||0);add(k.clientes,total,'D',1);add(d.cuenta||k.ventas,total-iva-ex,'H');add((d.cuenta&&d.cuenta!==k.ventas)?d.cuenta:k.ventasEx,ex,'H');add(k.ivaDF,iva,'H')}
 return{id:d.asientoId||uid(),numero,fecha:d.fecha,tipo:'Traspaso',glosa:`${kind==='compras'?'Compra':'Venta'} ${CORTO[d.tipo]||d.tipo} N°${d.folio} ${d.razon||''}`.trim(),lineas:L,origen:{kind,docId:d.id}}}
function docsDe(kind){return Object.entries(S.rcv).flatMap(([ym,v])=>((v&&v[kind])||[]).map(d=>({...d,_ym:ym})))}
/* Cruce del Registro de Compras del SII con los documentos ya registrados en la empresa:
   dos documentos son el mismo si coinciden tipo, folio y RUT (igual que al importar). */
const docCruceKey=d=>`${+d.tipo||0}|${String(d.folio??'').trim()}|${rutClean(d.rut||'')}`;
function comprasSiiCruce(ym){const c=(S.rcvsii||{})[ym]||{};const reg=new Set(docsDe('compras').map(docCruceKey));
 const filas=(Array.isArray(c.compras)?c.compras:[]).map(d=>({...d,contabilizada:reg.has(docCruceKey(d))}));
 return filas.sort((a,b)=>{const fa=String(a.fecha||''),fb=String(b.fecha||'');return fa<fb?-1:fa>fb?1:(+a.folio||0)-(+b.folio||0)});}
/* Cruce de las ventas del SII con los documentos ya registrados. Las boletas electrónicas (tipo 48)
   el SII las informa como un total del mes: se dan por contabilizadas si las boletas registradas
   de ese mes (resúmenes RES- o boletas individuales) suman el mismo total. */
function ventasSiiCruce(ym){const c=(S.rcvsii||{})['ventas-'+ym]||{};const docs=docsDe('ventas');
 const reg=new Set(docs.map(docCruceKey));
 const bolMes=docs.filter(d=>String(d.fecha||'').slice(0,7)===ym&&[39,41,48].includes(+d.tipo));
 const bolTotal=bolMes.reduce((s,d)=>s+(+d.total||0),0);
 const filas=(Array.isArray(c.docs)?c.docs:[]).map(d=>{
  if(d.agregado||+d.tipo===48)return{...d,agregado:true,contabilizada:bolMes.length>0&&Math.abs(bolTotal-(+d.total||0))<=5};
  return{...d,contabilizada:reg.has(docCruceKey(d))};
 });
 return filas;}
/* Cruce de las boletas de honorarios recibidas del SII con las registradas en la empresa:
   mismo número de boleta y RUT del emisor. Una boleta anulada en el SII no se contabiliza. */
const honCruceKey=h=>`${String(h.numero??h.folio??'').trim().replace(/^0+(?=\d)/,'')}|${rutClean(h.rut||'')}`;
function honorariosSiiCruce(ym){const c=(S.rcvsii||{})['hon-'+ym]||{};
 const reg=new Set(honDe().map(h=>honCruceKey({numero:h.numero,rut:h.rut})));
 return (Array.isArray(c.boletas)?c.boletas:[]).map(b=>({...b,contabilizada:!b.anulada&&reg.has(honCruceKey({folio:b.folio,rut:b.rut}))}));}
/* Cuadre del mes contra el SII: por libro (compras, ventas, honorarios) indica si todo lo que
   informa el SII del mes está registrado en la empresa y si los totales coinciden. */
function librosSiiCuadre(ym){
 const C=S.rcvsii||{};const sgn=d=>+d.tipo===61?-1:1;const r={};
 const tot=arr=>Math.round((arr||[]).reduce((s,d)=>s+sgn(d)*(+d.total||0),0));
 const res=(pend,siiT,appT,n)=>pend?{estado:'pend',pend,n,total:siiT}:Math.abs(appT-siiT)>5?{estado:'dif',dif:Math.round(appT-siiT),n,total:siiT,totalApp:appT}:{estado:'ok',n,total:siiT};
 const c=C[ym];
 if(!c||!Array.isArray(c.compras))r.compras={estado:'sin'};
 else{const filas=comprasSiiCruce(ym);r.compras=res(filas.filter(x=>!x.contabilizada).length,tot(filas),tot(docsDe('compras').filter(d=>String(d.fecha||'').slice(0,7)===ym)),filas.length);}
 const v=C['ventas-'+ym];
 if(!v||!Array.isArray(v.docs))r.ventas={estado:'sin'};
 else{const filas=ventasSiiCruce(ym);r.ventas=res(filas.filter(x=>!x.contabilizada).length,tot(filas),tot(docsDe('ventas').filter(d=>String(d.fecha||'').slice(0,7)===ym)),filas.length);}
 const h=C['hon-'+ym];
 if(!h||!Array.isArray(h.boletas))r.honorarios={estado:'sin'};
 else{const filas=honorariosSiiCruce(ym).filter(x=>!x.anulada);const siiT=Math.round(filas.reduce((s,b)=>s+(+b.bruto||0),0));
  const appT=Math.round(honDe().filter(x=>String(x.fecha||'').slice(0,7)===ym).reduce((s,x)=>s+(+x.bruto||0),0));
  r.honorarios=res(filas.filter(x=>!x.contabilizada).length,siiT,appT,filas.length);}
 return r;
}
/* Estado del F29 del mes según la última consulta al SII (guardada en rcvsii/<ym>.f29estado). */
function f29EstadoInfo(ym){
 const st=((S.rcvsii||{})[ym]||{}).f29estado;
 if(!st)return {cls:'',txt:'Sin consultar',det:'Presiona Actualizar del SII para consultar el estado del F29.'};
 const consultado=st.consultado?`Consultado el ${fd(String(st.consultado).slice(0,10))}`:'';
 if(!st.declarado){
  const [ya,mm]=String(ym).split('-').map(Number);
  const vence=mm===12?`${ya+1}-01-20`:`${ya}-${pad(mm+1)}-20`;const vencido=hoy()>vence;
  return {cls:vencido?'bad':'warn',txt:'Sin declarar',det:(vencido?`Vencía el ${fd(vence)}`:`Vence el ${fd(vence)}`)+(consultado?` · ${consultado}`:'')};
 }
 const obs=String(st.observaciones||'').toUpperCase();const est=String(st.estado||'').trim();
 const p=[];if(st.folio)p.push('Folio '+st.folio);if(st.fecha)p.push('Presentado el '+st.fecha);if(st.moneda&&st.moneda!=='CLP')p.push(st.moneda);if(consultado)p.push(consultado);
 let cls='ok',txt='Declarado';
 if(est&&!/^vigente$/i.test(est)){cls='warn';txt='Declaración '+est.toLowerCase()}
 else if(obs==='SINOBS')txt='Declarado sin observaciones';
 else if(obs){cls='warn';txt='Declarado con observaciones'}
 return {cls,txt,det:p.join(' · ')||'Declaración registrada en el SII'};
}
/* Lote del SII: arma los documentos a registrar desde las llaves tildadas en el listado
   (compra, venta u honorarios). No guarda nada; devuelve los documentos listos y el
   recuento de los que se omiten (período cerrado, datos incompletos, ya registrados). */
function siiLoteDocs(tipo,ym,keys,cuenta){
 const ks=new Set(keys||[]);const num=v=>{const n=Math.round(pn(v));return isFinite(n)?n:0};
 const s=v=>v!==undefined&&v!==null&&v!==''?String(v):'';
 const cta=cuenta&&cm()[cuenta]?cuenta:'';
 const r={docs:[],cerrados:0,invalidos:0,yaEstaban:0};
 if(tipo==='compra'||tipo==='venta'){
  const kind=tipo==='compra'?'compras':'ventas';const def=kind==='compras'?claves().compras:claves().ventas;
  const filas=(tipo==='compra'?comprasSiiCruce(ym):ventasSiiCruce(ym)).filter(x=>!x.agregado&&ks.has(docCruceKey(x))&&!x.contabilizada);
  const exist=new Set(docsDe(kind).map(docCruceKey));
  for(const d of filas){
   const tipoDoc=num(d.tipo),folio=s(d.folio).trim(),fecha=s(d.fecha),rut=rutClean(d.rut||''),total=num(d.total);
   const sinRutOk=kind==='ventas'&&[39,41].includes(tipoDoc);
   if(!fecha||!folio||!tipoDoc||!(total>0)||(!rut&&!sinRutOk)||(rut&&!rutOk(rut))){r.invalidos++;continue}
   if(bloq(fecha)){r.cerrados++;continue}
   const key=`${tipoDoc}|${folio}|${rut}`;if(exist.has(key)){r.yaEstaban++;continue}exist.add(key);
   const doc={id:uid(),tipo:tipoDoc,folio,fecha,rut,razon:s(d.razon).trim(),exento:num(d.exento),neto:num(d.neto),iva:num(d.iva),total,
    cuenta:cta||reglaDe(kind,rut)||def};
   if(kind==='compras'){doc.ivaNoRec=0;if(+d.ivaUC)doc.ivaUC=num(d.ivaUC)}
   else if([39,41].includes(tipoDoc)&&pn(d.cant))doc.cant=num(d.cant);
   r.docs.push(doc);
  }
 }else{
  const filas=honorariosSiiCruce(ym).filter(x=>!x.anulada&&!x.contabilizada&&ks.has(honCruceKey({folio:x.folio,rut:x.rut})));
  const exist=new Set(honDe().map(h=>honCruceKey({numero:h.numero,rut:h.rut})));
  for(const b of filas){
   const fecha=s(b.fecha),numero=s(b.folio).trim(),rut=rutClean(b.rut||''),bruto=num(b.bruto);
   if(!fecha||!numero||!rut||!rutOk(rut)||!(bruto>0)){r.invalidos++;continue}
   if(bloq(fecha)){r.cerrados++;continue}
   const key=honCruceKey({folio:numero,rut});if(exist.has(key)){r.yaEstaban++;continue}exist.add(key);
   r.docs.push({id:uid(),fecha,numero,rut,nombre:s(b.nombre).trim(),bruto,ret:Math.round(bruto*tasaHon(+fecha.slice(0,4))/100),retenida:true,cuenta:cta||claves().honGasto});
  }
 }
 return r;
}
/* Registra el lote tildado del SII: guarda cada documento con su asiento (o cada boleta de
   honorarios) y, si se eligió una cuenta, la deja como regla de los RUT del lote. */
async function siiRegistrarLoteDatos(tipo,ym,keys,cuenta){
 const r=siiLoteDocs(tipo,ym,keys,cuenta);let reglas=0;
 if(r.docs.length){
  if(tipo==='compra'||tipo==='venta'){
   const kind=tipo==='compra'?'compras':'ventas';await guardarDocs(kind,r.docs);
   const def=kind==='compras'?claves().compras:claves().ventas;
   if(cuenta&&cm()[cuenta]&&cuenta!==def)for(const rut of [...new Set(r.docs.map(d=>d.rut).filter(Boolean))]){
    if(reglaDe(kind,rut)!==cuenta){await guardarRegla(kind,rut,cuenta);reglas++}
   }
  }else for(const h of r.docs)await guardarHon(h,null);
 }
 return {...r,guardados:r.docs.length,reglas};
}
function siiLoteAviso(tipo,r){
 const u=tipo==='hon'?'boleta(s) de honorarios':tipo==='compra'?'factura(s) de compra':'documento(s) de venta';
 const hechos=r.guardados?`${r.guardados} ${u} ${tipo==='venta'?'registrados y centralizados':'registradas y centralizadas'}`:'';
 const extra=r.reglas?[`se guardó la cuenta para ${r.reglas} RUT(s)`]:[];
 const om=[];if(r.cerrados)om.push(`${r.cerrados} en período cerrado`);if(r.invalidos)om.push(`${r.invalidos} con datos incompletos`);if(r.yaEstaban)om.push(`${r.yaEstaban} ya registrado(s)`);
 let msg=[hechos,...extra].filter(Boolean).join(' · ');
 if(om.length)msg=(msg?msg+' · ':'')+'omitido(s): '+om.join(', ');
 return msg||'No hay documentos por registrar.';
}
async function guardarDocs(kind,list){ // list: docs con _oldYm opcional
 const rcvM={},diaM={};const getR=y=>rcvM[y]||(rcvM[y]=clone(S.rcv[y]||{compras:[],ventas:[]}));const getD=y=>diaM[y]||(diaM[y]=clone(S.diario[y]||{asientos:[]}));
 for(const d of list)chkBloq(d.fecha,d._oldYm);const prevDocs=Object.fromEntries(docsDe(kind).filter(x=>list.some(d=>d.id===x.id)).map(x=>[x.id,clone(x)]));
 const nums={};const nn=anio=>{if(!(anio in nums))nums[anio]=nextNum(anio);return nums[anio]++};
 for(const d0 of list){const d=clone(d0);const oldYm=d._oldYm;delete d._oldYm;delete d._ym;const y=d.fecha.slice(0,7);
  if(oldYm){const r=getR(oldYm);r[kind]=(r[kind]||[]).filter(x=>x.id!==d.id)}
  const prevA=d.asientoId?asientos().find(a=>a.id===d.asientoId):null;const prevAy=prevA?ymDeAsiento(prevA.id):null;
  if(prevAy){const o=getD(prevAy);o.asientos=(o.asientos||[]).filter(a=>a.id!==prevA.id)}
  const numero=prevA&&prevA.fecha.slice(0,4)===d.fecha.slice(0,4)?prevA.numero:nn(d.fecha.slice(0,4));
  const a=asientoDeDoc(kind,d,numero);Object.assign(a,sello(prevA));d.asientoId=a.id;Object.assign(d,sello(docsDe(kind).find(x=>x.id===d.id)));
  const r=getR(y);r[kind]=(r[kind]||[]).filter(x=>x.id!==d.id);r[kind].push(d);
  const tgt=prevAy&&prevAy.slice(0,7)===y?prevAy:parteLibre(k=>diaM[k]||S.diario[k],[...Object.keys(S.diario),...Object.keys(diaM)],y,bytes(a));const dd=getD(tgt);dd.asientos=(dd.asientos||[]).filter(x=>x.id!==a.id);dd.asientos.push(a)}
 for(const [y,v] of Object.entries(rcvM))await putE(`rcv/${y}`,v);
 for(const [y,v] of Object.entries(diaM))await putE(`diario/${y}`,v);
 const T=kind==='compras'?'Documento de compra':'Documento de venta';if(list.length>3)await audit('crear',T,`Importación o reclasificación de ${list.length} documentos`,null,list.slice(0,5).map(sumD).join(' | ')+(list.length>5?' …':''));
 else for(const d of list){const prev=prevDocs[d.id];await audit(prev?'modificar':'crear',T,`${CORTO[d.tipo]||d.tipo} ${d.folio} ${d.razon||''}`,prev&&sumD(prev),sumD(d))}}
async function borrarDoc(kind,id){const d=docsDe(kind).find(x=>x.id===id);if(!d)return;chkBloq(d.fecha);await audit('eliminar',kind==='compras'?'Documento de compra':'Documento de venta',`${CORTO[d.tipo]||d.tipo} ${d.folio} ${d.razon||''}`,sumD(d),null);const r=clone(S.rcv[d._ym]);r[kind]=r[kind].filter(x=>x.id!==id);await putE(`rcv/${d._ym}`,r);if(d.asientoId)await borrarAsiento(d.asientoId)}

function grp(arr,tipos){const x=arr.filter(d=>tipos.includes(+d.tipo));return{n:sum(x,d=>+d.cant||1),neto:sum(x,d=>d.neto),exento:sum(x,d=>d.exento),iva:sum(x,d=>d.iva),total:sum(x,d=>d.total),ivaNoRec:sum(x,d=>d.ivaNoRec)}}
function factorUC(ym){const y=ym.slice(0,4);let af=0,ex=0;for(const [k,r] of Object.entries(S.rcv)){if(!k.startsWith(y)||k>ym)continue;for(const d of ((r&&r.ventas)||[])){const s=+d.tipo===61?-1:1;if([34,41].includes(+d.tipo))ex+=s*(+d.total||0);else{af+=s*(+d.neto||0);ex+=s*(+d.exento||0)}}}return af+ex>0?Math.max(0,Math.min(1,af/(af+ex))):1}
const utm=ym=>+(((S.ind||{}).utm||{})[ym]||0);
function ivaMes(ym,depth=0){const r=S.rcv[ym]||{};let remAnt,reaj=false;const manual=r.remAnt!==undefined&&r.remAnt!==null&&r.remAnt!=='';
 if(manual)remAnt=+r.remAnt;else{const keys=Object.keys(S.rcv).sort();const p=prevYm(ym);let rs=(keys.length&&p>=keys[0]&&depth<240)?ivaMes(p,depth+1).remSig:0;if(rs&&utm(p)&&utm(ym)){rs=Math.round(rs/utm(p)*utm(ym));reaj=true}remAnt=rs}
 const iu=Math.round(sum(((S.remu||{})[ym]||{}).liqs||[],l=>(l.c||{}).iu||0));const x=ivaCalc(r,remAnt,+((emp()||{}).tasaPPM||0),manual,factorUC(ym),iu);x.reaj=reaj;return x}
function ivaCalc(r,remAnt,tasa,manual,fuc=1,iu=0){r=r||{};const v=r.ventas||[],c=r.compras||[];const sg=d=>+d.tipo===61?-1:1;
 const V={f33:grp(v,[33]),f34:grp(v,[34]),b39:grp(v,[39]),b41:grp(v,[41]),nd:grp(v,[56]),nc:grp(v,[61])};
 const C={f33:grp(c,[33]),f34:grp(c,[34]),nd:grp(c,[56]),nc:grp(c,[61]),fc46:grp(c,[46]),din:grp(c,[914])};
 const uc=Math.round(sum(c,d=>sg(d)*(+d.ivaUC||0)));const ucRec=Math.round(uc*fuc);const ivaAF=Math.round(sum(c,d=>sg(d)*(+d.ivaAF||0)));
 const debito=V.f33.iva+V.b39.iva+V.nd.iva-V.nc.iva;const credito=C.f33.iva+C.nd.iva-C.nc.iva+C.fc46.iva+C.din.iva+ucRec;
 const neto=debito-credito-remAnt;const ivaPagar=Math.max(0,neto),remSig=Math.max(0,-neto);
 const base=v.reduce((s,d)=>s+sg(d)*((+d.total||0)-(+d.iva||0)),0);
 const honRet=Math.round(sum((r.honorarios||[]).filter(h=>h.retenida!==false),h=>h.ret));const retManual=r.retHon!==undefined&&r.retHon!==null&&r.retHon!=='';
 const ppm=Math.round(base*tasa/100);const ret=retManual?+r.retHon:honRet;const ret46=C.fc46.iva;
 return{V,C,debito,credito,remAnt,manual,ivaPagar,remSig,base,tasa,ppm,ret,honRet,retManual,ret46,uc,ucRec,fuc,ivaAF,iu,total:ivaPagar+ppm+ret+ret46+iu}}

