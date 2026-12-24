/* Partida Doble · Vistas: reglas, historial, honorarios, activo fijo y uso de almacenamiento. */
function vReglas(kind,docs){const g=(((emp()||{}).reglas)||{})[kind]||{};const n=Object.keys(g).length;const open=S.showImp['reglas'+kind];const nom=nombresRut();const quien=kind==='compras'?'proveedor':'cliente';
 const ctas=plan().filter(c=>kind==='compras'?!['ING','PAT'].includes(c.grupo):c.grupo==='ING');const fr=S.f.regla||{rut:'',cuenta:ctas[0]?ctas[0].codigo:''};
 const aplicables=docs.filter(d=>{const r=reglaDe(kind,d.rut);return r&&r!==d.cuenta&&!bloq(d.fecha)&&!d.ivaAF&&!d.netoAF}).length;
 return `<div class="sheet"><div class="sheet-h"><div><h2>Reglas de clasificación por ${quien}</h2><span class="sub">${n} reglas · se aplican al importar y al escribir el RUT. Se aprenden solas cuando cambias la cuenta de un documento.</span></div><div class="row">${aplicables?`<button class="btn" data-act="reglas-aplicar" data-k="${kind}">Reclasificar ${aplicables} documento(s) de ${esc(perTxt())}</button>`:''}<button class="btn sm" data-act="imp-toggle" data-k="reglas${kind}">${open?'Ocultar':'Ver reglas'}</button></div></div>
 ${open?`<div class="sheet-b"><div class="form"><label>RUT ${quien}<input id="rg-rut" data-f="regla.rut" value="${esc(fr.rut)}"></label><label class="wide">Cuenta<select id="rg-cta" class="cta-busca" data-f="regla.cuenta">${ctas.map(c=>`<option value="${c.codigo}" ${fr.cuenta===c.codigo?'selected':''}>${c.codigo} ${esc(c.nombre)}</option>`).join('')}</select></label></div>
 <div class="row" style="margin-top:10px"><button class="btn" data-act="regla-add" data-k="${kind}">Agregar regla</button></div>
 ${n?`<div class="scroll" style="margin-top:12px"><table><thead><tr><th>RUT</th><th>Razón social</th><th>Cuenta</th><th></th></tr></thead><tbody>${Object.entries(g).sort((a,b)=>(nom[a[0]]||'').localeCompare(nom[b[0]]||'')).map(([rut,c])=>`<tr><td class="c">${rutFmt(rut)}</td><td>${esc(nom[rut]||'')}</td><td><select id="rgc-${esc(kind)}-${esc(rut)}" class="cta-busca" data-save="regla" data-k="${esc(kind)}" data-rut="${esc(rut)}">${ctas.map(x=>`<option value="${x.codigo}" ${x.codigo===c?'selected':''}>${x.codigo} ${esc(x.nombre)}</option>`).join('')}</select></td><td>${confirmBtn(`delRegla:${kind}:${rut}`,'Quitar')}</td></tr>`).join('')}</tbody></table></div>`:''}</div>`:''}</div>`}

/* Nombre de quien hizo el cambio: el que quedó guardado en la bitácora o el que se resuelve por id. */
const personaAud=x=>x.un||(x.u?quien(x.u):'—');

function vHistorial(){const e=emp();if(!e)return head('Historial de cambios','')+noEmp();if(!ready())return loading();
 const pre=S.mes?ymSel():String(S.anio);let log=Object.entries(S.audit).filter(([k])=>k.startsWith(pre)).flatMap(([,v])=>v.log||[]).sort((a,b)=>a.t<b.t?1:-1);
 const q=norm(S.qh||'');if(q)log=log.filter(x=>norm([x.tipo,x.ref,x.antes,x.despues,personaAud(x)].join(' ')).includes(q));const shown=log.slice(0,300);
 const AC={crear:['ok','Creó'],modificar:['warn','Modificó'],eliminar:['bad','Eliminó']};
 return head('Historial de cambios',`${esc(perTxt())} · ${log.length} cambios registrados · quién, cuándo y qué valor tenía antes`,`<input id="hist-q" data-qh="1" value="${esc(S.qh||'')}" placeholder="Buscar por tipo, documento o persona" style="min-width:min(260px,100%)">${canDl()?'<button class="btn sm" data-act="csv" data-what="historial">CSV</button>':''}`)+
 `<div class="sheet">${shown.length?`<div class="scroll"><table><thead><tr><th>Fecha y hora</th><th>Persona</th><th>Acción</th><th>Qué</th><th>Antes</th><th>Después</th></tr></thead><tbody>
 ${shown.map(x=>{const a=AC[x.accion]||['',x.accion];const dt=new Date(x.t);return `<tr><td class="c">${dt.toLocaleDateString('es-CL')} ${dt.toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'})}</td><td>${esc(personaAud(x))}</td><td><span class="pill ${a[0]}">${a[1]}</span></td><td><b>${esc(x.tipo)}</b><br><span class="muted">${esc(x.ref)}</span></td><td class="muted" style="font-size:12px;max-width:320px">${esc(x.antes||'')}</td><td style="font-size:12px;max-width:320px">${esc(x.despues||'')}</td></tr>`}).join('')}
 </tbody></table></div>${log.length>300?`<p class="muted" style="padding:10px 14px;margin:0">Se muestran los 300 más recientes; exporta el CSV para ver todos.</p>`:''}`:`<div class="empty"><h3>Sin cambios registrados en ${esc(perTxt())}</h3><p>Desde esta versión se registra cada asiento, documento, liquidación y ajuste que se crea, modifica o elimina.</p></div>`}</div>`}

function vReglasHon(){const g=(((emp()||{}).reglas)||{}).honorarios||{};const n=Object.keys(g).length;if(!n)return'';
 const nom=nombresRut();const ctas=plan().filter(c=>['GAS','COS','ANC'].includes(c.grupo));
 return `<div class="sheet"><div class="sheet-h"><div><h2>Reglas de cuenta por prestador</h2><span class="sub">${n} regla(s) · se aprenden solas cuando cambias la cuenta de una boleta</span></div></div><div class="scroll"><table><thead><tr><th>RUT</th><th>Nombre</th><th>Cuenta</th><th></th></tr></thead><tbody>
 ${Object.entries(g).map(([rut,c])=>`<tr><td class="c">${rutFmt(rut)}</td><td>${esc(nom[rut]||'')}</td><td><select id="rgh-${esc(rut)}" class="cta-busca" data-save="regla" data-k="honorarios" data-rut="${esc(rut)}">${ctas.map(x=>`<option value="${x.codigo}" ${x.codigo===c?'selected':''}>${x.codigo} ${esc(x.nombre)}</option>`).join('')}</select></td><td>${confirmBtn(`delRegla:honorarios:${rut}`,'Quitar')}</td></tr>`).join('')}
 </tbody></table></div></div>`}
function honFormBlank(){const [d,h]=rango();const f=hoy();return{id:null,fecha:enRango(f,[d,h])?f:d,numero:'',rut:'',nombre:'',bruto:'',retenida:'1',cuenta:claves().honGasto,cc:''}}
/* Panel de boletas de honorarios recibidas del SII (loa.sii.cl) con el distintivo de las ya
   registradas en la empresa (mismo número de boleta y RUT del emisor). */
function vHonorariosSii(){
 const ym=ymSel();
 if(!ym)return `<div class="sheet"><div class="sheet-h"><h2>Boletas de honorarios del SII</h2><span class="sub">Boletas recibidas</span></div><div class="sheet-b"><p class="muted" style="margin:0">Elige un mes en el selector de arriba (Mes) para ver las boletas de honorarios recibidas del SII.</p></div></div>`;
 const cache=(S.rcvsii||{})['hon-'+ym];const st=S.f.honSii||{};
 const lbl=`${MESES[+ym.slice(5,7)-1]||''} ${ym.slice(0,4)}`.trim();
 const filas=honorariosSiiCruce(ym);const validas=filas.filter(x=>!x.anulada);
 const cont=validas.filter(x=>x.contabilizada).length,pend=validas.length-cont,anul=filas.length-validas.length;
 const ver=filas.filter(x=>!S.showImp.honSiiPend||(!x.contabilizada&&!x.anulada));
 const dt=cache&&cache.actualizado?new Date(cache.actualizado):null;
 const upd=dt&&!isNaN(dt)?`${pad(dt.getDate())}-${pad(dt.getMonth()+1)}-${dt.getFullYear()} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`:'';
 const botones=`<div class="row" style="gap:8px;flex-wrap:wrap;align-items:center"><button class="btn pri" data-act="hon-sii"${S.ro?' disabled':''}>Traer del SII</button>${cache?`<button class="btn sm" data-act="hon-sii-pend">${S.showImp.honSiiPend?'Ver todas':'Ver solo no contabilizadas'}</button><span class="pill ok">${cont} contabilizada${cont===1?'':'s'}</span><span class="pill warn">${pend} no contabilizada${pend===1?'':'s'}</span>${anul?`<span class="pill">${anul} anulada${anul===1?'':'s'}</span>`:''}<span class="pill acc">${filas.length} en el SII</span>`:''}</div>`;
 const msg=st.msg?`<p class="muted" style="margin:8px 0 0"><b>${esc(st.msg)}</b></p>`:'';
 const err=st.err?`<div class="note warn" style="margin-top:8px">${esc(st.err)}</div>`:'';
 let cuerpo;
 if(!cache){
  cuerpo=`<p class="muted" style="margin:8px 0 0;font-size:12.5px">Todavía no has traído las boletas de honorarios del SII de ${esc(lbl)}. Presiona <b>Traer del SII</b>: se consultan con la conexión SII de la empresa (las credenciales se guardan en Administración → Empresas → Editar).</p>`;
 }else{
  const t=cache.totales||{};
  const resumen=(t.honorarios||t.liquido)?`<div class="row" style="margin:10px 0 0;gap:10px;flex-wrap:wrap"><span class="muted">El SII informa: bruto ${fmt(t.honorarios||0)} · retención ${fmt(t.retencionReceptor||0)} · líquido ${fmt(t.liquido||0)}</span></div>`:'';
  const pendSel=validas.filter(x=>!x.contabilizada).length;
  if(!filas.length){
   cuerpo=`${resumen}<p class="muted" style="margin:8px 0 0">El SII no informa boletas de honorarios recibidas en ${esc(lbl)}.</p>`;
  }else{
   cuerpo=`${resumen}${pendSel?siiLoteBarra('hon',st.cta):''}<div class="scroll" style="margin-top:8px"><table><thead><tr><th>${siiChkAll('hon')}</th><th>Fecha</th><th>N° boleta</th><th>RUT emisor</th><th>Nombre</th><th class="n">Bruto</th><th class="n">Retención</th><th class="n">Líquido</th><th>Estado</th><th></th></tr></thead><tbody>
   ${ver.map(b=>`<tr><td>${b.anulada||b.contabilizada?'':siiChk('hon',honCruceKey({folio:b.folio,rut:b.rut}))}</td><td class="c">${fd(b.fecha)}</td><td class="c">${esc(b.folio)}</td><td class="c">${rutFmt(b.rut)}</td><td>${esc(b.nombre)}</td><td class="n">${fmt(b.bruto)}</td><td class="n">${fz(b.ret)}</td><td class="n">${fmt(b.liquido)}</td><td>${b.anulada?'<span class="pill">Anulada</span>':(b.contabilizada?'<span class="pill ok">Contabilizada</span>':'<span class="pill warn">No contabilizada</span>')}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap;gap:4px">${(!b.anulada&&b.codBarras)?`<button class="btn sm ghost" data-act="hon-sii-pdf" data-folio="${esc(b.folio)}" data-rut="${esc(b.rut||'')}" data-cod="${esc(b.codBarras)}" title="Ver el PDF de la boleta en el SII">PDF</button>`:''}${b.anulada||b.contabilizada?'':`<button class="btn sm" data-act="hon-sii-cargar" data-k="${esc(honCruceKey({folio:b.folio,rut:b.rut}))}">Registrar</button>`}</div></td></tr>`).join('')}
   ${ver.length?'':'<tr><td colspan="10" class="muted">No quedan boletas del SII sin contabilizar en este mes.</td></tr>'}
   </tbody></table></div>
   <p class="muted" style="margin:8px 0 0;font-size:12.5px">Contabilizada = ya existe en esta empresa una boleta de honorarios registrada con el mismo número y RUT del emisor. Las anuladas no se registran. <b>Registrar</b> llena el formulario con los datos del SII; revisa la cuenta de gasto y presiona <b>Guardar boleta</b>. Para registrar varias de una vez con la misma cuenta de gasto, tildalas en la primera columna, elige la cuenta arriba de la tabla y presiona <b>Registrar seleccionadas</b>. <b>PDF</b> abre la boleta tal como la entrega el SII.</p>`;
  }
 }
 return `<div class="sheet"><div class="sheet-h"><h2>Boletas de honorarios del SII · ${esc(lbl)}</h2><span class="sub">Boletas de honorarios recibidas${upd?` · actualizado ${esc(upd)}`:''}</span></div><div class="sheet-b">${botones}${msg}${err}${cuerpo}</div></div>`;
}
/* La boleta se registra en Registros; el libro de honorarios solo lista, suma y arma la DJ 1879. */
function vHonorarios(modo){const reg=modo==='registro';const T=reg?'Registrar boleta de honorarios':'Libro de honorarios';
 const e=emp();if(!e)return head(T,'')+noEmp();if(!ready())return loading();if(reg&&!S.f.hon)S.f.hon=honFormBlank();
 const R=rango();const list=honDe().filter(h=>enRango(h.fecha,R)).sort((a,b)=>a.fecha<b.fecha?-1:1);const f=S.f.hon;const tasa=tasaHon(S.anio);
 const gastos=plan().filter(c=>['GAS','COS','ANC'].includes(c.grupo));
 const form=f?`<div class="sheet"><div class="sheet-h"><h2>${f.id?'Editar boleta':'Nueva boleta recibida'}</h2><span class="sub">Retención ${String(tasaHon(+String(f.fecha).slice(0,4))).replace('.',',')}% para ${String(f.fecha).slice(0,4)}</span></div><div class="sheet-b"><div class="form">
  <label>Fecha<input type="date" id="hf-fecha" data-f="hon.fecha" value="${esc(f.fecha)}"></label><label>N° boleta<input id="hf-num" class="mono" data-f="hon.numero" value="${esc(f.numero)}"></label>
  <label>RUT emisor<input id="hf-rut" data-f="hon.rut" value="${esc(f.rut)}"></label><label class="wide">Nombre<input id="hf-nom" data-f="hon.nombre" value="${esc(f.nombre)}"></label>
  <label>Monto bruto<input id="hf-bruto" class="num" data-f="hon.bruto" value="${esc(f.bruto)}" inputmode="numeric"></label>
  <label>Retención<select id="hf-ret" data-f="hon.retenida"><option value="1" ${f.retenida!=='0'?'selected':''}>La empresa retiene</option><option value="0" ${f.retenida==='0'?'selected':''}>Retuvo el emisor</option></select></label>
  <label class="wide">Cuenta de gasto<select id="hf-cta" class="cta-busca" data-f="hon.cuenta">${gastos.map(c=>`<option value="${c.codigo}" ${f.cuenta===c.codigo?'selected':''}>${c.codigo} ${esc(c.nombre)}</option>`).join('')}</select></label>
  ${centrosActivos().length?`<label>Centro de costo<select id="hf-cc" data-f="hon.cc">${centroOpciones(f.cc||'')}</select></label>`:''}
 </div><div class="cuadre" id="hf-calc" style="margin-top:10px"></div>
 <div class="row" style="margin-top:12px"><button class="btn pri" data-act="hon-save">Guardar boleta</button><button class="btn ghost" data-act="hon-cancel">Limpiar formulario</button></div></div></div>`:'';
 const tb=sum(list,h=>h.bruto),tr=sum(list.filter(h=>h.retenida!==false),h=>h.ret);const dj=dj1879(S.anio);
 if(reg){const ult=list.slice().reverse().slice(0,6);
  return head(T,`${esc(perTxt())} · retención ${String(tasa).replace('.',',')}% en ${S.anio}`,`<a class="btn ghost" href="#honorarios">Ver el libro de honorarios</a>`+`<button class="btn ${S.showImp.honSii?'pri':''}" data-act="hon-sii-toggle">${S.showImp.honSii?'Cerrar boletas del SII':'Boletas del SII'}</button>`)+(S.showImp.honSii?vHonorariosSii():'')+form+
  (ult.length?`<div class="sheet"><div class="sheet-h"><h2>Últimas boletas registradas</h2><span class="sub">Se pueden corregir mientras el período esté abierto</span></div><div class="scroll"><table><thead><tr><th>Fecha</th><th>N°</th><th>RUT</th><th>Nombre</th><th class="n">Bruto</th><th></th></tr></thead><tbody>${ult.map(h=>`<tr><td class="c">${fd(h.fecha)}</td><td class="c">${esc(h.numero)}</td><td class="c">${rutFmt(h.rut)}</td><td>${esc(h.nombre)}</td><td class="n">${fmt(h.bruto)}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">${bloq(h.fecha)?'<span class="pill">Cerrado</span>':`<button class="btn sm" data-act="hon-edit" data-id="${h.id}">Editar</button>${confirmBtn('delHon:'+h.id,'Eliminar')}`}</div></td></tr>`).join('')}</tbody></table></div></div>`:'')+vReglasHon()}
 return head(T,`${esc(perTxt())} · ${list.length} boletas · retención ${String(tasa).replace('.',',')}% en ${S.anio}`,`${csvBtn('honorarios','CSV del libro')}${csvBtn('dj1879','CSV DJ 1879')}`)+
 `<div class="kpis"><div class="kpi"><span>Bruto del período</span><b>${fmt(tb)}</b></div><div class="kpi"><span>Retención (cód. 151)</span><b>${fmt(tr)}</b><small>Se suma sola al F29 del mes</small></div><div class="kpi"><span>Líquido a pagar</span><b>${fmt(tb-tr)}</b><small>Queda en Honorarios por pagar por RUT</small></div></div>
 <div class="sheet">${list.length?`<div class="scroll"><table><thead><tr><th>Fecha</th><th>N°</th><th>RUT</th><th>Nombre</th><th class="n">Bruto</th><th class="n">Retención</th><th class="n">Líquido</th><th></th></tr></thead><tbody>
 ${list.map(h=>`<tr><td class="c">${fd(h.fecha)}</td><td class="c">${esc(h.numero)}</td><td class="c">${rutFmt(h.rut)}</td><td>${esc(h.nombre)}${h.retenida===false?' <span class="pill">Retuvo el emisor</span>':''}</td><td class="n">${fmt(h.bruto)}</td><td class="n">${fz(h.retenida!==false?h.ret:0)}</td><td class="n">${fmt(h.bruto-(h.retenida!==false?h.ret:0))}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">${bloq(h.fecha)?'<span class="pill">Cerrado</span>':`<button class="btn sm" data-act="hon-edit" data-id="${h.id}">Editar</button>${confirmBtn('delHon:'+h.id,'Eliminar')}`}</div></td></tr>`).join('')}
 <tr class="tot"><td colspan="4">Totales</td><td class="n">${fmt(tb)}</td><td class="n">${fmt(tr)}</td><td class="n">${fmt(tb-tr)}</td><td></td></tr></tbody></table></div>`:`<div class="empty"><h3>Sin boletas en ${esc(perTxt())}</h3><p>Registra las boletas de honorarios recibidas para calcular la retención del F29.</p></div>`}</div>
 <div class="sheet"><div class="sheet-h"><h2>Resumen para la DJ 1879 · año ${S.anio}</h2><span class="sub">Retenciones por RUT y mes</span></div>${dj.length?`<div class="scroll"><table><thead><tr><th>RUT</th><th>Nombre</th><th class="n">Bruto</th>${MESES.map(m=>`<th class="n">${m.slice(0,3)}</th>`).join('')}<th class="n">Retención</th></tr></thead><tbody>
 ${dj.map(g=>`<tr><td class="c">${g.rut==='SINRUT'?'—':rutFmt(g.rut)}</td><td>${esc(g.nombre)}</td><td class="n">${fmt(g.bruto)}</td>${g.mes.map(v=>`<td class="n">${fz(v)}</td>`).join('')}<td class="n"><b>${fmt(g.ret)}</b></td></tr>`).join('')}
 </tbody></table></div>`:'<div class="empty">Sin retenciones registradas en el año.</div>'}</div>`}

function vActivo(){const e=emp();if(!e)return head('Activo fijo','')+noEmp();if(!ready())return loading();
 const [,h]=rango();const ymH=h.slice(0,7);const bs=bienes().slice().sort((a,b)=>a.fecha<b.fecha?-1:1);const f=S.f.af;
 const ancs=plan().filter(c=>c.grupo==='ANC'&&!/depreci/i.test(c.nombre));
 const usados=new Set(bs.map(b=>b.docId).filter(Boolean));const sinFicha=docsDe('compras').filter(d=>!usados.has(d.id)&&ancs.some(c=>c.codigo===d.cuenta));
 const form=f?`<div class="sheet"><div class="sheet-h"><h2>${f.id?'Editar bien':'Nuevo bien'}</h2></div><div class="sheet-b"><div class="form">
  <label class="wide">Descripción<input id="af-nom" data-f="af.nombre" value="${esc(f.nombre)}"></label>
  <label>Cuenta<select id="af-cta" class="cta-busca" data-f="af.cuenta">${ancs.map(c=>`<option value="${c.codigo}" ${f.cuenta===c.codigo?'selected':''}>${c.codigo} ${esc(c.nombre)}</option>`).join('')}</select></label>
  <label>Fecha de compra<input type="date" id="af-fecha" data-f="af.fecha" value="${esc(f.fecha)}"></label>
  <label>Valor neto<input id="af-valor" class="num" data-f="af.valor" value="${esc(f.valor)}" inputmode="numeric"></label>
  <label>Vida útil (años)<input id="af-vida" class="num" data-f="af.vida" value="${esc(f.vida)}" inputmode="decimal"></label>
  <label>Valor residual<input id="af-res" class="num" data-f="af.residual" value="${esc(f.residual)}" inputmode="numeric"></label>
  <label>Depreciación tributaria<select id="af-trib" data-f="af.trib">${[['normal','Normal'],['acelerada','Acelerada (1/3 de la vida útil)'],['instantanea','Instantánea (14 D)']].map(([v,t])=>`<option value="${v}" ${f.trib===v?'selected':''}>${t}</option>`).join('')}</select></label>
  <label>Fecha de baja<input type="date" id="af-baja" data-f="af.baja" value="${esc(f.baja||'')}"></label>
 </div><p class="muted" style="font-size:12.5px;margin:10px 0 0">La depreciación contable es lineal y parte el mes siguiente a la compra. La vida útil tributaria la fija la tabla del SII.</p>
 <div class="row" style="margin-top:12px"><button class="btn pri" data-act="af-save">Guardar bien</button><button class="btn ghost" data-act="af-cancel">Cancelar</button></div></div></div>`:'';
 const tv=sum(bs,b=>b.valor),td=sum(bs,b=>depAcum(b,ymH));const depM=S.mes?sum(bs,b=>depMes(b,ymH)):0;
 const genTxt=S.mes?`Generar depreciación enero a ${MESES[S.mes-1].toLowerCase()}`:'Generar depreciación del año';
 return head('Activo fijo',`${bs.length} bienes · valores al ${fd(h)}`,`${f?'':'<button class="btn" data-act="dep-gen">'+genTxt+'</button><button class="btn pri" data-act="af-new">Nuevo bien</button>'}`)+form+
 (sinFicha.length?`<div class="note">Hay ${sinFicha.length} compra(s) registradas en cuentas de activo fijo sin ficha: ${sinFicha.slice(0,5).map(d=>`<button class="btn sm" data-act="af-desde" data-id="${d.id}">${esc(CORTO[d.tipo]||d.tipo)} ${esc(d.folio)} · ${esc(d.razon||'')}</button>`).join(' ')}</div>`:'')+
 `<div class="kpis"><div class="kpi"><span>Valor de adquisición</span><b>${fmt(tv)}</b></div><div class="kpi"><span>Depreciación acumulada</span><b>${fmt(td)}</b></div><div class="kpi"><span>Valor libro</span><b>${fmt(tv-td)}</b></div>${S.mes?`<div class="kpi"><span>Depreciación de ${MESES[S.mes-1].toLowerCase()}</span><b>${fmt(depM)}</b></div>`:''}</div>
 <div class="sheet">${bs.length?`<div class="scroll"><table><thead><tr><th>Bien</th><th>Cuenta</th><th>Compra</th><th class="n">Vida</th><th>Tributaria</th><th class="n">Valor</th><th class="n">Dep. acumulada</th><th class="n">Valor libro</th><th></th></tr></thead><tbody>
 ${bs.map(b=>{const d=depAcum(b,ymH);return `<tr><td><b>${esc(b.nombre)}</b>${b.baja?` <span class="pill">Baja ${fd(b.baja)}</span>`:''}</td><td class="c">${esc(b.cuenta)}</td><td class="c">${fd(b.fecha)}</td><td class="n">${String(b.vida).replace('.',',')} años</td><td>${{normal:'Normal',acelerada:'Acelerada',instantanea:'Instantánea'}[b.trib]||'Normal'}</td><td class="n">${fmt(b.valor)}</td><td class="n">${fmt(d)}</td><td class="n">${fmt(b.valor-d)}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm" data-act="af-edit" data-id="${b.id}">Editar</button>${confirmBtn('delAf:'+b.id,'Eliminar')}</div></td></tr>`}).join('')}
 <tr class="tot"><td colspan="5">Totales</td><td class="n">${fmt(tv)}</td><td class="n">${fmt(td)}</td><td class="n">${fmt(tv-td)}</td><td></td></tr></tbody></table></div>`:`<div class="empty"><h3>Sin bienes registrados</h3><p>Crea una ficha por cada bien para calcular su depreciación mensual.</p></div>`}</div>`}

function vAlmacen(){const e=emp();if(!e||!ready())return'';const rows=[];for(const k of KINDS)for(const [id,v] of Object.entries(S[k]))rows.push({k,id,b:bytes(v)});
 const LBL={diario:'Libro diario',rcv:'Compras, ventas y honorarios',banco:'Cartola',renta:'Renta, activo fijo y personal',remu:'Remuneraciones',audit:'Historial de cambios'};const top=rows.sort((a,b)=>b.b-a.b).slice(0,8);const MAX=256*1024;
 return `<div class="sheet"><div class="sheet-h"><h2>Uso de almacenamiento · ${esc(e.razon)}</h2><span class="sub">${rows.length+1} registros de esta empresa · la base admite 25.000 en total</span></div><div class="scroll"><table><thead><tr><th>Registro</th><th>Período</th><th class="n">Tamaño</th><th>Uso del máximo por registro</th></tr></thead><tbody>
 ${top.map(r=>{const pc=r.b/MAX*100;return `<tr><td>${LBL[r.k]}</td><td class="c">${esc(r.id)}</td><td class="n">${(r.b/1024).toFixed(1).replace('.',',')} KB</td><td><span class="pill ${pc>75?'bad':pc>50?'warn':'ok'}">${pc.toFixed(1).replace('.',',')}%</span></td></tr>`}).join('')||'<tr><td colspan="4" class="muted">Sin datos aún.</td></tr>'}
 </tbody></table></div><p class="muted" style="font-size:12.5px;margin:0;padding:10px 14px">El libro diario se divide solo en partes cuando un mes se llena. En compras y ventas, registra las boletas como resumen diario o mensual para no llenar el mes.</p></div>`}

/* ---- Fichas de clientes y proveedores ---- */
function vTerceros(tipo){const e=emp();if(!e)return head(tipo==='cliente'?'Clientes':'Proveedores','')+noEmp();if(!ready())return loading();
 const titulo=tipo==='cliente'?'Clientes':'Proveedores';const f=S.f.ter;const mostrarForm=!!(f&&f._v===tipo);
 const list=tercerosLista().filter(x=>x.tipo===tipo||x.tipo==='ambos').sort((a,b)=>String(a.razon||'').localeCompare(String(b.razon||'')));
 const docs=docsDe(tipo==='cliente'?'ventas':'compras');const uso={};for(const d of docs){const r=rutClean(d.rut);if(!r)continue;const u=uso[r]||(uso[r]={n:0,total:0});u.n++;u.total+=Math.abs(+d.total||0)}
 const form=mostrarForm?`<div class="sheet"><div class="sheet-h"><h2>${f.id?'Editar ficha':'Nueva ficha de '+(tipo==='cliente'?'cliente':'proveedor')}</h2></div><div class="sheet-b"><div class="form">
  <label>RUT<input id="ter-rut" data-f="ter.rut" value="${esc(f.rut?rutFmt(f.rut):'')}" placeholder="12.345.678-5"></label>
  <label class="wide">Razón social o nombre<input id="ter-razon" data-f="ter.razon" value="${esc(f.razon||'')}"></label>
  <label>Tipo<select id="ter-tipo" data-f="ter.tipo">${[['cliente','Cliente'],['proveedor','Proveedor'],['ambos','Cliente y proveedor']].map(([v,t])=>`<option value="${v}" ${f.tipo===v?'selected':''}>${t}</option>`).join('')}</select></label>
  <label>Giro<input id="ter-giro" data-f="ter.giro" value="${esc(f.giro||'')}"></label>
  <label>Contacto<input id="ter-contacto" data-f="ter.contacto" value="${esc(f.contacto||'')}"></label>
  <label>Correo<input id="ter-email" data-f="ter.email" value="${esc(f.email||'')}"></label>
  <label>Teléfono<input id="ter-telefono" data-f="ter.telefono" value="${esc(f.telefono||'')}"></label>
  <label>Dirección<input id="ter-dir" data-f="ter.direccion" value="${esc(f.direccion||'')}"></label>
  <label>Comuna<input id="ter-comuna" data-f="ter.comuna" value="${esc(f.comuna||'')}"></label>
  <label class="wide">Notas<input id="ter-notas" data-f="ter.notas" value="${esc(f.notas||'')}"></label>
 </div><p class="muted" style="font-size:12.5px;margin:10px 0 0">La ficha guarda los datos del cliente o proveedor para reutilizarlos y ordenar tus facturas y cuentas corrientes por RUT.</p>
 <div class="row" style="margin-top:12px"><button class="btn pri" data-act="ter-save">Guardar ficha</button><button class="btn ghost" data-act="ter-cancel">Cancelar</button></div></div></div>`:'';
 const cands=tercerosDesdeDocumentos();const rutsFichas=new Set(tercerosLista().map(x=>rutClean(x.rut)));const faltan=cands.filter(c=>!rutsFichas.has(c.rut)).length;
 return head(titulo,`${list.length} ficha(s) · datos del ${tipo==='cliente'?'cliente':'proveedor'} y su movimiento en facturas`,`${mostrarForm?'':`<button class="btn" data-act="ter-import" title="Crea fichas con los RUT de facturas, boletas y honorarios del SII">${faltan?`Crear desde SII (${faltan})`:'Crear desde SII'}</button><button class="btn pri" data-act="ter-new" data-tipo="${tipo}">Nueva ficha</button>`}`)+form+
 `<div class="sheet">${list.length?`<div class="scroll"><table><thead><tr><th>RUT</th><th>${tipo==='cliente'?'Cliente':'Proveedor'}</th><th>Giro</th><th>Contacto</th><th>Comuna</th><th class="n">${tipo==='cliente'?'Facturas emitidas':'Facturas recibidas'}</th><th></th></tr></thead><tbody>
 ${list.map(x=>{const u=uso[rutClean(x.rut)]||{n:0,total:0};return `<tr><td class="c mono">${rutFmt(x.rut)}</td><td><b>${esc(x.razon||'')}</b>${x.tipo==='ambos'?' <span class="pill">Cliente y proveedor</span>':''}</td><td>${esc(x.giro||'')}</td><td>${esc([x.email,x.telefono,x.contacto].filter(Boolean).join(' · '))}</td><td>${esc(x.comuna||'')}</td><td class="n">${u.n?`${u.n} · ${fmt(u.total)}`:'—'}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm" data-act="ter-edit" data-id="${x.id}" data-v="${tipo}">Editar</button>${confirmBtn('delTer:'+x.id,'Eliminar')}</div></td></tr>`}).join('')}
 </tbody></table></div>`:`<div class="empty"><h3>Sin ${tipo==='cliente'?'clientes':'proveedores'} registrados</h3><p>Crea una ficha con el RUT y los datos principales para tenerlos a mano al registrar facturas y revisar cuentas corrientes.</p></div>`}</div>`}
