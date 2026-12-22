/* Partida Doble · Vista: conciliación bancaria. */
function vBanco(){const e=emp();if(!e)return head('Conciliación bancaria','')+noEmp();if(!ready())return loading();if(!S.mes)return head('Conciliación bancaria','')+needMes();
 const cta=bancoCta();if(!cta)return head('Conciliación bancaria','')+`<div class="note warn">No hay cuentas marcadas como bancarias. Márcalas en <a href="#plan">Plan de cuentas</a>.</div>`;
 const rb=((emp()||{}).reglasBanco)||{};const rbN=Object.keys(rb).length;const openR=!!S.showImp.breglas;const fbr=S.f.bregla||{texto:'',cuenta:''};
 if(S.f.cartola&&S.f.cartola.ok)cartolaMarcarDuplicados(S.f.cartola,movsTodos().filter(m=>m.cuenta===cta));
 const ym=ymSel();const [d,h]=rango();const all=movsTodos().filter(m=>m.cuenta===cta);const matched=new Set(all.filter(m=>m.match).map(m=>m.match));
 const movsMes=all.filter(m=>m._ym===ym).sort((a,b)=>a.fecha<b.fecha?-1:1);const lin=lineasBanco(cta,h);const linMap=Object.fromEntries(lin.map(l=>[l.k,l]));
 const pendLib=lin.filter(l=>!matched.has(l.k));const pendBan=all.filter(m=>!m.match&&m.fecha<=h).sort((a,b)=>a.fecha<b.fecha?-1:1);const conc=movsMes.filter(m=>m.match);
 const saldoLib=sum(lin,l=>l.monto);const saldoBan=pn(((S.banco[ym]||{}).saldos||{})[cta]);
 const girosNC=-sum(pendLib.filter(l=>l.monto<0),l=>l.monto),depT=sum(pendLib.filter(l=>l.monto>0),l=>l.monto);
 const cargosNC=-sum(pendBan.filter(m=>m.monto<0),m=>m.monto),abonosNC=sum(pendBan.filter(m=>m.monto>0),m=>m.monto);
 const ajBanco=saldoBan-girosNC+depT, ajLib=saldoLib-cargosNC+abonosNC;const dif=Math.round(ajBanco-ajLib);
 const fm=S.f.mov||{fecha:d,desc:'',monto:''};const selL=S.sel.lin;const movsSel=(Array.isArray(S.sel.movs)?S.sel.movs:[]).filter(id=>pendBan.some(m=>m.id===id));
 const mSel=movsSel.length===1?pendBan.find(m=>m.id===movsSel[0]):null;const lSel=pendLib.find(l=>l.k===selL);
 const sumSel=sum(movsSel.map(id=>pendBan.find(m=>m.id===id)),m=>+m.monto||0);const sumaOk=movsSel.length>0&&!!lSel&&Math.round(sumSel)===Math.round(lSel.monto);
 return head('Conciliación bancaria',`${esc(perTxt())} · compara la cartola con el mayor de la cuenta banco`,`<label class="fl">Cuenta<select id="banco-cta" class="cta-busca" data-top="banco">${bancos().map(b=>`<option value="${b.codigo}" ${b.codigo===cta?'selected':''}>${b.codigo} ${esc(b.nombre)}</option>`).join('')}</select></label>`)+
 `<div class="kpis"><div class="kpi"><span>Saldo según libro</span><b>${fmt(saldoLib)}</b><small>al ${fd(h)}</small></div><div class="kpi"><span>Saldo según cartola</span><b>${fmt(saldoBan)}</b><small>Ingrésalo abajo</small></div>
 <div class="kpi"><span>Partidas pendientes</span><b>${pendBan.length+pendLib.length}</b><small>${pendBan.length} del banco · ${pendLib.length} del libro</small></div>
 <div class="kpi"><span>Diferencia</span><b style="color:${dif===0?'var(--ok)':'var(--bad)'}">${fmt(dif)}</b><small>${dif===0?'Conciliado':'Revisa las partidas'}</small></div></div>
 <div class="sheet"><div class="sheet-h"><h2>Cartola del banco</h2><span class="sub">Cargos en negativo, abonos en positivo</span></div><div class="sheet-b">
  <div class="form"><label>Saldo final según cartola<input id="bco-saldo" class="num" data-save="saldoBanco" value="${esc(((S.banco[ym]||{}).saldos||{})[cta]??'')}" inputmode="numeric"></label>
  <label>Fecha<input type="date" id="mov-fecha" data-f="mov.fecha" value="${esc(fm.fecha)}"></label><label class="wide">Descripción<input id="mov-desc" data-f="mov.desc" value="${esc(fm.desc)}"></label>
  <label>Monto (±)<input id="mov-monto" class="num" data-f="mov.monto" value="${esc(fm.monto)}" inputmode="numeric" placeholder="-25.000"></label></div>
  <div class="row" style="margin-top:10px"><button class="btn" data-act="mov-add">Agregar movimiento</button><button class="btn ${S.showImp.cartola?'pri':''}" data-act="imp-toggle" data-k="cartola">${S.showImp.cartola?'Cerrar importación':'Importar cartola'}</button></div>
  ${S.showImp.cartola?vCartolaPanel():''}
 </div></div>
 <div class="sheet"><div class="sheet-h"><h2>Partidas por conciliar</h2><div class="row"><button class="btn" data-act="conc-auto">Conciliar automáticamente</button><button class="btn pri" data-act="conc" ${sumaOk?'':'disabled'}>Conciliar selección</button></div></div>
 <div class="sheet-b"><p class="muted" style="margin:0 0 10px;font-size:12.5px">Toca uno o más movimientos del banco y una partida del libro: si son varios movimientos del banco, la suma debe igualar el monto del libro. La conciliación automática une montos iguales con hasta 5 días de diferencia y contabiliza los movimientos del banco que calzan con una regla por descripción.${movsSel.length&&lSel&&!sumaOk?` <span class="pill warn">${movsSel.length>1?`La suma del banco (${fmt(sumSel)}) no coincide con el libro (${fmt(lSel.monto)})`:'Los montos seleccionados no coinciden'}</span>`:''}</p>
 <div class="grid2"><div><h3 style="font-size:13px;margin:0 0 6px">Banco sin registrar en libro</h3><div class="scroll"><table><thead><tr><th>Fecha</th><th>Descripción</th><th class="n">Monto</th><th></th></tr></thead><tbody>
 ${pendBan.map(m=>`<tr class="click${movsSel.includes(m.id)?' picked':''}" data-act="mov-sel" data-id="${m.id}"><td class="c">${fd(m.fecha)}</td><td>${esc(m.desc)}</td><td class="n">${fmt(m.monto)}</td><td>${confirmBtn('delMov:'+m.id,'Eliminar')}</td></tr>`).join('')||'<tr><td colspan="4" class="muted">Sin pendientes.</td></tr>'}
 </tbody></table></div>
 ${movsSel.length?`<div class="note" style="margin-top:10px"><b>Seleccionado en banco:</b> ${movsSel.length} movimiento(s) que suman ${fmt(sumSel)}${lSel?` · libro: ${fmt(lSel.monto)} ${sumaOk?'<span class="pill ok">Calza</span>':'<span class="pill warn">No calza</span>'}`:' · elige la partida del libro'} <button class="btn sm ghost" data-act="mov-sel-clear">Limpiar</button></div>`:''}
 ${mSel?(()=>{const sugs=cobranzasSugeridas(mSel);return sugs.length?`<div class="note" style="margin-top:10px"><b>Cobranza sugerida</b> · este depósito calza con:<div class="row" style="margin-top:6px;flex-wrap:wrap">${sugs.map(d=>`<button class="btn sm pri" data-act="conc-cobrar" data-id="${mSel.id}" data-doc="${d.id}">Cobrar ${CORTO[d.tipo]||d.tipo} N°${d.folio} · ${esc(d.razon||'')} · ${fmt(d.total)}</button>`).join('')}</div></div>`:''})():''}
 ${mSel?(()=>{const contCta=(S.f.cont||{}).cuenta||(reglaBancoDe(mSel.desc)||{}).cuenta||'';const k=claves();const esCli=contCta===k.clientes,esProv=contCta===k.proveedores;const monto=Math.abs(Math.round(+mSel.monto||0));
  const pend=esCli?facturasDe('ventas',h).filter(d=>d.pend>0&&d.centralizada):esProv?facturasDe('compras',h).filter(d=>d.pend>0&&d.centralizada):[];
  const selD=(S.sel.docs||[]).filter(id=>pend.some(d=>d.id===id));const sumD=sum(selD.map(id=>pend.find(d=>d.id===id)),d=>d.pend);
  const calza=selD.length&&Math.round(sumD)===monto,parcial=selD.length===1&&monto<sumD;
  return `<div class="row" style="margin-top:10px"><label class="fl" style="flex:1;min-width:200px">Contabilizar contra<select id="cont-cta" class="cta-busca" data-f="cont.cuenta">${plan().filter(c=>c.codigo!==cta).map(c=>`<option value="${c.codigo}" ${contCta===c.codigo?'selected':''}>${c.codigo} ${esc(c.nombre)}</option>`).join('')}</select></label><button class="btn" data-act="mov-cont" style="align-self:flex-end">Crear asiento y conciliar</button></div>
  ${(esCli||esProv)?`<div class="note" style="margin-top:10px"><b>Documentos pendientes de ${esCli?'cobro':'pago'}</b> · marca los documentos que ${esCli?'cobra este depósito':'paga este cargo'} por ${fmt(monto)}${selD.length?` · marcado ${fmt(sumD)} ${calza?'<span class="pill ok">Calza</span>':parcial?`<span class="pill warn">Pago parcial de ${fmt(monto)}</span>`:`<span class="pill warn">No calza</span>`}`:''}
   <div class="scroll" style="margin-top:6px;max-height:220px"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>N°</th><th>${esCli?'Cliente':'Proveedor'}</th><th class="n">Total</th><th class="n">Pendiente</th></tr></thead><tbody>
   ${pend.map(d=>`<tr class="click${selD.includes(d.id)?' picked':''}" data-act="cont-doc-sel" data-id="${d.id}"><td class="c">${fd(d.fecha)}</td><td class="c">${esc(CORTO[d.tipo]||d.tipo)}</td><td class="c">${esc(d.folio)}</td><td>${esc(d.razon||'')}</td><td class="n">${fmt(d.total)}</td><td class="n">${fmt(d.pend)}</td></tr>`).join('')||'<tr><td colspan="6" class="muted">No hay documentos pendientes.</td></tr>'}
   </tbody></table></div></div>`:''}`})():''}
 </div><div><h3 style="font-size:13px;margin:0 0 6px">Libro sin aparecer en cartola</h3><div class="scroll"><table><thead><tr><th>Fecha</th><th>N°</th><th>Glosa</th><th class="n">Monto</th></tr></thead><tbody>
 ${pendLib.map(l=>`<tr class="click${l.k===selL?' picked':''}" data-act="lin-sel" data-id="${l.k}"><td class="c">${fd(l.fecha)}</td><td class="c">${l.numero}</td><td>${esc(l.glosa)}</td><td class="n">${fmt(l.monto)}</td></tr>`).join('')||'<tr><td colspan="4" class="muted">Sin pendientes.</td></tr>'}
 </tbody></table></div></div></div></div></div>
 <div class="sheet"><div class="sheet-h"><div><h2>Reglas por descripción del banco</h2><span class="sub">${rbN} regla(s) · si la descripción del movimiento contiene la palabra clave, entra a esa cuenta al conciliar automáticamente. Se aprenden solas cuando contabilizas un movimiento a mano.</span></div><button class="btn sm" data-act="imp-toggle" data-k="breglas">${openR?'Ocultar':'Ver reglas'}</button></div>
 ${openR?`<div class="sheet-b"><div class="form"><label>Palabra clave<input id="brg-txt" data-f="bregla.texto" value="${esc(fbr.texto||'')}" placeholder="Ej: COMISION"></label><label class="wide">Cuenta<select id="brg-cta" class="cta-busca" data-f="bregla.cuenta">${plan().filter(c=>c.codigo!==cta).map(c=>`<option value="${c.codigo}" ${fbr.cuenta===c.codigo?'selected':''}>${c.codigo} ${esc(c.nombre)}</option>`).join('')}</select></label></div>
 <div class="row" style="margin-top:10px"><button class="btn" data-act="banco-regla-add">Agregar regla</button></div>
 ${rbN?`<div class="scroll" style="margin-top:12px"><table><thead><tr><th>Palabra en la descripción</th><th>Cuenta</th><th></th></tr></thead><tbody>${Object.entries(rb).map(([k,v])=>`<tr><td><b>${esc(k)}</b></td><td>${esc(ctaTxt(v))}</td><td>${confirmBtn('delBregla:'+encodeURIComponent(k),'Quitar')}</td></tr>`).join('')}</tbody></table></div>`:''}</div>`:''}</div>
 <div class="grid2"><div class="sheet"><div class="sheet-h"><h2>Informe de conciliación</h2>${csvBtn('conc')}</div><div class="scroll"><table><tbody>
 <tr><td>Saldo según cartola</td><td class="n">${fmt(saldoBan)}</td></tr><tr><td>(−) Cheques y giros no cobrados</td><td class="n">${fmt(-girosNC)}</td></tr><tr><td>(+) Depósitos en tránsito</td><td class="n">${fmt(depT)}</td></tr><tr class="sub"><td>Saldo banco ajustado</td><td class="n">${fmt(ajBanco)}</td></tr>
 <tr><td>Saldo según libro</td><td class="n">${fmt(saldoLib)}</td></tr><tr><td>(−) Cargos bancarios no contabilizados</td><td class="n">${fmt(-cargosNC)}</td></tr><tr><td>(+) Abonos bancarios no contabilizados</td><td class="n">${fmt(abonosNC)}</td></tr><tr class="sub"><td>Saldo libro ajustado</td><td class="n">${fmt(ajLib)}</td></tr>
 <tr class="tot"><td>Diferencia</td><td class="n">${fmt(dif)}</td></tr></tbody></table></div></div>
 <div class="sheet"><div class="sheet-h"><h2>Conciliados en el mes</h2><span class="sub">${conc.length}</span></div><div class="scroll"><table><thead><tr><th>Fecha</th><th>Banco</th><th>Asiento</th><th class="n">Monto</th><th></th></tr></thead><tbody>
 ${conc.map(m=>{const l=linMap[m.match];return `<tr><td class="c">${fd(m.fecha)}</td><td>${esc(m.desc)}</td><td>${l?`N°${l.numero} ${esc(l.glosa)}`:'<span class="pill warn">Asiento eliminado</span>'}</td><td class="n">${fmt(m.monto)}</td><td><button class="btn sm" data-act="desconc" data-id="${m.id}">Deshacer</button></td></tr>`}).join('')||'<tr><td colspan="5" class="muted">Aún no hay partidas conciliadas.</td></tr>'}
 </tbody></table></div></div></div>`}

/* Estado de conciliación (menú Tesorería): planilla del año con los meses conciliados y los
   que tienen partidas pendientes o saldos distintos, para la cuenta de banco elegida. No exige
   elegir mes: usa el año de la barra superior. Tocar un mes abre la Conciliación bancaria de ese mes. */
function vConcEstado(){
 const e=emp();if(!e)return head('Estado de conciliación','')+noEmp();if(!ready())return loading();
 const cta=bancoCta();
 if(!cta)return head('Estado de conciliación','')+`<div class="note warn">No hay cuentas marcadas como bancarias. Márcalas en <a href="#plan">Plan de cuentas</a>.</div>`;
 const selCuenta=`<label class="fl">Cuenta<select id="banco-cta" class="cta-busca" data-top="banco">${bancos().map(b=>`<option value="${b.codigo}" ${b.codigo===cta?'selected':''}>${b.codigo} ${esc(b.nombre)}</option>`).join('')}</select></label>`;
 const lista=bancoEstadoMeses(cta,S.anio);const okM=lista.filter(x=>x.estado==='ok'),pendM=lista.filter(x=>x.estado!=='ok');
 return head('Estado de conciliación',`Año ${S.anio} · meses conciliados sin partidas pendientes y meses que faltan por conciliar`,selCuenta)+
 `<div class="kpis"><div class="kpi"><span>Meses con datos</span><b>${lista.length}</b><small>en ${S.anio}</small></div>
 <div class="kpi"><span>Conciliados</span><b style="color:${okM.length?'var(--ok)':'var(--muted)'}">${okM.length}</b><small>${okM.length?esc(okM.map(x=>MESES[x.mes-1]).join(', ')):'ninguno todavía'}</small></div>
 <div class="kpi"><span>Por conciliar</span><b style="color:${pendM.length?'var(--bad)':'var(--ok)'}">${pendM.length}</b><small>${pendM.length?esc(pendM.map(x=>MESES[x.mes-1]).join(', ')):'nada pendiente'}</small></div></div>`+
 vBancoMeses(cta);
}

/* Meses del año con su estado de conciliación para la cuenta de banco elegida. El botón Ver
   lleva a la Conciliación bancaria de ese mes. */
function vBancoMeses(cta){
 const lista=bancoEstadoMeses(cta,S.anio);
 const est=x=>x.estado==='ok'?'<span class="pill ok">Conciliado</span>'
  :x.estado==='pend'?`<span class="pill warn">${x.pend} pendiente${x.pend===1?'':'s'}</span>`
  :x.estado==='sinsaldo'?'<span class="pill">Sin saldo en cartola</span>'
  :'<span class="pill warn">Saldo distinto al libro</span>';
 return `<div class="sheet"><div class="sheet-h"><div><h2>Meses del año ${S.anio} · ${esc(ctaTxt(cta))}</h2><span class="sub">Conciliado = sin partidas pendientes del banco ni del libro, y saldo de cartola igual al del mayor. Los pendientes son acumulados al cierre de cada mes.</span></div></div>
 ${lista.length?`<div class="scroll"><table><thead><tr><th>Mes</th><th class="n">Cartola</th><th class="n">Libro</th><th class="n">Pend. banco</th><th class="n">Pend. libro</th><th class="n">Diferencia</th><th>Estado</th><th></th></tr></thead><tbody>
 ${lista.map(x=>`<tr><td><b>${MESES[x.mes-1]}</b></td><td class="n">${x.movs}</td><td class="n">${x.lin}</td><td class="n">${x.pendBan||''}</td><td class="n">${x.pendLib||''}</td><td class="n">${x.dif===null?'—':x.dif===0?'0':fmt(x.dif)}</td><td>${est(x)}</td><td><button class="btn sm" data-act="banco-mes" data-ym="${x.ym}">Ver</button></td></tr>`).join('')}
 </tbody></table></div>`:`<div class="sheet-b"><p class="muted" style="margin:0">No hay movimientos de cartola ni partidas del banco en ${S.anio}.</p></div>`}
 </div>`;
}

/* Panel de importación de cartolas (Excel .xlsx, CSV/TXT y PDF) con vista previa y casillas. */
function vCartolaPanel(){const cr=S.f.cartola;
 const cabecera=`<div style="margin-top:12px">
  <div class="row" style="margin-bottom:6px;flex-wrap:wrap;gap:8px"><input type="file" accept=".xlsx,.xls,.csv,.txt,.pdf" id="imp-file-cartola"><span class="muted">Excel .xlsx, CSV/TXT o PDF</span></div>
  <p class="muted" style="margin:0 0 6px;font-size:12.5px">El archivo se lee en tu navegador, sin subirlo a internet. Se reconocen cartolas en Excel (Cartola de cuenta corriente y Cartola histórica) y en CSV con columnas Fecha, Descripción y Cargo/Abono o Monto. Los PDF digitales se leen directo; los PDF que vienen como imagen (por ejemplo Scotiabank) se leen con OCR, que puede demorar y equivocarse en algún monto: revisa la vista previa y los avisos antes de importar.</p>
  <textarea id="imp-txt-cartola" data-imp="cartola" placeholder="También puedes pegar aquí una cartola en CSV:&#10;Fecha;Descripción;Cargo;Abono&#10;02/10/2026;Transferencia cliente;;350.000">${esc(S.imp.cartola||'')}</textarea>
  <div class="row" style="margin-top:8px"><button class="btn" data-act="cartola-texto">Analizar texto pegado</button></div><p class="muted" id="cartola-prog" style="margin:8px 0 0;font-size:12.5px">${esc(S.f.cartolaProg||'')}</p></div>`;
 if(!cr)return cabecera;
 if(!cr.ok)return cabecera+`<div class="note warn" style="margin-top:10px">${esc(cr.error||'No se pudo leer la cartola.')}</div>`;
 const movs=cr.movs||[];const nuevos=movs.filter(m=>!m.dup).length;const dups=movs.length-nuevos;
 const cargos=sum(movs.filter(m=>!m.dup&&m.monto<0),m=>-m.monto),abonos=sum(movs.filter(m=>!m.dup&&m.monto>0),m=>m.monto);
 return cabecera+
 `<div class="sheet" style="margin-top:12px"><div class="sheet-h"><h2>Cartola leída: revisa antes de importar</h2><span class="sub">${esc(cr.formato||'')}${cr.archivo?' · '+esc(cr.archivo):''}</span></div><div class="sheet-b">
  <div class="kpis" style="margin:0 0 10px">
   <div class="kpi"><span>Cuenta / empresa</span><b>${esc(cr.cuenta||'—')}</b><small>${esc(cr.empresa||'')}</small></div>
   <div class="kpi"><span>Período</span><b>${cr.periodo?`${fd(cr.periodo.desde)} al ${fd(cr.periodo.hasta)}`:'—'}</b><small>${movs.length} movimiento(s) en la cartola</small></div>
   <div class="kpi"><span>Saldo inicial</span><b>${cr.saldoInicial!=null?fmt(cr.saldoInicial):'—'}</b><small>según cartola</small></div>
   <div class="kpi"><span>Saldo final</span><b>${cr.saldoFinal!=null?fmt(cr.saldoFinal):'—'}</b><small>se guarda al importar</small></div>
  </div>
  ${(cr.avisos||[]).map(a=>`<div class="note warn" style="margin:0 0 8px">${esc(a)}</div>`).join('')}
  <p class="muted" style="margin:0 0 8px;font-size:12.5px">${nuevos} por importar (cargos ${fmt(cargos)} · abonos ${fmt(abonos)})${dups?` · ${dups} ya estaban cargados en esta cuenta y no se importan`:''}. Destilda lo que no quieras cargar.</p>
  <div class="scroll"><table><thead><tr><th><input type="checkbox" data-cartola-chk-all="1" title="Seleccionar todos los nuevos"${nuevos?' checked':''}></th><th>Fecha</th><th>Documento</th><th>Descripción</th><th class="n">Cargo</th><th class="n">Abono</th><th class="n">Saldo</th><th></th></tr></thead><tbody>
  ${movs.map((m,i)=>`<tr><td>${m.dup?'':`<input type="checkbox" data-cartola-chk="1" value="${i}" checked>`}</td><td class="c">${fd(m.fecha)}</td><td class="c">${esc(m.doc||'')}</td><td>${esc(m.desc)}</td><td class="n">${m.monto<0?fmt(-m.monto):''}</td><td class="n">${m.monto>0?fmt(m.monto):''}</td><td class="n">${m.saldo!=null?fmt(m.saldo):''}</td><td>${m.dup?'<span class="pill">Ya cargado</span>':''}</td></tr>`).join('')}
  </tbody></table></div>
  <div class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn pri" data-act="cartola-importar"${S.ro||!nuevos?' disabled':''}>Importar seleccionados</button><button class="btn ghost" data-act="cartola-cancelar">Cancelar</button><span class="muted" id="cartola-n-sel">${nuevos} seleccionado${nuevos===1?'':'s'}</span></div>
 </div></div>`;
}
