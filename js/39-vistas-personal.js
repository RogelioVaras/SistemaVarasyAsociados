/* Partida Doble · Vistas: trabajadores y remuneraciones. */
/* Panel de importación masiva de trabajadores: archivo CSV o pegado, con plantilla descargable. */
function vTrabImp(){const r=S.f.trabImp;
 const res=r?`<div class="note${r.errores&&r.errores.length?' warn':''}" style="margin-top:10px"><b>${r.ok} trabajador(es) importado(s)</b>${r.omitidos?` · ${r.omitidos} omitido(s) por RUT ya registrado`:''}${r.errores&&r.errores.length?` · ${r.errores.length} fila(s) con errores:<br>${r.errores.slice(0,10).map(x=>`Fila ${x.fila}: ${esc(x.motivo)}`).join('<br>')}${r.errores.length>10?'<br>…':''}`:''}</div>`:'';
 return `<div class="sheet"><div class="sheet-h"><h2>Importar trabajadores</h2><span class="sub">CSV con encabezados, separado por punto y coma</span></div><div class="sheet-b">
  <div class="row" style="margin-bottom:8px;flex-wrap:wrap;gap:8px"><input type="file" accept=".csv,.txt" id="imp-file-trab" data-file="trab"><span class="muted">o pega el contenido abajo</span><button class="btn sm ghost" data-act="trab-plantilla">Descargar plantilla CSV</button></div>
  <textarea id="imp-txt-trab" data-imp="trab" spellcheck="false" placeholder="${esc(TRAB_CSV_EJEMPLO.split('\r\n')[0])}">${esc(S.imp.trab||'')}</textarea>
  <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><button class="btn pri" data-act="trab-imp">Importar trabajadores</button><span class="muted">Obligatorias: RUT, Nombre completo y Sueldo base mensual. Las demás usan los valores por defecto del formulario. Se omiten los RUT ya registrados.</span></div>
  ${res}</div></div>`;}
function vTrabajadores(){const e=emp();if(!e)return head('Trabajadores','')+noEmp();if(!ready())return loading();
 const P=prevP();const ts=trabajadores().slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));const f=S.f.trab;
 const sel=(id,key,opts,val)=>`<select id="${id}" data-f="trab.${key}">${opts.map(([v,t])=>`<option value="${v}" ${String(val)===String(v)?'selected':''}>${t}</option>`).join('')}</select>`;
 const form=f?`<div class="sheet"><div class="sheet-h"><h2>${f.id?'Editar trabajador':'Nuevo trabajador'}</h2></div><div class="sheet-b"><div class="form">
  <label>RUT<input id="tf-rut" data-f="trab.rut" value="${esc(f.rut)}"></label><label class="wide">Nombre completo<input id="tf-nom" data-f="trab.nombre" value="${esc(f.nombre)}"></label>
  <label class="wide">Correo<input id="tf-mail" type="email" data-f="trab.email" value="${esc(f.email||'')}" placeholder="trabajador@correo.cl" autocomplete="off"><span class="sub" style="text-transform:none;letter-spacing:0;font-size:12px">Se usa para enviarle su liquidación</span></label>
  <label>Cargo<input id="tf-cargo" data-f="trab.cargo" value="${esc(f.cargo)}"></label><label>Fecha de ingreso<input type="date" id="tf-ing" data-f="trab.ingreso" value="${esc(f.ingreso)}"></label>
  <label>Fecha de término<input type="date" id="tf-ter" data-f="trab.termino" value="${esc(f.termino||'')}"></label>
  <label>Contrato${sel('tf-con','contrato',[['indefinido','Indefinido'],['plazo_fijo','Plazo fijo u obra']],f.contrato)}</label>
  <label>Jornada semanal (horas)<input id="tf-jor" class="num" data-f="trab.jornada" value="${esc(f.jornada)}" inputmode="numeric"></label>
  <label>Sueldo base mensual<input id="tf-sue" class="num" data-f="trab.sueldo" value="${esc(f.sueldo)}" inputmode="numeric"></label>
  <label>Gratificación${sel('tf-gra','grat',[['art50','Art. 50 (25% con tope)'],['ninguna','No paga mensual']],f.grat)}</label>
  <label>AFP${sel('tf-afp','afp',Object.keys(P.afp).map(a=>[a,`${a} (${String(P.afp[a]).replace('.',',')}%)`]),f.afp)}</label>
  <label>Salud${sel('tf-sal','salud',[['fonasa','Fonasa'],['isapre','Isapre']],f.salud)}</label>
  ${f.salud==='isapre'?`<label>Isapre<input id="tf-isa" data-f="trab.isapre" value="${esc(f.isapre||'')}"></label><label>Plan pactado (UF)<input id="tf-plan" class="num" data-f="trab.planUF" value="${esc(f.planUF||'')}" inputmode="decimal"></label>`:''}
  <label>Colación mensual<input id="tf-col" class="num" data-f="trab.colacion" value="${esc(f.colacion)}" inputmode="numeric"></label>
  <label>Movilización mensual<input id="tf-mov" class="num" data-f="trab.movilizacion" value="${esc(f.movilizacion)}" inputmode="numeric"></label>
  <label>Cargas familiares<input id="tf-car" class="num" data-f="trab.cargas" value="${esc(f.cargas)}" inputmode="numeric"></label>
  <label>Tramo asignación familiar${sel('tf-tra','tramo',[['','Automático según renta'],['A','Tramo A'],['B','Tramo B'],['C','Tramo C'],['D','Tramo D (sin monto)']],f.tramo||'')}</label>
 </div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="trab-save">Guardar trabajador</button><button class="btn ghost" data-act="trab-cancel">Cancelar</button></div></div></div>`:'';
 return head('Trabajadores',`${ts.length} fichas · jornada máxima legal ${jornadaMaxAnio(S.anio)} h semanales en ${S.anio} (Ley 40 horas) · ${esc(e.razon)}`,f?'':`<button class="btn ${S.showImp.trab?'pri':''}" data-act="trab-imp-toggle">${S.showImp.trab?'Cerrar importación':'Importar trabajadores'}</button><button class="btn pri" data-act="trab-new">Nuevo trabajador</button>`)+(S.showImp.trab&&!f?vTrabImp():'')+form+
 `<div class="sheet">${ts.length?`<div class="scroll"><table><thead><tr><th>RUT</th><th>Nombre</th><th>Correo</th><th>Cargo</th><th>Contrato</th><th>Ingreso</th><th class="n">Sueldo base</th><th>AFP</th><th>Salud</th><th></th></tr></thead><tbody>
 ${ts.map(t=>`<tr><td class="c">${rutFmt(t.rut)}</td><td><b>${esc(t.nombre)}</b>${t.termino?` <span class="pill">Término ${fd(t.termino)}</span>`:''}</td><td class="c" style="font-size:12px">${t.email?esc(t.email):'<span class="pill warn">Sin correo</span>'}</td><td>${esc(t.cargo)}</td><td>${t.contrato==='plazo_fijo'?'Plazo fijo':'Indefinido'}</td><td class="c">${fd(t.ingreso)}</td><td class="n">${fmt(t.sueldo)}</td><td>${esc(t.afp)}</td><td>${t.salud==='isapre'?esc(t.isapre||'Isapre')+` (${String(t.planUF||0).replace('.',',')} UF)`:'Fonasa'}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm" data-act="trab-edit" data-id="${t.id}">Editar</button>${confirmBtn('delTrab:'+t.id,'Eliminar')}</div></td></tr>`).join('')}
 </tbody></table></div>`:`<div class="empty"><h3>Sin trabajadores</h3><p>Crea una ficha por trabajador para calcular sus liquidaciones.</p></div>`}</div>`}

function vParamRemu(ym){const P=prevP();const open=S.showImp.param;
 const rev=((S.ind||{}).auto||{}).prevRevisado||{};const revOk=+rev.anio===+S.anio;
 const r=S.f.ind;const cs=(r&&indSirve(r,ym))?indCambiosAnio(r.meses,S.ind):null;
 return `<div class="sheet"><div class="sheet-h"><h2>Parámetros previsionales</h2><div class="row"><span class="sub">UF ${ufMes(ym)?fmt(ufMes(ym)):'<span class="pill bad">falta</span>'} · UTM ${utm(ym)?fmt(utm(ym)):'<span class="pill bad">falta</span>'} · aporte empleador ${String(P.reforma).replace('.',',')}% · ${revOk?`<span class="pill ok" title="${esc(String(rev.fecha||'').slice(0,10)+(rev.por?' · '+rev.por:''))}">Revisados ${esc(String(rev.anio))}</span>`:'<span class="pill warn">Sin revisar en '+S.anio+'</span>'}</span>${S.ro?'':`<button class="btn sm" data-act="ind-traer">Traer UF y UTM</button>`}<button class="btn sm" data-act="imp-toggle" data-k="param">${open?'Ocultar':'Editar'}</button></div></div>
 ${cs?`<div class="sheet-b"><div class="note"><b>Encontrado en ${esc(r.fuente)}</b><br>${r.uf?`UF del último día del mes, al ${fd(r.uf.fecha)}: <b>${indUfTxt(r.uf.valor)}</b>`:'UF: no publicada para este mes'} · ${r.utm?`UTM del mes: <b>${fmt(r.utm.valor)}</b>`:'UTM: no publicada para este mes'}
  ${cs.length?`<br><b>${cs.length} valor(es) del año ${esc(String(r.anio))} por guardar</b> (faltan o cambiaron): ${cs.slice(0,8).map(c=>`${c.nombre} ${esc(mesYmTxt(c.ym))} ${c.antes==null?'(falta)':fmt(c.antes)+' → '+fmt(c.despues)}`).join(' · ')}${cs.length>8?' …':''}<div class="row" style="margin-top:8px"><button class="btn pri sm" data-act="ind-aplicar">Guardar UF y UTM del año</button><button class="btn sm ghost" data-act="ind-descartar">Descartar</button></div>`:`<br>La UF y la UTM del año ya están al día.<div class="row" style="margin-top:8px"><button class="btn sm ghost" data-act="ind-descartar">Cerrar</button></div>`}</div></div>`:''}
 ${open?`<div class="sheet-b"><div class="form">
  <label>UF del último día del mes<input class="num" id="pp-uf" data-save="uf" data-key="${ym}" value="${esc(String(ufMes(ym)||'').replace('.',','))}" inputmode="decimal"></label>
  <label>UTM del mes<input class="num" id="pp-utm" data-save="utm" data-key="${ym}" value="${utm(ym)||''}" inputmode="numeric"></label>
  ${[['imm','Ingreso mínimo mensual'],['topeAFP','Tope imponible AFP y salud (UF)'],['topeAFC','Tope seguro de cesantía (UF)'],['reforma','Aporte empleador reforma, incluye SIS (%)'],['mutual','Mutual de seguridad (%)'],['afcTrab','Cesantía trabajador indefinido (%)'],['afcEmp','Cesantía empleador indefinido (%)'],['afcFijo','Cesantía empleador plazo fijo (%)'],['jornada','Jornada por defecto (horas)'],['recargoHE','Recargo horas extra (%)'],['desviosPct','Aviso de variación entre meses (%)']].map(([k,t])=>`<label>${t}<input class="num" id="pp-${k}" data-save="prev" data-key="${k}" value="${esc(String(P[k]).replace('.',','))}" inputmode="decimal"></label>`).join('')}
  ${Object.keys(P.afp).map(a=>`<label>AFP ${a} (% trabajador)<input class="num" id="pp-afp-${a}" data-save="prevafp" data-key="${a}" value="${esc(String(P.afp[a]).replace('.',','))}" inputmode="decimal"></label>`).join('')}
 </div><div class="row" style="margin-top:10px;flex-wrap:wrap;align-items:center">${S.ro?'':`<button class="btn ${revOk?'':'pri'}" data-act="prev-revisar">${revOk?'Volver a confirmar parámetros':'Confirmar parámetros revisados'}</button>`}<span class="muted">${revOk?`Revisados el ${fd(String(rev.fecha||'').slice(0,10))}${rev.por?' por '+esc(rev.por):''}`:`Aún no confirmas los parámetros de ${S.anio}`}</span></div>
 <p class="muted" style="font-size:12.5px;margin:10px 0 0">Valores de referencia cargados de los indicadores de Previred publicados en 2026. Revísalos cada mes: los topes en UF, la tasa del SIS y el aporte del empleador cambian. Jornada máxima legal en ${S.anio}: ${jornadaMaxAnio(S.anio)} horas semanales (Ley 40 horas). Cada cambio queda en el Historial de cambios.</p></div>`:''}</div>`}

function vRemu(){const e=emp();if(!e)return head('Remuneraciones','')+noEmp();if(!ready())return loading();if(!S.mes)return head('Remuneraciones','')+needMes();
 const ym=ymSel();const doc=S.remu[ym]||{};const liqs=(doc.liqs||[]).slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));const T=totRemu(liqs);
 const ex=asientos().find(a=>a.origen&&a.origen.kind==='remu'&&a.origen.ym===ym);const desact=ex&&liqs.length&&Math.round(sum(ex.lineas,l=>l.debe))!==Math.round(T.hab-T.asig+T.aportes);
 const f=S.f.liq;const sinTrab=!trabajadores().length;const lock=bloq(ym);
 const det=S.liqVer?liqs.find(l=>l.tid===S.liqVer):null;
 const edit=f?`<div class="sheet"><div class="sheet-h"><h2>Datos del mes · ${esc(f.nombre)}</h2></div><div class="sheet-b"><div class="form">
  ${[['dias','Días trabajados'],['hx','Horas extra'],['bonos','Bonos imponibles'],['otrosNoImp','Otros haberes no imponibles'],['anticipos','Anticipos'],['otrosDesc','Otros descuentos']].map(([k,t])=>`<label>${t}<input class="num" id="lf-${k}" data-f="liq.${k}" value="${esc(f[k]??'')}" inputmode="decimal"></label>`).join('')}
 </div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="liq-save">Recalcular y guardar</button><button class="btn ghost" data-act="liq-cancel">Cancelar</button></div></div></div>`:'';
 const detH=det?(()=>{const c=det.c;const R=(t,v,b)=>v?`<tr${b?' class="sub"':''}><td>${t}</td><td class="n">${fmt(v)}</td></tr>`:'';
  return `<div class="sheet"><div class="sheet-h"><h2>Liquidación · ${esc(det.nombre)}</h2><div class="row"><span class="sub">${rutFmt(det.rut)} · ${esc(det.cargo)} · ${c.dias} días</span>${canDl()?`<button class="btn sm" data-act="pdf" data-what="liq" data-id="${det.tid}">PDF</button>`:''}<button class="btn sm ghost" data-act="liq-cerrar">Cerrar</button></div></div>
  <div class="grid2" style="padding:14px"><div class="scroll"><table><tbody><tr class="sub"><td>Haberes imponibles</td><td></td></tr>${R('Sueldo base proporcional',c.prop)}${R(`Horas extra (${det.hx})`,c.hx)}${det.hx?`<tr><td class="muted" style="font-size:11.5px">${det.hx} h × ${fmt(c.vh||0)} por hora × ${(1+(+c.recargo||50)/100).toFixed(2).replace('.',',')} (jornada ${c.jornada||''} h, recargo ${c.recargo==null?50:c.recargo}%)</td><td></td></tr>`:''}${R('Bonos',c.bonos)}${R('Gratificación legal',c.grat)}${R('Total imponible',c.imp,1)}${det.licencias&&det.licencias.dias?`<tr><td class="muted" style="font-size:11.5px">Licencias/ausencias del mes: ${det.licencias.dias} día(s) descontados de los días trabajados</td><td></td></tr>`:''}
  <tr class="sub"><td>Haberes no imponibles</td><td></td></tr>${R('Colación',c.col)}${R('Movilización',c.mov)}${R(`Asignación familiar (tramo ${c.tramo})`,c.asig)}${R('Otros',c.onI)}<tr class="tot"><td>Total haberes</td><td class="n">${fmt(c.hab)}</td></tr></tbody></table></div>
  <div class="scroll"><table><tbody><tr class="sub"><td>Descuentos</td><td></td></tr>${R(`AFP ${det.afp} (${String(c.afpT).replace('.',',')}%)`,c.afp)}${R(`Salud ${det.salud}`,c.leg)}${R('Adicional de salud',c.adic)}${R('Seguro de cesantía',c.afcT)}${R('Impuesto único',c.iu)}${R('Anticipos',c.ant)}${R('Otros descuentos',c.od)}
  <tr class="sub"><td>Total descuentos</td><td class="n">${fmt(c.desc)}</td></tr><tr class="tot"><td>Líquido a pagar</td><td class="n">${fmt(c.liq)}</td></tr>
  <tr><td class="muted">Aportes del empleador (reforma ${fmt(c.ref)} · cesantía ${fmt(c.afcE)} · mutual ${fmt(c.mut)})</td><td class="n muted">${fmt(c.aportes)}</td></tr><tr><td class="muted">Costo total empresa</td><td class="n muted">${fmt(c.costo)}</td></tr></tbody></table></div></div></div>`})():'';
 const inst={};for(const l of liqs){const a='AFP '+l.afp;inst[a]=(inst[a]||0)+l.c.afp+l.c.ref;const s=l.salud;inst[s]=(inst[s]||0)+l.c.salud;inst['Seguro de cesantía (AFC)']=(inst['Seguro de cesantía (AFC)']||0)+l.c.afcT+l.c.afcE;inst['Mutual de seguridad']=(inst['Mutual de seguridad']||0)+l.c.mut}
 const dj=dj1887(S.anio);
 const chk=remuChecklist(ym);const chkMal=chk.filter(x=>!x.ok);const desv=remuDesvios(ym);
 const prevRev=(((S.ind||{}).auto||{}).prevRevisado||{});const avisosParam=[];
 if(!ufMes(ym))avisosParam.push('falta la UF de '+mesYmTxt(ym));
 if(!utm(ym))avisosParam.push('falta la UTM de '+mesYmTxt(ym));
 if(+prevRev.anio!==+S.anio)avisosParam.push('los parámetros previsionales no se han revisado en '+S.anio);
 const avisos=(avisosParam.length?`<div class="note warn" style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><span><b>Parámetros:</b> ${esc(avisosParam.join(' · '))}.${(!ufMes(ym)||!utm(ym))?' Tráelos de mindicador o ingrésalos en Parámetros previsionales.':''}</span><span class="row">${(!ufMes(ym)||!utm(ym))&&!S.ro?`<button class="btn sm" data-act="ind-traer">Traer UF y UTM</button>`:''}<button class="btn sm" data-act="param-abrir">Revisar parámetros</button></span></div>`:'')+
  (desv.length?`<div class="note warn"><b>Variaciones respecto de los meses anteriores (umbral ${esc(String(prevP().desviosPct))}%)</b><br>${desv.map(x=>esc(x.txt)).join('<br>')}</div>`:'');
 const chkHTML=`<div class="sheet"><div class="sheet-h"><div><h2>Revisión previa al cierre · ${esc(mesYmTxt(ym))}</h2><span class="sub">${chkMal.length?`${chkMal.length} punto(s) por revisar antes de cerrar el mes`:'Sin puntos pendientes para cerrar el mes'}</span></div><span class="pill ${chkMal.length?'warn':'ok'}">${chkMal.length?chkMal.length+' por revisar':'Todo listo'}</span></div><div class="scroll"><table><tbody>${chk.map(x=>`<tr><td style="width:62px">${x.ok?'<span class="pill ok">OK</span>':'<span class="pill warn">Revisar</span>'}</td><td>${esc(x.txt)}${x.det?`<br><span class="muted" style="font-size:11.5px">${esc(x.det)}</span>`:''}</td></tr>`).join('')}</tbody></table></div></div>`;
 const hePanel=S.showImp.he?`<div class="sheet"><div class="sheet-h"><h2>Cargar horas extra del mes</h2><span class="sub">${esc(perTxt())}</span></div><div class="sheet-b"><p class="muted" style="font-size:12.5px;margin:0 0 8px">Pega las horas extra por trabajador, una línea por RUT con el formato RUT;Horas extra. Se recalculan las liquidaciones del mes respetando los días trabajados.</p><textarea data-imp="he" spellcheck="false" placeholder="12.345.678-5;4">${esc(S.imp.he||'')}</textarea><div class="row" style="margin-top:10px"><button class="btn pri" data-act="he-cargar">Aplicar horas extra</button><button class="btn ghost" data-act="he-toggle">Cancelar</button></div></div></div>`:'';
 return head('Remuneraciones',`${esc(perTxt())} · ${liqs.length} liquidaciones${ex?` · centralizada en asiento N°${ex.numero}`:''}`,`${expBtns('remu')}${lock?'<span class="pill">Período cerrado</span>':`<button class="btn" data-act="remu-calc" ${sinTrab?'disabled':''}>${liqs.length?'Recalcular liquidaciones':'Calcular liquidaciones'}</button><button class="btn pri" data-act="remu-cerrar" ${sinTrab?'disabled':''}>Cerrar mes de remuneraciones</button>`}${liqs.length?`<a class="btn" href="#remu-central">Centralización de remuneraciones</a><button class="btn ${S.showImp.he?'pri':''}" data-act="he-toggle">${S.showImp.he?'Cerrar horas extra':'Cargar horas extra'}</button>`:''}`)+
 (sinTrab?`<div class="note warn">Primero crea las fichas en <a href="#trabajadores">Trabajadores</a>.</div>`:'')+(desact?'<div class="note warn">Las liquidaciones cambiaron después de centralizar. Actualiza el asiento en <a href="#remu-central">Centralización de remuneraciones</a>.</div>':'')+
 vParamRemu(ym)+edit+detH+hePanel+avisos+chkHTML+
 `<div class="kpis"><div class="kpi"><span>Total haberes</span><b>${fmt(T.hab||0)}</b></div><div class="kpi"><span>Líquido a pagar</span><b>${fmt(T.liq||0)}</b></div><div class="kpi"><span>Impuesto único (cód. 48)</span><b>${fmt(T.iu||0)}</b><small>Se suma solo al F29</small></div><div class="kpi"><span>Costo empresa</span><b>${fmt(T.costo||0)}</b><small>Aportes ${fmt(T.aportes||0)}</small></div></div>
 <div class="sheet">${liqs.length?`<div class="scroll"><table><thead><tr><th>Trabajador</th><th class="n">Días</th><th class="n">Imponible</th><th class="n">No imp.</th><th class="n">AFP</th><th class="n">Salud</th><th class="n">Cesantía</th><th class="n">Imp. único</th><th class="n">Otros desc.</th><th class="n">Líquido</th><th class="n">Costo</th><th></th></tr></thead><tbody>
 ${liqs.map(l=>{const c=l.c;return `<tr class="click${S.liqVer===l.tid?' picked':''}" data-act="liq-ver" data-id="${l.tid}"><td><b>${esc(l.nombre)}</b><br><span class="c">${rutFmt(l.rut)}</span></td><td class="n">${c.dias}</td><td class="n">${fmt(c.imp)}</td><td class="n">${fz(c.noImp)}</td><td class="n">${fmt(c.afp)}</td><td class="n">${fmt(c.salud)}</td><td class="n">${fz(c.afcT)}</td><td class="n">${fz(c.iu)}</td><td class="n">${fz(c.ant+c.od)}</td><td class="n"><b>${fmt(c.liq)}</b></td><td class="n">${fmt(c.costo)}</td><td>${lock?'':`<div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm" data-act="liq-edit" data-id="${l.tid}">Datos del mes</button>${confirmBtn('delLiq:'+l.tid,'Quitar')}</div>`}</td></tr>`}).join('')}
 <tr class="tot"><td>Totales</td><td></td><td class="n">${fmt(T.imp)}</td><td class="n">${fmt(T.noImp)}</td><td class="n">${fmt(T.afp)}</td><td class="n">${fmt(T.salud)}</td><td class="n">${fmt(T.afcT)}</td><td class="n">${fmt(T.iu)}</td><td class="n">${fmt(T.ant+T.od)}</td><td class="n">${fmt(T.liq)}</td><td class="n">${fmt(T.costo)}</td><td></td></tr></tbody></table></div>`:`<div class="empty"><h3>Sin liquidaciones en ${esc(perTxt())}</h3><p>Usa “Calcular liquidaciones” para generarlas desde las fichas.</p></div>`}</div>
 ${liqs.length?`<div class="sheet"><div class="sheet-h"><h2>Pago de cotizaciones por institución</h2><span class="sub">Previred, incluye aportes del empleador</span></div><div class="scroll"><table><tbody>${Object.entries(inst).filter(([,v])=>v).map(([k,v])=>`<tr><td>${esc(k)}</td><td class="n">${fmt(v)}</td></tr>`).join('')}${T.asig?`<tr><td>(−) Asignación familiar a recuperar</td><td class="n">${fmt(-T.asig)}</td></tr>`:''}<tr class="tot"><td>Total a pagar</td><td class="n">${fmt(sum(Object.values(inst),v=>v)-T.asig)}</td></tr></tbody></table></div></div>`:''}
 <div class="sheet"><div class="sheet-h"><h2>Resumen para la DJ 1887 · año ${S.anio}</h2>${csvBtn('dj1887')}</div>${dj.length?`<div class="scroll"><table><thead><tr><th>RUT</th><th>Nombre</th>${MESES.map(m=>`<th class="n">${m.slice(0,3)}</th>`).join('')}<th class="n">Renta neta</th><th class="n">Imp. único</th></tr></thead><tbody>
 ${dj.map(g=>`<tr><td class="c">${rutFmt(g.rut)}</td><td>${esc(g.nombre)}</td>${g.mes.map(v=>`<td class="n">${fz(v)}</td>`).join('')}<td class="n">${fmt(g.trib)}</td><td class="n"><b>${fmt(g.iu)}</b></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Sin liquidaciones en el año.</div>'}</div>`}


/* Centralización de remuneraciones: pantalla propia para generar (o actualizar) el comprobante
   contable del mes. Remuneraciones solo calcula y revisa las liquidaciones. */
function remuCentAnio(){const y=String(S.anio);const rows=[];
 for(let m=1;m<=12;m++){const ym=`${y}-${pad(m)}`;const liqs=((S.remu[ym]||{}).liqs||[]);if(!liqs.length)continue;
  const ex=asientos().find(a=>a.origen&&a.origen.kind==='remu'&&a.origen.ym===ym);
  rows.push({m,liqs,liq:sum(liqs,l=>+((l.c||{}).liq)||0),ex})}
 if(!rows.length)return'';
 return `<div class="sheet"><div class="sheet-h"><h2>Centralizaciones del año ${y}</h2><span class="sub">${rows.filter(r=>r.ex).length} de ${rows.length} mes(es) con asiento</span></div><div class="scroll"><table><thead><tr><th>Mes</th><th class="n">Liquidaciones</th><th class="n">Líquido</th><th>Asiento</th></tr></thead><tbody>
 ${rows.map(r=>`<tr><td>${MESES[r.m-1]}</td><td class="n">${r.liqs.length}</td><td class="n">${fmt(r.liq)}</td><td>${r.ex?`N°${r.ex.numero} <span class="muted">· ${fd(r.ex.fecha)}</span>`:'<span class="pill">Pendiente</span>'}</td></tr>`).join('')}
 </tbody></table></div></div>`}
function vRemuCentral(){const e=emp();const Ti='Centralización de remuneraciones';
 if(!e)return head(Ti,'')+noEmp();if(!ready())return loading();
 const selMes=`<label class="fl">Período<select id="rc-mes" data-top="mes"><option value="0"${!S.mes?' selected':''}>Elige un mes…</option>${MESES.map((m,i)=>`<option value="${i+1}"${S.mes===i+1?' selected':''}>${m} ${S.anio}</option>`).join('')}</select></label>`;
 if(!S.mes)return head(Ti,`Año ${S.anio} · elige el mes que quieres centralizar`,selMes)+
  `<div class="sheet"><div class="empty"><h3>Sin período elegido</h3><p>La centralización se hace mes a mes: elige el mes en el selector y aparecerán sus liquidaciones.</p></div></div>`+remuCentAnio();
 const ym=ymSel();const liqs=((S.remu[ym]||{}).liqs||[]).slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));
 const lock=bloq(ym);const ex=asientos().find(a=>a.origen&&a.origen.kind==='remu'&&a.origen.ym===ym);
 if(!liqs.length)return head(Ti,`${esc(perTxt())} · sin liquidaciones`,selMes)+
  `<div class="sheet"><div class="empty"><h3>No hay liquidaciones en ${esc(perTxt())}</h3><p>Primero se calculan en <a href="#remu">Remuneraciones</a>; después vuelves aquí a generar el asiento.</p></div></div>`+remuCentAnio();
 const T=totRemu(liqs);const a=asientoRemu(ym,liqs,ex);const D=sum(a.lineas,l=>+l.debe||0),H=sum(a.lineas,l=>+l.haber||0);
 const dif=ex?Math.round(sum(ex.lineas,l=>+l.debe||0))-Math.round(D):0;
 const estado=!ex?'<span class="pill">Pendiente</span>':dif?'<span class="pill warn">Asiento N°'+ex.numero+' desactualizado</span>':'<span class="pill ok">Asiento N°'+ex.numero+'</span>';
 const accion=lock?'<span class="pill">Período cerrado</span>':`<button class="btn pri" data-act="remu-cent">${ex?'Actualizar asiento':'Generar asiento'}</button>${ex?`<button class="btn" data-act="ed-pdf" data-id="${ex.id}">Asiento en PDF</button>`:''}`;
 const cot=T.afp+T.salud+T.afcT;
 return head(Ti,`${esc(perTxt())} · ${liqs.length} liquidaciones · ${estado}`,selMes+accion)+
  (dif?'<div class="note warn">Las liquidaciones cambiaron después de centralizar: el asiento actual no coincide con los totales de este mes. Usa “Actualizar asiento”.</div>':'')+
  `<div class="kpis"><div class="kpi"><span>Total haberes</span><b>${fmt(T.hab||0)}</b></div><div class="kpi"><span>Líquido a pagar</span><b>${fmt(T.liq||0)}</b><small>${liqs.length} trabajador(es)</small></div><div class="kpi"><span>Cotizaciones descontadas</span><b>${fmt(cot)}</b><small>AFP, salud y cesantía</small></div><div class="kpi"><span>Costo empresa</span><b>${fmt(T.costo||0)}</b><small>Aportes ${fmt(T.aportes||0)}</small></div></div>`+
  `<div class="sheet"><div class="sheet-h"><div><h2>Asiento de centralización</h2><span class="sub">Fecha ${fd(a.fecha)} · ${esc(a.glosa)}</span></div>${estado}</div><div class="scroll"><table><thead><tr><th>Código</th><th>Cuenta</th><th class="n">Debe</th><th class="n">Haber</th></tr></thead><tbody>
  ${a.lineas.map(l=>`<tr><td class="c">${l.cuenta}</td><td>${esc(ctaNom(l.cuenta))}</td><td class="n">${fz(l.debe)}</td><td class="n">${fz(l.haber)}</td></tr>`).join('')}
  <tr class="tot"><td></td><td>Totales ${Math.round(D)===Math.round(H)?'<span class="pill ok">Cuadra</span>':'<span class="pill bad">No cuadra</span>'}</td><td class="n">${fmt(D)}</td><td class="n">${fmt(H)}</td></tr></tbody></table></div></div>`+
  `<div class="sheet"><div class="sheet-h"><h2>Liquidaciones que se centralizan</h2><span class="sub">Se toma el mes completo: haberes, cotizaciones y líquido de cada trabajador</span></div><div class="scroll"><table><thead><tr><th>Trabajador</th><th class="n">Días</th><th class="n">Haberes</th><th class="n">Cotizaciones</th><th class="n">Líquido</th><th class="n">Costo</th></tr></thead><tbody>
  ${liqs.map(l=>{const c=l.c||{};return `<tr><td><b>${esc(l.nombre)}</b><br><span class="c">${rutFmt(l.rut)}</span></td><td class="n">${c.dias||0}</td><td class="n">${fmt(c.hab)}</td><td class="n">${fmt(c.afp+c.salud+c.afcT)}</td><td class="n"><b>${fmt(c.liq)}</b></td><td class="n">${fmt(c.costo)}</td></tr>`}).join('')}
  <tr class="tot"><td>Totales</td><td></td><td class="n">${fmt(T.hab)}</td><td class="n">${fmt(cot)}</td><td class="n">${fmt(T.liq)}</td><td class="n">${fmt(T.costo)}</td></tr></tbody></table></div></div>`+
  remuCentAnio();
}

/* Enviar liquidaciones de sueldo: manda el PDF de cada liquidación al correo del trabajador
   con la función de Supabase. Muestra quién tiene correo y el estado de cada envío. */
function vEnvLiq(){const e=emp();const Ti='Enviar liquidaciones de sueldo';
 if(!e)return head(Ti,'')+noEmp();if(!ready())return loading();
 const rv=e.remuEnvio||{};const openC=!!S.showImp.remuEnv;const rvf=S.f.remuEnv||{};const diaSel=+String(rvf.dia!==undefined?rvf.dia:(rv.dia??5));
 const cfgBtn=`<button class="btn" data-act="remu-env-cfg">${openC?'Cerrar programación':'Programar envío'}</button>`;
 const cfgSheet=openC?`<div class="sheet"><div class="sheet-h"><h2>Envío automático de liquidaciones</h2><span class="sub">${rv.activo?`Activo · día ${rv.dia} de cada mes${rv.ultimoEnvio?` · último envío: ${esc(rv.ultimoEnvio)}`:''}${rv.ultimoIntento&&rv.ultimoEstado==='error'?' · último intento con error':''}`:'Desactivado'}</span></div><div class="sheet-b">
  <p class="muted" style="margin:0 0 10px;font-size:12.5px">El día elegido de cada mes se arma el PDF de cada liquidación del mes anterior y se envía por correo a los trabajadores que tengan correo en su ficha.${rv.enviadas!=null?` Último envío automático: ${rv.enviadas} enviada(s)${rv.sinCorreo?`, ${rv.sinCorreo} sin correo`:''}.`:''}</p>
  <div class="form"><label>Día del mes<select id="rv-dia" data-f="remuEnv.dia">${Array.from({length:28},(_,i)=>i+1).map(d=>`<option value="${d}" ${diaSel===d?'selected':''}>${d}</option>`).join('')}</select></label></div>
  <div class="row" style="margin-top:10px"><button class="btn pri" data-act="remu-env-save">Guardar y activar</button>${rv.activo?confirmBtn('remuEnvioQuitar','Desactivar'):''}</div>
  ${rv.ultimoError?`<div class="note warn" style="margin-top:10px">${esc(rv.ultimoError)}</div>`:''}</div></div>`:'';
 const selMes=`<label class="fl">Período<select id="el-mes" data-top="mes"><option value="0"${!S.mes?' selected':''}>Elige un mes…</option>${MESES.map((m,i)=>`<option value="${i+1}"${S.mes===i+1?' selected':''}>${m} ${S.anio}</option>`).join('')}</select></label>`;
 if(!S.mes)return head(Ti,`Año ${S.anio} · elige el mes de las liquidaciones`,selMes+cfgBtn)+cfgSheet+
  `<div class="sheet"><div class="empty"><h3>Sin período elegido</h3><p>Las liquidaciones se envían mes a mes: elige el mes y aparecerán los trabajadores con su correo.</p></div></div>`;
 const ym=ymSel();const liqs=((S.remu[ym]||{}).liqs||[]).slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));
 if(!liqs.length)return head(Ti,`${esc(perTxt())} · sin liquidaciones`,selMes+cfgBtn)+cfgSheet+
  `<div class="sheet"><div class="empty"><h3>No hay liquidaciones en ${esc(perTxt())}</h3><p>Primero se calculan en <a href="#remu">Remuneraciones</a>.</p></div></div>`;
 const trab=Object.fromEntries(trabajadores().map(t=>[t.id,t]));
 const env=enviosDe(ym);const listo=correoListo();
 const conMail=liqs.filter(l=>emailOk((trab[l.tid]||{}).email));
 const sinMail=liqs.length-conMail.length;const enviadas=liqs.filter(l=>(env[l.tid]||{}).ok).length;
 const armado=S.confirm==='envTodos';
 const botonTodos=conMail.length&&listo
  ?`<button class="btn ${armado?'danger armed':'pri'}" data-confirm="envTodos">${armado?'Confirmar envío a todos':`Enviar a todos (${conMail.length})`}</button>`
  :`<button class="btn pri" disabled>Enviar a todos (${conMail.length})</button>`;
 const acciones=selMes+cfgBtn+(listo&&conMail.length?`<button class="btn" data-act="env-prueba" title="Manda la primera liquidación a tu propio correo">Enviar prueba a mi correo</button>`:'')+botonTodos;
 const filas=liqs.map(l=>{const t=trab[l.tid]||{};const mail=String(t.email||'').trim();const ev=env[l.tid];
  let estado='<span class="pill">Sin enviar</span>';
  if(ev&&ev.ok)estado=`<span class="pill ok">Enviado ${fd(String(ev.t).slice(0,10))} ${new Date(ev.t).toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'})}</span> <span class="muted">a ${esc(ev.email||'')}</span>`;
  else if(ev&&!ev.ok)estado=`<span class="pill bad">Falló el envío</span> <span class="muted">${esc(String(ev.error||'').slice(0,70))}</span>`;
  const boton=emailOk(mail)&&listo?`<button class="btn sm pri" data-act="env-uno" data-id="${l.tid}">Enviar</button>`:'';
  return `<tr><td><b>${esc(l.nombre)}</b><br><span class="c">${rutFmt(l.rut)}</span></td><td class="c">${emailOk(mail)?esc(mail):'<span class="pill warn">Falta correo</span>'}</td><td class="n">${fmt((l.c||{}).liq)}</td><td>${estado}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap">${boton}</div></td></tr>`}).join('');
 return head(Ti,`${esc(perTxt())} · ${liqs.length} liquidaciones · ${enviadas} enviada(s)`,acciones)+cfgSheet+
  (listo?'':'<div class="note warn">El envío por correo necesita la sesión en la nube. Entra con tu cuenta y vuelve a esta pantalla.</div>')+
  (sinMail?`<div class="note warn">${sinMail} trabajador(es) sin correo guardado. Complétalo en <a href="#trabajadores">Trabajadores</a> y vuelve aquí.</div>`:'')+
  `<div class="sheet"><div class="scroll"><table><thead><tr><th>Trabajador</th><th>Correo</th><th class="n">Líquido</th><th>Estado</th><th></th></tr></thead><tbody>${filas}</tbody></table></div></div>`+
  `<p class="muted" style="font-size:12.5px;padding:0 4px">Cada envío va desde Notificaciones@vyasociados.cl con el PDF de la liquidación adjunto, y queda registrado aquí y en el historial de cambios.</p>`;
}
