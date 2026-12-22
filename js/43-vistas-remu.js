/* Partida Doble · Vistas de remuneraciones (bloque 2): Vacaciones, Finiquitos, Licencias y Costo laboral. */
function vVacaciones(){
 const e=emp();if(!e)return head('Vacaciones','')+noEmp();if(!ready())return loading();
 const ts=trabajadores().slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));
 const f=S.f.vac;const corte=hoy();
 const form=f?`<div class="sheet"><div class="sheet-h"><h2>Registrar feriado</h2></div><div class="sheet-b"><div class="form">
  <label>Trabajador<select data-f="vac.tid"><option value="">Elige…</option>${ts.map(t=>`<option value="${t.id}" ${f.tid===t.id?'selected':''}>${esc(t.nombre)}</option>`).join('')}</select></label>
  <label>Desde<input type="date" data-f="vac.desde" value="${esc(f.desde||'')}"></label>
  <label>Hasta<input type="date" data-f="vac.hasta" value="${esc(f.hasta||'')}"></label>
  <label>Días hábiles<input class="num" data-f="vac.dias" value="${esc(f.dias??'')}" inputmode="decimal" placeholder="Se calculan si queda vacío"></label>
  <label class="wide">Nota<input data-f="vac.nota" value="${esc(f.nota||'')}" placeholder="Opcional"></label>
 </div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="vac-save">Guardar feriado</button><button class="btn ghost" data-act="vac-cancel">Cancelar</button></div>
 <p class="muted" style="font-size:12.5px;margin:10px 0 0">Los días hábiles se cuentan de lunes a sábado, sin contar domingos. Si escribes los días, se respeta tu número.</p></div></div>`:'';
 const regs=vacRegs().slice().sort((a,b)=>a.desde<b.desde?1:-1);
 return head('Vacaciones',`Saldo por trabajador al ${fd(corte)} · 15 días hábiles por año con más de un año de servicio`,`<button class="btn pri" data-act="vac-new">Registrar feriado</button>`)+form+
 `<div class="sheet"><div class="sheet-h"><div><h2>Saldo de feriado por trabajador</h2><span class="sub">Devenga 15 días hábiles por año cumplido y 1,25 por mes en la fracción. El feriado no se compensa en dinero salvo al término del contrato (art. 73).</span></div></div>
 ${ts.length?`<div class="scroll"><table><thead><tr><th>RUT</th><th>Trabajador</th><th>Ingreso</th><th>Antigüedad</th><th class="n">Devengados</th><th class="n">Tomados</th><th class="n">Saldo</th><th>Estado</th><th></th></tr></thead><tbody>
 ${ts.map(t=>{const s=vacSaldo(t,corte);return `<tr><td class="c">${rutFmt(t.rut)}</td><td><b>${esc(t.nombre)}</b>${t.termino?` <span class="pill">Término ${fd(t.termino)}</span>`:''}</td><td class="c">${t.ingreso?fd(t.ingreso):'—'}</td><td class="c">${s.anios} año(s) ${s.meses} mes(es)</td><td class="n">${fz(s.devengado)}</td><td class="n">${fz(s.tomados)}</td><td class="n"><b>${fz(s.saldo)}</b></td><td>${s.saldo<=0?'<span class="pill">Sin saldo</span>':'<span class="pill ok">Con saldo</span>'}</td><td><button class="btn sm" data-act="pdf" data-what="vac" data-id="${t.id}">PDF</button></td></tr>`}).join('')}
 </tbody></table></div>`:`<div class="empty"><h3>Sin trabajadores</h3><p>Crea las fichas en <a href="#trabajadores">Trabajadores</a>.</p></div>`}</div>`+
 `<div class="sheet"><div class="sheet-h"><h2>Feriados registrados</h2><span class="sub">${regs.length}</span></div>${regs.length?`<div class="scroll"><table><thead><tr><th>Desde</th><th>Hasta</th><th>Trabajador</th><th class="n">Días</th><th>Nota</th><th></th></tr></thead><tbody>${regs.map(r=>{const t=ts.find(x=>x.id===r.tid)||{};return `<tr><td class="c">${fd(r.desde)}</td><td class="c">${fd(r.hasta)}</td><td>${esc(t.nombre||'(ficha eliminada)')}</td><td class="n">${fz(r.dias)}</td><td>${esc(r.nota||'')}</td><td>${confirmBtn('delVac:'+r.id,'Quitar')}</td></tr>`}).join('')}</tbody></table></div>`:`<div class="empty"><h3>Sin feriados registrados</h3><p>Usa “Registrar feriado” para anotar los días tomados.</p></div>`}</div>`;
}

function vFiniquitos(){
 const e=emp();if(!e)return head('Finiquitos','')+noEmp();if(!ready())return loading();
 const ts=trabajadores().slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));
 const f=S.f.fin;let form='';
 if(f){
  const t=ts.find(x=>x.id===f.tid);const c=finCausal(f.causal);const avisoAplica=c[3];const fin=finCalc(f);
  const r=(a,b,st)=>`<tr${st?` class="${st}"`:''}><td>${a}</td><td class="n">${b}</td></tr>`;
  const det=fin?`<div class="grid2" style="margin-top:12px"><div class="scroll"><table><tbody>
   ${r('Trabajador',`${esc(fin.nombre)} · ${rutFmt(fin.rut)}`)}${r('Fecha de término',fd(fin.fechaTermino))}${r('Causal',esc(fin.causalTxt))}
   <tr class="sub"><td>Antigüedad y años para indemnización</td><td></td></tr>
   ${r('Servicio',`${fin.anios} año(s) ${fin.meses} mes(es) ${fin.dias} día(s)`)}${r('Años para indemnización',`${String(fin.aniosFrac).replace('.',',')}${fin.indemLegal&&fin.aniosFrac>fin.tope?` (tope ${fin.tope} años)`:''}`)}${r('Sueldo mensual',fmt(fin.sueldo))}
   <tr class="sub"><td>Haberes</td><td></td></tr>
   ${r(`Indemnización por años de servicio${fin.indemLegal?'':' (no procede legal)'}`,fmt(fin.indemnAnios))}${r(`Indemnización sustitutiva del aviso previo${fin.indemnAviso?'':' (no procede o se otorgó)'}`,fmt(fin.indemnAviso))}${r('Indemnización pactada',fmt(fin.pactada))}
   ${r(`Feriado legal y proporcional (${String(fin.feriadoDias).replace('.',',')} días)`,fmt(fin.feriadoMonto))}${r(`Remuneración pendiente (${fin.diasPend} días)`,fmt(fin.remPend))}${r('Otros haberes',fmt(fin.otros))}
   <tr class="sub"><td>Total haberes</td><td class="n">${fmt(fin.haberes)}</td></tr>${r('Descuentos',fmt(fin.descuentos))}
   <tr class="tot"><td>Total a pagar</td><td class="n">${fmt(fin.total)}</td></tr></tbody></table></div>
   <div><p class="muted" style="font-size:12.5px;margin:0">La indemnización se contabiliza como gasto contra Indemnizaciones por pagar (cuentas ${claves().indemnizacionGasto} y ${claves().indemnizacionPagar}). El feriado se calcula con el saldo al ${fd(fin.fechaTermino)}.</p></div></div>`:'';
  form=`<div class="sheet"><div class="sheet-h"><h2>Nuevo finiquito</h2><span class="sub">Se calcula con la ficha vigente y la fecha de término</span></div><div class="sheet-b"><div class="form">
   <label>Trabajador<select data-f="fin.tid"><option value="">Elige…</option>${ts.map(x=>`<option value="${x.id}" ${f.tid===x.id?'selected':''}>${esc(x.nombre)}${x.termino?' (con término)':''}</option>`).join('')}</select></label>
   <label>Fecha de término<input type="date" data-f="fin.fechaTermino" value="${esc(f.fechaTermino||'')}"></label>
   <label>Causal de término<select data-f="fin.causal">${FIN_CAUSALES.map(([k,txt])=>`<option value="${k}" ${f.causal===k?'selected':''}>${txt}</option>`).join('')}</select></label>
   <label>Aviso previo${avisoAplica?`<select data-f="fin.aviso"><option value="no" ${f.aviso!=='si'?'selected':''}>No se otorgó (se paga el aviso)</option><option value="si" ${f.aviso==='si'?'selected':''}>Sí, se otorgaron 30 días</option></select>`:`<span class="muted" style="font-size:12px;font-weight:500;text-transform:none;letter-spacing:0">No aplica a esta causal</span>`}</label>
   <label>Indemnización pactada (opcional)<input class="num" data-f="fin.pactada" value="${esc(f.pactada??'')}" inputmode="numeric" ${fin&&fin.indemLegal?'disabled':''}></label>
   <label>Días trabajados del mes de término<input class="num" data-f="fin.diasPend" value="${esc(f.diasPend??'')}" inputmode="numeric" placeholder="${t?finDiasMes(t,f.fechaTermino||''):''}"></label>
   <label>Otros haberes<input class="num" data-f="fin.otrosHaberes" value="${esc(f.otrosHaberes??'')}" inputmode="numeric"></label>
   <label>Descuentos<input class="num" data-f="fin.descuentos" value="${esc(f.descuentos??'')}" inputmode="numeric"></label>
  </div>${det}<div class="row" style="margin-top:12px"><button class="btn pri" data-act="fin-save">Guardar finiquito y registrar término</button><button class="btn ghost" data-act="fin-cancel">Cancelar</button></div>
  <p class="muted" style="font-size:12.5px;margin:10px 0 0">Al guardar se marca la fecha de término en la ficha del trabajador y se crea el asiento de la indemnización (si corresponde). El feriado y la remuneración pendiente se pagan con el finiquito.</p></div></div>`;
 }
 const lista=finLista().slice().sort((a,b)=>a.fechaTermino<b.fechaTermino?1:-1);
 return head('Finiquitos',`${lista.length} finiquito(s) registrados`,`<button class="btn pri" data-act="fin-new">Nuevo finiquito</button>`)+form+
 `<div class="sheet"><div class="sheet-h"><h2>Finiquitos registrados</h2><span class="sub">Con respaldo de cálculo</span></div>${lista.length?`<div class="scroll"><table><thead><tr><th>Fecha término</th><th>Trabajador</th><th>Causal</th><th class="n">Indemnización</th><th class="n">Total</th><th>Asiento</th><th></th></tr></thead><tbody>
 ${lista.map(x=>`<tr><td class="c">${fd(x.fechaTermino)}</td><td><b>${esc(x.nombre)}</b><br><span class="c">${rutFmt(x.rut)}</span></td><td style="font-size:12px">${esc(x.causalTxt)}</td><td class="n">${fmt(x.indemnTotal)}</td><td class="n"><b>${fmt(x.total)}</b></td><td>${x.asientoNumero?`N°${x.asientoNumero}`:'<span class="pill">Sin asiento</span>'}</td><td><div class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="btn sm" data-act="pdf" data-what="fin" data-id="${x.id}">PDF</button>${confirmBtn('delFin:'+x.id,'Quitar')}</div></td></tr>`).join('')}
 </tbody></table></div>`:`<div class="empty"><h3>Sin finiquitos</h3><p>Usa “Nuevo finiquito” para calcular y respaldar un término de contrato.</p></div>`}</div>`;
}

function vLicencias(){
 const e=emp();if(!e)return head('Licencias y ausencias','')+noEmp();if(!ready())return loading();
 const ts=trabajadores().slice().sort((a,b)=>a.nombre.localeCompare(b.nombre));
 const f=S.f.lic;
 const form=f?`<div class="sheet"><div class="sheet-h"><h2>Registrar licencia o ausencia</h2></div><div class="sheet-b"><div class="form">
  <label>Trabajador<select data-f="lic.tid"><option value="">Elige…</option>${ts.map(t=>`<option value="${t.id}" ${f.tid===t.id?'selected':''}>${esc(t.nombre)}</option>`).join('')}</select></label>
  <label>Tipo<select data-f="lic.tipo">${LIC_TIPOS.map(([k,t])=>`<option value="${k}" ${f.tipo===k?'selected':''}>${t}</option>`).join('')}</select></label>
  <label>Institución<input data-f="lic.institucion" value="${esc(f.institucion||'')}" placeholder="Fonasa, Isapre…"></label>
  <label>N° de licencia<input data-f="lic.numero" value="${esc(f.numero||'')}"></label>
  <label>Desde<input type="date" data-f="lic.desde" value="${esc(f.desde||'')}"></label>
  <label>Hasta<input type="date" data-f="lic.hasta" value="${esc(f.hasta||'')}"></label>
  <label>Días<input class="num" data-f="lic.dias" value="${esc(f.dias??'')}" inputmode="numeric" placeholder="Se cuentan si queda vacío"></label>
  <label class="wide">Nota<input data-f="lic.nota" value="${esc(f.nota||'')}" placeholder="Opcional"></label>
 </div><div class="row" style="margin-top:12px"><button class="btn pri" data-act="lic-save">Guardar registro</button><button class="btn ghost" data-act="lic-cancel">Cancelar</button></div>
 <p class="muted" style="font-size:12.5px;margin:10px 0 0">Las licencias médicas y ausencias se descuentan solas de los días trabajados al calcular o recalcular la liquidación del mes. Los permisos quedan como información y no descuentan días.</p></div></div>`:'';
 const regs=licRegs().filter(r=>!r.desde||r.desde.slice(0,4)===String(S.anio)).slice().sort((a,b)=>a.desde<b.desde?1:-1);
 return head('Licencias y ausencias',`Año ${S.anio} · ${regs.length} registro(s)`,`<button class="btn pri" data-act="lic-new">Registrar</button>`)+form+
 `<div class="sheet">${regs.length?`<div class="scroll"><table><thead><tr><th>Desde</th><th>Hasta</th><th>Trabajador</th><th>Tipo</th><th>Institución / N°</th><th class="n">Días</th><th>Nota</th><th></th></tr></thead><tbody>
 ${regs.map(r=>{const t=ts.find(x=>x.id===r.tid)||{};return `<tr><td class="c">${fd(r.desde)}</td><td class="c">${fd(r.hasta)}</td><td><b>${esc(t.nombre||'(ficha eliminada)')}</b></td><td>${esc(licTipoTxt(r.tipo))}</td><td>${esc([r.institucion,r.numero].filter(Boolean).join(' · '))}</td><td class="n">${r.dias}</td><td>${esc(r.nota||'')}</td><td>${confirmBtn('delLic:'+r.id,'Quitar')}</td></tr>`}).join('')}</tbody></table></div>`:`<div class="empty"><h3>Sin licencias ni ausencias en ${S.anio}</h3><p>Usa “Registrar” para anotar licencias médicas, ausencias o permisos.</p></div>`}</div>`;
}

function vCostoLaboral(){
 const e=emp();if(!e)return head('Costo laboral','')+noEmp();if(!ready())return loading();
 const d=remuCostoAnual(S.anio);const inst=remuInstitAnual(S.anio);
 const kpi=(t,v,s)=>`<div class="kpi"><span>${t}</span><b>${v}</b><small>${s||''}</small></div>`;
 const mesesSin=!d.meses.length;
 return head('Costo laboral',`Año ${S.anio} · costo por mes, por trabajador y cotizaciones por institución`,`${csvBtn('remuCosto')}<button class="btn sm" data-act="remu-zip-anio">Respaldo del año (ZIP)</button>`)+
 `<div class="kpis">${kpi('Costo empresa del año',fmt(d.tot.costo||0),d.varAnual!==null?`${d.varAnual>0?'+':''}${d.varAnual}% vs ${d.anio-1}`:'Sin año anterior para comparar')}
  ${kpi('Líquido pagado',fmt(d.tot.liq||0),'neto a los trabajadores')}
  ${kpi('Aportes del empleador',fmt(d.tot.aportes||0),'reforma, cesantía y mutual')}
  ${kpi('Horas extra',fmt(d.tot.hx||0),'monto pagado en el año')}</div>`+
 `<div class="sheet"><div class="sheet-h"><div><h2>Costo laboral por mes</h2><span class="sub">${mesesSin?'Sin liquidaciones en el año':'Variación contra el mes anterior'}</span></div></div>${mesesSin?'<div class="empty"><h3>Sin liquidaciones en '+S.anio+'</h3><p>Calcula liquidaciones en <a href="#remu">Remuneraciones</a>.</p></div>':`<div class="scroll"><table><thead><tr><th>Mes</th><th class="n">Trabajadores</th><th class="n">Haberes</th><th class="n">Líquido</th><th class="n">Aportes</th><th class="n">Horas extra</th><th class="n">Costo empresa</th><th class="n">Var. mes anterior</th></tr></thead><tbody>
 ${d.meses.map(x=>`<tr><td><b>${MESES[x.m-1]}</b></td><td class="n">${x.liqs.length}</td><td class="n">${fmt(x.T.hab||0)}</td><td class="n">${fmt(x.T.liq||0)}</td><td class="n">${fmt(x.T.aportes||0)}</td><td class="n">${fz(x.T.hx||0)}</td><td class="n"><b>${fmt(x.T.costo||0)}</b></td><td class="n">${x.varPct===null?'—':(x.varPct>0?'+':'')+String(x.varPct).replace('.',',')+'%'}</td></tr>`).join('')}
 <tr class="tot"><td>Total ${S.anio}</td><td></td><td class="n">${fmt(d.tot.hab||0)}</td><td class="n">${fmt(d.tot.liq||0)}</td><td class="n">${fmt(d.tot.aportes||0)}</td><td class="n">${fmt(d.tot.hx||0)}</td><td class="n">${fmt(d.tot.costo||0)}</td><td class="n">${d.varAnual!==null?((d.varAnual>0?'+':'')+String(d.varAnual).replace('.',',')+'% vs '+String(+S.anio-1)):''}</td></tr>
 </tbody></table></div>`}</div>`+
 `<div class="sheet"><div class="sheet-h"><div><h2>Costo y horas extra por trabajador</h2><span class="sub">Totales del año ${S.anio}</span></div></div>${d.trabajadores.length?`<div class="scroll"><table><thead><tr><th>Trabajador</th><th class="n">Meses</th><th class="n">Horas extra</th><th class="n">Monto horas extra</th><th class="n">Líquido del año</th><th class="n">Costo empresa</th></tr></thead><tbody>
 ${d.trabajadores.map(x=>`<tr><td><b>${esc(x.nombre)}</b><br><span class="c">${rutFmt(x.rut)}</span></td><td class="n">${x.meses}</td><td class="n">${fz(x.hxHoras)}</td><td class="n">${fz(x.hxMonto)}</td><td class="n">${fmt(x.liq)}</td><td class="n"><b>${fmt(x.costo)}</b></td></tr>`).join('')}
 </tbody></table></div>`:'<div class="empty">Sin datos por trabajador.</div>'}</div>`+
 `<div class="sheet"><div class="sheet-h"><div><h2>Cotizaciones por institución · año ${S.anio}</h2><span class="sub">AFP incluye la cotización del trabajador y el aporte del empleador (reforma y SIS); AFC suma trabajador y empleador.</span></div></div>${inst.lista.length?`<div class="scroll"><table><thead><tr><th>Institución</th>${inst.mesesPresentes.map(m=>`<th class="n">${MESES[m-1].slice(0,3)}</th>`).join('')}<th class="n">Total año</th></tr></thead><tbody>
 ${inst.lista.map(x=>`<tr><td>${esc(x.nombre)}</td>${inst.mesesPresentes.map(m=>`<td class="n">${fz(x.meses[m-1])}</td>`).join('')}<td class="n"><b>${fmt(x.total)}</b></td></tr>`).join('')}
 <tr class="tot"><td>Total a pagar a instituciones</td>${inst.mesesPresentes.map(m=>`<td class="n">${fmt(inst.meses[m-1])}</td>`).join('')}<td class="n">${fmt(inst.total)}</td></tr>
 </tbody></table></div>`:'<div class="empty">Sin datos de cotizaciones.</div>'}</div>`;
}
