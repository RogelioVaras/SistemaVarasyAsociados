
async function invocarBuzon(body){if(!correoListo())return{ok:false,mensaje:'Inicia sesión en la nube.'};try{const res=await SB.client.functions.invoke('buzon-facturas',{body});if(res.error){let m=res.error.message||'No se pudo contactar el buzón.';try{const j=await res.error.context.json();if(j&&j.mensaje)m=j.mensaje}catch(e){}return{ok:false,mensaje:m}}return res.data||{ok:false,mensaje:'Sin respuesta del buzón.'}}catch(e){return{ok:false,mensaje:'No se pudo contactar el buzón.'}}}
/* Partida Doble · Acciones de los botones (A) y confirmaciones de eliminación (CONFIRM). */
/* ============ Acciones ============ */
/* El formulario del comprobante a partir de un asiento ya guardado (para corregir o imprimir). */
function edDesdeAsiento(a){return{...clone(a),_oldYm:a.fecha.slice(0,7),lineas:(a.lineas||[]).map(l=>({cuenta:l.cuenta,debe:l.debe?String(l.debe):'',haber:l.haber?String(l.haber):'',glosa:l.glosa||'',rut:l.rut?rutFmt(l.rut):'',ref:l.ref||'',cc:l.cc||''}))}}
function blankEd(){const [d,h]=rango();const f=hoy();return{id:null,numero:null,fecha:enRango(f,[d,h])?f:d,tipo:'Traspaso',glosa:'',lineas:[{cuenta:'',debe:'',haber:'',glosa:'',cc:''},{cuenta:'',debe:'',haber:'',glosa:'',cc:''}]}}
/* Lleva a la pantalla de registro sin recargar si ya se está en ella. */
function irA(v){if(location.hash.slice(1)!==v)location.hash=v}
/* Ejecuta la función de CONFIRM de un botón de dos toques (data-confirm). La clave puede ser
   solo el nombre de la función (infEnvioQuitar) o nombre:argumento (delDoc:compras:abc).
   Antes se cortaba siempre en los dos puntos y los botones sin argumento no hacían nada. */
async function ejecutarConfirm(key){
 const k=String(key||'');const i=k.indexOf(':');
 const nombre=i<0?k:k.slice(0,i),arg=i<0?'':k.slice(i+1);
 const fn=CONFIRM[nombre];if(typeof fn==='function')await fn(arg);
}
/* Las pantallas de registro se llaman en singular: reg-compra y reg-venta. */
const regDe=k=>'reg-'+(k==='compras'?'compra':'venta');
function parseCta(txt){txt=String(txt||'').trim();if(!txt)return'';const code=txt.split(/\s+/)[0];if(cm()[code])return code;const n=norm(txt);const hit=plan().find(c=>norm(c.nombre)===n)||plan().filter(c=>norm(c.nombre).includes(n));return Array.isArray(hit)?(hit.length===1?hit[0].codigo:''):(hit?hit.codigo:'')}
function updEdTot(){const t=edTotals();const el=$('#ed-tot');if(el)el.innerHTML=`<span>Debe <b>${fmt(t.d)}</b></span><span>Haber <b>${fmt(t.h)}</b></span>${t.ok?'<span class="pill ok">Cuadrado</span>':`<span class="pill bad">Diferencia ${fmt(t.d-t.h)}</span>`}`;const b=$('#ed-save');if(b)b.disabled=!t.ok}
function updHon(){const f=S.f.hon;const el=$('#hf-calc');if(!f||!el)return;const b=Math.round(pn(f.bruto));const r=f.retenida==='0'?0:Math.round(b*tasaHon(+String(f.fecha).slice(0,4))/100);el.innerHTML=`<span>Retención <b>${fmt(r)}</b></span><span>Líquido a pagar <b>${fmt(b-r)}</b></span>`}
function calcDoc(kind,changed){const f=S.f[kind];const tipo=+f.tipo;const set=(id,v)=>{const el=document.getElementById(id);if(el&&document.activeElement!==el)el.value=v};
 if((tipo===39)&&changed==='total'){const t=pn(f.total);const neto=Math.round(t/1.19);f.neto=String(neto);f.iva=String(t-neto);f.exento='';set('df-neto',f.neto);set('df-iva',f.iva);set('df-exento','');return}
 if(tipo===41&&changed==='total'){f.exento=f.total;f.neto='';f.iva='';set('df-exento',f.exento);set('df-neto','');set('df-iva','');return}
 if(changed==='neto'||changed==='tipo'){const iva=[34,41].includes(tipo)?0:Math.round(pn(f.neto)*0.19);f.iva=iva?String(iva):'';set('df-iva',f.iva)}
 if(['neto','iva','exento','ivaNoRec','ivaUC','tipo'].includes(changed)){const t=pn(f.exento)+pn(f.neto)+pn(f.iva)+pn(f.ivaNoRec)+pn(f.ivaUC);f.total=t?String(Math.round(t)):'';set('df-total',f.total)}}

/* Al digitar un RUT: valida el dígito verificador y completa los campos que la app ya conoce
   (razón social, giro, dirección y comuna). No pisa lo que la persona ya escribió. */
function autoRut(input,cfg){const f=S.f[cfg.f];if(!f)return;const msg=document.getElementById(cfg.msg);
 const aviso=h=>{if(msg)msg.innerHTML=h};
 const c=rutClean(input.value);
 if(c.length<2){aviso('');return}
 if(!rutOk(c)){aviso(c.length>=8?'<span style="color:var(--bad)">Revisa el dígito verificador</span>':'<span style="color:var(--muted)">Sigue escribiendo el RUT</span>');return}
 const llenar=d=>{let n=0;cfg.map.forEach(([id,k])=>{const v=d[k];if(!v||String(f[k]||'').trim())return;f[k]=v;const el=document.getElementById(id);if(el)el.value=v;n++});return n};
 const d=fichaPorRut(c);
 if(d){const n=llenar(d);aviso('<span style="color:var(--ok)">RUT válido</span> · '+(n?'completé '+n+' dato(s) desde '+d.desde:'ya estaba todo escrito'));return}
 aviso('<span style="color:var(--ok)">RUT válido</span> · no hay datos guardados de este RUT');
 Promise.resolve(rutRemoto(c)).then(r=>{if(!r)return;const cur=S.f[cfg.f];if(!cur||rutClean(cur.rut)!==c)return;
  if(llenar(r))aviso('<span style="color:var(--ok)">RUT válido</span> · datos traídos desde '+r.desde)}).catch(()=>{})}
const autoRutEmp=input=>autoRut(input,{f:'emp',msg:'emp-rut-msg',map:[['emp-razon','razon'],['emp-giro','giro'],['emp-dir','direccion'],['emp-comuna','comuna']]});
const autoRutDoc=(kind,input)=>autoRut(input,{f:kind,msg:'df-rut-msg',map:[['df-razon','razon']]});
/* Registro en lote desde los listados del SII: junta las casillas tildadas y la cuenta elegida. */
function siiLoteContar(tipo){const n=document.querySelectorAll(`input[data-sii-chk="${tipo}"]:checked`).length;const el=document.getElementById(`sii-lote-n-${tipo}`);if(el)el.textContent=`${n} seleccionada${n===1?'':'s'}`}
async function siiLoteEjecutar(tipo){
 const e=emp();if(!e)return;const ym=ymSel();
 if(!ym){toast('Elige un mes en el selector de arriba.','err');return}
 if(S.ro){toast('Tu rol es Lector: no puedes registrar documentos.','err');return}
 const keys=Array.from(document.querySelectorAll(`input[data-sii-chk="${tipo}"]:checked`)).map(x=>x.value);
 if(!keys.length){toast('Marca al menos un documento de la lista del SII.','err');return}
 const cs=document.getElementById(`sii-lote-cta-${tipo}`);const cuenta=cs&&cs.value?String(cs.value):'';
 let r;try{r=await siiRegistrarLoteDatos(tipo,ym,keys,cuenta)}catch(err){return}
 toast(siiLoteAviso(tipo,r),r.guardados?'':'err');
}
/* Importación de cartolas: lee el archivo elegido y guarda los movimientos tildados. */
/* Libro de remuneraciones antiguo (.xlsx): lee el Excel y crea las fichas de sus trabajadores. */
async function trabLibroLeerArchivo(file){
 try{
  const u8=new Uint8Array(await file.arrayBuffer());
  const rows=await carXlsxRowsDe(u8);
  const r=parseTrabajadoresLibro(rows,trabajadores());
  if(r.error){S.f.trabLibro={error:r.error,meta:trabLibroMeta(rows)};toast(r.error,'err');render();return}
  if(r.trabajadores.length)await guardarTrab(clone(trabajadores()).concat(r.trabajadores));
  S.f.trabLibro={ok:r.trabajadores.length,omitidos:r.omitidos,errores:r.errores,avisos:r.avisos,meta:r.meta};
  S.showImp.trabLibro=true;
  toast(r.trabajadores.length?`${r.trabajadores.length} trabajador(es) creado(s) desde el libro${r.omitidos?`, ${r.omitidos} omitido(s)`:''}${r.errores.length?`, ${r.errores.length} con error`:''}`:(r.errores.length?'No se creó ninguno: revisa los errores.':'No hay trabajadores nuevos para crear.'),r.trabajadores.length?'':'err');
 }catch(e){S.f.trabLibro={error:(e&&e.message)||'No se pudo leer el archivo.',meta:{}};toast((e&&e.message)||'No se pudo leer el archivo.','err')}
 render();
}
async function cartolaLeerArchivo(file){
 S.f.cartola=null;S.f.cartolaProg='';S.busy=true;render();
 const avisar=m=>{S.f.cartolaProg=m||'';const el=document.getElementById('cartola-prog');if(el)el.textContent=S.f.cartolaProg};
 try{const u8=new Uint8Array(await file.arrayBuffer());S.f.cartola=await cartolaDesdeU8(file.name,u8,{avisar})}
 catch(e){S.f.cartola={ok:false,error:(e&&e.message)||'No se pudo leer el archivo.'}}
 finally{S.busy=false;S.f.cartolaProg='';render()}
}
async function cartolaGuardarMovs(r,idxs,cta){
 const porMes={};
 for(const i of idxs){const m=r.movs[i];if(!m||m.dup)continue;const ym=m.fecha.slice(0,7);(porMes[ym]||(porMes[ym]=[])).push(m)}
 let n=0;
 for(const [ym,list] of Object.entries(porMes))await putMovs(ym,o=>{
  for(const m of list){o.movs.push({id:uid(),fecha:m.fecha,desc:String(m.desc||'Movimiento').slice(0,300),monto:Math.round(m.monto),cuenta:cta,match:null,...(m.doc?{doc:String(m.doc).slice(0,40)}:{}),...(m.saldo!=null?{saldo:Math.round(m.saldo)}:{}),...sello()});n++}
 });
 if(r.saldoFinal!=null){
  const hasta=(r.periodo&&r.periodo.hasta)||(r.movs[idxs[idxs.length-1]]||{}).fecha||'';
  if(hasta){const ymF=hasta.slice(0,7);await putMovs(ymF,o=>{o.saldos=o.saldos||{};o.saldos[cta]=Math.round(r.saldoFinal)})}
 }
 return n;
}
function cartolaContarSel(){const n=document.querySelectorAll('input[data-cartola-chk]:checked').length;const el=document.getElementById('cartola-n-sel');if(el)el.textContent=`${n} seleccionado${n===1?'':'s'}`}

const A={
 /* Abre o cierra una sección del menú lateral; al abrir una, se repliegan las demás. */
 nav:(el)=>{const g=el.dataset.g;const st=navEst();if(navAbierto(g)){st[g]=false}else{VIEWS.forEach(([x])=>{st[x]=false});st[g]=true}lsSet('pd.nav',JSON.stringify(st));renderNav()},
 'emp-new':()=>{S.f.emp={rut:'',razon:'',giro:'',direccion:'',comuna:'',regimen:REGIMENES[0],tasaPPM:'0,25',inicio:'',_sii:'',siiRut:'',siiClave:'',_siiMsg:'',siiPdfRut:'',siiPdfClave:'',_siiPdfMsg:''}},
 'emp-edit':t=>{const e=S.emps.find(x=>x.id===t.dataset.id);S.f.emp={...clone(e),_sii:'',siiRut:((e.sii||{}).usuario||''),siiClave:'',_siiMsg:'',siiPdfRut:((e.sii||{}).pdfUsuario||''),siiPdfClave:'',_siiPdfMsg:''}},
 'emp-sii':async()=>{const f=S.f.emp||{};const rut=String(f.rut||'').trim();
   if(!rutOk(rut)){toast('Escribe el RUT completo, con dígito verificador, antes de consultar.','err');return}
   f._sii='Consultando al SII…';render();
   const r=await datosSii(rut);
   if(!r.ok){f._sii=r.mensaje;render();toast(r.mensaje,'err');return}
   const d=r.datos||{};
   if(d.razon)f.razon=d.razon;
   if(d.giro)f.giro=d.giro;
   if(d.comuna)f.comuna=d.comuna;
   if(d.inicio)f.inicio=d.inicio;
   f._sii='Datos del SII · '+(d.persona?'persona natural':'empresa')+(d.conInicio===false?' sin inicio de actividades':'')+' · '+(d.afectoIva?'afecta a IVA':'exenta de IVA')+(d.trabajadores?` · ${d.trabajadores} trabajadores`:'')+(d.cumple?` · obligación tributaria: ${d.cumple}`:'');
   render();toast('Datos del SII cargados: revisa y completa lo que falte')},
 'sem-comp':async()=>{const e=emp();const f=S.f.sem||{};const clave=semClave(f,e);
   if(!clave){toast('Elige el período a informar.','err');return}
   const el=document.getElementById('sem-comp-txt');const texto=((el&&el.value)||'').trim()||(S.imp.semcompras||'');
   if(!texto.trim()){toast('Sube o pega el Registro de Compras del SII.','err');return}
   const r=semCompras(texto);if(r.error){toast(r.error,'err');return}
   const cfg=semCfg(e), ym=f.ym||clave.slice(0,7), rem=semRemanente(ym,e);
   await semGuardarCorte(clave,{fecha:clave,ym,periodicidad:cfg.periodicidad,compras:r.docs,remAnt:rem.rem,remFuente:rem.fuente,tasaPPM:+e.tasaPPM||SEM_TASA_DEF,fuente:'manual'});
   S.imp.semcompras='';if(el)el.value='';
   toast(`${r.docs.length} documentos de compra en ${semEtiqueta(clave)}`);render()},
 'sem-vent':async()=>{const e=emp();const f=S.f.sem||{};const clave=semClave(f,e);
   if(!clave){toast('Elige el período a informar.','err');return}
   const el=document.getElementById('sem-vent-txt');const texto=((el&&el.value)||'').trim()||(S.imp.semventas||'');
   if(!texto.trim()){toast('Sube o pega el Resumen de Ventas del SII.','err');return}
   const r=semVentas(texto);if(r.error){toast(r.error,'err');return}
   const cfg=semCfg(e), ym=f.ym||clave.slice(0,7), rem=semRemanente(ym,e);
   await semGuardarCorte(clave,{fecha:clave,ym,periodicidad:cfg.periodicidad,ventas:r.filas,remAnt:rem.rem,remFuente:rem.fuente,tasaPPM:+e.tasaPPM||SEM_TASA_DEF,fuente:'manual'});
   S.imp.semventas='';if(el)el.value='';
   toast(`Ventas de ${semEtiqueta(clave)} cargadas`);render()},
 /* Trae del SII (función sii-rcv) las compras, las ventas y el remanente del mes del informe. */
 'sem-sii':async()=>{const e=emp();if(!e)return;const f=S.f.sem||(S.f.sem={});const ym=f.ym;
   if(!/^\d{4}-\d{2}$/.test(ym||'')){toast('Elige el período a informar.','err');return}
   if(S.ro){toast('Tu rol es Lector: no puedes consultar el SII.','err');return}
   const cfg=semCfg(e);const clave=cfg.periodicidad==='mensual'?ym:semCorteDe(ym,f.corte||hoy());
   if(!(e.sii&&e.sii.guardado)){toast('Primero guarda las credenciales del SII en Administración → Empresas → Editar.','err');return}
   f._sii='Consultando al SII…';f._siiErr='';render();
   let r=null;
   try{r=await siiLlamar({accion:'rcv',empresaId:e.id,periodo:ym})}
   catch(err){r={ok:false,mensaje:err&&err.message?err.message:'No se pudo consultar el SII.'}}
   if(!r||!r.ok){f._sii='';f._siiErr=(r&&r.mensaje)||'No se pudo consultar el SII.';toast(f._siiErr,'err');render();return}
   const ahora=r.actualizado||new Date().toISOString();
   const f29=r.f29||{};const tieneRem=f29.remanenteAnt!=null&&f29.remanenteAnt!=='';
   await putE(`rcvsii/${ym}`,{ym,compras:r.compras||[],ventas:r.ventas||[],remAnt:tieneRem?Math.round(+f29.remanenteAnt||0):null,remFuente:tieneRem?'SII · F29 propuesta del período':'Sin remanente en el F29',f29,actualizado:ahora});
   const rem=semRemanente(ym,e);
   await semGuardarCorte(clave,{fecha:clave,ym,periodicidad:cfg.periodicidad,compras:r.compras||[],ventas:r.ventas||[],remAnt:rem.rem,remFuente:rem.fuente,tasaPPM:+e.tasaPPM||SEM_TASA_DEF,fuente:'SII',actualizado:ahora});
   f._sii='';f._siiErr='';
   toast(`Datos del SII cargados: ${(r.compras||[]).length} compra(s) y ${(r.ventas||[]).length} tipo(s) de venta`);
   render()},
 /* Guarda en Supabase, cifradas, las credenciales del SII de la empresa que se edita. */
 'sii-creds':async()=>{const f=S.f.emp;if(!f||!f.id){toast('Guarda la empresa primero y vuelve a abrir Editar.','err');return}
   const rut=String(f.siiRut||'').trim(),clave=String(f.siiClave||'');
   if(!rutOk(rut)){f._siiMsg='Escribe un RUT válido para el usuario SII.';render();toast(f._siiMsg,'err');return}
   if(!clave){f._siiMsg='Escribe la Clave Tributaria SII.';render();toast(f._siiMsg,'err');return}
   if(!correoListo()){f._siiMsg='Inicia sesión en la nube para guardar las credenciales.';render();toast(f._siiMsg,'err');return}
   f._siiMsg='Guardando…';render();
   let r=null;try{r=await siiLlamar({accion:'guardar',empresaId:f.id,rutUsuario:rutFmt(rut),clave})}
   catch(err){r={ok:false,mensaje:err&&err.message?err.message:'No se pudieron guardar las credenciales.'}}
   if(!r||!r.ok){f._siiMsg=(r&&r.mensaje)||'No se pudieron guardar las credenciales.';render();toast(f._siiMsg,'err');return}
   f.siiClave='';
   const sii={...(f.sii||{}),usuario:rutFmt(rut),guardado:true,actualizado:new Date().toISOString()};
   await guardarSiiEmp(f.id,sii);
   f.sii=sii;f._siiMsg='Credenciales SII guardadas cifradas';
   toast('Credenciales SII guardadas cifradas');render()},
 /* Guarda la credencial opcional solo para el PDF de documentos del SII. */
 'sii-pdf-creds':async()=>{const f=S.f.emp;if(!f||!f.id){toast('Guarda la empresa primero y vuelve a abrir Editar.','err');return}
   const rut=String(f.siiPdfRut||'').trim(),clave=String(f.siiPdfClave||'');
   if(!rutOk(rut)){f._siiPdfMsg='Escribe un RUT válido para el usuario SII del PDF.';render();toast(f._siiPdfMsg,'err');return}
   if(!clave){f._siiPdfMsg='Escribe la Clave Tributaria SII para PDF.';render();toast(f._siiPdfMsg,'err');return}
   if(!correoListo()){f._siiPdfMsg='Inicia sesión en la nube para guardar las credenciales.';render();toast(f._siiPdfMsg,'err');return}
   f._siiPdfMsg='Guardando…';render();
   let r=null;try{r=await siiLlamar({accion:'guardar-pdf',empresaId:f.id,rutUsuario:rutFmt(rut),clave})}
   catch(err){r={ok:false,mensaje:err&&err.message?err.message:'No se pudieron guardar las credenciales PDF.'}}
   if(!r||!r.ok){f._siiPdfMsg=(r&&r.mensaje)||'No se pudieron guardar las credenciales PDF.';render();toast(f._siiPdfMsg,'err');return}
   f.siiPdfClave='';
   const sii={...(f.sii||{}),pdfUsuario:rutFmt(rut),pdfGuardado:true,pdfActualizado:new Date().toISOString()};
   await guardarSiiEmp(f.id,sii);
   f.sii=sii;f._siiPdfMsg='Credenciales PDF guardadas cifradas';
   toast('Credenciales PDF guardadas cifradas');render()},
 /* Abre o cierra la configuración del envío programado en Informes guardados. */
 'inf-envio-cfg':()=>{const f=S.f.sem||(S.f.sem={});f.envOpen=!f.envOpen},
 /* Envía por correo un informe guardado (el PDF se arma aquí y viaja a la función de Supabase). */
 'inf-mail':async t=>{const e=emp();if(!e)return;const clave=t&&t.dataset?t.dataset.id:'';const doc=(S.semanal||{})[clave];
   if(!doc){toast('No encontré ese informe guardado.','err');return}
   if(!correoListo()){toast('Inicia sesión en la nube para enviar correos.','err');return}
   const ev=semEnvioCfg(e);const f=S.f.sem||(S.f.sem={});
   if(!f.env)f.env={email:ev.email,periodicidad:ev.periodicidad,dia:ev.dia};
   const para=String(f.env.email||ev.email||'').trim().toLowerCase();
   if(!emailOk(para)){f.envOpen=true;render();toast('Escribe el correo de destino en la programación y vuelve a presionar Enviar por correo.','err');return}
   const r=repSemanalPDF(clave);if(!r){toast('No hay datos en ese informe.','err');return}
   const tt=semTotales(doc);
   if(t)t.disabled=true;
   try{
     let res;try{res=await SB.client.functions.invoke('enviar-informe-iva',{body:{accion:'enviar',empresaId:e.id,clave,para,pdf:bytesB64(r.bytes),filename:r.nombre,etiqueta:semEtiqueta(clave),resumen:{debito:tt.debito,credito:tt.credito,remAnt:tt.remAnt,iva:tt.iva,rem:tt.rem,ppm:tt.ppm,f29:tt.f29,tasa:tt.tasa}}})}
     catch(err){throw new Error('No se pudo contactar el servicio de correo. Revisa la conexión.')}
     const {data,error}=res||{};
     if(error){let j=null;try{j=await error.context.json()}catch(x){};throw new Error((j&&j.mensaje)||error.message||'El servicio de correo rechazó el envío.')}
     if(!data||!data.ok)throw new Error((data&&data.mensaje)||'No se pudo enviar el informe.');
     toast('Informe enviado a '+para);
     try{await audit('enviar','Informe de IVA',semEtiqueta(clave),null,'correo a '+para)}catch(x){}
   }catch(err){toast(err&&err.message?err.message:'No se pudo enviar el informe.','err')}
   finally{if(t)t.disabled=false}
 },
 /* Descarga la copia del PDF que quedó archivada de un envío registrado. */
 'inf-envio-pdf':async t=>{const e=emp();if(!e||!t||!t.dataset)return;const id=t.dataset.id||'';
   if(!correoListo()){toast('Inicia sesión en la nube para descargar el PDF enviado.','err');return}
   if(t.disabled)return;t.disabled=true;
   try{
     let res;try{res=await SB.client.functions.invoke('enviar-informe-iva',{body:{accion:'pdf-envio',empresaId:e.id,id}})}
     catch(err){throw new Error('No se pudo contactar el servicio para bajar el PDF.')}
     const {data,error}=res||{};
     if(error){let j=null;try{j=await error.context.json()}catch(x){};throw new Error((j&&j.mensaje)||error.message||'No se pudo descargar el PDF.')}
     if(!data||!data.ok)throw new Error((data&&data.mensaje)||'No se pudo descargar el PDF.');
     const bin=atob(String(data.pdf||''));const u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
     await saveFile(String(data.nombre||'informe_iva.pdf'),u8);
   }catch(err){toast(err&&err.message?err.message:'No se pudo descargar el PDF.','err')}
   finally{t.disabled=false}
 },
 /* Guarda en la empresa la programación del envío (periodicidad, día y correo). */
 'inf-envio-save':async()=>{const e=emp();if(!e)return;
   if(S.ro){toast('Tu rol es Lector: no puedes programar envíos.','err');return}
   const f=S.f.sem||{};const env=f.env||{};
   const para=String(env.email||'').trim().toLowerCase();
   if(!emailOk(para)){toast('Escribe un correo de destino válido.','err');return}
   const per=SEM_ENV_PER.some(x=>x[0]===env.periodicidad)?env.periodicidad:'semanal';
   let dia=Math.round(+env.dia||1);
   dia=per==='semanal'?Math.min(7,Math.max(1,dia)):per==='quincenal'?Math.min(15,Math.max(1,dia)):Math.min(28,Math.max(1,dia));
   const prev=((e.informeIva||{}).envio)||{};
   const envio={...prev,activo:true,periodicidad:per,dia,email:para,actualizado:new Date().toISOString()};
   await saveEmp({informeIva:{...((e.informeIva||{})),envio}});
   f.env={email:para,periodicidad:per,dia};f.envOpen=false;
   toast('Envío programado: '+infEnvioTxt(envio));
 },
 'emp-cancel':()=>{S.f.emp=null},
 'emp-save':async()=>{const f=S.f.emp;if(!rutOk(f.rut)){toast('El RUT no es válido. Revisa el dígito verificador.','err');return}if(!String(f.razon||'').trim()){toast('Falta la razón social.','err');return}
  const dup=S.emps.find(e=>rutClean(e.rut)===rutClean(f.rut)&&e.id!==f.id);if(dup){toast('Ya existe una empresa con ese RUT.','err');return}
  const id=f.id||uid();const prev=S.emps.find(e=>e.id===id);const data={...(prev?clone(prev):{}),rut:rutClean(f.rut),razon:f.razon.trim(),giro:f.giro||'',direccion:f.direccion||'',comuna:f.comuna||'',regimen:f.regimen,tasaPPM:String(f.tasaPPM||'0').replace(',','.'),inicio:f.inicio||'',repLegal:(f.repLegal||'').trim(),repRut:rutClean(f.repRut||'')};delete data.id;
  if(!prev){data.plan=clone(PLAN_BASE);data.claves={...CLAVES_BASE};data.creada=hoy()}
  S.f.emp=null;await put(`empresas/${id}`,data);if(!prev){selectEmp(id);toast('Empresa creada');}else toast('Empresa actualizada')},
 'emp-open':t=>{selectEmp(t.dataset.id);location.hash='resumen'},
 /* Carga la empresa de ejemplo sin pasar por el diálogo de archivos. */
 'emp-demo':async()=>{try{const r=await fetch('datos-de-prueba/respaldo_prueba_comercial_los_aromos.json');
   if(!r.ok)throw new Error('HTTP '+r.status);await restaurar(await r.text())}
  catch(e){toast('No se pudo cargar el ejemplo. Usa Restaurar respaldo con el archivo de la carpeta datos-de-prueba.','err')}},
 'fx-todas':t=>{const f=fxDe(t.dataset.k);f.todas=!f.todas},
 'fx-agrupar':t=>{const f=fxDe(t.dataset.k);f.agrupar=!f.agrupar},
 'fx-ver':t=>{const f=fxDe(t.dataset.k);f.q=rutFmt(t.dataset.rut);f.agrupar=false},
 'fx-limpiar':t=>{const k=t.dataset.k;const R=rango();S.fx=S.fx||{};S.fx[k]={desde:R[0],hasta:R[1]};
  const f=fxDe(k);f.q='';f.todas=false;f.venc='todas';f.plazo='30';f.tipo='';f.tramo='';f.agrupar=false},
 'ed-new':()=>{S.ed=blankEd()},
 /* Carga masiva de asientos desde un listado pegado o un CSV (Libro diario). */
 'mas-toggle':()=>{S.showImp.diario=!S.showImp.diario},
 'mas-cerrar':()=>{S.showImp.diario=false},
 'mas-ejemplo':()=>{S.imp.diario=MAS_EJEMPLO;S.showImp.diario=true},
 'mas-plantilla':()=>saveFile('plantilla-asientos.csv','\uFEFF'+MAS_EJEMPLO+'\r\n'),
 'mas-run':async()=>{const r=parseAsientosMasivos(S.imp.diario);if(r.errores.length){toast('Corrige los '+r.errores.length+' problema(s) del listado antes de importar.','err');return}
  if(!r.asientos.length){toast('No hay asientos que importar.','err');return}
  S.busy=true;
  try{const g=await guardarAsientosMasivos(r.asientos);S.imp.diario='';S.showImp.diario=false;
   toast(`${g.length} comprobante(s) registrados, del N°${g[0].numero} al N°${g[g.length-1].numero}`)}
  catch(e){}
  finally{S.busy=false}},
 'ed-edit':t=>{const a=asientos().find(x=>x.id===t.dataset.id);if(!a)return;S.ed=edDesdeAsiento(a);window.scrollTo(0,0)},
 'ed-print':async()=>{if(!S.ed||!S.ed.id){toast('Primero guarda el comprobante; después puedes descargarlo.','err');return}await exportPDF('comprobante',S.ed.id)},
 'ed-pdf':async t=>{await exportPDF('comprobante',t.dataset.id)},
 'ed-addl':()=>{S.ed.lineas.push({cuenta:'',debe:'',haber:'',glosa:'',cc:''})},
 /* Elige un documento pendiente para una línea de Clientes o Proveedores del comprobante:
    llena el RUT auxiliar y el Doc N° (folio), y el monto si la línea está vacía. */
 'ed-doc':t=>{const i=+t.dataset.i;const ed=S.ed;const l=ed&&ed.lineas[i];if(!l)return;const k=claves();const esCli=l.cuenta===k.clientes;
  const hasta=(ed.fecha&&ed.fecha>hoy())?ed.fecha:hoy();
  const d=facturasDe(esCli?'ventas':'compras',hasta,{exAsiento:ed.id||null}).find(x=>x.id===t.dataset.id);
  if(!d){toast('No encontré el documento entre los pendientes.','err');return}
  l.rut=rutFmt(d.rut);l.ref=String(d.folio);
  if(!pn(l.debe)&&!pn(l.haber)){if(esCli){l.haber=d.pend?String(d.pend):'';l.debe=''}else{l.debe=d.pend?String(d.pend):'';l.haber=''}}
  toast(`Línea ${i+1}: ${CORTO[d.tipo]||d.tipo} N°${d.folio} ${d.razon||''} · pendiente ${fmt(d.pend)}`)},
 'ed-dell':t=>{S.ed.lineas.splice(+t.dataset.i,1)},
 'ed-cancel':()=>{S.ed=null},
 'ed-save':async()=>{const ed=S.ed;if(!ed.fecha){toast('Falta la fecha.','err');return}if(!ed.glosa.trim()){toast('Escribe una glosa para el asiento.','err');return}
  const L=[];for(const [i,l] of ed.lineas.entries()){const d=Math.round(pn(l.debe)),h=Math.round(pn(l.haber));if(!l.cuenta&&!d&&!h)continue;if(!l.cuenta||!cm()[l.cuenta]){toast(`La línea ${i+1} no tiene una cuenta válida del plan.`,'err');return}if(d&&h){toast(`La línea ${i+1} tiene monto en debe y haber a la vez.`,'err');return}if(!d&&!h){toast(`La línea ${i+1} no tiene monto.`,'err');return}if(d<0||h<0){toast('Los montos deben ser positivos.','err');return}
   const ax=esAux(l.cuenta);if(ax&&l.rut&&!rutOk(l.rut)){toast(`La línea ${i+1} tiene un RUT inválido.`,'err');return}
   if(l.cc&&!centroValido(l.cc)){toast(`La línea ${i+1} tiene un centro de costo que no existe o está inactivo.`,'err');return}
   if(exigirCentro()&&grupoRes(l.cuenta)&&!centroValido(l.cc)){toast(`La línea ${i+1} (${ctaNom(l.cuenta)}) necesita centro de costo.`,'err');return}
   L.push({cuenta:l.cuenta,debe:d,haber:h,...(l.glosa?{glosa:l.glosa}:{}),...(ax&&l.rut?{rut:rutClean(l.rut)}:{}),...(ax&&l.ref?{ref:String(l.ref).trim()}:{}),...(l.cc&&grupoRes(l.cuenta)?{cc:String(l.cc)}:{})})}
  if(L.length<2){toast('Un asiento necesita al menos dos líneas.','err');return}if(sum(L,l=>l.debe)!==sum(L,l=>l.haber)){toast('El asiento no cuadra.','err');return}
  const keepNum=ed.numero&&ed._oldYm&&ed._oldYm.slice(0,4)===ed.fecha.slice(0,4);
  const a={id:ed.id||uid(),numero:keepNum?ed.numero:nextNum(ed.fecha.slice(0,4)),fecha:ed.fecha,tipo:ed.tipo,glosa:ed.glosa.trim(),lineas:L,...(ed.origen?{origen:ed.origen}:{})};
  const old=ed._oldYm;await guardarAsiento(a,old);S.ed=edDesdeAsiento(a);toast(`Comprobante N°${a.numero} guardado`)},
 'doc-new':t=>{const k=t.dataset.k;S.f[k]=docFormBlank(k);irA(regDe(k))},
 'hon-new':()=>{S.f.hon=honFormBlank();irA('reg-honorarios')},
 'hon-edit':t=>{const h=honDe().find(x=>x.id===t.dataset.id);if(!h)return;S.f.hon={...clone(h),rut:rutFmt(h.rut),bruto:String(h.bruto),retenida:h.retenida===false?'0':'1',_oldYm:h._ym};irA('reg-honorarios');window.scrollTo(0,0)},
 'hon-cancel':()=>{S.f.hon=null},
 'hon-save':async()=>{const f=S.f.hon;const bruto=Math.round(pn(f.bruto));if(!f.fecha||!String(f.numero).trim()){toast('Faltan la fecha o el número de boleta.','err');return}if(!rutOk(f.rut)){toast('El RUT del emisor no es válido.','err');return}if(bruto<=0){toast('El monto bruto debe ser mayor que cero.','err');return}
  const ctaH=f.cuenta||claves().honGasto;
  if(f.cc&&!centroValido(f.cc)){toast('El centro de costo elegido no existe o está inactivo.','err');return}
  if(exigirCentro()&&grupoRes(ctaH)&&!centroValido(f.cc)){toast('Elige un centro de costo para la boleta.','err');return}
  const ret=Math.round(bruto*tasaHon(+f.fecha.slice(0,4))/100);const h={id:f.id||uid(),fecha:f.fecha,numero:String(f.numero).trim(),rut:rutClean(f.rut),nombre:(f.nombre||'').trim(),bruto,ret,retenida:f.retenida!=='0',cuenta:f.cuenta,...(f.cc?{cc:String(f.cc)}:{}),...(f.asientoId?{asientoId:f.asientoId}:{})};
  const old=f._oldYm;S.f.hon=null;await guardarHon(h,old);const def=claves().honGasto;
  if(h.rut&&h.cuenta&&h.cuenta!==def&&reglaDe('honorarios',h.rut)!==h.cuenta){await guardarRegla('honorarios',h.rut,h.cuenta);toast(`Boleta guardada. Las próximas boletas de ${h.nombre||rutFmt(h.rut)} irán a ${ctaTxt(h.cuenta)}.`)}else toast('Boleta guardada y centralizada')},
 'ter-import':async()=>{const cands=tercerosDesdeDocumentos();if(!cands.length){toast('No encontré RUT válidos en los documentos del SII. Descarga o registra facturas y boletas primero.','err');return}
  const exist=tercerosLista();const byRut=new Map(exist.map(x=>[rutClean(x.rut),x]));let creados=0,actualizados=0;const now=new Date().toISOString();const comb=(a,b)=>a==='ambos'||b==='ambos'||a!==b?'ambos':a;
  for(const c of cands){const ex=byRut.get(c.rut);
   if(ex){const tipo=comb(ex.tipo||'cliente',c.tipo);const razon=String(ex.razon||'').trim()?ex.razon:c.razon;if(tipo!==ex.tipo||razon!==ex.razon){await putE(`terceros/${ex.id}`,{...ex,tipo,razon,mod:now});actualizados++}}
   else{const id=uid();const doc={id,tipo:c.tipo,rut:c.rut,razon:c.razon,giro:'',contacto:'',email:'',telefono:'',direccion:'',comuna:'',notas:'Importado desde documentos del SII',creado:now,mod:now};await putE(`terceros/${id}`,doc);byRut.set(c.rut,doc);creados++}}
  toast(`Fichas desde el SII: ${creados} creada(s)${actualizados?` · ${actualizados} actualizada(s)`:''} · ${cands.length} RUT encontrado(s)`)},
 'ter-new':t=>{const tp=t.dataset.tipo==='proveedor'?'proveedor':'cliente';S.f.ter={id:null,tipo:tp,rut:'',razon:'',giro:'',contacto:'',email:'',telefono:'',direccion:'',comuna:'',notas:'',_v:tp}},
 'ter-edit':t=>{const x=tercerosLista().find(y=>y.id===t.dataset.id);if(!x)return;S.f.ter={...clone(x),_v:t.dataset.v==='proveedor'?'proveedor':'cliente'}},
 'ter-cancel':()=>{S.f.ter=null},
 'ter-save':async()=>{const f=S.f.ter||{};const rut=rutClean(f.rut||'');if(!rutOk(rut)){toast('Escribe un RUT válido con su dígito verificador.','err');return}if(!String(f.razon||'').trim()){toast('Falta la razón social o nombre.','err');return}
  const otra=tercerosLista().find(x=>x.id!==f.id&&rutClean(x.rut)===rut);if(otra){toast('Ya existe una ficha con ese RUT: edítala en vez de crear otra.','err');return}
  const tipo=['cliente','proveedor','ambos'].includes(f.tipo)?f.tipo:'cliente';const id=f.id||uid();const now=new Date().toISOString();
  const doc={id,tipo,rut,razon:String(f.razon||'').trim(),giro:String(f.giro||'').trim(),contacto:String(f.contacto||'').trim(),email:String(f.email||'').trim(),telefono:String(f.telefono||'').trim(),direccion:String(f.direccion||'').trim(),comuna:String(f.comuna||'').trim(),notas:String(f.notas||''),creado:f.creado||now,mod:now};
  await putE(`terceros/${id}`,doc);S.f.ter=null;toast(f.id?'Ficha actualizada':'Ficha creada')},
 'af-new':()=>{const [d,h]=rango();const f=hoy();const c=plan().find(x=>x.grupo==='ANC'&&!/depreci/i.test(x.nombre));S.f.af={id:null,nombre:'',cuenta:c?c.codigo:'',fecha:enRango(f,[d,h])?f:d,valor:'',vida:'',residual:'1',trib:'normal',baja:''}},
 'af-desde':t=>{const d=docsDe('compras').find(x=>x.id===t.dataset.id);if(!d)return;S.f.af={id:null,nombre:`${d.razon||'Bien'} · ${CORTO[d.tipo]||d.tipo} ${d.folio}`,cuenta:d.cuenta,fecha:d.fecha,valor:String((+d.neto||0)+(+d.exento||0)),vida:'',residual:'1',trib:(emp().regimen||'').startsWith('14 D')?'instantanea':'normal',baja:'',docId:d.id};window.scrollTo(0,0)},
 'af-edit':t=>{const b=bienes().find(x=>x.id===t.dataset.id);if(!b)return;S.f.af={...clone(b),valor:String(b.valor),vida:String(b.vida),residual:String(b.residual??1)};window.scrollTo(0,0)},
 'af-cancel':()=>{S.f.af=null},
 'af-save':async()=>{const f=S.f.af;const valor=Math.round(pn(f.valor)),vida=+String(f.vida).replace(',','.');if(!String(f.nombre||'').trim()||!f.fecha||valor<=0||!(vida>0)){toast('Completa descripción, fecha, valor y vida útil.','err');return}
  const b={id:f.id||uid(),nombre:f.nombre.trim(),cuenta:f.cuenta,fecha:f.fecha,valor,vida,residual:Math.round(pn(f.residual)),trib:f.trib||'normal',...(f.baja?{baja:f.baja}:{}),...(f.docId?{docId:f.docId}:{})};
  const list=clone(bienes()).filter(x=>x.id!==b.id);list.push(b);S.f.af=null;await guardarBienes(list);toast('Bien guardado')},
 'dep-gen':async()=>{const k=claves();const hasta=S.mes||12;let n=0;
  for(let m=1;m<=hasta;m++){const ym=`${S.anio}-${pad(m)}`;if(bloq(ym))continue;const v=sum(bienes(),b=>depMes(b,ym));const ex=asientos().find(a=>a.origen&&a.origen.kind==='dep'&&a.origen.ym===ym);
   if(!v){if(ex){await borrarAsiento(ex.id)}continue}if(ex&&Math.round(sum(ex.lineas,l=>l.debe))===v)continue;
   const last=`${ym}-${pad(new Date(S.anio,m,0).getDate())}`;const a={id:ex?ex.id:uid(),numero:ex?ex.numero:nextNum(String(S.anio)),fecha:last,tipo:'Ajuste',glosa:`Depreciación ${MESES[m-1].toLowerCase()} ${S.anio}`,lineas:[{cuenta:k.depGasto,debe:v,haber:0},{cuenta:k.depAcum,debe:0,haber:v}],origen:{kind:'dep',ym}};
   await guardarAsiento(a,ex?ymDeAsiento(ex.id):null);n++}
  toast(n?`${n} asiento(s) de depreciación generados o actualizados`:'La depreciación ya estaba al día')},
 'trab-imp-toggle':()=>{S.showImp.trab=!S.showImp.trab;S.showImp.trabLibro=false;S.f.trabImp=null},
 'trab-libro-toggle':()=>{S.showImp.trabLibro=!S.showImp.trabLibro;S.showImp.trab=false;S.f.trabLibro=null},
 'trab-plantilla':()=>saveFile('plantilla-trabajadores.csv','\uFEFF'+TRAB_CSV_EJEMPLO+'\r\n'),
 'trab-imp':async()=>{const el=document.getElementById('imp-txt-trab');const texto=((el&&el.value)||'').trim()||(S.imp.trab||'');
  if(!texto.trim()){toast('Sube o pega el listado de trabajadores.','err');return}
  const r=parseTrabajadoresCSV(texto,trabajadores());
  if(r.error){toast(r.error,'err');return}
  S.f.trabImp={ok:r.trabajadores.length,omitidos:r.omitidos,errores:r.errores};
  if(r.trabajadores.length){const list=clone(trabajadores()).concat(r.trabajadores);await guardarTrab(list)}
  S.imp.trab='';
  S.showImp.trab=r.errores.length>0;
  toast(r.trabajadores.length?`${r.trabajadores.length} trabajador(es) importado(s)${r.omitidos?`, ${r.omitidos} omitido(s)`:''}${r.errores.length?`, ${r.errores.length} con error`:''}`:(r.errores.length?'No se importó ninguno: revisa los errores.':'No hay trabajadores nuevos para importar.'),r.trabajadores.length?'':'err');
  render()},
 'trab-new':()=>{const P=prevP();S.f.trab={id:null,rut:'',nombre:'',email:'',cargo:'',ingreso:hoy(),termino:'',sexo:'',contrato:'indefinido',jornada:String(P.jornada),sueldo:'',grat:'art50',afp:'Habitat',salud:'fonasa',isapre:'',planUF:'',colacion:'',movilizacion:'',cargas:'0',tramo:'',jubilado:false}},
 'trab-edit':t=>{const x=trabajadores().find(y=>y.id===t.dataset.id);if(!x)return;S.f.trab=Object.fromEntries(Object.entries(clone(x)).map(([k,v])=>[k,k==='rut'?rutFmt(v):(v==null?'':String(v))]));window.scrollTo(0,0)},
 'trab-cancel':()=>{S.f.trab=null},
 'trab-save':async()=>{const f=S.f.trab;if(!rutOk(f.rut)){toast('El RUT del trabajador no es válido.','err');return}if(f.email&&!emailOk(f.email)){toast('El correo no tiene un formato válido.','err');return}if(!String(f.nombre).trim()){toast('Falta el nombre.','err');return}const sue=Math.round(pn(f.sueldo));if(sue<=0){toast('Ingresa el sueldo base.','err');return}
  if(trabajadores().some(t=>t.id!==f.id&&rutClean(t.rut)===rutClean(f.rut))){toast('Ya existe un trabajador con ese RUT.','err');return}
  const t={id:f.id||uid(),rut:rutClean(f.rut),nombre:f.nombre.trim(),email:String(f.email||'').trim().toLowerCase(),cargo:(f.cargo||'').trim(),ingreso:f.ingreso||'',termino:f.termino||'',sexo:(f.sexo||'').toUpperCase(),contrato:f.contrato,jornada:+String(f.jornada).replace(',','.')||prevP().jornada,sueldo:sue,grat:f.grat,afp:f.afp,jubilado:esJub(f.jubilado),salud:f.salud,isapre:f.salud==='isapre'?(f.isapre||''):'',planUF:f.salud==='isapre'?+String(f.planUF).replace(',','.')||0:0,colacion:Math.round(pn(f.colacion)),movilizacion:Math.round(pn(f.movilizacion)),cargas:Math.round(pn(f.cargas)),tramo:f.tramo||''};
  if(t.sueldo<prevP().imm*(Math.min(t.jornada,prevP().jornada)/prevP().jornada)-1)toast('Ojo: el sueldo base es menor al ingreso mínimo para esa jornada.','err');
  if((+t.jornada||prevP().jornada)>jornadaMaxAnio(S.anio))toast(`Ojo: la jornada de ${t.jornada} horas supera el máximo legal de ${S.anio} (${jornadaMaxAnio(S.anio)} horas semanales).`,'err');
  const list=clone(trabajadores()).filter(x=>x.id!==t.id);list.push(t);S.f.trab=null;await guardarTrab(list);toast('Trabajador guardado')},
 'ind-traer':async()=>{const ym=ymSel();if(!ym){toast('Elige un mes en la barra de arriba para traer la UF y la UTM.','err');return}
  try{toast('Consultando la UF y la UTM del año…');const r=await indTraer(ym);S.f.ind=r;const cs=indCambiosAnio(r.meses,S.ind);toast(`Encontrado: UF ${r.uf?fmt(r.uf.valor):'sin dato'} · UTM ${r.utm?fmt(r.utm.valor):'sin dato'}${cs.length?' · '+cs.length+' valor(es) del año por actualizar':''}`)}catch(e){S.f.ind=null;toast(e&&e.message?e.message:'No se pudo consultar el servicio de indicadores.','err')}},
 'ind-aplicar':async()=>{const ym=ymSel();const r=S.f.ind;if(!r||!indSirve(r,ym)){S.f.ind=null;toast('La consulta no corresponde al mes en pantalla; vuelve a intentarlo.','err');return}
  if(S.ro){toast('Tienes acceso de solo lectura.','err');return}
  const cs=indCambiosAnio(r.meses,S.ind);
  if(!cs.length){S.f.ind=null;toast('La UF y la UTM del año ya estaban al día.');return}
  const o=clone(S.ind||{});o.uf=o.uf||{};o.utm=o.utm||{};for(const c of cs)o[c.campo][c.ym]=c.despues;
  const fmtA=c=>`${c.nombre} ${mesYmTxt(c.ym)}: ${c.antes==null?'—':fmt(c.antes)} → ${fmt(c.despues)}`;
  try{await put('config/indicadores',o);await audit('modificar','Indicadores','UF y UTM '+r.anio,cs.map(c=>`${c.nombre} ${mesYmTxt(c.ym)}: ${c.antes==null?'—':c.antes}`).join('; ').slice(0,500),cs.map(fmtA).join('; ').slice(0,500));S.f.ind=null;toast(`Se guardaron ${cs.length} valor(es) de UF y UTM de ${r.anio}.`)}catch(e){toast('No se pudo guardar: '+(e&&e.message?e.message:'error'),'err')}},
 'ind-descartar':()=>{S.f.ind=null},
 /* Abre los parámetros previsionales y confirma que se revisaron en el año. */
 'param-abrir':()=>{S.showImp.param=true},
 'prev-revisar':async()=>{if(S.ro){toast('Tienes acceso de solo lectura.','err');return}
  const o=clone(S.ind||{});const antes=((o.auto||{}).prevRevisado||{}).anio||'';
  o.auto={...(o.auto||{}),prevRevisado:{anio:S.anio,fecha:new Date().toISOString(),por:nombreActual()}};
  try{await put('config/indicadores',o);await audit('modificar','Parámetros previsionales','Revisión '+S.anio,antes?('Revisados en '+antes):'Sin confirmar','Confirmados el '+hoy()+(nombreActual()?' por '+nombreActual():''));toast('Parámetros previsionales de '+S.anio+' confirmados')}catch(err){toast('No se pudo guardar: '+(err&&err.message?err.message:'error'),'err')}},
 /* ---- Vacaciones, finiquitos, licencias y carga de horas extra (bloque 2) ---- */
 'vac-new':()=>{S.f.vac={tid:'',desde:hoy(),hasta:'',dias:'',nota:''}},
 'vac-cancel':()=>{S.f.vac=null},
 'vac-save':async()=>{if(S.ro){toast('Tu acceso es de solo lectura.','err');return}
  const f=S.f.vac||{};const t=trabajadores().find(x=>x.id===f.tid);if(!t){toast('Elige el trabajador.','err');return}
  if(!f.desde||!f.hasta||f.hasta<f.desde){toast('Revisa las fechas del feriado.','err');return}
  const dias=(f.dias!==''&&f.dias!=null)?Math.round(+String(f.dias).replace(',','.')*100)/100:vacDiasHabiles(f.desde,f.hasta);
  if(!(dias>0)){toast('Los días de feriado deben ser mayores que cero.','err');return}
  const o=clone(S.renta.vacaciones||{});o.registros=o.registros||[];
  const reg={id:uid(),tid:t.id,desde:f.desde,hasta:f.hasta,dias,nota:String(f.nota||'').trim(),...sello()};
  o.registros.push(reg);await putE('renta/vacaciones',o);
  await audit('crear','Vacaciones',`${t.nombre} · feriado ${fd(f.desde)} al ${fd(f.hasta)}`,null,`${dias} día(s) hábiles`);
  S.f.vac=null;toast(`Feriado registrado: ${t.nombre}, ${dias} día(s)`)},
 'fin-new':()=>{const ts=trabajadores();const t=ts.find(x=>!x.termino)||ts[0]||null;S.f.fin={tid:t?t.id:'',fechaTermino:hoy(),causal:'161',aviso:'no',pactada:'',diasPend:'',otrosHaberes:'',descuentos:''}},
 'fin-cancel':()=>{S.f.fin=null},
 'fin-save':async()=>{if(S.ro){toast('Tu acceso es de solo lectura.','err');return}
  const f=S.f.fin||{};const t=trabajadores().find(x=>x.id===f.tid);if(!t){toast('Elige el trabajador.','err');return}
  if(!f.fechaTermino){toast('Falta la fecha de término.','err');return}
  if(t.ingreso&&f.fechaTermino<t.ingreso){toast('La fecha de término es anterior a la de ingreso.','err');return}
  if(bloq(f.fechaTermino)){toast('El período está cerrado: no se puede guardar el finiquito.','err');return}
  const fin=finCalc(f);if(!fin){toast('No se pudo calcular el finiquito.','err');return}
  fin.id=uid();fin.creadoPorNom=nombreActual();Object.assign(fin,sello());
  let asi=null;const a=finAsiento(fin);
  if(a&&Math.round(sum(a.lineas,l=>+l.debe||0))===Math.round(sum(a.lineas,l=>+l.haber||0))){await guardarAsiento(a,null);fin.asientoId=a.id;fin.asientoNumero=a.numero;asi=a}
  const list=clone(trabajadores()).map(x=>x.id===t.id?{...x,termino:f.fechaTermino}:x);await guardarTrab(list);
  const o=clone(S.renta.finiquitos||{});o.lista=o.lista||[];o.lista.push(fin);await putE('renta/finiquitos',o);
  await audit('crear','Finiquito',`${fin.nombre} · ${fin.causalTxt}`,null,`Total ${fmt(fin.total)} · indemnización ${fmt(fin.indemnTotal)}${asi?` · asiento N°${asi.numero}`:''}`);
  S.f.fin=null;toast(`Finiquito guardado: ${fin.nombre} termina el ${fd(fin.fechaTermino)}${asi?`. Asiento N°${asi.numero}`:''}`)},
 'lic-new':()=>{const t=trabajadores()[0];S.f.lic={tid:t?t.id:'',tipo:'licencia',institucion:'Fonasa',numero:'',desde:hoy(),hasta:hoy(),dias:'',nota:''}},
 'lic-cancel':()=>{S.f.lic=null},
 'lic-save':async()=>{if(S.ro){toast('Tu acceso es de solo lectura.','err');return}
  const f=S.f.lic||{};const t=trabajadores().find(x=>x.id===f.tid);if(!t){toast('Elige el trabajador.','err');return}
  const desde=f.desde,hasta=f.hasta||f.desde;if(!desde||hasta<desde){toast('Revisa las fechas.','err');return}
  const dias=(f.dias!==''&&f.dias!=null)?Math.round(+String(f.dias).replace(',','.')):Math.round((Date.parse(hasta+'T12:00:00Z')-Date.parse(desde+'T12:00:00Z'))/864e5)+1;
  if(!(dias>0)){toast('Los días deben ser mayores que cero.','err');return}
  const o=clone(S.renta.licencias||{});o.registros=o.registros||[];
  const reg={id:uid(),tid:t.id,tipo:f.tipo||'licencia',institucion:String(f.institucion||'').trim(),numero:String(f.numero||'').trim(),desde,hasta,dias,nota:String(f.nota||'').trim(),...sello()};
  o.registros.push(reg);await putE('renta/licencias',o);
  await audit('crear','Licencia',`${t.nombre} · ${licTipoTxt(reg.tipo)} ${fd(desde)} al ${fd(hasta)}`,null,`${dias} día(s)${reg.numero?' · N° '+reg.numero:''}`);
  S.f.lic=null;toast(`${licTipoTxt(reg.tipo)} registrada: ${t.nombre}, ${dias} día(s)`)},
 'remu-lre':async()=>{const ym=ymSel();if(sinPermRemu())return;const a=lreArchivo(ym);if(!a){toast('No hay liquidaciones en el período.','err');return}await saveFile(a.nombre,a.contenido);toast('Archivo LRE descargado: '+a.nombre)},
 'remu-previred':async()=>{const ym=ymSel();if(sinPermRemu())return;const a=previredArchivo(ym);if(!a){toast('No hay liquidaciones en el período.','err');return}await saveFile(a.nombre,a.contenido);if(a.faltan.length)toast('Nómina Previred descargada. Revisa antes de subirla: '+a.faltan.slice(0,3).join(' · '),'err');else toast('Nómina Previred descargada: '+a.nombre)},
 'remu-zip':async()=>{const ym=ymSel();if(sinPermRemu())return;const z=respaldoMes(ym);if(!z){toast('No hay liquidaciones en el período.','err');return}await saveFile(z.nombre,z.bytes);toast('Respaldo del mes descargado: '+z.nombre)},
 'remu-zip-anio':async()=>{if(sinPermRemu())return;const z=respaldoAnio(S.anio);if(!z){toast('No hay liquidaciones en el año.','err');return}await saveFile(z.nombre,z.bytes);toast('Respaldo del año descargado: '+z.nombre)},
 'dj1887-sii':async()=>{if(sinPermRemu())return;const a=dj1887Sii(S.anio);if(!a){toast('No hay liquidaciones en el año.','err');return}await saveFile(a.nombre,a.contenido);toast('DJ 1887 formato SII descargada: '+a.nombre)},
 'acc-remu':async el=>{if(S.backend!=='supabase')return;const empId=S.empId,uid=el.dataset.user,val=el.dataset.val==='1';const {error}=await SB.client.from('miembros').update({remu:val}).eq('empresa_id',empId).eq('user_id',uid);if(error){toast('No se pudo cambiar el permiso: '+error.message,'err');return}toast(val?'Permiso de Remuneraciones activado. La persona lo verá al recargar la página.':'Permiso de Remuneraciones quitado. La persona lo perderá al recargar la página.');await cargarMiembros(empId)},
 'he-toggle':()=>{S.showImp.he=!S.showImp.he},
 'he-cargar':async()=>{const ym=ymSel();if(!ym){toast('Elige el mes en la barra superior.','err');return}if(S.ro){toast('Tu acceso es de solo lectura.','err');return}
  if(bloq(ym)){toast('El período está cerrado.','err');return}
  const doc=clone(S.remu[ym]||{});if(!(doc.liqs||[]).length){toast('Calcula primero las liquidaciones del mes.','err');return}
  const filas=parseCSV(String(S.imp.he||'')).filter(r=>r.some(c=>String(c).trim()));
  if(!filas.length){toast('Pega la planilla con RUT;Horas extra.','err');return}
  let n=0,nm=0;const noEnc=[];
  for(const r of filas){
   const c0=String(r[0]||'').trim();if(!c0||/^rut$/i.test(c0))continue;const hx=+String(r[1]??'').replace(',','.');
   const t=trabajadores().find(x=>rutClean(x.rut)===rutClean(c0));if(!t){noEnc.push(c0);continue}
   const i=(doc.liqs||[]).findIndex(l=>l.tid===t.id);if(i<0){noEnc.push(t.nombre);continue}
   const prev=doc.liqs[i];doc.liqs[i]=liqFromTrab(t,ym,{...prev,hx:isFinite(hx)?hx:0,...(prev.diasManual?{diasManual:true}:{})});n++;
  }
  if(!n){toast('No encontré trabajadores de la nómina en la planilla.','err');return}
  await putE(`remu/${ym}`,doc);await audit('modificar','Remuneraciones',`Horas extra cargadas de ${perTxt()}`,null,`${n} trabajador(es) actualizados`);
  S.imp.he='';S.showImp.he=false;toast(`${n} trabajador(es) con horas extra actualizados${noEnc.length?` · no encontrados: ${noEnc.slice(0,4).join(', ')}`:''}`)},
 'remu-calc':async()=>{const ym=ymSel();chkBloq(ym);if(!ufMes(ym)||!utm(ym)){S.showImp.param=true;toast('Ingresa la UF y la UTM del mes en Parámetros previsionales.','err');return}
  const doc=clone(S.remu[ym]||{});const prev=Object.fromEntries((doc.liqs||[]).map(l=>[l.tid,l]));const liqs=[];
  for(const t of trabActivos(ym))liqs.push(liqFromTrab(t,ym,prev[t.id]));doc.liqs=liqs;await putE(`remu/${ym}`,doc);await audit('crear','Remuneraciones',`Cálculo de ${liqs.length} liquidaciones de ${perTxt()}`,null,`Líquido total ${fmt(sum(liqs,l=>l.c.liq))}`);toast(`${liqs.length} liquidaciones calculadas`)},
 'remu-cerrar':async()=>{const ym=ymSel();if(!ym){toast('Elige un mes en el selector de arriba.','err');return}chkBloq(ym);
  if(!ufMes(ym)||!utm(ym)){S.showImp.param=true;toast('Ingresa la UF y la UTM del mes en Parámetros previsionales.','err');return}
  const doc=clone(S.remu[ym]||{});const prev=Object.fromEntries((doc.liqs||[]).map(l=>[l.tid,l]));const liqs=[];
  for(const t of trabActivos(ym))liqs.push(liqFromTrab(t,ym,prev[t.id]));doc.liqs=liqs;await putE(`remu/${ym}`,doc);
  if(!liqs.length){toast('No hay trabajadores activos en el período.','err');return}
  await audit('crear','Remuneraciones',`Cálculo de ${liqs.length} liquidaciones de ${perTxt()}`,null,`Líquido total ${fmt(sum(liqs,l=>l.c.liq))}`);
  const ex=asientos().find(a=>a.origen&&a.origen.kind==='remu'&&a.origen.ym===ym);const a=asientoRemu(ym,liqs,ex);
  if(Math.round(sum(a.lineas,l=>l.debe))!==Math.round(sum(a.lineas,l=>l.haber))){toast('La centralización no cuadra; revisa las liquidaciones.','err');return}
  await guardarAsiento(a,ex?ymDeAsiento(ex.id):null);
  const trab=Object.fromEntries(trabajadores().map(t=>[t.id,t]));const sin=liqs.filter(l=>!emailOk((trab[l.tid]||{}).email)).length;
  toast(`Mes cerrado: ${liqs.length} liquidación(es) y comprobante N°${a.numero}. ${sin?`${sin} trabajador(es) sin correo; `:''}Puedes enviarlas desde Enviar liquidaciones.`)},
 'remu-env-cfg':()=>{S.showImp.remuEnv=!S.showImp.remuEnv},
 'remu-env-save':async()=>{const e=emp();if(!e)return;if(S.ro){toast('Tu rol es Lector: no puedes programar envíos.','err');return}
  const f=S.f.remuEnv||{};const dia=Math.max(1,Math.min(28,Math.round(+String(f.dia!==undefined?f.dia:((e.remuEnvio||{}).dia??5))||5)));
  await saveEmp({remuEnvio:{...(e.remuEnvio||{}),activo:true,dia}});S.f.remuEnv=null;toast(`Envío programado: día ${dia} de cada mes`)},
 'liq-ver':t=>{S.liqVer=S.liqVer===t.dataset.id?null:t.dataset.id},
 'liq-cerrar':()=>{S.liqVer=null},
 'liq-edit':t=>{const l=((S.remu[ymSel()]||{}).liqs||[]).find(x=>x.tid===t.dataset.id);if(!l)return;S.f.liq={tid:l.tid,nombre:l.nombre,dias:String(l.dias??30),hx:String(l.hx||0),bonos:String(l.bonos||0),otrosNoImp:String(l.otrosNoImp||0),anticipos:String(l.anticipos||0),otrosDesc:String(l.otrosDesc||0)};window.scrollTo(0,0)},
 'liq-cancel':()=>{S.f.liq=null},
 'liq-save':async()=>{const ym=ymSel();chkBloq(ym);const f=S.f.liq;const t=trabajadores().find(x=>x.id===f.tid);if(!t){toast('La ficha del trabajador ya no existe.','err');return}if(!ufMes(ym)||!utm(ym)){toast('Ingresa la UF y la UTM del mes.','err');return}
  const doc=clone(S.remu[ym]||{liqs:[]});const l={dias:+String(f.dias).replace(',','.')||0,diasManual:true,hx:+String(f.hx).replace(',','.')||0,bonos:Math.round(pn(f.bonos)),otrosNoImp:Math.round(pn(f.otrosNoImp)),anticipos:Math.round(pn(f.anticipos)),otrosDesc:Math.round(pn(f.otrosDesc))};
  const nl=liqFromTrab(t,ym,l);const ol=(doc.liqs||[]).find(x=>x.tid===f.tid);doc.liqs=(doc.liqs||[]).map(x=>x.tid===f.tid?nl:x);S.f.liq=null;await putE(`remu/${ym}`,doc);const rl=x=>x?`${x.c.dias} días · HE ${x.hx||0} · bonos ${fmt(x.bonos||0)} · anticipos ${fmt(x.anticipos||0)} · líquido ${fmt(x.c.liq)}`:'';await audit('modificar','Liquidación',`${nl.nombre} · ${perTxt()}`,rl(ol),rl(nl));toast('Liquidación recalculada')},
 'env-uno':async t=>{const ym=ymSel();const l=((S.remu[ym]||{}).liqs||[]).find(x=>x.tid===t.dataset.id);if(!l)return;
  const tr=trabajadores().find(x=>x.id===l.tid)||{};const para=String(tr.email||'').trim();
  if(!emailOk(para)){toast('Ese trabajador no tiene un correo guardado.','err');return}
  S.busy=true;try{const r=await enviarLote(ym,[l],()=>para);
   if(r.ok)toast('Liquidación enviada a '+para);else toast(r.fallos[0]||'No se pudo enviar la liquidación.','err')}finally{S.busy=false}},
 'env-prueba':async()=>{const ym=ymSel();const l=((S.remu[ym]||{}).liqs||[])[0];if(!l)return;
  if(!emailOk(S.email)){toast('Tu cuenta no tiene un correo asociado.','err');return}
  S.busy=true;try{await enviarLiqUno(ym,l,S.email);toast('Prueba enviada a '+S.email)}
  catch(e){toast(e.message,'err')}finally{S.busy=false}},
 'remu-cent':async()=>{const ym=ymSel();const liqs=(S.remu[ym]||{}).liqs||[];if(!liqs.length)return;const ex=asientos().find(a=>a.origen&&a.origen.kind==='remu'&&a.origen.ym===ym);const a=asientoRemu(ym,liqs,ex);
  if(sum(a.lineas,l=>l.debe)!==sum(a.lineas,l=>l.haber)){toast('La centralización no cuadra; revisa las liquidaciones.','err');return}await guardarAsiento(a,ex?ymDeAsiento(ex.id):null);toast(`Centralización N°${a.numero} ${ex?'actualizada':'creada'}`)},
 'regla-add':async t=>{const k=t.dataset.k;const f=S.f.regla||{};if(!rutOk(f.rut)){toast('El RUT no es válido.','err');return}if(!cm()[f.cuenta]){toast('Elige una cuenta.','err');return}await guardarRegla(k,f.rut,f.cuenta);S.f.regla={rut:'',cuenta:f.cuenta};toast('Regla guardada')},
 'reglas-aplicar':async t=>{const k=t.dataset.k;const R=rango();const list=docsDe(k).filter(d=>enRango(d.fecha,R)&&!bloq(d.fecha)&&!d.ivaAF&&!d.netoAF).filter(d=>{const r=reglaDe(k,d.rut);return r&&r!==d.cuenta}).map(d=>({...clone(d),cuenta:reglaDe(k,d.rut),_oldYm:d._ym}));if(!list.length)return;await guardarDocs(k,list);toast(`${list.length} documento(s) reclasificados con sus asientos`)},
 /* Actualiza del SII todo lo que muestra el Resumen: compras (+F29 propuesta), ventas, honorarios y estado del F29. */
 'resumen-sii':async()=>{const e=emp();if(!e)return;
  if(S.ro){toast('Tu rol es Lector: no puedes consultar el SII.','err');return}
  if(!S.mes){toast('Elige un mes en la barra superior.','err');return}
  if(!(e.sii&&e.sii.guardado)){toast('Primero guarda las credenciales del SII en Administración → Empresas → Editar.','err');return}
  const ym=ymSel();const f=S.f.resumenSii={msg:'Consultando al SII…',err:''};render();
  const fallos=[];
  const llamar=async body=>{try{return await siiLlamar({...body,empresaId:e.id,periodo:ym})}catch(err){return {ok:false,mensaje:(err&&err.message)||'No se pudo consultar el SII.'}}};
  const msgErr=r=>((r&&r.mensaje)||'sin respuesta');
  let r=await llamar({accion:'rcv'});
  if(r&&r.ok){const prev=(S.rcvsii||{})[ym]||{};const f29=r.f29||{};const tieneRem=f29.remanenteAnt!=null&&f29.remanenteAnt!=='';
   await putE(`rcvsii/${ym}`,{...prev,ym,compras:r.compras||[],ventas:r.ventas||[],remAnt:tieneRem?Math.round(+f29.remanenteAnt||0):(prev.remAnt??null),remFuente:tieneRem?'SII · F29 propuesta del período':(prev.remFuente||'Sin remanente en el F29'),f29,actualizado:r.actualizado||new Date().toISOString()});}
  else fallos.push('compras: '+msgErr(r));
  r=await llamar({accion:'rcv-ventas'});
  if(r&&r.ok){await putE(`rcvsii/ventas-${ym}`,{ym,tipo:'ventas',docs:r.docs||[],resumen:r.ventas||[],errores:r.errores||[],actualizado:r.actualizado||new Date().toISOString()});}
  else fallos.push('ventas: '+msgErr(r));
  r=await llamar({accion:'bhe-recibidas'});
  if(r&&r.ok){await putE(`rcvsii/hon-${ym}`,{ym,tipo:'honorarios',boletas:r.boletas||[],totales:r.totales||{},total:r.total,actualizado:r.actualizado||new Date().toISOString()});}
  else fallos.push('honorarios: '+msgErr(r));
  r=await llamar({accion:'f29-estado'});
  if(r&&r.ok){const prev=(S.rcvsii||{})[ym]||{};
   const est={declarado:!!r.declarado,estado:r.estado||'',observaciones:r.observaciones||'',folio:r.folio||'',fecha:r.fecha||'',moneda:r.moneda||'',fuente:r.fuente||'',consultado:r.consultado||new Date().toISOString()};
   await putE(`rcvsii/${ym}`,{...prev,ym,f29estado:est});
   /* Copia en la ficha de la empresa para el Panel de cartera; si el SII dice declarado,
      la tarea del F29 queda marcada sola en el Calendario. */
   const ee=emp();
   if(ee){const patch={f29estado:{...((ee.f29estado)||{}),[ym]:est}};
    if(est.declarado&&!(((ee.tareas||{})['F29-'+ym])||(ee.cerradoHasta||'')>=ym))patch.tareas={...((ee.tareas)||{}),['F29-'+ym]:true};
    await saveEmp(patch)}}
  else fallos.push('estado F29: '+msgErr(r));
  S.f.resumenSii={msg:'',err:fallos.length?('No se pudo actualizar todo: '+fallos.join(' · ')):''};
  toast(fallos.length?`Actualización parcial del SII: ${fallos.length} consulta(s) con error`:`Datos del SII de ${ym} actualizados`,fallos.length?'err':undefined);
  render()},
 'f29-sii':async()=>{const e=emp();if(!e)return;if(S.ro){toast('Tu rol es Lector: no puedes consultar el SII.','err');return}
  if(!(e.sii&&e.sii.guardado)){toast('Primero guarda las credenciales del SII en Administración → Empresas → Editar.','err');return}
  const ym=ymSel();let r=null;try{r=await siiLlamar({accion:'rcv',empresaId:e.id,periodo:ym})}catch(err){toast((err&&err.message)||'No se pudo consultar el SII.','err');return}
  if(!r||!r.ok){toast((r&&r.mensaje)||'No se pudo consultar el SII.','err');return}
  const prev=(S.rcvsii||{})[ym]||{};const f29=r.f29||{};const tieneRem=f29.remanenteAnt!=null&&f29.remanenteAnt!=='';
  await putE(`rcvsii/${ym}`,{...prev,ym,compras:prev.compras||r.compras||[],ventas:prev.ventas||r.ventas||[],remAnt:tieneRem?Math.round(+f29.remanenteAnt||0):(prev.remAnt??null),remFuente:tieneRem?'SII · F29 propuesta del período':(prev.remFuente||'Sin remanente en el F29'),f29,actualizado:r.actualizado||new Date().toISOString()});
  const n=(f29.codigos||[]).length;toast(n?`F29 del SII cargado: ${n} código(s) del período ${ym}`:`F29 del SII cargado, sin códigos informados para ${ym}`)},
 'f29-asiento':async()=>{const ym=ymSel();const f29=((S.rcvsii||{})[ym]||{}).f29||{};const cods=Array.isArray(f29.codigos)?f29.codigos:[];
  if(asientos().some(a=>a.origen&&a.origen.kind==='f29'&&a.origen.ym===ym)){toast('Ya existe el asiento F29 de este período.','err');return}
  const val=cod=>{const c=cods.find(x=>String(x.codigo)===cod);return c&&c.valor!==null&&c.valor!==undefined&&c.valor!==''?Math.round(+c.valor||0):null};
  /* El SII informa el detalle (142, 519/520, 563...) pero no siempre los totales ni la determinación:
     si no vienen los códigos 538, 537, 504, 77, 89 o 62, se toman los montos del F29 de la app. */
  const x=ivaMes(ym);
  const desdeSII=['538','537','504','77','89','62'].some(c=>val(c)!=null);
  const deb=val('538')!=null?val('538'):x.debito,credTot=val('537')!=null?val('537'):x.credito+x.remAnt;
  const remAnt=val('504')!=null?val('504'):x.remAnt,remSig=val('77')!=null?val('77'):x.remSig;
  const ppm=val('62')!=null?val('62'):x.ppm,iu=val('48')||0,ret=val('151')||0,total=val('91');
  const ivaDet=val('89')!=null?val('89'):(val('538')!=null||val('537')!=null?Math.max(0,deb-credTot):x.ivaPagar);
  if(!deb&&!credTot&&!remAnt&&!remSig&&!ivaDet&&!ppm){toast('En este período no hay IVA, remanente ni PPM que contabilizar: ni el F29 del SII ni los libros de la empresa traen montos.','err');return}
  const credPer=Math.max(0,credTot-remAnt);const k=claves();let pc=plan();
  const ctaNom=(re,def)=>{const c=pc.find(x=>re.test(x.nombre||''));return c?c.codigo:def};
  const ctaRem=ctaNom(/^Remanente cr[eé]dito fiscal/i,'1104003'),ctaPpm=ctaNom(/^PPM$/i,'1104002');
  let ctaF29=ctaNom(/^Formulario 29 por pagar/i,'');let nueva='',nuevaNom='';
  if((ivaDet>0||ppm>0)&&!ctaF29){let n=2102007;while(pc.some(c=>c.codigo===String(n)))n++;ctaF29=String(n);pc=[...pc,{codigo:ctaF29,nombre:'Formulario 29 por pagar',grupo:'PC'}];await saveEmp({plan:pc});nueva=ctaF29;nuevaNom='Formulario 29 por pagar'}
  let ctaIvaPag=ctaNom(/^IVA por pagar/i,'');
  if(ivaDet>0&&!ctaIvaPag){let n=2102006;while(pc.some(c=>c.codigo===String(n)))n++;ctaIvaPag=String(n);pc=[...pc,{codigo:ctaIvaPag,nombre:'IVA por pagar F29',grupo:'PC'}];await saveEmp({plan:pc});nueva=ctaIvaPag;nuevaNom='IVA por pagar F29'}
  const L=[];const add=(cuenta,debe,haber)=>{debe=Math.round(debe||0);haber=Math.round(haber||0);if(!debe&&!haber)return;L.push({cuenta,debe,haber})};
  add(k.ivaDF||'2102001',deb,0);add(k.ivaCF||'1104001',0,credPer);add(ctaRem,0,remAnt);add(ctaIvaPag,0,ivaDet);add(ctaRem,remSig,0);
  if(ppm){add(ctaPpm,ppm,0);add(ctaF29,0,ppm)}
  const sD=sum(L,l=>l.debe),sH=sum(L,l=>l.haber);if(Math.round(sD)!==Math.round(sH)){toast(`El F29 no cuadra: débitos ${fmt(sD)} vs créditos ${fmt(sH)}. Revisa los códigos antes de generar el asiento.`,'err');return}
  const [yy,mm]=ym.split('-').map(Number);const fecha=`${ym}-${pad(new Date(yy,mm,0).getDate())}`;
  const a={id:uid(),numero:nextNum(String(yy)),fecha,tipo:'Traspaso',glosa:`Declaración F29 ${ym}${desdeSII?' según SII':' según libros'}`,lineas:L,origen:{kind:'f29',ym,deb,credTot,remAnt,remSig,ivaDet,ppm,iu,ret,total,fuente:desdeSII?'SII':'libros'}};
  await guardarAsiento(a,null);toast(`Asiento F29 N°${a.numero} generado${nueva?` · se creó la cuenta ${nueva} ${nuevaNom}`:''}`)},
 'uc-ajuste':async()=>{const ym=ymSel();const x=ivaMes(ym);const v=x.uc-x.ucRec;if(!v)return;const k=claves();const ex=asientos().find(a=>a.origen&&a.origen.kind==='ajusteUC'&&a.origen.ym===ym);
  const a={id:ex?ex.id:uid(),numero:ex?ex.numero:nextNum(String(S.anio)),fecha:rango()[1],tipo:'Ajuste',glosa:`Ajuste IVA uso común no recuperable ${perTxt()}`,lineas:[{cuenta:k.compras,debe:v,haber:0},{cuenta:k.ivaCF,debe:0,haber:v}],origen:{kind:'ajusteUC',ym}};
  await guardarAsiento(a,ex?ymDeAsiento(ex.id):null);toast(`Asiento de ajuste N°${a.numero} ${ex?'actualizado':'creado'}`)},
 'bol-res':()=>{if(!S.mes){toast('Elige un mes para registrar el resumen de boletas.','err');return}const ym=ymSel();const n=docsDe('ventas').filter(d=>d.folio.startsWith('RES-'+ym)).length;
  S.f.ventas={...docFormBlank('ventas'),tipo:'39',folio:`RES-${ym}${n?'-'+(n+1):''}`,fecha:rango()[1],razon:'Resumen de boletas del mes',cant:''};irA('reg-venta');toast('Ingresa el total con IVA y la cantidad de boletas del mes (o del día).')},
 'doc-edit':t=>{const k=t.dataset.k;const d=docsDe(k).find(x=>x.id===t.dataset.id);if(!d)return;const s=v=>v?String(v):'';S.f[k]={...clone(d),tipo:String(d.tipo),exento:s(d.exento),neto:s(d.neto),iva:s(d.iva),ivaNoRec:s(d.ivaNoRec),total:s(d.total),_oldYm:d._ym};irA(regDe(k));window.scrollTo(0,0)},
 'doc-cancel':t=>{S.f[t.dataset.k]=null},
 'doc-save':async t=>{const k=t.dataset.k;const f=S.f[k];if(!f.fecha||!String(f.folio).trim()){toast('Faltan la fecha o el folio.','err');return}
  if(f.rut&&!rutOk(f.rut)){toast('El RUT no es válido.','err');return}if(![39,41].includes(+f.tipo)&&!f.rut){toast('Falta el RUT.','err');return}
  const total=Math.round(pn(f.total));if(total<=0){toast('El total debe ser mayor que cero.','err');return}
  const ctaDoc=f.cuenta||(k==='compras'?claves().compras:claves().ventas);
  if(f.cc&&!centroValido(f.cc)){toast('El centro de costo elegido no existe o está inactivo.','err');return}
  if(exigirCentro()&&grupoRes(ctaDoc)&&!centroValido(f.cc)){toast('Elige un centro de costo para este documento.','err');return}
  const dup=docsDe(k).find(d=>d.id!==f.id&&String(d.tipo)===String(f.tipo)&&String(d.folio)===String(f.folio).trim()&&rutClean(d.rut)===rutClean(f.rut));if(dup){toast('Ese documento ya está registrado.','err');return}
  const d={id:f.id||uid(),tipo:+f.tipo,folio:String(f.folio).trim(),fecha:f.fecha,rut:rutClean(f.rut),razon:(f.razon||'').trim(),exento:Math.round(pn(f.exento)),neto:Math.round(pn(f.neto)),iva:Math.round(pn(f.iva)),total,cuenta:f.cuenta,...(f.cc?{cc:String(f.cc)}:{}),...(k==='compras'?{ivaNoRec:Math.round(pn(f.ivaNoRec)),ivaUC:Math.round(pn(f.ivaUC)),...(f.ivaAF?{ivaAF:+f.ivaAF,netoAF:+f.netoAF||0}:{})}:{}),...(k==='ventas'&&[39,41].includes(+f.tipo)&&pn(f.cant)?{cant:Math.round(pn(f.cant))}:{}),...(f.asientoId?{asientoId:f.asientoId}:{}),...(f.creado?{creado:f.creado,creadoPor:f.creadoPor}:{}),_oldYm:f._oldYm};
  S.f[k]=null;await guardarDocs(k,[d]);if(S.mes&&!enRango(d.fecha,rango()))toast(`Ojo: el documento quedó registrado en ${MESES[+d.fecha.slice(5,7)-1].toLowerCase()} ${d.fecha.slice(0,4)}, según su fecha.`,'err');const def=k==='compras'?claves().compras:claves().ventas;
  if(d.rut&&d.cuenta!==def&&!d.ivaAF&&!d.netoAF&&reglaDe(k,d.rut)!==d.cuenta){await guardarRegla(k,d.rut,d.cuenta);toast(`Documento guardado. Los próximos de ${d.razon||rutFmt(d.rut)} irán a ${ctaTxt(d.cuenta)}.`)}else toast('Documento guardado y centralizado')},
 'imp-toggle':t=>{S.showImp[t.dataset.k]=!S.showImp[t.dataset.k]},
 /* Panel de facturas del SII en Registrar factura de compra: abrir/cerrar, filtrar y traer el mes. */
 'sii-toggle':()=>{S.showImp.sii=!S.showImp.sii},
 'sii-pend':()=>{S.showImp.siiPend=!S.showImp.siiPend},
 'comp-sii':async()=>{const e=emp();if(!e)return;const ym=ymSel();
  if(!ym){toast('Elige un mes en el selector de arriba.','err');return}
  if(S.ro){toast('Tu rol es Lector: no puedes consultar el SII.','err');return}
  const f=S.f.compSii||(S.f.compSii={});f.err='';
  if(!(e.sii&&e.sii.guardado)){f.msg='';f.err='Primero guarda las credenciales del SII en Administración → Empresas → Editar.';toast(f.err,'err');render();return}
  f.msg='Consultando al SII…';render();
  let r=null;try{r=await siiLlamar({accion:'rcv',empresaId:e.id,periodo:ym})}
  catch(err){r={ok:false,mensaje:err&&err.message?err.message:'No se pudo consultar el SII.'}}
  if(!r||!r.ok){f.msg='';f.err=(r&&r.mensaje)||'No se pudo consultar el SII.';toast(f.err,'err');render();return}
  const ahora=r.actualizado||new Date().toISOString();const f29=r.f29||{};const tieneRem=f29.remanenteAnt!=null&&f29.remanenteAnt!=='';
  await putE(`rcvsii/${ym}`,{ym,compras:r.compras||[],ventas:r.ventas||[],remAnt:tieneRem?Math.round(+f29.remanenteAnt||0):null,remFuente:tieneRem?'SII · F29 propuesta del período':'Sin remanente en el F29',f29,actualizado:ahora});
  f.msg='';f.err='';toast(`Registro de Compras del SII de ${ym}: ${(r.compras||[]).length} documento(s)`);render()},
 /* Pasa una factura del SII al formulario de Registrar factura de compra para contabilizarla. */
 'sii-cargar':t=>{const e=emp();if(!e)return;const ym=ymSel();const key=t&&t.dataset?t.dataset.k:'';
  const d=comprasSiiCruce(ym).find(x=>docCruceKey(x)===key);if(!d){toast('No encontré esa factura en los datos del SII.','err');return}
  const s=v=>v!==undefined&&v!==null&&v!==''?String(v):'';
  S.f.compras={id:null,tipo:String(d.tipo),folio:s(d.folio),fecha:s(d.fecha),rut:rutFmt(d.rut||''),razon:s(d.razon),exento:s(d.exento),neto:s(d.neto),iva:s(d.iva),ivaNoRec:'',ivaUC:+d.ivaUC?String(d.ivaUC):'',total:s(d.total),cuenta:reglaDe('compras',d.rut)||claves().compras};
  S.showImp.sii=false;render();if(window&&typeof window.scrollTo==='function')window.scrollTo(0,0);toast('Factura del SII cargada en el formulario: revisa la cuenta y presiona Guardar documento.')},
 'sii-lote-compra':()=>siiLoteEjecutar('compra'),
 'sii-lote-venta':()=>siiLoteEjecutar('venta'),
 'sii-lote-hon':()=>siiLoteEjecutar('hon'),
 /* Panel de ventas del SII en Registrar factura de venta y de boletas de honorarios en
    Registrar boleta de honorarios: abrir/cerrar, filtrar, traer el mes y cargar al formulario. */
 'ven-sii-toggle':()=>{S.showImp.venSii=!S.showImp.venSii},
 'ven-sii-pend':()=>{S.showImp.venSiiPend=!S.showImp.venSiiPend},
 'ven-sii':async()=>{const e=emp();if(!e)return;const ym=ymSel();
  if(!ym){toast('Elige un mes en el selector de arriba.','err');return}
  if(S.ro){toast('Tu rol es Lector: no puedes consultar el SII.','err');return}
  const f=S.f.venSii||(S.f.venSii={});f.err='';
  if(!(e.sii&&e.sii.guardado)){f.msg='';f.err='Primero guarda las credenciales del SII en Administración → Empresas → Editar.';toast(f.err,'err');render();return}
  f.msg='Consultando al SII…';render();
  let r=null;try{r=await siiLlamar({accion:'rcv-ventas',empresaId:e.id,periodo:ym})}
  catch(err){r={ok:false,mensaje:err&&err.message?err.message:'No se pudo consultar el SII.'}}
  if(!r||!r.ok){f.msg='';f.err=(r&&r.mensaje)||'No se pudo consultar el SII.';toast(f.err,'err');render();return}
  const ahora=r.actualizado||new Date().toISOString();
  await putE(`rcvsii/ventas-${ym}`,{ym,tipo:'ventas',docs:r.docs||[],resumen:r.ventas||[],errores:r.errores||[],actualizado:ahora});
  f.msg='';f.err='';const errs=(r.errores||[]).length?` (${r.errores.length} tipo(s) sin detalle)`:'';
  toast(`Registro de Ventas del SII de ${ym}: ${(r.docs||[]).length} documento(s)${errs}`);render()},
 'ven-sii-cargar':t=>{const e=emp();if(!e)return;const ym=ymSel();const key=t&&t.dataset?t.dataset.k:'';
  const filas=ventasSiiCruce(ym);
  if(key==='agg|48'){const d=filas.find(x=>x.agregado);if(!d){toast('No encontré el resumen de boletas en los datos del SII.','err');return}
   const resN=docsDe('ventas').filter(x=>String(x.fecha||'').slice(0,7)===ym&&/^RES-/i.test(String(x.folio||''))).length;
   const fecha=ym===hoy().slice(0,7)?hoy():`${ym}-${pad(new Date(+ym.slice(0,4),+ym.slice(5,7),0).getDate())}`;
   S.f.ventas={id:null,tipo:'39',folio:`RES-${ym}${resN?'-'+(resN+1):''}`,fecha,rut:'',razon:'Resumen de boletas del mes',exento:String(d.exento||''),neto:String(d.neto||''),iva:String(d.iva||''),total:String(d.total||''),cant:String(d.docs||''),cuenta:claves().ventas};
   S.showImp.venSii=false;render();if(window&&typeof window.scrollTo==='function')window.scrollTo(0,0);
   toast('Resumen de boletas del SII cargado en el formulario: revisa y presiona Guardar documento.');return}
  const d=filas.find(x=>!x.agregado&&docCruceKey(x)===key);if(!d){toast('No encontré esa venta en los datos del SII.','err');return}
  const s=v=>v!==undefined&&v!==null&&v!==''?String(v):'';
  S.f.ventas={id:null,tipo:String(d.tipo),folio:s(d.folio),fecha:s(d.fecha),rut:rutFmt(d.rut||''),razon:s(d.razon),exento:s(d.exento),neto:s(d.neto),iva:s(d.iva),total:s(d.total),cuenta:reglaDe('ventas',d.rut)||claves().ventas};
  S.showImp.venSii=false;render();if(window&&typeof window.scrollTo==='function')window.scrollTo(0,0);
  toast('Venta del SII cargada en el formulario: revisa la cuenta y presiona Guardar documento.')},
 'hon-sii-toggle':()=>{S.showImp.honSii=!S.showImp.honSii},
 'hon-sii-pend':()=>{S.showImp.honSiiPend=!S.showImp.honSiiPend},
 'hon-sii':async()=>{const e=emp();if(!e)return;const ym=ymSel();
  if(!ym){toast('Elige un mes en el selector de arriba.','err');return}
  if(S.ro){toast('Tu rol es Lector: no puedes consultar el SII.','err');return}
  const f=S.f.honSii||(S.f.honSii={});f.err='';
  if(!(e.sii&&e.sii.guardado)){f.msg='';f.err='Primero guarda las credenciales del SII en Administración → Empresas → Editar.';toast(f.err,'err');render();return}
  f.msg='Consultando al SII…';render();
  let r=null;try{r=await siiLlamar({accion:'bhe-recibidas',empresaId:e.id,periodo:ym})}
  catch(err){r={ok:false,mensaje:err&&err.message?err.message:'No se pudo consultar el SII.'}}
  if(!r||!r.ok){f.msg='';f.err=(r&&r.mensaje)||'No se pudo consultar el SII.';toast(f.err,'err');render();return}
  const ahora=r.actualizado||new Date().toISOString();
  await putE(`rcvsii/hon-${ym}`,{ym,tipo:'honorarios',boletas:r.boletas||[],totales:r.totales||{},total:r.total,actualizado:ahora});
  f.msg='';f.err='';toast(`Boletas de honorarios del SII de ${ym}: ${(r.boletas||[]).length} boleta(s)`);render()},
 'hon-sii-cargar':t=>{const e=emp();if(!e)return;const ym=ymSel();const key=t&&t.dataset?t.dataset.k:'';
  const b=honorariosSiiCruce(ym).find(x=>honCruceKey({folio:x.folio,rut:x.rut})===key);
  if(!b){toast('No encontré esa boleta en los datos del SII.','err');return}
  const s=v=>v!==undefined&&v!==null&&v!==''?String(v):'';
  S.f.hon={id:null,fecha:s(b.fecha),numero:s(b.folio),rut:rutFmt(b.rut||''),nombre:s(b.nombre),bruto:s(b.bruto),retenida:'1',cuenta:reglaDe('honorarios',b.rut)||claves().honGasto};
  S.showImp.honSii=false;render();if(window&&typeof window.scrollTo==='function')window.scrollTo(0,0);
  toast('Boleta del SII cargada en el formulario: revisa la cuenta y presiona Guardar boleta.')},
 /* PDF de los documentos del SII listados en los paneles (abre el archivo en otra pestaña). */
 'sii-pdf':t=>abrirPdfSii(t,'compra'),
 'ven-sii-pdf':t=>abrirPdfSii(t,'venta'),
 'hon-sii-pdf':t=>abrirPdfSii(t,'honorario'),
 'imp-run':async t=>{const k=t.dataset.k;const rows=parseCSV(S.imp[k]);if(rows.length<2){toast('No encontré filas. Pega el CSV con su fila de encabezados.','err');return}
  const H=rows[0].map(norm);const ix=p=>H.findIndex(p);
  const c={tipo:ix(h=>h.startsWith('tipo doc')),rut:ix(h=>h.startsWith('rut')),razon:ix(h=>h.startsWith('razon')),folio:ix(h=>h==='folio'),fecha:ix(h=>h.startsWith('fecha docto')||h==='fecha'),exento:ix(h=>h==='monto exento'),neto:ix(h=>h==='monto neto'),
   iva:k==='compras'?ix(h=>h==='monto iva recuperable'):(ix(h=>h==='monto iva')>=0?ix(h=>h==='monto iva'):ix(h=>h==='monto iva recuperable')),nr:ix(h=>h==='monto iva no recuperable'),total:ix(h=>h==='monto total'),netoAF:ix(h=>h==='monto neto activo fijo'),ivaAF:ix(h=>h==='iva activo fijo'),ivaUC:ix(h=>h==='iva uso comun')};
  if(c.tipo<0||c.folio<0||c.fecha<0||c.total<0){toast('El archivo no tiene las columnas del RCV (Tipo Doc, Folio, Fecha Docto, Monto Total).','err');return}
  const exist=new Set(docsDe(k).map(d=>`${d.tipo}|${d.folio}|${rutClean(d.rut)}`));const cuenta=k==='compras'?claves().compras:claves().ventas;const list=[];let skip=0,bad=0,nAF=0;
  for(const r of rows.slice(1)){const fecha=parseFecha(r[c.fecha]);const tipo=parseInt(r[c.tipo],10);if(!fecha||!tipo){bad++;continue}
   const d={id:uid(),tipo,folio:String(r[c.folio]||'').trim(),fecha,rut:rutClean(c.rut>=0?r[c.rut]:''),razon:c.razon>=0?r[c.razon]:'',exento:Math.round(Math.abs(pn(c.exento>=0?r[c.exento]:0))),neto:Math.round(Math.abs(pn(c.neto>=0?r[c.neto]:0))),iva:Math.round(Math.abs(pn(c.iva>=0?r[c.iva]:0))),total:Math.round(Math.abs(pn(r[c.total]))),cuenta:reglaDe(k,c.rut>=0?r[c.rut]:'')||cuenta};
   if(k==='compras'){const g=i=>i>=0?Math.round(Math.abs(pn(r[i]))):0;d.ivaNoRec=g(c.nr);const uc=g(c.ivaUC),af=g(c.ivaAF),naf=g(c.netoAF);if(uc)d.ivaUC=uc;
    if(af||naf){const base=d.exento+d.ivaNoRec+uc;let best=null;for(const n of [d.neto,d.neto+naf])for(const iv of [d.iva,d.iva+af]){if(Math.abs(base+n+iv-d.total)<=2&&!best)best=[n,iv]}if(best){d.neto=best[0];d.iva=best[1]}d.ivaAF=af;d.netoAF=naf;nAF++;const anc=plan().find(x=>x.grupo==='ANC'&&!/depreci/i.test(x.nombre));if(anc)d.cuenta=anc.codigo}}
   if([39,41].includes(tipo)&&!d.neto&&!d.iva&&d.total){if(tipo===39){d.neto=Math.round(d.total/1.19);d.iva=d.total-d.neto}else d.exento=d.total}
   const key=`${d.tipo}|${d.folio}|${d.rut}`;if(exist.has(key)){skip++;continue}exist.add(key);list.push(d)}
  if(!list.length){toast(skip?`Los ${skip} documentos ya estaban registrados.`:'No hay documentos válidos para importar.','err');return}
  S.busy=true;try{await guardarDocs(k,list);S.imp[k]='';S.showImp[k]=false;toast(`${list.length} documentos importados${skip?`, ${skip} omitidos por repetidos`:''}${bad?`, ${bad} filas sin fecha o tipo`:''}${nAF?`. ${nAF} de activo fijo quedaron en cuenta de activo: revísalas`:''}`)}finally{S.busy=false}},
 'cen-add':async()=>{const f=S.f.cen||{};const cod=String(f.codigo||'').trim();if(!/^[0-9A-Za-z]{1,6}$/.test(cod)){toast('El código usa letras o números, hasta 6 caracteres (por ejemplo 01 o ADM).','err');return}const cs=clone(centrosDe());if(cs.some(c=>String(c.codigo).toLowerCase()===cod.toLowerCase())){toast('Ese código ya existe.','err');return}if(!String(f.nombre||'').trim()){toast('Falta el nombre del centro de costo.','err');return}
  cs.push({codigo:cod,nombre:f.nombre.trim(),activo:true});S.f.cen={codigo:'',nombre:''};await saveEmp({centros:cs});toast('Centro de costo agregado')},
 'plan-add':async()=>{const f=S.f.cta||{};const cod=String(f.codigo||'').trim();if(!/^\d{3,10}$/.test(cod)){toast('El código debe tener solo dígitos (3 a 10).','err');return}if(cm()[cod]){toast('Ese código ya existe.','err');return}if(!String(f.nombre||'').trim()){toast('Falta el nombre de la cuenta.','err');return}
  const p=clone(plan());p.push({codigo:cod,nombre:f.nombre.trim(),grupo:f.grupo||'GAS',banco:!!f.banco});S.f.cta={codigo:'',nombre:'',grupo:f.grupo||'GAS'};await saveEmp({plan:p});toast('Cuenta agregada')},
 'mov-add':async()=>{const f=S.f.mov||{};const ym=ymSel();const fecha=f.fecha||rango()[0];if(!fecha.startsWith(ym)){toast('La fecha debe estar dentro del mes seleccionado.','err');return}const monto=Math.round(pn(f.monto));if(!monto){toast('Ingresa un monto distinto de cero.','err');return}
  const cta=bancoCta();S.f.mov={fecha,desc:'',monto:''};await putMovs(ym,o=>o.movs.push({id:uid(),fecha,desc:(f.desc||'').trim()||'Movimiento',monto,cuenta:cta,match:null,...sello()}))},
 'cartola-texto':()=>{const txt=String(S.imp.cartola||'').trim();if(!txt){toast('Pega primero el texto de la cartola.','err');return}
  const r=carParseTexto(txt,'texto pegado');S.f.cartola=r;if(!r.ok)toast(r.error||'No se pudo leer la cartola.','err')},
 'cartola-importar':async()=>{const r=S.f.cartola;if(!r||!r.ok)return;
  if(S.ro){toast('Tu rol es Lector: no puedes importar movimientos.','err');return}
  const cta=bancoCta();if(!cta){toast('No hay cuentas marcadas como bancarias.','err');return}
  const idx=Array.from(document.querySelectorAll('input[data-cartola-chk]:checked')).map(x=>+x.value).filter(i=>r.movs[i]&&!r.movs[i].dup);
  if(!idx.length){toast('Marca al menos un movimiento para importar.','err');return}
  S.busy=true;
  try{const n=await cartolaGuardarMovs(r,idx,cta);S.f.cartola=null;S.imp.cartola='';S.showImp.cartola=false;
   toast(`${n} movimiento(s) importados${r.saldoFinal!=null?' y saldo final de la cartola guardado':''}`)}
  catch(e){}
  finally{S.busy=false}},
 'cartola-cancelar':()=>{S.f.cartola=null;S.imp.cartola=''},
 'cart-imp':async()=>{const rows=parseCSV(S.imp.cartola);if(!rows.length){toast('Pega o carga la cartola primero.','err');return}
  let H=rows[0].map(norm);let body=rows.slice(1);let c;
  if(parseFecha(rows[0][0])){body=rows;c={fecha:0,desc:1,monto:2,cargo:-1,abono:-1}}
  else c={fecha:H.findIndex(h=>h.startsWith('fecha')),desc:H.findIndex(h=>/descrip|glosa|detalle|concepto/.test(h)),cargo:H.findIndex(h=>/cargo|giro|debito/.test(h)),abono:H.findIndex(h=>/abono|deposito|credito/.test(h)),monto:H.findIndex(h=>h==='monto'||h==='importe')};
  if(c.fecha<0||(c.monto<0&&(c.cargo<0||c.abono<0))){toast('No reconozco las columnas. Usa Fecha; Descripción; Cargo; Abono.','err');return}
  const cta=bancoCta();const by={};let n=0;
  for(const r of body){const fecha=parseFecha(r[c.fecha]);if(!fecha)continue;let monto=c.monto>=0?pn(r[c.monto]):Math.abs(pn(r[c.abono]))-Math.abs(pn(r[c.cargo]));monto=Math.round(monto);if(!monto)continue;(by[fecha.slice(0,7)]||(by[fecha.slice(0,7)]=[])).push({id:uid(),fecha,desc:c.desc>=0?r[c.desc]:'',monto,cuenta:cta,match:null,...sello()});n++}
  if(!n){toast('No encontré movimientos con fecha y monto.','err');return}
  for(const [y,list] of Object.entries(by))await putMovs(y,o=>o.movs.push(...list));S.imp.cartola='';S.showImp.cartola=false;toast(`${n} movimientos importados`)},
 'mov-sel':t=>{const id=t.dataset.id;const a=Array.isArray(S.sel.movs)?S.sel.movs.slice():[];const i=a.indexOf(id);if(i>=0)a.splice(i,1);else a.push(id);S.sel.movs=a;S.sel.mov=a.length===1?a[0]:null;S.sel.docs=[]},
 'cont-doc-sel':t=>{const id=t.dataset.id;const a=Array.isArray(S.sel.docs)?S.sel.docs.slice():[];const i=a.indexOf(id);if(i>=0)a.splice(i,1);else a.push(id);S.sel.docs=a},
 'mov-sel-clear':()=>{S.sel.movs=[];S.sel.mov=null},
 'lin-sel':t=>{S.sel.lin=S.sel.lin===t.dataset.id?null:t.dataset.id},
 /* Abre la Conciliación bancaria del mes elegido en Estado conciliación. */
 'banco-mes':t=>{const ym=String(t.dataset.ym||'');if(!/^\d{4}-\d{2}$/.test(ym))return;S.anio=+ym.slice(0,4);S.mes=+ym.slice(5,7);lsSet('pd.anio',String(S.anio));lsSet('pd.mes',String(S.mes));S.sel={mov:null,movs:[],lin:null,docs:[]};irA('banco')},
 'conc':async()=>{const ids=Array.isArray(S.sel.movs)?S.sel.movs:[],k=S.sel.lin;const movs=ids.map(id=>movsTodos().find(x=>x.id===id)).filter(m=>m&&!m.match);
  if(!movs.length||!k){toast('Elige al menos un movimiento del banco y una partida del libro.','err');return}
  const cta=movs[0].cuenta;if(movs.some(m=>m.cuenta!==cta)){toast('Los movimientos seleccionados deben ser de la misma cuenta bancaria.','err');return}
  const l=lineasBanco(cta,rango()[1]).find(x=>x.k===k);if(!l){toast('La partida del libro ya no está pendiente.','err');return}
  const sm=Math.round(sum(movs,m=>+m.monto||0));
  if(Math.round(l.monto)!==sm){toast(`La suma de los movimientos del banco (${fmt(sm)}) no coincide con la partida del libro (${fmt(l.monto)}).`,'err');return}
  S.sel={mov:null,movs:[],lin:null,docs:[]};const porYm={};for(const m of movs){(porYm[m._ym]||(porYm[m._ym]=[])).push(m.id)}
  for(const [ym,list] of Object.entries(porYm))await putMovs(ym,o=>o.movs.forEach(x=>{if(list.includes(x.id))x.match=k}));
  toast(`${movs.length} movimiento(s) del banco conciliados con la partida N°${l.numero}${movs.length>1?' · suma '+fmt(sm):''}`)},
 'conc-auto':async()=>{const cta=bancoCta();const ym=ymSel();const [,h]=rango();const all=movsTodos().filter(m=>m.cuenta===cta);const used=new Set(all.filter(m=>m.match).map(m=>m.match));
  const lin=lineasBanco(cta,h).filter(l=>!used.has(l.k));const pend=all.filter(m=>m._ym===ym&&!m.match);const res={};const dd=(a,b)=>Math.abs((new Date(a)-new Date(b))/864e5);
  for(const m of pend){let best=null;for(const l of lin){if(used.has(l.k)||Math.round(l.monto)!==Math.round(m.monto))continue;const d=dd(l.fecha,m.fecha);if(d<=5&&(!best||d<best.d))best={l,d}}if(best){used.add(best.l.k);res[m.id]=best.l.k}}
  const n=Object.keys(res).length;if(n)await putMovs(ym,o=>o.movs.forEach(x=>{if(res[x.id])x.match=res[x.id]}));
  let k=0,c=0;for(const m of pend){if(res[m.id])continue;
   if(+m.monto>0){const digs=String(m.desc||'').replace(/[^0-9kK]/g,'');const exact=cobranzasSugeridas(m).filter(d=>digs.includes(rutClean(d.rut).slice(0,-1)));if(exact.length===1){await cobrarMov(m,exact[0]);c++;continue}}
   const rg=reglaBancoDe(m.desc);if(!rg)continue;await asientoDeMov(m,rg.cuenta);k++}
  if(!n&&!k&&!c){toast('No encontré coincidencias de monto y fecha ni reglas que aplicar.');return}
  const t=[];if(n)t.push(`${n} partida(s) conciliada(s) por monto y fecha`);if(c)t.push(`${c} cobranza(s) registrada(s) por RUT y monto`);if(k)t.push(`${k} contabilizada(s) y conciliada(s) por regla`);toast(t.join(' · '))},
 'banco-regla-add':async()=>{const f=S.f.bregla||{};if(!bancoNorm(f.texto)){toast('Escribe una palabra clave de la descripción del banco.','err');return}if(!f.cuenta||!cm()[f.cuenta]){toast('Elige una cuenta.','err');return}const k=await guardarReglaBanco(f.texto,f.cuenta);S.f.bregla={texto:'',cuenta:f.cuenta};toast(`Regla guardada: los movimientos que digan “${k}” irán a ${ctaTxt(f.cuenta)}`)},
 'banco-regla-del':async t=>{await guardarReglaBanco(decodeURIComponent(t.dataset.id),null);toast('Regla quitada')},
 'desconc':async t=>{const m=movsTodos().find(x=>x.id===t.dataset.id);if(!m)return;await putMovs(m._ym,o=>{const x=o.movs.find(y=>y.id===m.id);if(x)x.match=null})},
 'conc-cobrar':async t=>{const id=t.dataset.id;const m=movsTodos().find(x=>x.id===id);const doc=docsDe('ventas').find(d=>d.id===t.dataset.doc);if(!m||!doc){toast('No se encontró el movimiento o la venta.','err');return}S.sel={mov:null,movs:[],lin:null,docs:[]};await cobrarMov(m,doc);toast(`Cobro registrado: ${CORTO[doc.tipo]||doc.tipo} N°${doc.folio} ${doc.razon||''}`)},
 'mov-cont':async()=>{const m=movsTodos().find(x=>x.id===S.sel.mov);if(!m)return;const contra=(S.f.cont||{}).cuenta||plan().find(c=>c.codigo!==m.cuenta).codigo;const k=claves();let docsSel=[];
  if(contra===k.clientes||contra===k.proveedores){const kind=contra===k.clientes?'ventas':'compras';const pend=facturasDe(kind,rango()[1]).filter(d=>d.pend>0&&d.centralizada);docsSel=(Array.isArray(S.sel.docs)?S.sel.docs:[]).map(id=>pend.find(d=>d.id===id)).filter(Boolean);
   if(!docsSel.length){toast('Marca al menos un documento pendiente de pago en la lista.','err');return}
   const sm=Math.round(sum(docsSel,d=>d.pend)),mv=Math.abs(Math.round(+m.monto||0));
   if(Math.round(sm)!==mv&&!(docsSel.length===1&&mv<Math.round(sm))){toast(`El monto del movimiento (${fmt(mv)}) no coincide con los documentos marcados (${fmt(sm)}).`,'err');return}}
  S.sel={mov:null,movs:[],lin:null,docs:[]};const a=await asientoDeMov(m,contra,docsSel);
  const partes=bancoNorm(m.desc).split(' ').filter(Boolean);let aviso='';
  if(partes.length>=2){const clave=await guardarReglaBanco(m.desc,contra);if(clave)aviso=`. Regla guardada: los movimientos que digan “${clave}” irán a ${ctaTxt(contra)}`}
  toast(`Asiento N°${a.numero} creado y conciliado`+aviso)},
 'buzon-borrar':async t=>{const id=t.dataset.id;if(!correoListo()){toast('Inicia sesión en la nube para usar el buzón.','err');return}
  const r=await invocarBuzon({accion:'borrar',id});if(!r.ok){toast(r.mensaje||'No se pudo descartar.','err');return}
  S.buzon=(S.buzon||[]).filter(x=>x.id!==id);toast('Factura descartada')},
 'buzon-cargar':async t=>{const id=t.dataset.id;const it=(S.buzon||[]).find(x=>x.id===id);if(!it){toast('La factura ya no está en el buzón.','err');return}
  let datos=null,txt='',conOcr=false;
  try{const bin=atob(String(it.pdfBase64||''));const u8=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
   if(typeof carPdfLib!=='function')throw new Error('El lector de PDF no está disponible.');
   const lib=await carPdfLib();const pdf=await lib.getDocument({data:u8}).promise;let s='';
   for(let p=1;p<=Math.min(pdf.numPages,4);p++){const page=await pdf.getPage(p);const tc=await page.getTextContent();s+=tc.items.map(x=>x.str||'').join(' ')+'\n'}
   try{await pdf.destroy()}catch(e){}
   // PDF escaneado (imagen, sin capa de texto): se lee con OCR en el navegador.
   if(s.replace(/\s/g,'').length<60&&typeof carPdfOcrTexto==='function'){
    toast('El PDF es una imagen: leyendo con OCR (puede demorar unos segundos)…');
    const o=await carPdfOcrTexto(u8,m=>{if(m)toast(m)});
    if(o&&o.texto&&o.texto.replace(/\s/g,'').length>s.replace(/\s/g,'').length){s=o.texto;conOcr=true}
   }
   txt=s;datos=parseBuzonFactura(s);
  }catch(err){toast('No se pudo leer el PDF; se abrirá el formulario vacío para que lo completes.','err')}
  const d=datos||{tipo:33,folio:'',fecha:hoy(),rut:'',exento:0,neto:0,iva:0,total:0};
  S.f.compras={id:null,tipo:String(d.tipo),folio:d.folio?String(d.folio):'',fecha:d.fecha,rut:rutFmt(d.rut||''),razon:String(it.nombre||'').replace(/\.pdf$/i,''),exento:d.exento?String(d.exento):'',neto:d.neto?String(d.neto):'',iva:d.iva?String(d.iva):'',ivaNoRec:'',ivaUC:'',total:d.total?String(d.total):'',cuenta:reglaDe('compras',d.rut)||claves().compras};
  if(correoListo()){try{await invocarBuzon({accion:'borrar',id})}catch(e){}}
  S.buzon=(S.buzon||[]).filter(x=>x.id!==id);
  irA('reg-compra');toast(d.rut||d.total?'Factura leída'+(conOcr?' con OCR':'')+': revisa los datos y guarda el documento.':'No reconocí todos los datos del PDF'+(conOcr?' (leído con OCR)':'')+': completa los campos antes de guardar.')},
 'emp-backup':t=>respaldo(t.dataset.id),
 'cartera-reload':()=>{S.cartera=null},
 'rcfg-save':async()=>{if(S.ro){toast('Tu rol es Lector: no puedes cambiar el resumen.','err');return}
  const puestos=rcfgLista().map(x=>String(x||'').trim().toLowerCase()).filter(Boolean);
  const malo=puestos.find(x=>!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x));
  if(malo){toast('Correo no válido: '+malo+'. Revísalo y vuelve a guardar.','err');return}
  const emails=[...new Set(puestos)];
  if(!emails.length){toast('Escribe al menos un correo de destino.','err');return}
  const cfg={...(S.resumenCfg||{}),activo:true,emails,email:emails[0]};await put('config/resumen-cartera',cfg);S.resumenCfg=cfg;S.f.rcfg=null;toast('Resumen diario activado: se enviará a '+emails.join(', '))},
 'rcfg-add':()=>{const l=rcfgLista();S.f.rcfg={};l.concat(['']).forEach((v,i)=>{S.f.rcfg['e'+i]=v})},
 'rcfg-del':t=>{const i=+t.dataset.i;const l=rcfgLista();if(!(i>0)||i>=l.length)return;l.splice(i,1);S.f.rcfg={};l.forEach((v,j)=>{S.f.rcfg['e'+j]=v})},
 'rcfg-test':async()=>{if(!correoListo()){toast('Inicia sesión en la nube para enviar la prueba.','err');return}
  let r=null,err=null;try{const res=await SB.client.functions.invoke('resumen-cartera',{body:{accion:'probar'}});r=res.data;err=res.error}catch(e){err=e}
  if(err){let m=err&&err.message?err.message:'No se pudo contactar el servicio.';try{const j=await err.context.json();if(j&&j.mensaje)m=j.mensaje}catch(e2){}toast('No se pudo enviar la prueba: '+m,'err');return}
  if(r&&r.ok)toast(`Prueba enviada a ${r.para} · ${r.empresas} empresa(s), ${r.conAlertas} con alertas`+(r.fallidos&&r.fallidos.length?` · falló el envío a ${r.fallidos.join(', ')}`:''));else toast((r&&r.mensaje)||'No se pudo enviar la prueba.','err')},
 'cc-rut':t=>{S.ccRut=S.ccRut===t.dataset.id?null:t.dataset.id;S.f.pago=null},
 'cc-cerrar':()=>{S.ccRut=null;S.f.pago=null},
 'pago-abrir':t=>{const g=ctacte(S.ccCta,rango()[1]).find(x=>x.rut===S.ccRut);const c=g&&g.pend.find(x=>x.k===t.dataset.id);if(!c)return;const [d,h]=rango();const f=hoy();
  const b=plan().find(x=>x.banco)||plan().find(x=>x.codigo.startsWith('1101'));S.f.pago={k:c.k,fecha:enRango(f,[d,h])?f:h,monto:String(c.pend),banco:b?b.codigo:''}},
 'pago-cancel':()=>{S.f.pago=null},
 'pago-save':async()=>{const f=S.f.pago;const cta=S.ccCta;const deud=esDeudora(cta);const g=ctacte(cta,'9999-12-31').find(x=>x.rut===S.ccRut);const c=g&&g.cargos.find(x=>x.k===f.k);if(!c)return;
  const m=Math.round(pn(f.monto));if(m<=0){toast('El monto debe ser mayor que cero.','err');return}if(!f.fecha){toast('Falta la fecha.','err');return}if(!cm()[f.banco]){toast('Elige la cuenta de caja o banco.','err');return}
  const aux={cuenta:cta,rut:g.rut,ref:c.ref};const L=deud?[{cuenta:f.banco,debe:m,haber:0},{...aux,debe:0,haber:m}]:[{...aux,debe:m,haber:0},{cuenta:f.banco,debe:0,haber:m}];
  const a={id:uid(),numero:nextNum(f.fecha.slice(0,4)),fecha:f.fecha,tipo:deud?'Ingreso':'Egreso',glosa:`${deud?'Cobro':'Pago'} doc ${c.ref} ${nombresRut()[g.rut]||rutFmt(g.rut)}`.trim(),lineas:L,origen:{kind:'pago'}};
  await guardarAsiento(a,null);S.f.pago=null;toast(`Asiento N°${a.numero} creado`)},
 'aj-add':async()=>{const f=S.f.aj||{tipo:'agregado'};const m=Math.round(pn(f.monto));if(!String(f.desc||'').trim()||!m){toast('Escribe el concepto y el monto del ajuste.','err');return}
  const y=String(S.anio);const o=clone(S.renta[y]||{});o.ajustes=o.ajustes||[];o.ajustes.push({id:uid(),tipo:f.tipo||'agregado',desc:f.desc.trim(),monto:Math.abs(m)});S.f.aj={tipo:f.tipo||'agregado',desc:'',monto:''};await putE(`renta/${y}`,o)},
 'cierre-gen':async()=>{const anio=S.anio;const {L}=cierreLineas(anio);if(!L.length)return;const ex=asientoOrigen('cierre',anio);
  const a={id:ex?ex.id:uid(),numero:ex?ex.numero:nextNum(String(anio)),fecha:`${anio}-12-31`,tipo:'Cierre',glosa:`Cierre del ejercicio ${anio}`,lineas:L,origen:{kind:'cierre',anio}};
  await guardarAsiento(a,ex?ex.fecha.slice(0,7):null);toast(`Asiento de cierre N°${a.numero} ${ex?'actualizado':'creado'}`)},
 'cierre-borrador':async()=>{const anio=S.anio;const ym=`${anio}-12`;const {L}=cierreLineas(anio);if(!L.length){toast('No hay cuentas de resultado con saldo para cerrar.','err');return}
  if(asientoOrigen('cierre',anio)){toast(`El asiento de cierre del ejercicio ${anio} ya existe.`,'err');return}
  const doc=clone((S.recurrentes||{})[ym]||{ym,items:[]});doc.items=doc.items||[];
  if(doc.items.some(x=>x.tipo==='cierre')){toast('El borrador de cierre ya está por confirmar.','err');return}
  doc.items.push({id:uid(),tipo:'cierre',nombre:`Cierre del ejercicio ${anio}`,fecha:`${anio}-12-31`,tipoAsiento:'Cierre',glosa:`Cierre del ejercicio ${anio}`,lineas:L});
  await putE(`recurrentes/${ym}`,doc);toast('Borrador de cierre creado: revísalo y confírmalo en Registrar comprobante contable → Asientos por confirmar.')},
 'ap-gen':async()=>{const anio=S.anio;const k=claves();const ex=asientoOrigen('cierre',anio);if(!ex)return;const l=ex.lineas.find(x=>x.cuenta===k.resultado);const r=l?(l.haber||0)-(l.debe||0):0;if(!r)return;
  const ap=asientoOrigen('apertura',anio+1);const v=Math.abs(r);const L=r>0?[{cuenta:k.resultado,debe:v,haber:0},{cuenta:k.utilidades,debe:0,haber:v}]:[{cuenta:k.utilidades,debe:v,haber:0},{cuenta:k.resultado,debe:0,haber:v}];
  const a={id:ap?ap.id:uid(),numero:ap?ap.numero:nextNum(String(anio+1)),fecha:`${anio+1}-01-01`,tipo:'Apertura',glosa:`Traspaso resultado ejercicio ${anio}`,lineas:L,origen:{kind:'apertura',anio:anio+1}};
  await guardarAsiento(a,ap?ap.fecha.slice(0,7):null);toast(`Traspaso N°${a.numero} creado en ${anio+1}`)},
 'si-imp':async()=>{const rows=parseCSV(S.imp.saldos);const fecha=(S.f.si||{}).fecha||`${S.anio}-01-01`;const L=[];
  for(const [i,r] of rows.entries()){const cod=String(r[0]||'').trim();if(!/^\d+$/.test(cod)){if(i===0)continue;toast(`Fila ${i+1}: el código "${cod}" no es válido.`,'err');return}
   if(!cm()[cod]){toast(`Fila ${i+1}: la cuenta ${cod} no está en el plan.`,'err');return}let d=Math.round(pn(r[1])),h=Math.round(pn(r[2]));if(r.length===2&&d<0){h=-d;d=0}if(!d&&!h)continue;
   const rut=rutClean(r[3]);if(rut&&!rutOk(rut)){toast(`Fila ${i+1}: el RUT no es válido.`,'err');return}L.push({cuenta:cod,debe:Math.abs(d),haber:Math.abs(h),...(rut&&esAux(cod)?{rut,ref:'SI'}:{})})}
  if(L.length<2){toast('Ingresa al menos dos cuentas con saldo.','err');return}const D=sum(L,l=>l.debe),H=sum(L,l=>l.haber);if(D!==H){toast(`Los saldos no cuadran: debe ${fmt(D)}, haber ${fmt(H)}.`,'err');return}
  const a={id:uid(),numero:nextNum(fecha.slice(0,4)),fecha,tipo:'Apertura',glosa:'Saldos iniciales',lineas:L,origen:{kind:'saldos'}};await guardarAsiento(a,null);S.imp.saldos='';toast(`Asiento de apertura N°${a.numero} creado`)},
 'pl-rec-save':async()=>{const id=(S.f.pl||{}).id;const pl=clone((emp()||{}).plantillas||[]);const p=pl.find(x=>x.id===id);if(!p){toast('Elige una plantilla.','err');return}const dia=Math.max(1,Math.min(28,Math.round(+((S.f.pl||{}).recDia||(p.rec&&p.rec.dia)||1))));p.rec={activo:true,dia};await saveEmp({plantillas:pl});toast(`Plantilla programada: se propondrá el día ${dia} de cada mes`)},
 'pl-rec-off':async()=>{const id=(S.f.pl||{}).id;const pl=clone((emp()||{}).plantillas||[]);const p=pl.find(x=>x.id===id);if(!p)return;delete p.rec;await saveEmp({plantillas:pl});toast('Programación quitada')},
 'rec-confirm':async t=>{const ym=t.dataset.ym;const doc=clone((S.recurrentes||{})[ym]||{});const items=doc.items||[];const it=items.find(x=>x.id===t.dataset.id);if(!it)return;
  if(it.tipo==='cierre'&&asientoOrigen('cierre',+String(ym).slice(0,4))){toast('El asiento de cierre de ese ejercicio ya existe.','err');return}
  if(bloq(String(it.fecha).slice(0,7))){toast('El período está cerrado.','err');return}
  const a={id:uid(),numero:nextNum(String(it.fecha).slice(0,4)),fecha:it.fecha,tipo:it.tipoAsiento||'Traspaso',glosa:it.glosa||it.nombre||'Asiento recurrente',lineas:it.lineas,origen:it.tipo==='dep'?{kind:'dep',ym}:it.tipo==='cierre'?{kind:'cierre',anio:+String(ym).slice(0,4)}:{kind:'recurrente',plantillaId:it.plantillaId,ym}};
  await guardarAsiento(a,null);doc.items=items.filter(x=>x.id!==it.id);await putE(`recurrentes/${ym}`,doc);toast(`Asiento N°${a.numero} confirmado y contabilizado`)},
 'rec-confirm-all':async t=>{const ym=t.dataset.ym;const doc=clone((S.recurrentes||{})[ym]||{});const items=doc.items||[];if(!items.length)return;if(bloq(ym)){toast('El período está cerrado.','err');return}
  let n=0;for(const it of items.slice()){if(bloq(String(it.fecha).slice(0,7)))continue;if(it.tipo==='cierre'&&asientoOrigen('cierre',+String(ym).slice(0,4)))continue;const a={id:uid(),numero:nextNum(String(it.fecha).slice(0,4)),fecha:it.fecha,tipo:it.tipoAsiento||'Traspaso',glosa:it.glosa||it.nombre||'Asiento recurrente',lineas:it.lineas,origen:it.tipo==='dep'?{kind:'dep',ym}:it.tipo==='cierre'?{kind:'cierre',anio:+String(ym).slice(0,4)}:{kind:'recurrente',plantillaId:it.plantillaId,ym}};await guardarAsiento(a,null);n++}
  doc.items=[];await putE(`recurrentes/${ym}`,doc);toast(n?`${n} asiento(s) confirmados y contabilizados`:'Sin asientos para confirmar')},
 'rec-discard':async t=>{const ym=t.dataset.ym;const doc=clone((S.recurrentes||{})[ym]||{});doc.items=(doc.items||[]).filter(x=>x.id!==t.dataset.id);await putE(`recurrentes/${ym}`,doc);toast('Propuesta descartada')},
 'pl-usar':()=>{const id=(S.f.pl||{}).id;const p=((emp()||{}).plantillas||[]).find(x=>x.id===id);if(!p){toast('Elige una plantilla.','err');return}
  S.ed.tipo=p.tipo;S.ed.glosa=p.glosa;S.ed.lineas=p.lineas.map(l=>({cuenta:l.cuenta,debe:l.debe?String(l.debe):'',haber:l.haber?String(l.haber):'',glosa:l.glosa||'',rut:l.rut||'',ref:''}))},
 'pl-guardar':async()=>{const ed=S.ed;const L=ed.lineas.filter(l=>l.cuenta).map(l=>({cuenta:l.cuenta,debe:Math.round(pn(l.debe)),haber:Math.round(pn(l.haber)),...(l.glosa?{glosa:l.glosa}:{}),...(l.rut?{rut:rutClean(l.rut)}:{})}));
  if(!ed.glosa.trim()||L.length<2){toast('Escribe una glosa y al menos dos cuentas para guardar la plantilla.','err');return}
  const pl=clone((emp()||{}).plantillas||[]);pl.push({id:uid(),nombre:ed.glosa.trim(),tipo:ed.tipo,glosa:ed.glosa.trim(),lineas:L});await saveEmp({plantillas:pl});toast('Plantilla guardada')},
 'salir':()=>salir(),
 'inv-add':async()=>{const f=S.f.inv||{};if(!/^\S+@\S+\.\S+$/.test(f.email||'')){toast('Escribe un correo válido.','err');return}
   const rol=RANGO_ROL[f.rol]&&RANGO_ROL[f.rol]<=(RANGO_ROL[S.rol]||1)?f.rol:'lector';
   await invitarMiembro(S.empId,f.email.trim(),rol);S.f.inv={email:'',rol:rol}},
 'csv':t=>exportar(t.dataset.what),'xlsx':t=>exportar(t.dataset.what,'xlsx'),
 'pdf':t=>exportPDF(t.dataset.what,t.dataset.id)
};
const CONFIRM={
 envTodos:async()=>{const ym=ymSel();const liqs=(S.remu[ym]||{}).liqs||[];
  const trab=Object.fromEntries(trabajadores().map(t=>[t.id,t]));
  const con=liqs.filter(l=>emailOk((trab[l.tid]||{}).email));
  if(!con.length){toast('Ningún trabajador del mes tiene correo guardado.','err');return}
  S.busy=true;try{const r=await enviarLote(ym,con,l=>String((trab[l.tid]||{}).email||''));
   if(r.fallos.length)toast(`${r.ok} enviada(s) y ${r.fallos.length} con problemas. ${r.fallos[0]}`,'err');
   else toast(`${r.ok} liquidación(es) enviadas`)}finally{S.busy=false}},
 delEmp:async id=>{if(!soloDueno())return;const was=S.empId===id;if(S.local){const st=lsLoad();Object.keys(st).filter(p=>p.startsWith(`empresas/${id}/`)).forEach(p=>delete st[p]);lsPut('_',null)}if(S.db){for(const k of ['diario','rcv','banco']){try{const s=await S.db.collection(`empresas/${id}/${k}`).get();for(const d of s.docs)await enqueue(`empresas/${id}/${k}/${d.id}`,()=>S.db.doc(`empresas/${id}/${k}/${d.id}`).delete())}catch(e){toast(errMsg(e),'err');return}}}
  await del(`empresas/${id}`);if(was)selectEmp(null);toast('Empresa eliminada')},
 delAs:async id=>{await borrarAsiento(id);toast('Comprobante eliminado')},
 delDoc:async x=>{const [k,id]=x.split(':');await borrarDoc(k,id);toast('Documento y su asiento eliminados')},
 delCta:async cod=>{await saveEmp({plan:clone(plan()).filter(c=>c.codigo!==cod)});toast('Cuenta eliminada')},
 delCen:async cod=>{await saveEmp({centros:clone(centrosDe()).filter(c=>String(c.codigo)!==String(cod))});toast('Centro de costo eliminado')},
 delAj:async id=>{const y=String(S.anio);const o=clone(S.renta[y]||{});o.ajustes=(o.ajustes||[]).filter(a=>a.id!==id);await putE(`renta/${y}`,o)},
 delPl:async id=>{S.f.pl=null;await saveEmp({plantillas:clone((emp()||{}).plantillas||[]).filter(p=>p.id!==id)});toast('Plantilla eliminada')},
 delHon:async id=>{await borrarHon(id);toast('Boleta y su asiento eliminados')},
 delTer:async id=>{await del(ep(`terceros/${id}`));toast('Ficha eliminada')},
 delAf:async id=>{await guardarBienes(clone(bienes()).filter(b=>b.id!==id));toast('Bien eliminado')},
 delTrab:async id=>{await guardarTrab(clone(trabajadores()).filter(t=>t.id!==id));toast('Ficha eliminada; sus liquidaciones anteriores se mantienen')},
 delVac:async id=>{const o=clone(S.renta.vacaciones||{});o.registros=(o.registros||[]).filter(r=>r.id!==id);await putE('renta/vacaciones',o);toast('Feriado eliminado')},
 delFin:async id=>{const o=clone(S.renta.finiquitos||{});const f=(o.lista||[]).find(x=>x.id===id);o.lista=(o.lista||[]).filter(x=>x.id!==id);await putE('renta/finiquitos',o);await audit('eliminar','Finiquito',f?`${f.nombre} · ${f.causalTxt}`:'Finiquito',f?`Total ${fmt(f.total)}`:null,null);toast('Finiquito eliminado; el asiento de la indemnización se mantiene y la ficha conserva su fecha de término')},
 delLic:async id=>{const o=clone(S.renta.licencias||{});const r=(o.registros||[]).find(x=>x.id===id);o.registros=(o.registros||[]).filter(x=>x.id!==id);await putE('renta/licencias',o);await audit('eliminar','Licencia',r?`${fd(r.desde)} al ${fd(r.hasta)}`:'Registro',r?`${r.dias} día(s)`:'',null);toast('Registro eliminado; recalcula las liquidaciones del mes si corresponde')},
 delLiq:async tid=>{const ym=ymSel();chkBloq(ym);const doc=clone(S.remu[ym]||{});const ol=(doc.liqs||[]).find(l=>l.tid===tid);if(ol)await audit('eliminar','Liquidación',`${ol.nombre} · ${perTxt()}`,`líquido ${fmt(ol.c.liq)}`,null);doc.liqs=(doc.liqs||[]).filter(l=>l.tid!==tid);await putE(`remu/${ym}`,doc)},
 delRegla:async x=>{const [k,rut]=x.split(':');await guardarRegla(k,rut,null);toast('Regla quitada')},
 delBregla:async k=>{await guardarReglaBanco(decodeURIComponent(k),null);toast('Regla quitada')},
 rcfgQuitar:async()=>{const cfg={...(S.resumenCfg||{}),activo:false};await put('config/resumen-cartera',cfg);S.resumenCfg=cfg;toast('Resumen diario desactivado')},
 remuEnvioQuitar:async()=>{const e=emp();if(!e)return;await saveEmp({remuEnvio:{...(e.remuEnvio||{}),activo:false}});toast('Envío de liquidaciones desactivado')},
 delMiembro:async uid=>{await quitarMiembro(S.empId,uid)},
 invDel:async email=>{await cancelarInvitacion(S.empId,email)},
 semDel:async fecha=>{await del(ep('semanal/'+fecha));toast('Corte eliminado')},
 siiDel:async()=>{const f=S.f.emp;const id=(f&&f.id)||S.empId;if(!id)return;
  let r=null;try{r=await siiLlamar({accion:'borrar',empresaId:id})}catch(err){r={ok:false,mensaje:err&&err.message?err.message:''}}
  if(!r||!r.ok){toast((r&&r.mensaje)||'No se pudieron borrar las credenciales.','err');return}
  const prev=(f&&f.sii)||{};const sii={...prev,guardado:false,usuario:''};await guardarSiiEmp(id,sii);
  if(f&&f.id===id){f.sii=sii;f.siiClave='';f._siiMsg='Credenciales SII borradas'}
  toast('Credenciales SII borradas')},
 siiPdfDel:async()=>{const f=S.f.emp;const id=(f&&f.id)||S.empId;if(!id)return;
  let r=null;try{r=await siiLlamar({accion:'borrar-pdf',empresaId:id})}catch(err){r={ok:false,mensaje:err&&err.message?err.message:''}}
  if(!r||!r.ok){toast((r&&r.mensaje)||'No se pudieron borrar las credenciales PDF.','err');return}
  const prev=(f&&f.sii)||{};const sii={...prev,pdfGuardado:false,pdfUsuario:''};await guardarSiiEmp(id,sii);
  if(f&&f.id===id){f.sii=sii;f.siiPdfClave='';f._siiPdfMsg='Credenciales PDF borradas'}
  toast('Credenciales PDF borradas')},
 infEnvioQuitar:async()=>{const e=emp();if(!e)return;if(S.ro){toast('Tu rol es Lector: no puedes cambiar la programación.','err');return}
  const prev=((e.informeIva||{}).envio)||{};
  await saveEmp({informeIva:{...((e.informeIva||{})),envio:{...prev,activo:false,actualizado:new Date().toISOString()}}});
  if(S.f.sem)S.f.sem.envOpen=false;
  toast('Programación de envío quitada')},
 'inv-mail':async t=>{const r=await enviarInvitacion(S.empId,t.dataset.email);toast(r.ok?'Correo enviado a '+t.dataset.email:'No se pudo enviar: '+r.mensaje,r.ok?'':'err')},
 delMov:async id=>{const m=movsTodos().find(x=>x.id===id);if(!m)return;if(S.sel.mov===id)S.sel.mov=null;if(Array.isArray(S.sel.movs))S.sel.movs=S.sel.movs.filter(x=>x!==id);S.sel.docs=[];await putMovs(m._ym,o=>{o.movs=o.movs.filter(y=>y.id!==id)})}
};

