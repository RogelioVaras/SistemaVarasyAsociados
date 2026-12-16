/* Partida Doble · Informe de IVA: trae del SII el Registro de Compras, el Resumen de Ventas
   y el remanente de crédito fiscal del F29 (función sii-rcv de Supabase), calcula el F29
   proyectado del período y guarda cada corte en empresas/{id}/semanal/{clave}. Los datos
   del mes consultado quedan en empresas/{id}/rcvsii/{AAAA-MM} para no volver a consultar
   el SII en cada corte. */

const SEM_TASA_DEF = 0.125;            // tasa de PPM usada en los informes de Hormiguita
const SEM_SGN = t => +t === 61 ? -1 : 1; // una nota de crédito rebaja compras y crédito
const SEM_PER = [['semanal', 'Semanal'], ['quincenal', 'Quincenal'], ['mensual', 'Mensual']];
const semCfg = e => {
  const c = (e || {}).informeIva || {};
  return {
    periodicidad: SEM_PER.some(x => x[0] === c.periodicidad) ? c.periodicidad : 'semanal',
    remInicial: Math.max(0, Math.round(+c.remInicial || 0)),
  };
};

/* ---- Envío por correo y programación ---- */
const DIAS_SEM = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const SEM_ENV_PER = [['semanal', 'Semanal'], ['quincenal', 'Quincenal'], ['mensual', 'Mensual']];
function semEnvioCfg(e) {
  const ev = ((e || {}).informeIva || {}).envio || {};
  const per = SEM_ENV_PER.some(x => x[0] === ev.periodicidad) ? ev.periodicidad : 'semanal';
  const diaDef = per === 'semanal' ? 5 : per === 'quincenal' ? 1 : 5;
  return { ...ev, activo: !!ev.activo, periodicidad: per, dia: Math.max(1, Math.round(+ev.dia || diaDef)), email: ev.email || '' };
}
function infEnvioTxt(ev) {
  const per = ev.periodicidad || 'semanal';
  const d = Math.max(1, Math.round(+ev.dia || 1));
  if (per === 'semanal') return `Semanal, cada ${DIAS_SEM[Math.min(7, d) - 1]}`;
  if (per === 'quincenal') { const d1 = Math.min(15, d); return `Quincenal, días ${d1} y ${d1 + 15} de cada mes`; }
  return `Mensual, el día ${Math.min(28, d)} de cada mes (envía el mes anterior cerrado)`;
}
function infDiaOpciones(per, dia) {
  const d = Math.max(1, Math.round(+dia || 1));
  if (per === 'semanal') return DIAS_SEM.map((n, i) => `<option value="${i + 1}"${Math.min(7, d) === i + 1 ? ' selected' : ''}>${n}</option>`).join('');
  if (per === 'quincenal') return Array.from({ length: 15 }, (_, i) => i + 1).map(x => `<option value="${x}"${Math.min(15, d) === x ? ' selected' : ''}>Día ${x} y día ${x + 15} de cada mes</option>`).join('');
  return Array.from({ length: 28 }, (_, i) => i + 1).map(x => `<option value="${x}"${Math.min(28, d) === x ? ' selected' : ''}>Día ${x} de cada mes</option>`).join('');
}

/* ---- Lectura de los archivos del SII ---- */

const semCol = (h, nombres) => {
  for (const n of nombres) { const i = h.indexOf(norm(n)); if (i >= 0) return i; }
  return -1;
};
const semCab = fila => fila.map(c => norm(c).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim());

/* Registro de Compras (CSV del SII, separado por punto y coma). */
function semCompras(texto) {
  const filas = parseCSV(texto).filter(r => r.some(c => String(c).trim()));
  if (filas.length < 2) return { error: 'El archivo no trae filas: revisa que sea el Registro de Compras del SII.' };
  const h = semCab(filas[0]);
  const C = {
    tipo: semCol(h, ['tipo doc']), rut: semCol(h, ['rut proveedor', 'rut emisor', 'rut']),
    razon: semCol(h, ['razon social']), folio: semCol(h, ['folio']),
    fecha: semCol(h, ['fecha docto', 'fecha documento']),
    exento: semCol(h, ['monto exento']), neto: semCol(h, ['monto neto']),
    iva: semCol(h, ['monto iva recuperable', 'monto iva']), ivaUC: semCol(h, ['iva uso comun']),
    otros: semCol(h, ['valor otro impuesto']), total: semCol(h, ['monto total']),
  };
  if (C.tipo < 0 || C.total < 0) return { error: 'No encuentro las columnas del RCV de compras (Tipo Doc y Monto Total).' };
  const num = (r, i) => i < 0 ? 0 : Math.round(pn(r[i]));
  const docs = [];
  for (const r of filas.slice(1)) {
    const tipo = String(r[C.tipo] || '').trim();
    if (!/^\d+$/.test(tipo)) continue;
    docs.push({
      tipo: +tipo, rut: rutClean(r[C.rut] || ''), razon: String(r[C.razon] || '').trim(),
      folio: String(r[C.folio] || '').trim(), fecha: parseFecha(r[C.fecha]) || '',
      exento: num(r, C.exento), neto: num(r, C.neto), iva: num(r, C.iva), ivaUC: num(r, C.ivaUC),
      otros: num(r, C.otros), total: num(r, C.total),
    });
  }
  if (!docs.length) return { error: 'El archivo no tiene documentos de compra reconocibles.' };
  return { docs };
}

/* Resumen de Ventas del SII: una línea por tipo de documento, terminada en (33), (39), (61)… */
function semVentas(texto) {
  const filas = parseCSV(texto).filter(r => r.some(c => String(c).trim()));
  const out = [];
  for (const r of filas) {
    const m = String(r[0] || '').match(/\((\d+)\)\s*$/);
    if (!m) continue;
    const n = i => Math.round(pn(r[i] || 0));
    out.push({ tipo: +m[1], docs: n(1), exento: n(2), neto: n(3), iva: n(4), total: n(5), tipoTxt: String(r[0] || '').trim() });
  }
  if (!out.length) return { error: 'No encontré el Resumen de Ventas del SII (las líneas terminan con el tipo de documento entre paréntesis).' };
  return { filas: out };
}

/* ---- Cálculo ---- */

function semTotales(doc) {
  doc = doc || {};
  const c = doc.compras || [], v = doc.ventas || [];
  const s = (arr, f) => sum(arr, x => SEM_SGN(x.tipo) * (+f(x) || 0));
  const vNeto = s(v, x => x.neto), vExento = s(v, x => x.exento), vIva = s(v, x => x.iva), vTotal = s(v, x => x.total);
  const cNeto = s(c, x => x.neto), cExento = s(c, x => x.exento);
  const cIva = s(c, x => (+x.iva || 0) + (+x.ivaUC || 0));
  const cOtros = s(c, x => x.otros), cTotal = s(c, x => (+x.total || 0) + (+x.otros || 0));
  const debito = Math.max(0, Math.round(vIva)), credito = Math.max(0, Math.round(cIva));
  // El remanente de crédito fiscal del mes anterior suma al crédito; si no se informa, es cero.
  const remAnt = Math.max(0, Math.round(+doc.remAnt || 0));
  const creditoTotal = credito + remAnt;
  const iva = Math.max(0, debito - creditoTotal), rem = Math.max(0, creditoTotal - debito);
  const tasa = +doc.tasaPPM > 0 ? +doc.tasaPPM : SEM_TASA_DEF;
  const ppm = Math.max(0, Math.round(vNeto * tasa / 100));
  return {
    vNeto: Math.round(vNeto), vExento: Math.round(vExento), vTotal: Math.round(vTotal),
    vDocs: Math.round(sum(v, x => x.docs || 0)),
    debito, cNeto: Math.round(cNeto), cExento: Math.round(cExento), cIva: Math.round(cIva),
    cOtros: Math.round(cOtros), cTotal: Math.round(cTotal), credito, remAnt, creditoTotal, iva, rem,
    tasa, ppm, f29: iva + ppm,
    docs: c.length, provs: new Set(c.map(x => x.rut).filter(Boolean)).size,
  };
}

/* Ranking de proveedores por monto documentado (la nota de crédito rebaja). */
function semProveedores(doc) {
  const m = new Map();
  for (const x of ((doc && doc.compras) || [])) {
    const k = x.rut || norm(x.razon);
    const o = m.get(k) || { rut: x.rut, razon: x.razon, total: 0, docs: 0 };
    o.total += SEM_SGN(x.tipo) * ((+x.total || 0) + (+x.otros || 0));
    o.docs += 1;
    if (x.razon) o.razon = x.razon;
    m.set(k, o);
  }
  const lista = [...m.values()];
  const total = lista.reduce((s, x) => s + x.total, 0) || 0;
  lista.forEach(x => { x.pct = total ? x.total / total * 100 : 0; });
  return { lista: lista.sort((a, b) => b.total - a.total), total };
}

const semMesTxt = ym => `${MESES[+String(ym).slice(5, 7) - 1] || ''} ${String(ym).slice(0, 4)}`.trim();
const semEtiqueta = k => /^\d{4}-\d{2}$/.test(k) ? semMesTxt(k) : fd(k);
/* Clave del informe: el mes (AAAA-MM) si la periodicidad es mensual; la fecha de corte en los demás casos. */
const semClave = (f, e) => semCfg(e || emp()).periodicidad === 'mensual' ? (f.ym || hoy().slice(0, 7)) : (f.corte || hoy());
/* Fecha de corte válida dentro del mes informado. */
function semCorteDe(ym, corte) {
  if (corte && String(corte).slice(0, 7) === ym) return corte;
  if (ym === hoy().slice(0, 7)) return hoy();
  return `${ym}-${pad(new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate())}`;
}
const fmtFechaHora = iso => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return String(iso);
  const p = n => pad(n);
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/* Remanente de crédito fiscal que entra al período: primero el F29 que trajo el SII, después
   el remanente que dejó el informe del mes anterior y, por último, el remanente inicial. */
function semRemanente(ym, e) {
  const cfg = semCfg(e);
  const c = (S.rcvsii || {})[ym];
  if (c && c.remAnt != null && c.remAnt !== '') {
    return { rem: Math.max(0, Math.round(+c.remAnt || 0)), fuente: c.remFuente || 'SII · F29 propuesta' };
  }
  const prev = prevYm(ym);
  const keys = Object.keys(S.semanal || {}).filter(k => {
    const d = S.semanal[k];
    return d && (d.ym === prev || String(k).slice(0, 7) === prev);
  }).sort();
  if (keys.length) {
    const t = semTotales(S.semanal[keys[keys.length - 1]]);
    if (t.rem > 0) return { rem: t.rem, fuente: `Remanente que dejó el informe de ${semMesTxt(prev)}` };
  }
  return { rem: cfg.remInicial, fuente: cfg.remInicial ? 'Remanente inicial configurado' : 'Sin remanente anterior' };
}

/* Vista previa del informe con los datos del SII guardados para el mes, sin haber creado el corte. */
function semDocDeCache(ym, clave, e) {
  const c = (S.rcvsii || {})[ym];
  if (!c) return null;
  const r = semRemanente(ym, e);
  return {
    fecha: clave, ym, periodicidad: semCfg(e).periodicidad, compras: c.compras || [], ventas: c.ventas || [],
    remAnt: r.rem, remFuente: r.fuente, tasaPPM: +((e || {}).tasaPPM) || SEM_TASA_DEF,
    fuente: 'SII', actualizado: c.actualizado || '', vistaPrevia: true,
  };
}

async function semGuardarCorte(fecha, patch) {
  const base = clone((S.semanal || {})[fecha] || { fecha, creado: new Date().toISOString(), creadoPor: S.uid });
  Object.assign(base, patch, { mod: new Date().toISOString(), modPor: S.uid });
  await putE(`semanal/${fecha}`, base);
}

/* ---- Llamada a la función sii-rcv de Supabase ---- */

const SII_ERROR = {
  401: 'Tu sesión venció: vuelve a entrar a la app.',
  403: 'No tienes permiso para consultar el SII en esta empresa.',
  404: 'Falta publicar la función sii-rcv en Supabase.',
};
async function siiLlamar(body) {
  if (!correoListo()) throw new Error('Inicia sesión en la nube para usar la conexión con el SII.');
  let res;
  try { res = await SB.client.functions.invoke('sii-rcv', { body }); }
  catch (e) { throw new Error('No se pudo contactar el servicio del SII. Revisa la conexión.'); }
  const { data, error } = res || {};
  if (error) {
    let j = null;
    try { j = await error.context.json(); } catch (e) {}
    if (j && j.mensaje) return { ok: false, codigo: j.codigo || '', mensaje: j.mensaje };
    const st = String((error.context && error.context.status) || '');
    throw new Error(SII_ERROR[st] || error.message || 'El servicio del SII rechazó la solicitud.');
  }
  if (!data) throw new Error('El servicio del SII no respondió.');
  return data;
}

/* Guarda en la empresa los datos públicos de la conexión SII (sin la clave). */
async function guardarSiiEmp(id, sii) {
  const prev = S.emps.find(x => x.id === id);
  const data = { ...(prev ? clone(prev) : {}), sii };
  delete data.id;
  await put(`empresas/${id}`, data);
}

/* ---- Pantalla ---- */

function vInformeIva() {
  const e = emp();
  if (!e) return head('Informe de IVA', '') + noEmp();
  if (!S.loaded.semanal) return loading();
  const cfg = semCfg(e);
  const f = S.f.sem || (S.f.sem = { ym: ymSel() || hoy().slice(0, 7), corte: hoy() });
  if (!/^\d{4}-\d{2}$/.test(f.ym || '')) f.ym = hoy().slice(0, 7);
  const corte = semCorteDe(f.ym, f.corte);
  const clave = cfg.periodicidad === 'mensual' ? f.ym : corte;
  const cache = (S.rcvsii || {})[f.ym];
  const guardado = (S.semanal || {})[clave];
  const doc = guardado || semDocDeCache(f.ym, clave, e);
  const t = semTotales(doc);
  const cortes = Object.keys(S.semanal || {});
  const esMes = k => /^\d{4}-\d{2}$/.test(k);
  const prevKey = cortes.filter(k => k < clave && (cfg.periodicidad === 'mensual' ? esMes(k) : !esMes(k))).sort().pop();
  const tp = semTotales(prevKey ? S.semanal[prevKey] : null);
  const hayPrev = !!prevKey;
  const difTxt = (a, b) => !hayPrev ? '<span class="muted">—</span>' : (() => {
    const d = a - b;
    return d === 0 ? '<span class="pill ok">Sin cambio</span>'
      : `<b style="color:${d > 0 ? 'var(--err)' : 'var(--ok)'}">${d > 0 ? '+' : ''}${fmt(d)}</b>`;
  })();
  const fila = (txt, a, b) => `<tr><td>${txt}</td><td class="n">${fmt(a)}</td><td class="n">${hayPrev ? fmt(b) : '—'}</td><td class="n">${difTxt(a, b)}</td></tr>`;
  const prov = semProveedores(doc);
  const top = prov.lista.slice(0, 10);
  const sii = e.sii || {};
  const envio = semEnvioCfg(e);
  if (!f.env) f.env = { email: envio.email, periodicidad: envio.periodicidad, dia: envio.dia };
  const envForm = f.env;
  const diaPer = SEM_ENV_PER.some(x => x[0] === envForm.periodicidad) ? envForm.periodicidad : 'semanal';
  const siiTxt = sii.guardado
    ? `<span class="pill ok">SII conectado</span> <span class="muted">Usuario ${esc(sii.usuario || '')}. La Clave Tributaria está guardada cifrada.</span>`
    : `<span class="pill bad">SII sin credenciales</span> <span class="muted">Entra a <a href="#empresas">Administración → Empresas</a>, presiona <b>Editar</b> en esta empresa y guarda el usuario y la Clave Tributaria del SII.</span>`;
  const subTitulo = cfg.periodicidad === 'mensual'
    ? `Período ${semMesTxt(f.ym)}`
    : `Período ${semMesTxt(f.ym)} · corte al ${fd(corte)}`;
  const estadoDoc = doc && doc.vistaPrevia
    ? `<div class="note">Vista previa con los datos del SII guardados para ${esc(semMesTxt(f.ym))}${doc.actualizado ? ` (consultados el ${esc(fmtFechaHora(doc.actualizado))})` : ''}. Presiona <b>Traer datos del SII</b> para actualizar y guardar este corte.</div>`
    : '';

  return head('Informe de IVA', `${subTitulo} · arma el F29 proyectado con el Registro de Compras, el Resumen de Ventas y el remanente de crédito fiscal del mes anterior.`,
      doc ? `<button class="btn" data-act="pdf" data-what="semanal" data-id="${esc(clave)}">Descargar PDF</button>` : '') +
    `<div class="grid2">
      <div class="sheet"><div class="sheet-h"><h2>Período a informar</h2><span class="sub">Configuración guardada por empresa</span></div><div class="sheet-b"><div class="form">
        <label>Periodicidad<select id="inf-per" data-save="infPer">${SEM_PER.map(([k, txt]) => `<option value="${k}"${cfg.periodicidad === k ? ' selected' : ''}>${txt}</option>`).join('')}</select></label>
        <label>Período (mes)<input id="sem-ym" type="month" data-f="sem.ym" value="${esc(f.ym)}"></label>
        <label>Fecha de corte<input id="sem-corte" type="date" data-f="sem.corte" value="${esc(corte)}"${cfg.periodicidad === 'mensual' ? ' disabled' : ''}></label>
        <label>Remanente inicial<input id="inf-rem" class="num" data-save="infRem" value="${esc(cfg.remInicial || '')}" placeholder="0" inputmode="numeric"></label>
      </div><p class="muted" style="font-size:12.5px;margin:10px 0 0">La periodicidad define cómo se nombra y guarda cada informe: semanal o quincenal usan la fecha de corte; mensual usa el mes completo. El remanente inicial solo se usa si no hay remanente del F29 ni del informe anterior. El PPM usa la tasa de la empresa (${esc(e.tasaPPM || SEM_TASA_DEF)}%).</p></div></div>

      <div class="sheet"><div class="sheet-h"><h2>Datos del SII</h2><span class="sub">Registro de Compras, Resumen de Ventas y remanente del F29</span></div><div class="sheet-b">
        <p style="margin:0 0 8px">${siiTxt}</p>
        <div class="row" style="flex-wrap:wrap;gap:8px">
          <button class="btn pri" data-act="sem-sii">Traer datos del SII</button>
          ${cache ? `<span class="muted">Consultado el ${esc(fmtFechaHora(cache.actualizado))} · ${(cache.compras || []).length} compra(s), ${(cache.ventas || []).length} tipo(s) de venta</span>` : '<span class="muted">Este período aún no se consulta</span>'}
        </div>
        ${f._sii ? `<div class="note" style="margin-top:10px">${esc(f._sii)}</div>` : ''}
        ${f._siiErr ? `<div class="note warn" style="margin-top:10px">${esc(f._siiErr)}</div>` : ''}
        <p class="muted" style="font-size:12.5px;margin:10px 0 0">Los datos del mes se consultan una sola vez y quedan guardados; los cortes de la semana o del mes los reutilizan sin volver a entrar al SII. El remanente de crédito fiscal del mes anterior se suma al crédito para calcular el IVA y el F29.</p>
      </div></div>
    </div>

    ${doc ? `${estadoDoc}<div class="kpis">
      <div class="kpi"><span>Ventas netas</span><b>${fmt(t.vNeto)}</b><small>${t.vDocs} documentos</small></div>
      <div class="kpi"><span>IVA débito</span><b>${fmt(t.debito)}</b><small>compras afectas ${fmt(t.cNeto)}</small></div>
      <div class="kpi"><span>IVA crédito</span><b>${fmt(t.credito)}</b><small>${t.docs} documentos, ${t.provs} proveedores</small></div>
      <div class="kpi"><span>Remanente mes anterior</span><b>${fmt(t.remAnt)}</b><small>${esc(doc.remFuente || 'Sin remanente informado')}</small></div>
      <div class="kpi"><span>${t.rem ? 'Remanente para el mes siguiente' : 'IVA por pagar'}</span><b>${fmt(t.rem || t.iva)}</b><small>${t.rem ? `Crédito total ${fmt(t.creditoTotal)}` : `PPM ${fmt(t.ppm)}`}</small></div>
      <div class="kpi"><span>F29 proyectado</span><b style="color:var(--accent)">${fmt(t.f29)}</b><small>IVA + PPM</small></div></div>

     <div class="sheet"><div class="sheet-h"><h2>Comparación con el corte anterior</h2><span class="sub">${prevKey ? 'Corte al ' + esc(semEtiqueta(prevKey)) : 'Todavía no hay un corte anterior'}</span></div>
      <div class="scroll"><table><thead><tr><th>Concepto</th><th class="n">Corte ${esc(semEtiqueta(clave))}</th><th class="n">${prevKey ? 'Corte ' + esc(semEtiqueta(prevKey)) : 'Anterior'}</th><th class="n">Diferencia</th></tr></thead><tbody>
      ${fila('Ventas netas', t.vNeto, tp.vNeto)}
      ${fila('IVA débito', t.debito, tp.debito)}
      ${fila('Compras afectas netas', t.cNeto, tp.cNeto)}
      ${fila('IVA crédito (compras)', t.credito, tp.credito)}
      ${fila('Remanente mes anterior', t.remAnt, tp.remAnt)}
      ${fila('IVA por pagar', t.iva, tp.iva)}
      ${fila('PPM', t.ppm, tp.ppm)}
      ${fila('Total F29', t.f29, tp.f29)}
      <tr><td>Documentos de compra</td><td class="n">${t.docs}</td><td class="n">${hayPrev ? tp.docs : '—'}</td><td class="n">${hayPrev ? (t.docs - tp.docs === 0 ? '<span class="pill ok">Sin cambio</span>' : (t.docs - tp.docs > 0 ? '+' : '') + (t.docs - tp.docs)) : '<span class="muted">—</span>'}</td></tr>
      <tr><td>Proveedores distintos</td><td class="n">${t.provs}</td><td class="n">${hayPrev ? tp.provs : '—'}</td><td class="n">${hayPrev ? (t.provs - tp.provs === 0 ? '<span class="pill ok">Sin cambio</span>' : (t.provs - tp.provs > 0 ? '+' : '') + (t.provs - tp.provs)) : '<span class="muted">—</span>'}</td></tr>
      </tbody></table></div></div>

     <div class="sheet"><div class="sheet-h"><h2>Proveedores por participación</h2><span class="sub">Total documentado ${fmt(prov.total)} · ${prov.lista.length} proveedores</span></div>
      <div class="scroll"><table><thead><tr><th>Razón social</th><th class="n">Monto total</th><th class="n">%</th><th class="n">Recuento</th></tr></thead><tbody>
      ${top.map(x => `<tr><td>${esc(x.razon || rutFmt(x.rut))}</td><td class="n">${fmt(x.total)}</td><td class="n">${(x.pct).toFixed(2).replace('.', ',')}%</td><td class="n">${x.docs}</td></tr>`).join('')}
      ${prov.lista.length > 10 ? `<tr><td class="muted">… ${prov.lista.length - 10} proveedores más</td><td class="n muted">${fmt(prov.total - top.reduce((s, x) => s + x.total, 0))}</td><td></td><td></td></tr>` : ''}
      <tr><td><b>Total general</b></td><td class="n"><b>${fmt(prov.total)}</b></td><td class="n">100,00%</td><td class="n"><b>${prov.lista.reduce((s, x) => s + x.docs, 0)}</b></td></tr>
      </tbody></table></div></div>` : `<div class="sheet"><div class="empty"><h3>Sin datos para este período</h3><p>Guarda las credenciales del SII y presiona <b>Traer datos del SII</b> para armar el informe. También puedes cargar los archivos a mano más abajo.</p></div></div>`}

     <details${doc ? '' : ' open'}><summary style="cursor:pointer;font-weight:600;padding:12px 16px">Carga manual desde archivos del SII (respaldo)</summary>
       <div class="grid2"><div class="sheet"><div class="sheet-h"><h2>Compras del período</h2><span class="sub">Registro de Compras del SII (CSV)</span></div><div class="sheet-b">
        <div class="row" style="flex-wrap:wrap;gap:8px"><input type="file" accept=".csv,.txt" data-file="semcompras"><span class="muted">o pega el listado abajo</span></div>
        <textarea id="sem-comp-txt" placeholder="Nro;Tipo Doc;... (pega acá el CSV del SII)" style="width:100%;min-height:80px;margin-top:8px"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn pri" data-act="sem-comp">Cargar compras en este corte</button>
        ${doc && doc.compras && doc.compras.length ? `<span class="muted">${doc.compras.length} documentos en el corte ${esc(semEtiqueta(clave))}</span>` : '<span class="muted">Sin compras cargadas</span>'}</div></div></div>
       <div class="sheet"><div class="sheet-h"><h2>Ventas del período</h2><span class="sub">Resumen de Ventas del SII</span></div><div class="sheet-b">
        <div class="row" style="flex-wrap:wrap;gap:8px"><input type="file" accept=".csv,.txt" data-file="semventas"><span class="muted">o pega el resumen abajo</span></div>
        <textarea id="sem-vent-txt" placeholder="Tipo Documento;Total Documentos;Monto Exento;Monto Neto;Monto IVA;Monto Total" style="width:100%;min-height:60px;margin-top:8px"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn pri" data-act="sem-vent">Cargar ventas en este corte</button>
        ${doc && doc.ventas && doc.ventas.length ? `<span class="muted">${doc.ventas.length} línea(s) en el corte ${esc(semEtiqueta(clave))}</span>` : '<span class="muted">Sin ventas cargadas</span>'}</div></div></div></div>
     </details>

     <div class="sheet"><div class="sheet-h"><h2>Informes guardados</h2><div class="row"><span class="sub">${cortes.length}</span><button class="btn sm" data-act="inf-envio-cfg">${envio.activo ? 'Programación de envío' : 'Programar envíos'}</button></div></div>
      ${envio.activo ? `<div class="note" style="margin:10px 12px 0">Envío programado: <b>${esc(infEnvioTxt(envio))}</b> a <b>${esc(envio.email)}</b>${envio.ultimo ? ` · último envío ${fd(envio.ultimo)}` : ' · todavía no se ha enviado'}${envio.ultimoEstado === 'error' ? ` · <span style="color:var(--bad)">último intento con error: ${esc(envio.ultimoError || 'sin detalle')}</span>` : ''}</div>` : ''}
      ${f.envOpen ? `<div class="sheet-b" style="border-bottom:1px solid var(--line)"><div class="form">
        <label>Correo de destino<input id="inf-env-email" type="email" data-f="sem.env.email" value="${esc(envForm.email || '')}" placeholder="cliente@correo.cl"></label>
        <label>Periodicidad del envío<select id="inf-env-per" data-f="sem.env.periodicidad">${SEM_ENV_PER.map(([k, txt]) => `<option value="${k}"${diaPer === k ? ' selected' : ''}>${txt}</option>`).join('')}</select></label>
        <label>Día del envío<select id="inf-env-dia" data-f="sem.env.dia">${infDiaOpciones(diaPer, envForm.dia)}</select></label>
      </div><p class="muted" style="font-size:12.5px;margin:10px 0 0">El correo sale cerca de las 09:00, hora de Chile. En cada envío el sistema consulta el SII del período, actualiza el informe, lo guarda en esta lista y manda el PDF al correo indicado. Semanal y quincenal envían el mes en curso; mensual envía el mes anterior cerrado. El mismo correo se usa para el botón Enviar por correo.</p>
      <div class="row" style="margin-top:10px;flex-wrap:wrap"><button class="btn pri" data-act="inf-envio-save">Guardar programación</button>${envio.activo ? confirmBtn('infEnvioQuitar', 'Quitar programación') : ''}<span class="muted">Semanal: un día de la semana. Quincenal: dos veces al mes. Mensual: el día elegido.</span></div></div>` : ''}
      ${cortes.length ? `<div class="scroll"><table><thead><tr><th>Período / corte</th><th class="n">Ventas netas</th><th class="n">Rem. anterior</th><th class="n">IVA por pagar</th><th class="n">PPM</th><th class="n">F29</th><th>Documentos</th><th></th></tr></thead><tbody>
      ${cortes.slice().sort().reverse().map(k => { const x = semTotales(S.semanal[k]); return `<tr${k === clave ? ' class="picked"' : ''}><td class="c">${esc(semEtiqueta(k))}</td><td class="n">${fmt(x.vNeto)}</td><td class="n">${fmt(x.remAnt)}</td><td class="n">${fmt(x.iva)}</td><td class="n">${fmt(x.ppm)}</td><td class="n"><b>${fmt(x.f29)}</b></td><td class="n">${x.docs}</td><td><div class="row" style="justify-content:flex-end"><button class="btn sm" data-act="inf-mail" data-id="${esc(k)}">Enviar por correo</button><button class="btn sm" data-act="pdf" data-what="semanal" data-id="${esc(k)}">PDF</button>${confirmBtn('semDel:' + k, 'Eliminar')}</div></td></tr>`; }).join('')}
      </tbody></table></div>` : '<div class="empty"><h3>Todavía no hay informes guardados</h3><p>Elige el período y presiona <b>Traer datos del SII</b>, o carga los archivos a mano.</p></div>'}</div>`;
}

/* ---- PDF del informe ---- */

function repSemanalPDF(fecha) {
  const e = emp() || {};
  const doc = (S.semanal || {})[fecha];
  if (!doc) return null;
  const t = semTotales(doc), prov = semProveedores(doc);
  const cortes = Object.keys(S.semanal || {}).sort();
  const prevKey = cortes.filter(k => k < fecha).pop();
  const tp = semTotales(prevKey ? S.semanal[prevKey] : null);
  const g = [0.38, 0.45, 0.41];
  const pdf = new MiniPDF(false), M = 34, usable = pdf.W - 2 * M;
  let y = 0;
  const signo = d => (d > 0 ? '+' : d < 0 ? '-' : '') + fmt(Math.abs(d));
  const subPdf = /^\d{4}-\d{2}$/.test(fecha) ? `Período ${semMesTxt(fecha)}` : `Corte al ${fd(fecha)}`;

  const cabecera = () => {
    y = M;
    pdf.text(M, y + 9, e.razon || '', { bold: 1, size: 11 });
    pdf.text(M, y + 21, `RUT ${rutFmt(e.rut)}${e.giro ? ' · ' + e.giro : ''}`, { size: 7.5, color: g });
    pdf.text(pdf.W - M, y + 9, 'Informe de IVA', { bold: 1, size: 12, align: 'right' });
    pdf.text(pdf.W - M, y + 21, subPdf, { size: 7.5, align: 'right', color: g });
    y += 38; pdf.line(M, y, pdf.W - M, y, 0.8, 0.2); y += 12;
  };
  const lugar = h => { if (y + h > pdf.H - M - 26) { pdf.newPage(); cabecera(); } };
  const titulo = txt => { lugar(24); pdf.text(M, y + 9, txt, { bold: 1, size: 9.5 }); y += 20; };
  const tabla = (cols, filas) => {
    const tw = sum(cols, c => c.w), ws = cols.map(c => c.w / tw * usable), xs = [];
    let x = M; ws.forEach(w => { xs.push(x); x += w; });
    lugar(18); pdf.rect(M, y, usable, 14, [0.9, 0.93, 0.91]);
    cols.forEach((c, i) => { if (!c.h) return; pdf.text(c.align === 'right' ? xs[i] + ws[i] - 4 : xs[i] + 4, y + 9.5, pdf.fit(c.h.toUpperCase(), ws[i] - 6, 6.5, 1), { size: 6.5, bold: 1, align: c.align, color: g }); });
    y += 16;
    for (const f of filas) {
      const h = 13; lugar(h + 2);
      if (f.style === 'sub') pdf.rect(M, y, usable, h, [0.95, 0.965, 0.955]);
      if (f.style === 'tot') { pdf.rect(M, y, usable, h, [0.93, 0.95, 0.94]); pdf.line(M, y, pdf.W - M, y, 0.8, 0.15); }
      (f.cells || f).forEach((v, i) => {
        const c = cols[i]; if (v == null || v === '') return;
        pdf.text(c.align === 'right' ? xs[i] + ws[i] - 4 : xs[i] + 4, y + h - 4, pdf.fit(String(v), ws[i] - 8, 7.5, f.style === 'tot' ? 1 : 0), { size: 7.5, bold: f.style === 'tot' ? 1 : 0, align: c.align });
      });
      if (!f.style) pdf.line(M, y + h, pdf.W - M, y + h, 0.3, 0.86);
      y += h;
    }
    y += 8;
  };

  cabecera();

  titulo('1. Resumen de ventas y compras del período');
  tabla([{ h: 'Concepto', w: 3.2 }, { h: 'Exento', w: 1.1, align: 'right' }, { h: 'Neto', w: 1.2, align: 'right' }, { h: 'IVA', w: 1.1, align: 'right' }, { h: 'Otros imp.', w: 1.1, align: 'right' }, { h: 'Total', w: 1.3, align: 'right' }], [
    { cells: ['Ventas del período', FZ(t.vExento), FZ(t.vNeto), FZ(t.debito), '', F(t.vTotal)] },
    { cells: ['Compras del período (notas de crédito restan)', FZ(t.cExento), FZ(t.cNeto), FZ(t.credito), FZ(t.cOtros), F(t.cTotal)] },
  ]);
  lugar(14);
  pdf.text(M, y, `Documentos: ${t.docs} de compra (${t.provs} proveedores) y ${t.vDocs} de venta.`, { size: 7.5, color: g });
  y += 14;

  titulo('2. IVA y Formulario 29');
  tabla([{ h: 'Concepto', w: 5 }, { h: 'Monto', w: 1.6, align: 'right' }], [
    { cells: ['IVA débito (ventas del período)', F(t.debito)] },
    { cells: ['IVA crédito (compras del período)', F(t.credito)] },
    { cells: [`Remanente de crédito fiscal del mes anterior${doc.remFuente ? ' · ' + doc.remFuente : ''}`, F(t.remAnt)] },
    { cells: ['Crédito total (compras + remanente anterior)', F(t.creditoTotal)] },
    { cells: [t.rem ? 'Remanente de crédito fiscal para el período siguiente' : 'IVA por pagar', F(t.rem || t.iva)] },
    { cells: [`PPM (${String(t.tasa).replace('.', ',')}% sobre ventas netas)`, F(t.ppm)] },
    { style: 'tot', cells: ['Total estimado a pagar (F29)', F(t.f29)] },
  ]);

  if (prevKey) {
    titulo(`3. Comparación con el corte al ${fd(prevKey)}`);
    tabla([{ h: 'Concepto', w: 3.4 }, { h: 'Corte actual', w: 1.5, align: 'right' }, { h: 'Corte anterior', w: 1.5, align: 'right' }, { h: 'Diferencia', w: 1.4, align: 'right' }], [
      { cells: ['Ventas netas', F(t.vNeto), F(tp.vNeto), signo(t.vNeto - tp.vNeto)] },
      { cells: ['IVA débito', F(t.debito), F(tp.debito), signo(t.debito - tp.debito)] },
      { cells: ['Compras afectas netas', F(t.cNeto), F(tp.cNeto), signo(t.cNeto - tp.cNeto)] },
      { cells: ['IVA crédito', F(t.credito), F(tp.credito), signo(t.credito - tp.credito)] },
      { cells: ['Remanente mes anterior', F(t.remAnt), F(tp.remAnt), signo(t.remAnt - tp.remAnt)] },
      { cells: ['IVA por pagar', F(t.iva), F(tp.iva), signo(t.iva - tp.iva)] },
      { cells: ['PPM', F(t.ppm), F(tp.ppm), signo(t.ppm - tp.ppm)] },
      { style: 'tot', cells: ['Total F29', F(t.f29), F(tp.f29), signo(t.f29 - tp.f29)] },
    ]);
    lugar(14);
    pdf.text(M, y, `Documentos de compra: ${t.docs} (antes ${tp.docs}) · proveedores: ${t.provs} (antes ${tp.provs}).`, { size: 7.5, color: g });
    y += 14;
  }

  titulo('4. Proveedores por participación en las compras');
  const filas = prov.lista.slice(0, 12).map(x => ({ cells: [x.razon || rutFmt(x.rut), F(x.total), x.pct.toFixed(2).replace('.', ',') + '%', String(x.docs)] }));
  const resto = prov.lista.slice(12);
  if (resto.length) filas.push({ cells: [`Otros ${resto.length} proveedores`, F(resto.reduce((s, x) => s + x.total, 0)), resto.reduce((s, x) => s + x.pct, 0).toFixed(2).replace('.', ',') + '%', String(resto.reduce((s, x) => s + x.docs, 0))] });
  filas.push({ style: 'tot', cells: ['Total general', F(prov.total), '100,00%', String(prov.lista.reduce((s, x) => s + x.docs, 0))] });
  tabla([{ h: 'Razón social', w: 4 }, { h: 'Monto total', w: 1.5, align: 'right' }, { h: '%', w: 1, align: 'right' }, { h: 'Doc.', w: .8, align: 'right' }], filas);

  // Nota de responsabilidad
  lugar(40);
  let lin = '';
  const size = 6.4;
  for (const w of String(AVISO_INFORME).split(/\s+/)) {
    const prueba = lin ? lin + ' ' + w : w;
    if (pdf.tw(prueba, size, 0) > usable && lin) { pdf.text(M, y + size, lin, { size, color: g }); y += size + 2.4; lin = w; lugar(12); }
    else lin = prueba;
  }
  if (lin) { pdf.text(M, y + size, lin, { size, color: g }); y += size + 2.4; }

  const n = pdf.pages.length;
  pdf.pages.forEach((pg, i) => {
    pdf.c = pg;
    pdf.text(M, pdf.H - M + 8, `Emitido el ${fd(hoy())} con Partida Doble`, { size: 6.5, color: g });
    pdf.text(pdf.W - M, pdf.H - M + 8, `Página ${i + 1} de ${n}`, { size: 6.5, align: 'right', color: g });
  });
  return { bytes: pdf.out(), nombre: `informe_iva_${rutClean(e.rut)}_${fecha}.pdf` };
}
