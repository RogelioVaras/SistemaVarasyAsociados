/* Partida Doble · Vistas: libro diario, libro mayor y libros de compras y ventas. */
/* Documentos pendientes de cobro (Clientes) o pago (Proveedores) que se muestran bajo una
   línea del comprobante para llenar el RUT auxiliar y el Doc N° con un clic. Al corregir un
   comprobante ya guardado no se cuenta su propio asiento en la aplicación de pagos. */
function edDocsPend(l,i){
 const k=claves();const esCli=l.cuenta===k.clientes;
 const hasta=(S.ed&&S.ed.fecha&&S.ed.fecha>hoy())?S.ed.fecha:hoy();
 const todos=facturasDe(esCli?'ventas':'compras',hasta,{exAsiento:(S.ed&&S.ed.id)||null});
 const rutL=rutClean(l.rut||''),refL=String(l.ref||'').trim();
 const coinc=d=>!!rutL&&!!refL&&rutClean(d.rut)===rutL&&String(d.folio)===refL;
 const lista=todos.filter(d=>d.pend>0||coinc(d));
 const rank=d=>coinc(d)?0:(rutL&&rutClean(d.rut)===rutL?1:2);
 lista.sort((a,b)=>rank(a)-rank(b)||String(b.fecha).localeCompare(String(a.fecha))||String(a.folio).localeCompare(String(b.folio)));
 const sel=lista.filter(coinc);const sumSel=sum(sel,d=>d.pend);
 return `<tr class="ed-docs"><td colspan="7"><div class="note" style="margin:4px 0 8px"><b>Documentos pendientes de ${esCli?'cobro':'pago'}</b> · haz clic en uno para llenar el RUT y el Doc N° de esta línea${rutL?' · primero los de ese RUT':''}${sel.length?` · esta línea aplica ${sel.map(d=>`${CORTO[d.tipo]||d.tipo} N°${esc(d.folio)}`).join(', ')} por ${fmt(sumSel)}`:''}
 <div class="scroll" style="margin-top:6px;max-height:240px"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>N°</th><th>${esCli?'Cliente':'Proveedor'}</th><th class="n">Total</th><th class="n">Pendiente</th><th></th></tr></thead><tbody>
 ${lista.map(d=>`<tr class="click${coinc(d)?' picked':''}" data-act="ed-doc" data-i="${i}" data-id="${esc(d.id)}"><td class="c">${fd(d.fecha)}</td><td class="c">${esc(CORTO[d.tipo]||d.tipo)}</td><td class="c">${esc(d.folio)}</td><td>${esc(d.razon||'')}</td><td class="n">${fmt(d.total)}</td><td class="n">${fmt(d.pend)}</td><td>${coinc(d)?'<span class="pill ok">Aplicado</span>':''}</td></tr>`).join('')||'<tr><td colspan="7" class="muted">No hay documentos pendientes.</td></tr>'}
 </tbody></table></div></div></td></tr>`;
}
function vEditor(){const ed=S.ed;const t=edTotals();
 return `<div class="sheet" id="editor"><div class="sheet-h"><h2>${ed.id?`Corregir comprobante N°${ed.numero}`:'Nuevo comprobante contable'}</h2><span class="sub">Partida doble: el total del debe debe igualar al haber</span></div><div class="sheet-b">
 ${ed.id?autorEditorHTML(ed):''}
 <div class="form"><label>Fecha<input type="date" id="ed-fecha" data-ed="fecha" value="${esc(ed.fecha)}"></label>
 <label>Tipo<select id="ed-tipo" data-ed="tipo">${['Ingreso','Egreso','Traspaso','Apertura','Ajuste','Cierre'].map(x=>`<option ${ed.tipo===x?'selected':''}>${x}</option>`).join('')}</select></label>
 <label class="wide">Glosa<input id="ed-glosa" data-ed="glosa" value="${esc(ed.glosa)}" placeholder="Ej: Pago arriendo oficina octubre"></label></div>
 ${(()=>{const pl=(emp()||{}).plantillas||[];const pid=(S.f.pl||{}).id;const sp=pl.find(x=>x.id===pid)||null;const recDia=+String((S.f.pl||{}).recDia!==undefined?(S.f.pl||{}).recDia:((sp&&sp.rec&&sp.rec.dia)||1));return `<div class="row" style="margin-top:10px"><label class="fl" style="min-width:min(260px,100%)">Plantilla<select id="ed-pl" data-f="pl.id"><option value="">Elegir plantilla…</option>${pl.map(p=>`<option value="${p.id}" ${pid===p.id?'selected':''}>${esc(p.nombre)}${p.rec&&p.rec.activo?` · día ${p.rec.dia}`:''}</option>`).join('')}</select></label><button class="btn sm" data-act="pl-usar" style="align-self:flex-end" ${pl.length?'':'disabled'}>Usar</button>${pid?confirmBtn('delPl:'+pid,'Eliminar plantilla','style="align-self:flex-end"'):''}<button class="btn sm" data-act="pl-guardar" style="align-self:flex-end">Guardar como plantilla</button>${sp?`<label class="fl" style="min-width:90px">Día<select id="pl-rec-dia" data-f="pl.recDia">${Array.from({length:28},(_,i)=>i+1).map(d=>`<option value="${d}" ${recDia===d?'selected':''}>${d}</option>`).join('')}</select></label><button class="btn sm" data-act="pl-rec-save" style="align-self:flex-end">${sp.rec&&sp.rec.activo?'Actualizar día':'Programar cada mes'}</button>${sp.rec&&sp.rec.activo?`<button class="btn sm ghost" data-act="pl-rec-off" style="align-self:flex-end">Quitar programación</button>`:''}<span class="muted">${sp.rec&&sp.rec.activo?`Programada: día ${sp.rec.dia} de cada mes`:'Sin programar'}</span>`:''}</div>`})()}
 <div class="scroll" style="margin-top:12px"><table class="ed-lines"><thead><tr><th>Cuenta</th><th>Centro de costo</th><th class="n">Debe</th><th class="n">Haber</th><th>RUT auxiliar</th><th>Doc N°</th><th>Detalle</th><th></th></tr></thead><tbody>
 ${ed.lineas.map((l,i)=>{const ax=l.cuenta&&esAux(l.cuenta);const res=l.cuenta&&grupoRes(l.cuenta);const fila=`<tr><td><input class="cta" list="dl-cuentas" id="el-${i}-c" data-el="${i}.cuenta" value="${esc(l.cuenta?ctaTxt(l.cuenta):l._txt||'')}" placeholder="Código o nombre"></td><td><select id="el-${i}-cc" data-el="${i}.cc" ${res?'':'disabled title="Solo en cuentas de resultado (ingresos, costos y gastos)"'}>${centroOpciones(res?l.cc||'':'')}</select></td><td><input class="num amt" id="el-${i}-d" data-el="${i}.debe" value="${esc(l.debe)}" inputmode="numeric"></td><td><input class="num amt" id="el-${i}-h" data-el="${i}.haber" value="${esc(l.haber)}" inputmode="numeric"></td><td><input id="el-${i}-r" data-el="${i}.rut" value="${esc(ax?l.rut||'':'')}" ${ax?'':'disabled'} placeholder="${ax?'12.345.678-9':'—'}" style="min-width:120px"></td><td><input id="el-${i}-f" data-el="${i}.ref" value="${esc(ax?l.ref||'':'')}" ${ax?'':'disabled'} placeholder="${ax?'Folio':'—'}" style="min-width:80px"></td><td><input id="el-${i}-g" data-el="${i}.glosa" value="${esc(l.glosa)}"></td><td>${ed.lineas.length>2?`<button class="btn sm ghost" data-act="ed-dell" data-i="${i}" aria-label="Quitar línea">Quitar</button>`:''}</td></tr>`;const k=claves();return fila+((l.cuenta===k.clientes||l.cuenta===k.proveedores)?edDocsPend(l,i):'')}).join('')}
 </tbody></table></div>
 <div class="row" style="margin-top:10px;justify-content:space-between"><button class="btn sm" data-act="ed-addl">Agregar línea</button>
 <div class="cuadre" id="ed-tot"><span>Debe <b>${fmt(t.d)}</b></span><span>Haber <b>${fmt(t.h)}</b></span>${t.ok?'<span class="pill ok">Cuadrado</span>':`<span class="pill bad">Diferencia ${fmt(t.d-t.h)}</span>`}</div></div>
 <div class="row" style="margin-top:14px"><button class="btn pri" data-act="ed-save" id="ed-save" ${t.ok?'':'disabled'}>Guardar comprobante</button><button class="btn ghost" data-act="ed-cancel">Cancelar</button>${ed.id?`<button class="btn" data-act="ed-print">Comprobante en PDF</button>`:''}${ed.id?confirmBtn('delAs:'+ed.id,'Eliminar comprobante'):''}</div>
 </div></div>`}

/* Carga masiva: se pega el listado (o se abre un CSV) y la app muestra la vista previa antes de guardar. */
function vMasivoDiario(){
 const r=parseAsientosMasivos(S.imp.diario||'');
 return `<div class="sheet" id="masivo"><div class="sheet-h"><h2>Registrar asientos en masa</h2><span class="sub">Una fila por cuenta · las filas con la misma fecha y glosa forman un mismo asiento · se revisa antes de guardar</span></div><div class="sheet-b">
 <div class="row" style="margin-bottom:8px;flex-wrap:wrap;gap:8px"><input type="file" accept=".csv,.txt" data-file="diario"><span class="muted">o pega el listado abajo</span><button class="btn sm ghost" data-act="mas-ejemplo">Poner un ejemplo</button><button class="btn sm ghost" data-act="mas-plantilla">Descargar plantilla CSV</button></div>
 <textarea id="mas-txt" data-imp="diario" style="min-height:200px" spellcheck="false" placeholder="Fecha;Glosa;Cuenta;Debe;Haber&#10;05-10-2026;Pago arriendo oficina;5201004 Arriendos;350000;&#10;05-10-2026;Pago arriendo oficina;1101002 Banco cuenta corriente;;350000">${esc(S.imp.diario||'')}</textarea>
 <p class="muted" style="margin:8px 0 0;font-size:12.5px">${MAS_AYUDA}</p>
 <div id="mas-prev" style="margin-top:10px">${masPreviewHTML()}</div>
 <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn pri" id="mas-btn" data-act="mas-run" ${r.errores.length||!r.asientos.length?'disabled':''}>${r.asientos.length?`Importar ${r.asientos.length} asiento(s)`:'Importar asientos'}</button><button class="btn ghost" data-act="mas-cerrar">Cerrar</button><span class="muted">${S.ro?'Tu rol es de solo lectura: no se puede guardar.':''}</span></div>
 </div></div>`}
/* Registrar comprobante contable: pantalla de emisión. Aquí se crea, se corrige o se
   carga en masa un comprobante. Los libros diario y mayor son reportes (menú Libros contables). */
function vRecPend(){const e=emp();if(!e)return'';const yms=Object.keys(S.recurrentes||{}).filter(ym=>(S.recurrentes[ym]&&(S.recurrentes[ym].items||[]).length));if(!yms.length)return'';yms.sort();
 return yms.map(ym=>{const items=S.recurrentes[ym].items.slice().sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha)));
  return `<div class="sheet"><div class="sheet-h"><div><h2>Asientos por confirmar · ${MESES[+ym.slice(5,7)-1]} ${ym.slice(0,4)}</h2><span class="sub">${items.length} propuesta(s) de plantillas programadas o depreciación. Revísalas y confírmalas para contabilizarlas; todavía no están en los libros.</span></div><button class="btn pri" data-act="rec-confirm-all" data-ym="${ym}">Confirmar todos (${items.length})</button></div><div class="scroll"><table><thead><tr><th>Fecha</th><th>Propuesta</th><th>Detalle</th><th class="n">Monto</th><th></th></tr></thead><tbody>
  ${items.map(it=>`<tr><td class="c">${fd(it.fecha)}</td><td><b>${esc(it.nombre||'')}</b><br><span class="pill${it.tipo==='dep'?' acc':''}">${it.tipo==='dep'?'Depreciación':'Recurrente'}</span></td><td>${esc(it.glosa||'')}<br><span class="muted" style="font-size:11.5px">${(it.lineas||[]).map(l=>`${l.cuenta} ${+l.debe?'D':'H'} ${fmt(l.debe||l.haber)}`).join(' · ')}</span></td><td class="n">${fmt(sum(it.lineas||[],l=>+l.debe||0))}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm pri" data-act="rec-confirm" data-ym="${ym}" data-id="${it.id}">Confirmar</button><button class="btn sm ghost" data-act="rec-discard" data-ym="${ym}" data-id="${it.id}">Descartar</button></div></td></tr>`).join('')}
  </tbody></table></div></div>`}).join('')}
function vComprobante(){const e=emp();if(!e)return head('Registrar comprobante contable','')+noEmp();if(!ready())return loading();
 if(!S.ed)S.ed=blankEd();
 const R=rango();const lista=asientos().filter(a=>enRango(a.fecha,R)).slice().reverse();
 const opciones=lista.slice(0,60).map(a=>`<option value="${a.id}">N°${a.numero} · ${fd(a.fecha)} · ${esc(String(a.glosa||'').slice(0,44))}</option>`).join('');
 return head('Registrar comprobante contable',`${esc(perTxt())} · ${lista.length} comprobante(s) en el período`,
   `<select id="comp-sel" data-top="comp" style="min-width:min(300px,100%)"><option value="">Corregir uno existente…</option>${opciones}</select>`+
   `<button class="btn" data-act="mas-toggle">${S.showImp.diario?'Cerrar carga en masa':'Registrar en masa'}</button>`+
   `<button class="btn pri" data-act="ed-new">Nuevo comprobante</button>`)+
  vRecPend()+vEditor()+(S.showImp.diario?vMasivoDiario():'');
}

function vDiario(){const e=emp();if(!e)return head('Libro diario','')+noEmp();if(!ready())return loading();
 const R=rango();const q=norm(S.q);const qn=rutClean(S.q);const qm=Math.round(pn(S.q));
 const hit=a=>!q||norm(a.glosa).includes(q)||(a.lineas||[]).some(l=>(qn.length>=3&&rutClean(l.rut).includes(qn))||String(l.ref||'')===S.q.trim()||(qm&&(Math.round(l.debe)===qm||Math.round(l.haber)===qm))||norm(ctaNom(l.cuenta)).includes(q)||l.cuenta===S.q.trim());
 const cc=centroFiltroVal(S.diarioCc);const pasaCC=a=>cc===undefined||(a.lineas||[]).some(l=>(l.cc||'')===cc);
 const lista=asientos().filter(a=>enRango(a.fecha,R)&&hit(a)&&pasaCC(a));const D=sum(lista,a=>sum(a.lineas,l=>l.debe)),H=sum(lista,a=>sum(a.lineas,l=>l.haber));
 return head('Libro diario',`${esc(perTxt())} · ${lista.length} asientos${cc!==undefined?` · Centro: ${esc(centroFiltroTxt(S.diarioCc))}`:''}${cerrado()?` · cerrado hasta ${cerradoTxt()}`:''}`,`<input id="diario-q" data-q="1" value="${esc(S.q)}" placeholder="Buscar glosa, cuenta, RUT o monto" style="min-width:min(260px,100%)">${centrosDe().length?`<label class="fl" style="min-width:min(200px,100%)">Centro de costo<select id="diario-cc" data-top="diariocc">${centroFiltroOpts(S.diarioCc)}</select></label>`:''}${csvBtn('diario')}`)+
 `<div class="sheet">${lista.length?`<div class="scroll"><table><thead><tr><th>N° / Cuenta</th><th>Fecha / Detalle</th><th class="n">Debe</th><th class="n">Haber</th><th></th></tr></thead><tbody>
 ${lista.map(a=>{const kind=a.origen&&a.origen.kind;const lock=bloq(a.fecha);const canEdit=!lock&&(!kind||['banco','pago','saldos'].includes(kind));const canDel=!lock&&!['compras','ventas'].includes(kind);
 const au=autorTxt(a);return `<tr class="ah"><td>${a.numero}</td><td><b>${esc(a.glosa)}</b> <span class="muted">· ${fd(a.fecha)} · ${esc(a.tipo||'')}</span> ${kind?`<span class="pill acc">${ORIGEN_TXT[kind]||kind}</span>`:''} ${cuadra(a)?'':'<span class="pill bad">Descuadrado</span>'}${au?`<br><span class="autor">${au}</span>`:''}</td><td></td><td></td><td><div class="row" style="justify-content:flex-end">${lock?'<span class="pill">Período cerrado</span>':''}<button class="btn sm ghost" data-act="ed-pdf" data-id="${a.id}" title="Descargar el comprobante en PDF">PDF</button></div></td></tr>
 ${(a.lineas||[]).map(l=>`<tr class="indent"><td class="c">${esc(l.cuenta)}</td><td>${esc(ctaNom(l.cuenta))}${l.rut?` <span class="muted mono">· ${rutFmt(l.rut)}${l.ref?' doc '+esc(l.ref):''}</span>`:''}${l.cc?` <span class="muted">· CC ${esc(centroTxt(l.cc))}</span>`:''}${l.glosa?` <span class="muted">· ${esc(l.glosa)}</span>`:''}</td><td class="n">${fz(l.debe)}</td><td class="n">${fz(l.haber)}</td><td></td></tr>`).join('')}`}).join('')}",
 <tr class="tot"><td></td><td>Totales del período</td><td class="n">${fmt(D)}</td><td class="n">${fmt(H)}</td><td>${Math.round(D)===Math.round(H)?'<span class="pill ok">Cuadra</span>':'<span class="pill bad">No cuadra</span>'}</td></tr>
 </tbody></table></div>`:`<div class="empty"><h3>${S.q?'Ningún asiento coincide con la búsqueda':`Sin asientos en ${esc(perTxt())}`}</h3><p>${S.q?'Prueba con otra palabra, un RUT o un monto exacto.':'Crea comprobantes en “Registrar comprobante contable” o registra facturas en “Registrar factura de compra” y “Registrar factura de venta”.'}</p></div>`}</div>`}

function mayorTabla(cta,todosAnios){const {si,movs}=mayorData(cta,todosAnios);let s=si;const td=sum(movs,m=>+m.l.debe||0),th=sum(movs,m=>+m.l.haber||0);
 return `<div class="scroll"><table><thead><tr><th>Fecha</th><th>N°</th><th>Glosa</th><th class="n">Debe</th><th class="n">Haber</th><th class="n">Saldo</th></tr></thead><tbody>
 <tr class="sub"><td></td><td></td><td>Saldo inicial</td><td></td><td></td><td class="n">${fmt(si)}</td></tr>
 ${movs.map(({a,l})=>{s+=(+l.debe||0)-(+l.haber||0);return `<tr><td class="c">${fd(a.fecha)}</td><td class="c">${a.numero}</td><td>${esc(a.glosa)}${l.glosa?` <span class="muted">· ${esc(l.glosa)}</span>`:''}</td><td class="n">${fz(l.debe)}</td><td class="n">${fz(l.haber)}</td><td class="n">${fmt(s)}</td></tr>`}).join('')}
 ${movs.length?'':`<tr><td colspan="6" class="muted">Sin movimientos${todosAnios?'':' en el período'}.</td></tr>`}
 <tr class="tot"><td></td><td></td><td>Totales y saldo final</td><td class="n">${fmt(td)}</td><td class="n">${fmt(th)}</td><td class="n">${fmt(s)}</td></tr>
 </tbody></table></div>`}
function vMayor(){const e=emp();if(!e)return head('Libro mayor','')+noEmp();if(!ready())return loading();
 const todosAnios=!!S.mayorTodosAnios;const per=mayorPerTxt();const usadas=mayorCuentas(todosAnios);
 if(S.mayorCta!==MAYOR_TODAS&&(!S.mayorCta||!cm()[S.mayorCta]))S.mayorCta=usadas[0]||plan()[0].codigo;
 const cta=S.mayorCta;
 const selCC=centrosDe().length?`<label class="fl" style="min-width:min(240px,100%)">Centro de costo<select id="mayor-cc" data-top="mayorcc">${centroFiltroOpts(S.mayorCc)}</select></label>`:'';
 const sel=`<label class="fl" style="min-width:min(380px,100%)">Cuenta<select id="mayor-cta" class="cta-busca" data-top="mayor"><option value="${MAYOR_TODAS}"${cta===MAYOR_TODAS?' selected':''}>Todas las cuentas</option>${plan().map(c=>`<option value="${c.codigo}"${c.codigo===cta?' selected':''}>${c.codigo} ${esc(c.nombre)}${usadas.includes(c.codigo)?'':' (sin movimientos)'}</option>`).join('')}</select></label>`;
 if(cta===MAYOR_TODAS){
  return head('Libro mayor',`${esc(per)} · saldo positivo = deudor, entre paréntesis = acreedor · ${usadas.length} cuenta(s) con movimientos`,csvBtn('mayor'))+
  `<div class="sheet"><div class="sheet-h">${sel}${selCC}<span class="sub">Las cuentas del plan sin movimientos no se listan.</span></div></div>`+
  (usadas.length?usadas.map(k=>`<div class="sheet"><div class="sheet-h"><h2>${k} · ${esc(ctaNom(k))}</h2><span class="pill">${GRUPOS[(cm()[k]||{}).grupo]||''}</span></div>${mayorTabla(k,todosAnios)}</div>`).join(''):
   `<div class="sheet"><div class="empty"><h3>Sin movimientos en ${esc(per)}</h3><p>Todavía no hay cuentas con movimientos.</p></div></div>`)}
 return head('Libro mayor',`${esc(per)} · saldo positivo = deudor, entre paréntesis = acreedor`,csvBtn('mayor'))+
 `<div class="sheet"><div class="sheet-h">${sel}${selCC}<span class="pill">${GRUPOS[(cm()[cta]||{}).grupo]||''}</span></div>${mayorTabla(cta,todosAnios)}</div>`}


/* ---- Buzón de facturas de compra recibidas por correo ---- */
function parseBuzonFactura(txt){const t=String(txt||'').replace(/\s+/g,' ').trim();const num=v=>Math.round(+String(v||'').replace(/[^\d-]/g,''))||0;
 const r={
  tipo:/nota de cr[eé]dito/i.test(t)?61:/nota de d[eé]bito/i.test(t)?56:/factura de compra/i.test(t)?46:/factura[^.]{0,20}exenta/i.test(t)?34:/boleta[^.]{0,20}exenta/i.test(t)?41:/boleta/i.test(t)?39:33,
  folio:'',fecha:hoy(),rut:'',exento:0,neto:0,iva:0,total:0};
 let m=/(?:FOLIO|N\s*[°º]\.?|NRO\.?)\s*(?:N\s*[°º]\.?)?\s*[:#]?\s*(\d{1,8})/i.exec(t);if(m)r.folio=m[1];
 m=/R\.?\s?U\.?\s?T\.?\s*[:.]?\s*(\d{1,2}\.?\d{3}\.?\d{3}\s*-\s*[\dkK])/i.exec(t);
 if(!m){const all=t.match(/\d{1,2}\.?\d{3}\.?\d{3}\s*-\s*[\dkK]/g)||[];for(const x of all){if(rutOk(x)){r.rut=rutClean(x);break}}}else r.rut=rutClean(m[1]);
 if(r.rut&&!rutOk(r.rut))r.rut='';
 m=/FECHA[^\d]{0,20}(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/i.exec(t);if(!m)m=/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/.exec(t);
 if(m){const y=m[3].length===2?'20'+m[3]:m[3];r.fecha=`${y}-${pad(m[2])}-${pad(m[1])}`}
 m=/EXENTO[^\d]{0,15}\$?\s*([\d.]+)/i.exec(t);if(m)r.exento=num(m[1]);
 m=/MONTO\s*NETO[^\d]{0,15}\$?\s*([\d.]+)/i.exec(t)||/\bNETO\b[^\d]{0,15}\$?\s*([\d.]+)/i.exec(t);if(m)r.neto=num(m[1]);
 m=/\bIVA\b(?:\s*\(?\s*19\s*%\)?)?[^\d]{0,15}\$?\s*([\d.]+)/i.exec(t);if(m)r.iva=num(m[1]);
 const tots=[...t.matchAll(/(?:MONTO\s*)?TOTAL[^\d]{0,18}\$?\s*([\d.]+)/gi)].map(x=>num(x[1])).filter(v=>v>0);if(tots.length)r.total=tots[tots.length-1];
 if(r.total&&!r.neto&&!r.iva){if(r.exento===r.total)r.neto=0;else{r.neto=Math.round(r.total/1.19);r.iva=r.total-r.neto}}
 if(r.neto&&!r.iva&&![34,41].includes(r.tipo))r.iva=Math.round(r.neto*0.19);
 if(!r.total)r.total=r.neto+r.iva+r.exento;
 return r}
function vBuzon(){const e=emp();const list=(S.buzon||[]).slice().sort((a,b)=>String(b.creado||'').localeCompare(String(a.creado||'')));
 return head('Buzón de facturas','Facturas en PDF recibidas en Notificaciones@vyasociados.cl · '+list.length+' pendiente(s) · la app extrae RUT, folio, fecha y montos al cargarlas (los PDF escaneados se leen con OCR)',
   canDl()?'':'')+
 (list.length?`<div class="sheet"><div class="scroll"><table><thead><tr><th>Recibido</th><th>Remitente</th><th>Asunto</th><th>Archivo</th><th></th></tr></thead><tbody>
 ${list.map(x=>`<tr><td class="c">${esc(String(x.creado||'').slice(0,10))}</td><td>${esc(x.de||'')}</td><td>${esc(x.asunto||'')}</td><td>${esc(x.nombre||'')}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm pri" data-act="buzon-cargar" data-id="${esc(x.id||'')}">Leer y cargar</button><button class="btn sm ghost" data-act="buzon-borrar" data-id="${esc(x.id||'')}">Descartar</button></div></td></tr>`).join('')}
 </tbody></table></div></div>`:`<div class="sheet"><div class="empty"><h3>Sin facturas pendientes</h3><p>Reenvía las facturas de compra en PDF a Notificaciones@vyasociados.cl. Cada 5 minutos se recogen y aparecen aquí listas para cargarlas al formulario de compra con los datos ya leídos.</p></div></div>`)+
 `<p class="muted" style="font-size:12.5px;padding:0 4px">Al presionar “Leer y cargar” se abre Registrar factura de compra con el formulario lleno: revisa siempre los datos antes de guardar. La factura queda fuera del buzón al cargarla.</p>`}
function docFormBlank(kind){const [d,h]=rango();const f=hoy();return{id:null,tipo:'33',folio:'',fecha:enRango(f,[d,h])?f:d,rut:'',razon:'',exento:'',neto:'',iva:'',ivaNoRec:'',total:'',cuenta:kind==='compras'?claves().compras:claves().ventas,cc:''}}
/* Registro en lote desde los listados del SII: casillas por fila, cuenta común y botón. */
function siiLoteCtaOpciones(tipo,sel){
 const p=plan();const list=tipo==='compra'?p.filter(c=>!['ING','PAT'].includes(c.grupo)):tipo==='venta'?p.filter(c=>c.grupo==='ING'):p.filter(c=>['GAS','COS','ANC'].includes(c.grupo));
 const def=tipo==='hon'?'La cuenta por defecto':'La cuenta de cada RUT (regla o por defecto)';
 return `<option value=""${!sel?' selected':''}>${def}</option>`+list.map(c=>`<option value="${c.codigo}"${sel===c.codigo?' selected':''}>${c.codigo} ${esc(c.nombre)}</option>`).join('');
}
function siiLoteBarra(tipo,sel){
 const lbl=tipo==='compra'?'Cuenta contable para las seleccionadas':tipo==='venta'?'Cuenta de ingreso para las seleccionadas':'Cuenta de gasto para las seleccionadas';
 const clave=tipo==='compra'?'compSii':tipo==='venta'?'venSii':'honSii';
 return `<div class="row" style="margin:10px 0 0;gap:8px;flex-wrap:wrap;align-items:center"><label class="fl" style="min-width:min(360px,100%)">${lbl}<select id="sii-lote-cta-${tipo}" class="cta-busca" data-f="${clave}.cta"${S.ro?' disabled':''}>${siiLoteCtaOpciones(tipo,sel)}</select></label><button class="btn pri" data-act="sii-lote-${tipo}"${S.ro?' disabled':''}>Registrar seleccionadas</button><span class="muted" id="sii-lote-n-${tipo}">0 seleccionadas</span></div>`;
}
const siiChk=(tipo,key)=>S.ro?'':`<input type="checkbox" data-sii-chk="${tipo}" value="${esc(key)}" title="Marcar para registrar en lote">`;
const siiChkAll=tipo=>`<input type="checkbox" data-sii-chk-all="${tipo}" title="Seleccionar todas las no contabilizadas"${S.ro?' disabled':''}>`;
/* Panel de facturas del Registro de Compras del SII: distingue las que ya están contabilizadas
   en la empresa (mismo tipo, folio y RUT) de las que faltan por registrar. */
function vComprasSii(){
 const ym=ymSel();
 if(!ym)return `<div class="sheet"><div class="sheet-h"><h2>Facturas del SII</h2><span class="sub">Registro de Compras</span></div><div class="sheet-b"><p class="muted" style="margin:0">Elige un mes en el selector de arriba (Mes) para ver las facturas del Registro de Compras del SII.</p></div></div>`;
 const cache=(S.rcvsii||{})[ym];const st=S.f.compSii||{};
 const lbl=`${MESES[+ym.slice(5,7)-1]||''} ${ym.slice(0,4)}`.trim();
 const filas=comprasSiiCruce(ym);const tot=filas.length,cont=filas.filter(x=>x.contabilizada).length,pend=tot-cont;
 const pendF=filas.filter(x=>!x.contabilizada);const sP=f=>pendF.reduce((s,x)=>s+(+f(x)||0),0);
 const ver=filas.filter(x=>!S.showImp.siiPend||!x.contabilizada);
 const dt=cache&&cache.actualizado?new Date(cache.actualizado):null;
 const upd=dt&&!isNaN(dt)?`${pad(dt.getDate())}-${pad(dt.getMonth()+1)}-${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`:'';
 const botones=`<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><button class="btn pri" data-act="comp-sii"${S.ro?' disabled':''}>Traer del SII</button>${cache?`<button class="btn sm" data-act="sii-pend">${S.showImp.siiPend?'Ver todas':'Ver solo no contabilizadas'}</button><span class="pill ok">${cont} contabilizada${cont===1?'':'s'}</span><span class="pill warn">${pend} no contabilizada${pend===1?'':'s'}</span><span class="pill acc">${tot} en el SII</span>`:''}</div>`;
 const msg=st.msg?`<p class="muted" style="margin:8px 0 0"><b>${esc(st.msg)}</b></p>`:'';
 const err=st.err?`<div class="note warn" style="margin-top:8px">${esc(st.err)}</div>`:'';
 let cuerpo;
 if(!cache){
  cuerpo=`<p class="muted" style="margin:8px 0 0;font-size:12.5px">Todavía no has traído el Registro de Compras del SII de ${esc(lbl)}. Presiona <b>Traer del SII</b>: se consulta con la conexión SII de la empresa (las credenciales se guardan en Administración → Empresas → Editar).</p>`;
 }else if(!filas.length){
  cuerpo=`<p class="muted" style="margin:8px 0 0">El SII no tiene documentos de compra en ${esc(lbl)}.</p>`;
 }else{
  cuerpo=`<div class="row" style="margin:10px 0 0;gap:10px;flex-wrap:wrap"><span class="muted">Pendientes: neto ${fmt(sP(x=>x.neto))} · IVA ${fmt(sP(x=>x.iva))} · total ${fmt(sP(x=>x.total))}</span></div>
  ${pend?siiLoteBarra('compra',st.cta):''}
  <div class="scroll" style="margin-top:8px"><table><thead><tr><th>${siiChkAll('compra')}</th><th>Fecha</th><th>Tipo</th><th>Folio</th><th>RUT</th><th>Razón social</th><th class="n">Neto</th><th class="n">IVA</th><th class="n">Total</th><th>Estado</th><th></th></tr></thead><tbody>
  ${ver.map(d=>`<tr><td>${d.contabilizada?'':siiChk('compra',docCruceKey(d))}</td><td class="c">${fd(d.fecha)}</td><td><span class="pill${+d.tipo===61?' warn':''}">${CORTO[d.tipo]||d.tipo}</span></td><td class="c">${esc(d.folio)}</td><td class="c">${rutFmt(d.rut)}</td><td>${esc(d.razon)}</td><td class="n">${fz(d.neto)}</td><td class="n">${fz(d.iva)}</td><td class="n">${fmt(d.total)}</td><td>${d.contabilizada?'<span class="pill ok">Contabilizada</span>':'<span class="pill warn">No contabilizada</span>'}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap;gap:4px"><button class="btn sm ghost" data-act="sii-pdf" data-t="compra" data-folio="${esc(d.folio)}" data-rut="${esc(d.rut||'')}" data-fecha="${esc(d.fecha||'')}" title="Ver el PDF del documento en el SII">PDF</button>${d.contabilizada?'':`<button class="btn sm" data-act="sii-cargar" data-k="${esc(docCruceKey(d))}">Registrar</button>`}</div></td></tr>`).join('')}
  ${ver.length?'':'<tr><td colspan="11" class="muted">No quedan facturas del SII sin contabilizar en este mes.</td></tr>'}
  </tbody></table></div>
  <p class="muted" style="margin:8px 0 0;font-size:12.5px">Contabilizada = ya existe en esta empresa una factura de compra con el mismo tipo, folio y RUT. En las no contabilizadas, <b>Registrar</b> llena el formulario con los datos del SII; revisa la cuenta y presiona <b>Guardar documento</b>. Para registrar varias de una vez con la misma cuenta, tildalas en la primera columna, elige la cuenta arriba de la tabla y presiona <b>Registrar seleccionadas</b>. <b>PDF</b> abre el documento tal como lo publica el SII (portal de facturación gratuita); si ese portal no lo tiene, la app lo avisa.</p>`;
 }
 return `<div class="sheet"><div class="sheet-h"><h2>Facturas del SII · ${esc(lbl)}</h2><span class="sub">Registro de Compras del SII${upd?` · actualizado ${esc(upd)}`:''}</span></div><div class="sheet-b">${botones}${msg}${err}${cuerpo}</div></div>`;
}
/* Panel de ventas del Registro de Ventas del SII (facturas y notas documento a documento; las
   boletas electrónicas vienen como un total del mes) con el distintivo de contabilizadas. */
function vVentasSii(){
 const ym=ymSel();
 if(!ym)return `<div class="sheet"><div class="sheet-h"><h2>Ventas del SII</h2><span class="sub">Registro de Ventas</span></div><div class="sheet-b"><p class="muted" style="margin:0">Elige un mes en el selector de arriba (Mes) para ver las ventas del Registro de Ventas del SII.</p></div></div>`;
 const cache=(S.rcvsii||{})['ventas-'+ym];const st=S.f.venSii||{};
 const lbl=`${MESES[+ym.slice(5,7)-1]||''} ${ym.slice(0,4)}`.trim();
 const filas=ventasSiiCruce(ym);const cont=filas.filter(x=>x.contabilizada).length,pend=filas.length-cont;
 const ver=filas.filter(x=>!S.showImp.venSiiPend||!x.contabilizada);
 const dt=cache&&cache.actualizado?new Date(cache.actualizado):null;
 const upd=dt&&!isNaN(dt)?`${pad(dt.getDate())}-${pad(dt.getMonth()+1)}-${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`:'';
 const botones=`<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><button class="btn pri" data-act="ven-sii"${S.ro?' disabled':''}>Traer del SII</button>${cache?`<button class="btn sm" data-act="ven-sii-pend">${S.showImp.venSiiPend?'Ver todas':'Ver solo no contabilizadas'}</button><span class="pill ok">${cont} contabilizada${cont===1?'':'s'}</span><span class="pill warn">${pend} no contabilizada${pend===1?'':'s'}</span><span class="pill acc">${filas.length} en el SII</span>`:''}</div>`;
 const msg=st.msg?`<p class="muted" style="margin:8px 0 0"><b>${esc(st.msg)}</b></p>`:'';
 const err=st.err?`<div class="note warn" style="margin-top:8px">${esc(st.err)}</div>`:'';
 let cuerpo;
 if(!cache){
  cuerpo=`<p class="muted" style="margin:8px 0 0;font-size:12.5px">Todavía no has traído el Registro de Ventas del SII de ${esc(lbl)}. Presiona <b>Traer del SII</b>: se consulta con la conexión SII de la empresa (las credenciales se guardan en Administración → Empresas → Editar).</p>`;
 }else if(!filas.length){
  cuerpo=`<p class="muted" style="margin:8px 0 0">El SII no tiene ventas registradas en ${esc(lbl)}.</p>`;
 }else{
  const errs=(Array.isArray(cache.errores)&&cache.errores.length)?`<div class="note warn" style="margin-top:8px">El SII no entregó el detalle de algunos documentos: ${esc(cache.errores.join(' · '))}. El resumen del mes sí quedó actualizado.</div>`:'';
  const pendSel=filas.filter(x=>!x.agregado&&!x.contabilizada).length;
  cuerpo=`${errs}${pendSel?siiLoteBarra('venta',st.cta):''}<div class="scroll" style="margin-top:8px"><table><thead><tr><th>${siiChkAll('venta')}</th><th>Fecha</th><th>Tipo</th><th>Folio</th><th>RUT</th><th>Razón social / descripción</th><th class="n">Neto</th><th class="n">IVA</th><th class="n">Total</th><th>Estado</th><th></th></tr></thead><tbody>
  ${ver.map(d=>{const agg=!!d.agregado||+d.tipo===48;
   return `<tr><td>${agg||d.contabilizada?'':siiChk('venta',docCruceKey(d))}</td><td class="c">${agg?'—':fd(d.fecha)}</td><td><span class="pill${agg?' acc':(+d.tipo===61?' warn':'')}"${agg?' title="Comprobantes de pago electrónico"':''}>${agg?'CPE':(CORTO[d.tipo]||d.tipo)}</span></td><td class="c">${agg?'—':esc(d.folio)}</td><td class="c">${agg?'—':rutFmt(d.rut)}</td><td>${agg?`Comprobantes de pago electrónico · ${fmt(d.docs||0)} documento(s)`:esc(d.razon)}</td><td class="n">${fz(d.neto)}</td><td class="n">${fz(d.iva)}</td><td class="n">${fmt(d.total)}</td><td>${d.contabilizada?'<span class="pill ok">Contabilizada</span>':'<span class="pill warn">No contabilizada</span>'}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap;gap:4px">${agg?'':`<button class="btn sm ghost" data-act="ven-sii-pdf" data-t="venta" data-folio="${esc(d.folio)}" data-rut="${esc(d.rut||'')}" data-fecha="${esc(d.fecha||'')}" title="Ver el PDF en el SII (facturas y notas emitidas por el sistema gratuito del SII)">PDF</button>`}${d.contabilizada?'':`<button class="btn sm" data-act="ven-sii-cargar" data-k="${agg?'agg|48':esc(docCruceKey(d))}">${agg?'Registrar resumen':'Registrar'}</button>`}</div></td></tr>`;}).join('')}
  ${ver.length?'':'<tr><td colspan="11" class="muted">No quedan ventas del SII sin contabilizar en este mes.</td></tr>'}
  </tbody></table></div>
  <p class="muted" style="margin:8px 0 0;font-size:12.5px">Contabilizada = ya existe en esta empresa el documento con el mismo tipo, folio y RUT. Las facturas y notas se listan documento a documento; las boletas electrónicas (CPE) el SII las informa como un total del mes y se contabilizan con <b>Registrar resumen</b>, que deja el resumen de boletas listo en el formulario (revisa y presiona <b>Guardar documento</b>). Para registrar varias facturas o notas de una vez con la misma cuenta de ingreso, tildalas en la primera columna, elige la cuenta arriba de la tabla y presiona <b>Registrar seleccionadas</b>. <b>PDF</b> funciona en facturas y notas que la empresa emitió por el sistema de facturación gratuito del SII; las boletas electrónicas no tienen PDF individual en el Registro de Ventas.</p>`;
 }
 return `<div class="sheet"><div class="sheet-h"><h2>Ventas del SII · ${esc(lbl)}</h2><span class="sub">Registro de Ventas del SII${upd?` · actualizado ${esc(upd)}`:''}</span></div><div class="sheet-b">${botones}${msg}${err}${cuerpo}</div></div>`;
}
/* Los libros solo muestran la lista. Registrar la factura es una pantalla aparte (Registros).
   modo='registro' dibuja el formulario; sin modo, el libro con sus totales y exportaciones. */
function vLibro(kind,modo){const reg=modo==='registro';const e=emp();
 const T=reg?(kind==='compras'?'Registrar factura de compra':'Registrar factura de venta'):(kind==='compras'?'Libro de compras':'Libro de ventas');
 if(!e)return head(T,'')+noEmp();if(!ready())return loading();
 if(reg&&!S.f[kind])S.f[kind]=docFormBlank(kind);
 const R=rango();let docs=docsDe(kind).filter(d=>enRango(d.fecha,R)).sort((a,b)=>a.fecha<b.fecha?-1:a.fecha>b.fecha?1:(+a.folio)-(+b.folio));
 const tipos=kind==='compras'?TIPOS_C:TIPOS_V;const f=S.f[kind];const sg=d=>+d.tipo===61?-1:1;
 const form=f?`<div class="sheet"><div class="sheet-h"><h2>${f.id?'Editar documento':'Nuevo documento'}</h2><span class="sub">El asiento contable se genera solo</span></div><div class="sheet-b"><div class="form">
  <label>Tipo<select id="df-tipo" data-f="${kind}.tipo">${Object.entries(tipos).map(([k,t])=>`<option value="${k}" ${String(f.tipo)===k?'selected':''}>${k} · ${t}</option>`).join('')}</select></label>
  <label>Folio<input id="df-folio" class="mono" data-f="${kind}.folio" value="${esc(f.folio)}"></label>
  <label>Fecha<input id="df-fecha" type="date" data-f="${kind}.fecha" value="${esc(f.fecha)}"></label>
  <label>RUT ${kind==='compras'?'proveedor':'cliente'}<input id="df-rut" data-f="${kind}.rut" value="${esc(f.rut)}" autocomplete="off"><span id="df-rut-msg" style="text-transform:none;letter-spacing:0;font-weight:500;font-size:12px;min-height:15px;color:var(--muted)"></span></label>
  <label class="wide">Razón social<input id="df-razon" data-f="${kind}.razon" value="${esc(f.razon)}"></label>
  <label>Exento<input id="df-exento" class="num" data-f="${kind}.exento" value="${esc(f.exento)}" inputmode="numeric"></label>
  <label>Neto<input id="df-neto" class="num" data-f="${kind}.neto" value="${esc(f.neto)}" inputmode="numeric"></label>
  <label>IVA${kind==='compras'?' recuperable':''}<input id="df-iva" class="num" data-f="${kind}.iva" value="${esc(f.iva)}" inputmode="numeric"></label>
  ${kind==='compras'?`<label>IVA no recuperable<input id="df-ivanr" class="num" data-f="${kind}.ivaNoRec" value="${esc(f.ivaNoRec)}" inputmode="numeric"></label><label>IVA uso común<input id="df-ivauc" class="num" data-f="${kind}.ivaUC" value="${esc(f.ivaUC)}" inputmode="numeric"></label>`:''}
  ${kind==='ventas'&&[39,41].includes(+f.tipo)?`<label>Cantidad de boletas<input id="df-cant" class="num" data-f="${kind}.cant" value="${esc(f.cant)}" inputmode="numeric"></label>`:''}
  <label>Total<input id="df-total" class="num" data-f="${kind}.total" value="${esc(f.total)}" inputmode="numeric"></label>
  <label class="wide">Cuenta de ${kind==='compras'?'gasto o activo':'ingreso'}<select id="df-cta" class="cta-busca" data-f="${kind}.cuenta">${plan().filter(c=>kind==='compras'?!['ING','PAT'].includes(c.grupo):c.grupo==='ING').map(c=>`<option value="${c.codigo}" ${f.cuenta===c.codigo?'selected':''}>${c.codigo} ${esc(c.nombre)}</option>`).join('')}</select></label>
  ${centrosActivos().length?`<label>Centro de costo<select id="df-cc" data-f="${kind}.cc">${centroOpciones(f.cc||'')}</select></label>`:''}
 </div><p class="muted" style="margin:10px 0 0;font-size:12.5px">${kind==='ventas'?'En boletas basta con el total: el neto y el IVA se calculan (19%).':'El IVA se calcula al 19% del neto; puedes corregirlo.'} El total suma exento + neto + IVA${kind==='compras'?' + IVA no recuperable':''}.</p>
 <div class="row" style="margin-top:12px"><button class="btn pri" data-act="doc-save" data-k="${kind}">Guardar documento</button><button class="btn ghost" data-act="doc-cancel" data-k="${kind}">Limpiar formulario</button></div></div></div>`:'';
 const imp=S.showImp[kind]?`<div class="sheet"><div class="sheet-h"><h2>Importar desde el Registro de ${kind==='compras'?'Compras':'Ventas'} (SII)</h2><span class="sub">Descarga el detalle del RCV en CSV y cárgalo aquí</span></div><div class="sheet-b">
  <div class="row" style="margin-bottom:8px"><input type="file" accept=".csv,.txt" id="imp-file-${kind}" data-file="${kind}"><span class="muted">o pega el contenido abajo</span></div>
  <textarea id="imp-txt-${kind}" data-imp="${kind}" placeholder="Nro;Tipo Doc;...;RUT ${kind==='compras'?'Proveedor':'cliente'};Razon Social;Folio;Fecha Docto;...;Monto Exento;Monto Neto;Monto IVA...;Monto Total">${esc(S.imp[kind]||'')}</textarea>
  <div class="row" style="margin-top:10px"><button class="btn pri" data-act="imp-run" data-k="${kind}">Importar documentos</button><span class="muted">Se omiten los documentos ya registrados (mismo tipo, folio y RUT). Todos quedan con la cuenta por defecto.</span></div></div></div>`:'';
 if(reg){const ult=docs.slice().reverse().slice(0,6);
  return head(T,`${esc(perTxt())} · el asiento contable se genera solo`,
   `<a class="btn ghost" href="#${kind}">Ver el ${kind==='compras'?'libro de compras':'libro de ventas'}</a>`+
   `${kind==='ventas'?'<button class="btn" data-act="bol-res">Resumen de boletas</button>':''}`+
   `${kind==='compras'?`<button class="btn ${S.showImp.sii?'pri':''}" data-act="sii-toggle">${S.showImp.sii?'Cerrar facturas del SII':'Facturas del SII'}</button>`:''}`+
   `${kind==='ventas'?`<button class="btn ${S.showImp.venSii?'pri':''}" data-act="ven-sii-toggle">${S.showImp.venSii?'Cerrar ventas del SII':'Ventas del SII'}</button>`:''}`+
   `<button class="btn ${S.showImp[kind]?'pri':''}" data-act="imp-toggle" data-k="${kind}">${S.showImp[kind]?'Cerrar importación':'Importar CSV del SII'}</button>`)+(kind==='compras'&&S.showImp.sii?vComprasSii():'')+(kind==='ventas'&&S.showImp.venSii?vVentasSii():'')+imp+form+
  (ult.length?`<div class="sheet"><div class="sheet-h"><h2>Últimos documentos registrados</h2><span class="sub">Se pueden corregir mientras el período esté abierto</span></div>
   <div class="scroll"><table><thead><tr><th>Tipo</th><th>Folio</th><th>Fecha</th><th>RUT</th><th>Razón social</th><th class="n">Total</th><th></th></tr></thead><tbody>
   ${ult.map(d=>`<tr><td class="c">${CORTO[d.tipo]||d.tipo}</td><td class="c">${esc(d.folio)}</td><td class="c">${fd(d.fecha)}</td><td class="c">${rutFmt(d.rut)}</td><td>${esc(d.razon)}</td><td class="n">${fmt(d.total)}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">${bloq(d.fecha)?'<span class="pill">Cerrado</span>':`<button class="btn sm" data-act="doc-edit" data-k="${kind}" data-id="${d.id}">Editar</button>${confirmBtn('delDoc:'+kind+':'+d.id,'Eliminar')}`}</div></td></tr>`).join('')}
   </tbody></table></div></div>`:'');}
 const NM=nombresPorRut(kind);const obsN=docs.filter(d=>obsDoc(d,kind,NM).length).length;if(S.showImp['obs'+kind])docs=docs.filter(d=>obsDoc(d,kind,NM).length);const tot={ex:sum(docs,d=>sg(d)*(+d.exento||0)),ne:sum(docs,d=>sg(d)*(+d.neto||0)),iv:sum(docs,d=>sg(d)*(+d.iva||0)),nr:sum(docs,d=>sg(d)*(+d.ivaNoRec||0)),to:sum(docs,d=>sg(d)*(+d.total||0))};
 const resumen=Object.keys(tipos).map(t=>{const x=docs.filter(d=>String(d.tipo)===t);return x.length?`<span class="pill acc">${CORTO[t]} · ${x.length}</span>`:''}).join(' ');
 return head(T,`${esc(perTxt())} · ${docs.length} documentos ${resumen}`,`${csvBtn(kind)}`)+vReglas(kind,docs)+
 `${obsN?`<div class="note warn" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span>${obsN} documento(s) con observaciones: revisa montos, RUT y razones sociales antes de declarar.</span><button class="btn sm" data-act="imp-toggle" data-k="obs${kind}">${S.showImp['obs'+kind]?'Ver todos':'Ver solo observados'}</button></div>`:''}<div class="sheet">${docs.length?`<div class="scroll"><table><thead><tr><th>Tipo</th><th>Folio</th><th>Fecha</th><th>RUT</th><th>Razón social</th><th class="n">Exento</th><th class="n">Neto</th><th class="n">IVA</th>${kind==='compras'?'<th class="n">IVA no rec.</th>':''}<th class="n">Total</th><th>Cuenta</th><th></th></tr></thead><tbody>
 ${docs.map(d=>`<tr><td><span class="pill${+d.tipo===61?' warn':''}">${CORTO[d.tipo]||d.tipo}</span>${d.ivaAF||d.netoAF?' <span class="pill acc" title="Activo fijo">AF</span>':''}${d.ivaUC?' <span class="pill" title="IVA uso común">UC</span>':''}${d.cant?` <span class="muted">${d.cant} boletas</span>`:''}</td><td class="c">${esc(d.folio)}${d.creado?`<br><span class="autor" title="${autorTxt(d)}">${esc(d.creadoPor?quien(d.creadoPor):'')}</span>`:''}</td><td class="c">${fd(d.fecha)}</td><td class="c">${rutFmt(d.rut)}</td><td>${esc(d.razon)}${(()=>{const ob=obsDoc(d,kind,NM);return ob.length?`<br>${ob.map(x=>`<span class="pill warn" style="white-space:normal;margin-top:3px">${esc(x)}</span>`).join(' ')}`:''})()}</td><td class="n">${fz(d.exento)}</td><td class="n">${fz(d.neto)}</td><td class="n">${fz(d.iva)}</td>${kind==='compras'?`<td class="n">${fz(d.ivaNoRec)}</td>`:''}<td class="n">${fmt(d.total)}</td><td class="c" title="${esc(ctaNom(d.cuenta))}">${esc(d.cuenta)}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">${bloq(d.fecha)?'<span class="pill">Cerrado</span>':`<button class="btn sm" data-act="doc-edit" data-k="${kind}" data-id="${d.id}">Editar</button>${confirmBtn('delDoc:'+kind+':'+d.id,'Eliminar')}`}</div></td></tr>`).join('')}
 <tr class="tot"><td colspan="5">Totales (notas de crédito restan)</td><td class="n">${fmt(tot.ex)}</td><td class="n">${fmt(tot.ne)}</td><td class="n">${fmt(tot.iv)}</td>${kind==='compras'?`<td class="n">${fmt(tot.nr)}</td>`:''}<td class="n">${fmt(tot.to)}</td><td colspan="2"></td></tr>
 </tbody></table></div>`:`<div class="empty"><h3>Sin documentos en ${esc(perTxt())}</h3><p>Los documentos se registran o se importan desde el SII en Registros → ${kind==='compras'?'Factura de compra':'Factura de venta'}.</p></div>`}</div>`}

