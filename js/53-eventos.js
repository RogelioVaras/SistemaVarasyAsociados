/* Partida Doble · Eventos de la página: clics, escritura, cambios y navegación. */
document.addEventListener('click',async e=>{const c=e.target.closest('[data-confirm]');
 if(c){e.stopPropagation();const key=c.dataset.confirm;if(S.confirm!==key){S.confirm=key;render();return}S.confirm=null;try{await ejecutarConfirm(key)}catch(err){}render();return}
 const t=e.target.closest('[data-act]');if(!t){if(S.confirm){S.confirm=null;render()}return}
 if(t.disabled)return;S.confirm=null;const fn=A[t.dataset.act];if(!fn)return;
 // El menú lateral se redibuja solo; no hace falta volver a pintar la vista.
 if(t.dataset.act==='nav'){try{fn(t,e)}catch(err){}return}
 try{const p=fn(t,e);render();if(p&&p.then){await p;render()}}catch(err){render()}});
document.addEventListener('input',e=>{const t=e.target;
 if(t.dataset.f){const parts=String(t.dataset.f).split('.');const f=parts[0],k=parts[1];S.f[f]=S.f[f]||{};
  if(parts.length>2){S.f[f][k]=S.f[f][k]&&typeof S.f[f][k]==='object'?S.f[f][k]:{};S.f[f][k][parts[2]]=t.value}
  else S.f[f][k]=t.value;
  if(f==='fin')finPintar();
  if((f==='compras'||f==='ventas')&&k==='rut'){const rg=reglaDe(f,t.value);if(rg&&S.f[f].cuenta!==rg){S.f[f].cuenta=rg;const sl=$('#df-cta');if(sl){sl.value=rg;ctaComboSync(sl)}}}if(f==='hon'&&k==='rut'){const rg=reglaDe('honorarios',t.value);if(rg&&S.f.hon.cuenta!==rg){S.f.hon.cuenta=rg;const sl=$('#hf-cta');if(sl){sl.value=rg;ctaComboSync(sl)}}}if(f==='compras'||f==='ventas')calcDoc(f,k);if(f==='hon')updHon();if(k==='rut')f==='emp'?autoRutEmp(t):autoRutDoc(f,t);return}
 if(t.dataset.ed){S.ed[t.dataset.ed]=t.value;return}
 if(t.dataset.el){const [i,k]=t.dataset.el.split('.');const l=S.ed.lineas[+i];if(k==='cuenta'){l._txt=t.value;l.cuenta=parseCta(t.value)}else{l[k]=t.value;if(k==='debe'&&t.value)l.haber='';if(k==='haber'&&t.value)l.debe='';const other=document.getElementById(`el-${i}-${k==='debe'?'h':'d'}`);if(other&&t.value)other.value=''}updEdTot();return}
 if(t.dataset.imp){S.imp[t.dataset.imp]=t.value;if(t.dataset.imp==='diario')masPintar();return}
 /* Los filtros actualizan solo el resultado: nunca se reemplazan los campos,
   así la fecha se puede escribir de corrido (dd, mm, aaaa). */
 if(t.dataset.fx){const k=t.dataset.fk;fxDe(k)[t.dataset.fx]=t.value;fxPintar(k);return}
 if(t.dataset.q){S.q=t.value;render();return}
 if(t.dataset.qh){S.qh=t.value;render()}});
/* Los filtros de fecha y número no se redibujan nunca: solo se repinta el resultado.
   Si el navegador avisa el cambio recién al salir del campo, también se repinta ahí. */
const esFiltroFx=t=>!!(t&&t.dataset&&t.dataset.fx);
document.addEventListener('focusout',e=>{if(esFiltroFx(e.target))fxPintar(e.target.dataset.fk)},true);
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&esFiltroFx(e.target)){e.preventDefault();fxPintar(e.target.dataset.fk)}},true);
document.addEventListener('change',async e=>{const t=e.target;
 // Casillas del registro en lote del SII: marcar/desmarcar todas y actualizar el contador.
 if(t.dataset&&t.dataset.siiChkAll!==undefined){const tipo=t.dataset.siiChkAll;for(const c of document.querySelectorAll(`input[data-sii-chk="${tipo}"]`))c.checked=!!t.checked;siiLoteContar(tipo);return}
 if(t.dataset&&t.dataset.siiChk!==undefined){siiLoteContar(t.dataset.siiChk);return}
 // Cartola bancaria: archivo elegido y casillas de la vista previa.
 if(t.id==='imp-file-cartola'){const file=t.files&&t.files[0];if(!file)return;t.value='';cartolaLeerArchivo(file);return}
 if(t.id==='imp-file-trab-libro'){const file=t.files&&t.files[0];if(!file)return;t.value='';trabLibroLeerArchivo(file);return}
 if(t.id==='tf-jub'){if(S.f.trab)S.f.trab.jubilado=!!t.checked;render();return}
 if(t.dataset&&t.dataset.f&&/^fin\.(tid|causal|aviso|fechaTermino)$/.test(t.dataset.f)){if(!S.f.fin)S.f.fin={};S.f.fin[t.dataset.f.split('.')[1]]=t.value;render();return}
 if(t.dataset&&t.dataset.cartolaChkAll!==undefined){for(const c of document.querySelectorAll('input[data-cartola-chk]'))c.checked=!!t.checked;cartolaContarSel();return}
 if(t.dataset&&t.dataset.cartolaChk!==undefined){cartolaContarSel();return}
 // Todo campo de RUT (ficha, terceros, honorarios, reglas, empresa, líneas del comprobante) queda con puntos y guion al salir del campo.
 const esCampoRut=t.dataset&&((t.dataset.f&&/\.rut$/i.test(t.dataset.f))||(t.dataset.el&&/\.rut$/i.test(t.dataset.el))||/rut$/i.test(t.id||''));
 if(esCampoRut&&typeof t.value==='string'){const v=rutFmt(t.value);if(v!==t.value)t.value=v;
  if(t.dataset.f){const parts=String(t.dataset.f).split('.');S.f[parts[0]]=S.f[parts[0]]||{};S.f[parts[0]][parts[1]]=v}
  else if(t.dataset.el){const [i,k2]=String(t.dataset.el).split('.');const l=S.ed&&S.ed.lineas&&S.ed.lineas[+i];if(l&&k2==='rut')l.rut=v}
  if(!['emp-rut','df-rut','emp-reprut'].includes(t.id))return}
 // Al salir del campo, el RUT de empresa y documento tiene pasos propios (consulta al SII).
 if(t.id==='emp-rut'){const v=rutFmt(t.value);t.value=v;if(S.f.emp)S.f.emp.rut=v;autoRutEmp(t);return}
 if(t.id==='df-rut'){const v=rutFmt(t.value);t.value=v;const k=String(t.dataset.f||'').split('.')[0];if(S.f[k])S.f[k].rut=v;return}
 if(t.id==='emp-reprut'){const v=rutFmt(t.value);t.value=v;if(S.f.emp)S.f.emp.repRut=v;return}
 if(t.id==='sem-ym'||t.id==='sem-corte'){if(!S.f.sem)S.f.sem={};if(t.id==='sem-ym'){S.f.sem.ym=t.value;S.f.sem.corte=semCorteDe(t.value,S.f.sem.corte)}else S.f.sem.corte=t.value;render();return}
 if(t.id==='inf-env-per'){if(S.f.sem){S.f.sem.env=S.f.sem.env||{};const v=t.value;S.f.sem.env.periodicidad=v;S.f.sem.env.dia=v==='quincenal'?1:5}render();return}
 if(t.dataset.el&&/\.cc$/.test(t.dataset.el)){const [i]=t.dataset.el.split('.');const l=S.ed&&S.ed.lineas&&S.ed.lineas[+i];if(l){l.cc=t.value;render()}return}
 if(t.dataset.el&&t.dataset.el.endsWith('.cuenta')){const l=S.ed.lineas[+t.dataset.el.split('.')[0]];if(l.cuenta)t.value=ctaTxt(l.cuenta);else if(t.value)toast('No encontré esa cuenta en el plan. Escribe el código o elige de la lista.','err');render();return}
 if(t.dataset.top){const v=t.value;if(t.dataset.top==='comp'){const a=asientos().find(x=>x.id===v);if(a)A['ed-edit']({dataset:{id:a.id}});render();return}if(t.dataset.top==='emp'){selectEmp(v||null);return}if(t.dataset.top==='anio'){if(v==='todos'){S.mayorTodosAnios=true}else{S.anio=+v;lsSet('pd.anio',v);S.mayorTodosAnios=false}}if(t.dataset.top==='mes'){S.mes=+v;lsSet('pd.mes',v);S.mayorTodosAnios=false}if(t.dataset.top==='mayor')S.mayorCta=v;if(t.dataset.top==='mayorcc')S.mayorCc=v;if(t.dataset.top==='eeffcc')S.eeffCc=v;if(t.dataset.top==='diariocc')S.diarioCc=v;if(t.dataset.top==='banco'){S.bancoCta=v;S.sel={mov:null,lin:null}}if(t.dataset.top==='cc'){S.ccCta=v;S.ccRut=null;S.f.pago=null}S.ed=null;render();return}
 if(t.dataset.fx){const k=t.dataset.fk;fxDe(k)[t.dataset.fx]=t.value;fxPintar(k);return}
 if(t.dataset.file==='backup'){const file=t.files&&t.files[0];if(!file)return;const fr=new FileReader();fr.onload=()=>{restaurar(String(fr.result)).catch(()=>{}).then(render)};fr.readAsText(file,'UTF-8');t.value='';return}
 if(t.dataset.file){const k=t.dataset.file;const file=t.files&&t.files[0];if(!file)return;const rd=enc=>new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.onerror=()=>r('');fr.readAsText(file,enc)});let txt=await rd('UTF-8');if(txt.includes('\uFFFD'))txt=await rd('ISO-8859-1');S.imp[k]=txt;render();toast(`Archivo cargado: ${parseCSV(txt).length} filas`);return}
 if(t.dataset&&t.dataset.f==='pl.id'){render();return}
 const s=t.dataset.save;if(!s)return;
 try{
 if(s==='clave'){await saveEmp({claves:{...claves(),[t.dataset.key]:t.value}});toast('Cuenta actualizada')}
 else if(s.startsWith('plan-')){const p=clone(plan());const c=p.find(x=>x.codigo===t.dataset.cod);if(!c)return;if(s==='plan-nom'){if(!t.value.trim())return;c.nombre=t.value.trim()}if(s==='plan-grp')c.grupo=t.value;if(s==='plan-bco')c.banco=t.checked;if(s==='plan-aux')c.aux=t.checked;await saveEmp({plan:p})}
 else if(s.startsWith('cen-')){const cs=clone(centrosDe());const c=cs.find(x=>String(x.codigo)===String(t.dataset.cod));if(!c)return;if(s==='cen-nom'){if(!t.value.trim())return;c.nombre=t.value.trim()}if(s==='cen-act')c.activo=!!t.checked;await saveEmp({centros:cs})}
 else if(s==='exigirCentro'){await saveEmp({exigirCentro:!!t.checked});toast(t.checked?'Se exigirá centro de costo en las cuentas de resultado':'El centro de costo queda opcional')}
 else if(s==='rol'){await invitarMiembro(S.empId,t.dataset.email,t.value);return}
 else if(s==='regla'){await guardarRegla(t.dataset.k,t.dataset.rut,t.value);toast('Regla actualizada')}
 else if(s==='siiAuto'){const eid=t.dataset.id||S.empId;const e2=S.emps.find(x=>x.id===eid)||emp();if(!e2)return;const patch=clone(e2);delete patch.id;patch.siiAuto={...(patch.siiAuto||{}),activo:!!t.checked};await put(`empresas/${eid}`,patch);if(S.f.emp&&S.f.emp.id===eid)S.f.emp.siiAuto=patch.siiAuto;toast(t.checked?'Automatización SII activada':'Automatización SII desactivada')}
 else if(s==='tarea'){const e=S.emps.find(x=>x.id===t.dataset.emp);if(!e)return;const o=clone(e);delete o.id;o.tareas=o.tareas||{};if(t.checked)o.tareas[t.dataset.key]=true;else delete o.tareas[t.dataset.key];await put(`empresas/${e.id}`,o)}
 else if(s==='cerradoHasta'){if(!soloDueno()){render();return}await saveEmp({cerradoHasta:t.value});toast(t.value?`Períodos cerrados hasta ${cerradoTxt()}`:'Se quitó el bloqueo de períodos')}
 else if(s.startsWith('renta-')){const y=String(S.anio);const o=clone(S.renta[y]||{});const key={'renta-tasa':'tasa','renta-perd':'perdidaAnt','renta-ppm':'ppm'}[s];const v=t.value.trim();if(v==='')delete o[key];else o[key]=key==='tasa'?+v.replace(',','.'):Math.round(pn(v));await putE(`renta/${y}`,o)}
 else if(s==='tasaPPM'){await saveEmp({tasaPPM:String(t.value).replace(',','.')})}
 else if(s==='infPer'){await saveEmp({informeIva:{...((emp()||{}).informeIva||{}),periodicidad:t.value}});toast('Periodicidad del informe: '+(SEM_PER.find(x=>x[0]===t.value)||['',''])[1])}
 else if(s==='infRem'){await saveEmp({informeIva:{...((emp()||{}).informeIva||{}),remInicial:Math.max(0,Math.round(pn(t.value)))}});toast('Remanente inicial actualizado')}
 else if(s==='sii'){const ym=ymSel();const o=clone(S.rcv[ym]||{compras:[],ventas:[]});o.sii=o.sii||{};const v=t.value.trim();if(v==='')delete o.sii[t.dataset.key];else o.sii[t.dataset.key]=Math.round(pn(v));await putE(`rcv/${ym}`,o)}
 else if(s==='uf'||s==='prev'||s==='prevafp'){const o=clone(S.ind||{});const raw=String(t.value).trim();const val=raw===''?null:pdec(raw);
  if(s==='uf'){o.uf=o.uf||{};const antes=o.uf[t.dataset.key];if(val)o.uf[t.dataset.key]=val;else delete o.uf[t.dataset.key];await put('config/indicadores',o);await audit('modificar','Indicador','UF '+mesYmTxt(t.dataset.key),antes==null?'—':String(antes),val==null?'—':String(val))}
  else{o.prev=o.prev||{};const tgt=s==='prev'?o.prev:(o.prev.afp=o.prev.afp||{});const antes=tgt[t.dataset.key];if(val===null)delete tgt[t.dataset.key];else tgt[t.dataset.key]=val;await put('config/indicadores',o);await audit('modificar','Parámetro previsional',prevNom(t.dataset.key,s==='prevafp'),antes==null?'—':String(antes),val==null?'—':String(val))}}
 else if(s==='utm'){const o=clone(S.ind||{});o.utm=o.utm||{};const antes=o.utm[t.dataset.key];const v=Math.round(pn(t.value));if(!v)delete o.utm[t.dataset.key];else o.utm[t.dataset.key]=v;await put('config/indicadores',o);await audit('modificar','Indicador','UTM '+mesYmTxt(t.dataset.key),antes==null?'—':String(antes),v?String(v):'—')}
 else if(s==='remAnt'||s==='retHon'){const ym=ymSel();const o=clone(S.rcv[ym]||{compras:[],ventas:[]});const v=t.value.trim();if(v==='')delete o[s];else o[s]=Math.round(pn(v));await putE(`rcv/${ym}`,o)}
 else if(s==='saldoBanco'){const ym=ymSel();const o=clone(S.banco[ym]||{movs:[]});o.saldos=o.saldos||{};const v=t.value.trim();if(v==='')delete o.saldos[bancoCta()];else o.saldos[bancoCta()]=Math.round(pn(v));await putE(`banco/${ym}`,o)}
 }catch(err){}render()});
function route(){const h0=location.hash.slice(1);const h=h0==='informe-semanal'?'informe-iva':h0;S.view=VIEWS.some(([,it])=>it.some(([k])=>k===h))?h:'resumen';S.confirm=null;
 // Si se llega a una vista de una sección cerrada del menú, se abre esa y se repliegan las demás.
 const g=grupoDe(S.view),st=navEst();if(st[g]===false||VIEWS.some(([x])=>x!==g&&st[x]===true)){VIEWS.forEach(([x])=>{st[x]=(x===g)});lsSet('pd.nav',JSON.stringify(st))}
 render();window.scrollTo(0,0)}
window.addEventListener('hashchange',route);

