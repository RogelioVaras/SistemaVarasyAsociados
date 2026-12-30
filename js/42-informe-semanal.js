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
  const basePPM = Math.round(vNeto + vExento);
  const ppm = Math.max(0, Math.round(basePPM * tasa / 100));
  return {
    vNeto: Math.round(vNeto), vExento: Math.round(vExento), vTotal: Math.round(vTotal),
    vDocs: Math.round(sum(v, x => x.docs || 0)),
    debito, cNeto: Math.round(cNeto), cExento: Math.round(cExento), cIva: Math.round(cIva),
    cOtros: Math.round(cOtros), cTotal: Math.round(cTotal), credito, remAnt, creditoTotal, iva, rem,
    tasa, basePPM, ppm, f29: iva + ppm,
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

/* PDF de un documento desde los portales del SII (acción pdf de sii-rcv): devuelve el archivo
   con su nombre o un aviso cuando el portal no lo tiene. */
async function siiPdfDescargar(body) {
  if (!correoListo()) throw new Error('Inicia sesión en la nube para usar la conexión con el SII.');
  const c = window.PD_CONFIG || {};
  const tok = (SB.session && SB.session.access_token) || '';
  if (!c.supabaseUrl || !tok) throw new Error('Tu sesión venció: vuelve a entrar a la app.');
  let res;
  try {
    res = await fetch(`${c.supabaseUrl}/functions/v1/sii-rcv`, {
      method: 'POST',
      headers: { apikey: c.supabaseAnonKey || '', Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (e) { throw new Error('No se pudo contactar el servicio del SII. Revisa la conexión.'); }
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  if (res.ok && ct.includes('application/pdf')) {
    const cd = res.headers.get('content-disposition') || '';
    const m = /filename="?([^";]+)"?/i.exec(cd);
    const nombre = (m && m[1]) || `documento_sii_${String(body.folio || '').replace(/[^0-9A-Za-z_-]/g, '')}.pdf`;
    return { ok: true, blob: await res.blob(), nombre };
  }
  let j = null;
  try { j = await res.json(); } catch (e) {}
  if (res.status === 401) throw new Error(SII_ERROR[401]);
  if (res.status === 403) throw new Error(SII_ERROR[403]);
  if (res.status === 404) throw new Error(SII_ERROR[404]);
  return { ok: false, mensaje: (j && j.mensaje) || 'El SII no entregó el PDF de este documento.' };
}

/* Abre en otra pestaña (o descarga) el PDF de un documento del SII elegido en los paneles. */
async function abrirPdfSii(t, tipo) {
  const e = emp(); if (!e) return;
  if (S.ro) { toast('Tu rol es Lector: no puedes consultar el SII.', 'err'); return; }
  if (!(e.sii && e.sii.guardado)) { toast('Primero guarda las credenciales del SII en Administración → Empresas → Editar.', 'err'); return; }
  const d = t && t.dataset ? t.dataset : {};
  const body = { accion: 'pdf', empresaId: e.id, tipoDoc: tipo, folio: String(d.folio || ''), rut: String(d.rut || ''), fecha: String(d.fecha || '') };
  if (tipo === 'honorario') body.codBarras = String(d.cod || '');
  const w = (typeof window !== 'undefined' && typeof window.open === 'function') ? window.open('', '_blank') : null;
  toast('Buscando el PDF en el SII…');
  let r = null;
  try { r = await siiPdfDescargar(body); }
  catch (err) { r = { ok: false, mensaje: err && err.message ? err.message : 'No se pudo obtener el PDF.' }; }
  if (!r || !r.ok) {
    if (w && !w.closed) { try { w.close(); } catch (err) {} }
    toast((r && r.mensaje) || 'El SII no entregó el PDF de este documento.', 'err');
    return;
  }
  const u = URL.createObjectURL(r.blob);
  if (w && !w.closed) {
    try { w.location.href = u; setTimeout(() => URL.revokeObjectURL(u), 120000); toast('PDF abierto en otra pestaña: ' + r.nombre); return; } catch (err) {}
  }
  const a = document.createElement('a'); a.href = u; a.download = r.nombre; document.body.appendChild(a); a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(u); }, 2000);
  toast('PDF descargado: ' + r.nombre);
}

/* Guarda en la empresa los datos públicos de la conexión SII (sin la clave). */
async function guardarSiiEmp(id, sii) {
  const prev = S.emps.find(x => x.id === id);
  const data = { ...(prev ? clone(prev) : {}), sii };
  delete data.id;
  await put(`empresas/${id}`, data);
}

/* ---- Pantalla ---- */

/* Constancia de los envíos por correo del Informe de IVA (la guarda la función enviar-informe-iva). */
function infEnviosSheet(e) {
  const lista = ((((e || {}).informeIva || {}).envios) || []).filter(Boolean);
  const fila = x => {
    const ok = x.estado === 'ok';
    const est = ok ? '<span class="pill ok">Enviado</span>'
      : `<span class="pill bad">Error</span>${x.error ? ` <span class="muted">${esc(String(x.error).slice(0, 140))}</span>` : ''}`;
    const copia = !ok ? '<span class="muted">—</span>'
      : (x.copia
        ? `<span class="pill ok">Sí</span>${x.copiaCarpeta ? ` <span class="muted">${esc(x.copiaCarpeta)}</span>` : ''}`
        : `<span class="pill warn">No</span>${x.copiaError ? ` <span class="muted">${esc(String(x.copiaError).slice(0, 120))}</span>` : ''}`);
    const pdf = ok && x.pdfArchivado !== false ? `<button class="btn sm" data-act="inf-envio-pdf" data-id="${esc(x.id)}">PDF enviado</button>` : '<span class="muted">—</span>';
    return `<tr><td class="c">${esc(fmtFechaHora(x.t))}</td><td>${esc(x.etiqueta || semEtiqueta(x.clave || ''))}</td><td>${esc(x.para || '')}</td><td>${x.por === 'programado' ? 'Programado' : 'Manual'}</td><td>${est}</td><td>${copia}</td><td>${pdf}</td></tr>`;
  };
  return `<div class="sheet" style="margin-top:14px"><div class="sheet-h"><h2>Envíos realizados</h2><div class="row"><span class="sub">${lista.length}</span></div></div>
   ${lista.length ? `<div class="scroll"><table><thead><tr><th>Fecha y hora</th><th>Informe</th><th>Destinatario</th><th>Origen</th><th>Estado</th><th>Copia en Enviados</th><th></th></tr></thead><tbody>${lista.slice(0, 40).map(fila).join('')}</tbody></table></div>` : '<div class="empty"><h3>Sin envíos registrados</h3><p>Aquí queda la constancia de cada envío del informe, manual o programado, con el PDF que salió.</p></div>'}
  </div>`;
}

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
      </tbody></table></div>` : '<div class="empty"><h3>Todavía no hay informes guardados</h3><p>Elige el período y presiona <b>Traer datos del SII</b>, o carga los archivos a mano.</p></div>'}</div>` + infEnviosSheet(e);
}

/* ---- PDF del informe ---- */

const informeIvaPDF = (() => {
  'use strict';
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const NF = new Intl.NumberFormat('es-CL');
  const LOGO_B64 = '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';
  const LOGO_W = 150, LOGO_H = 165;

  const fmt = (n) => { n = Math.round(+n || 0); return n < 0 ? '(' + NF.format(-n) + ')' : NF.format(n); };
  const fz = (n) => Math.round(+n || 0) === 0 ? '' : fmt(n);
  const P = (n) => { const v = Math.round(+n || 0); return (v < 0 ? '-$' : '$') + NF.format(Math.abs(v)); };
  const pc = (n) => (Math.round((+n || 0) * 100) / 100).toFixed(2).replace('.', ',') + '%';
  const pad = (n) => String(n).padStart(2, '0');
  const fd = (s) => s ? String(s).slice(8, 10) + '-' + String(s).slice(5, 7) + '-' + String(s).slice(0, 4) : '';
  const sum = (arr, f) => (arr || []).reduce((s, x) => s + (+f(x) || 0), 0);
  const rutClean = (r) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
  const rutFmt = (r) => { const c = rutClean(r); if (c.length < 2) return r || ''; return c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + c.slice(-1); };
  const mesNombre = (ym) => MESES[+String(ym).slice(5, 7) - 1] || '';
  const mesTxt = (ym) => `${mesNombre(ym)} ${String(ym).slice(0, 4)}`.trim();
  const mesMin = (ym) => mesNombre(ym).toLowerCase();
  const prevYm = (ym) => { let [y, m] = String(ym).split('-').map(Number); m--; if (!m) { m = 12; y--; } return `${y}-${pad(m)}`; };
  const ultimoDia = (ym) => new Date(+String(ym).slice(0, 4), +String(ym).slice(5, 7), 0).getDate();
  const fechaLarga = (iso) => `${+String(iso).slice(8, 10)} de ${mesMin(iso)} de ${String(iso).slice(0, 4)}`;
  const limpiarNombre = (s) => {
    let t = String(s || '').trim();
    try { if (/[ÃÂ]/.test(t)) { const x = decodeURIComponent(escape(t)); if (x && x.length) t = x; } } catch (e) { /* deja el texto como está */ }
    return t.replace(/\s+/g, ' ');
  };
  const nMeses = (ym) => `${mesNombre(ym)} ${String(ym).slice(0, 4)}`;

  /* ---- Cálculos del informe ---- */
  const SEM_SGN = (t) => +t === 61 ? -1 : 1;
  function totales(doc) {
    doc = doc || {};
    const c = doc.compras || [], v = doc.ventas || [];
    const s = (arr, f) => sum(arr, (x) => SEM_SGN(x.tipo) * (+f(x) || 0));
    const vNeto = s(v, (x) => x.neto), vExento = s(v, (x) => x.exento), vIva = s(v, (x) => x.iva), vTotal = s(v, (x) => x.total);
    const cNeto = s(c, (x) => x.neto), cExento = s(c, (x) => x.exento);
    const cIva = s(c, (x) => (+x.iva || 0) + (+x.ivaUC || 0));
    const cOtros = s(c, (x) => x.otros), cTotal = s(c, (x) => (+x.total || 0) + (+x.otros || 0));
    const debito = Math.max(0, Math.round(vIva)), credito = Math.max(0, Math.round(cIva));
    const remAnt = Math.max(0, Math.round(+doc.remAnt || 0));
    const creditoTotal = credito + remAnt;
    const iva = Math.max(0, debito - creditoTotal), rem = Math.max(0, creditoTotal - debito);
    const tasa = +doc.tasaPPM > 0 ? +doc.tasaPPM : 0.125;
    const basePPM = Math.round(vNeto + vExento);
    const ppm = Math.max(0, Math.round(basePPM * tasa / 100));
    return {
      vNeto: Math.round(vNeto), vExento: Math.round(vExento), vTotal: Math.round(vTotal),
      vDocs: Math.round(sum(v, (x) => x.docs || 0)),
      debito, cNeto: Math.round(cNeto), cExento: Math.round(cExento), cIva: Math.round(cIva),
      cOtros: Math.round(cOtros), cTotal: Math.round(cTotal), credito, remAnt, creditoTotal, iva, rem,
      tasa, basePPM, ppm, f29: iva + ppm,
      docs: c.length, provs: new Set(c.map((x) => x.rut).filter(Boolean)).size,
    };
  }
  function proveedores(doc) {
    const m = new Map();
    for (const x of ((doc && doc.compras) || [])) {
      const k = x.rut || limpiarNombre(x.razon).toLowerCase();
      const o = m.get(k) || { rut: x.rut, razon: limpiarNombre(x.razon), total: 0, docs: 0 };
      o.total += SEM_SGN(x.tipo) * ((+x.total || 0) + (+x.otros || 0));
      o.docs += 1;
      const rz = limpiarNombre(x.razon); if (rz) o.razon = rz;
      m.set(k, o);
    }
    const lista = [...m.values()];
    const total = lista.reduce((s, x) => s + x.total, 0) || 0;
    lista.forEach((x) => { x.pct = total ? x.total / total * 100 : 0; });
    return { lista: lista.sort((a, b) => b.total - a.total), total };
  }
  function comprasResumen(doc) {
    const c = (doc && doc.compras) || [];
    let afectasN = 0, afectasM = 0, exentasN = 0, exentasM = 0, ncN = 0, ncM = 0;
    for (const x of c) {
      const tipo = +x.tipo || 0, monto = (+x.total || 0) + (+x.otros || 0);
      if (tipo === 61) { ncN++; ncM += Math.abs(monto); }
      else if (tipo === 34) { exentasN++; exentasM += monto; }
      else { afectasN++; afectasM += monto; }
    }
    return { total: c.length, afectasN, afectasM, exentasN, exentasM, ncN, ncM };
  }
  function etiquetaVentas(doc) {
    const v = (doc && doc.ventas) || [];
    const tipos = [...new Set(v.map((x) => +x.tipo).filter(Boolean))];
    if (tipos.length === 1 && tipos[0] === 48) return 'comprobantes de pago electrónico';
    if (tipos.length === 1 && tipos[0] === 39) return 'boletas electrónicas';
    if (tipos.length === 1 && tipos[0] === 33) return 'facturas electrónicas';
    if (tipos.length === 0 || (tipos.length === 1 && tipos[0] === 61)) return 'documentos de venta';
    return 'documentos de venta';
  }
  function etiquetaCompras(r) {
    if (r.afectasN > 0 && r.exentasN === 0 && r.ncN === 0) return r.total === 1 ? 'factura electrónica afecta' : 'facturas electrónicas afectas';
    const partes = [];
    if (r.afectasN) partes.push(`${r.afectasN} ${r.afectasN === 1 ? 'factura afecta' : 'facturas afectas'}`);
    if (r.exentasN) partes.push(`${r.exentasN} ${r.exentasN === 1 ? 'factura exenta' : 'facturas exentas'}`);
    if (r.ncN) partes.push(`${r.ncN} ${r.ncN === 1 ? 'nota de crédito' : 'notas de crédito'}`);
    return 'documentos de compra' + (partes.length ? ' (' + partes.join(', ') + ')' : '');
  }
  function mesDatos(doc, clave) {
    doc = doc || {};
    if (doc.ym && /^\d{4}-\d{2}$/.test(String(doc.ym))) return String(doc.ym);
    if (/^\d{4}-\d{2}$/.test(clave)) return clave;
    const cnt = {};
    for (const c of (doc.compras || [])) {
      const m = String(c.fecha || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(m)) cnt[m] = (cnt[m] || 0) + 1;
    }
    let best = '', bv = 0;
    for (const k of Object.keys(cnt)) if (cnt[k] > bv) { bv = cnt[k]; best = k; }
    if (best) return best;
    const m = String(clave).slice(0, 7);
    return /^\d{4}-\d{2}$/.test(m) ? m : prevYm(String(clave).slice(0, 7));
  }
  function esParcial(doc, clave, ym, hoyIso) {
    if (/^\d{4}-\d{2}$/.test(clave)) return clave === String(hoyIso || '').slice(0, 7);
    if (String(clave).slice(0, 7) === ym) {
      const d = +String(clave).slice(8, 10);
      return d < ultimoDia(ym);
    }
    return false;
  }
  function construirPeriodo(doc, clave, ym, hoyIso) {
    const cr = comprasResumen(doc);
    const t = totales(doc);
    const pv = proveedores(doc);
    const tipoCorte = !/^\d{4}-\d{2}$/.test(clave);
    const anio = String(ym).slice(0, 4);
    const etiqueta = tipoCorte
      ? `INFORME SEMANAL ${String(clave).slice(8, 10)}-${String(clave).slice(5, 7)}`
      : `INFORME MENSUAL ${clave.slice(5, 7)}.${clave.slice(2, 4)}`;
    const parcial = esParcial(doc, clave, ym, hoyIso);
    const mesAnio = `${mesNombre(ym)} ${anio}`;
    const mesAnioMin = `${mesMin(ym)} de ${anio}`;
    return {
      clave, ym, doc, t, pv, cr, etiqueta, tipoCorte, anio, parcial, mesAnio, mesAnioMin,
      nombre: tipoCorte ? `Corte al ${fd(clave)}` : mesNombre(ym),
      nombreMin: tipoCorte ? `corte al ${fd(clave)}` : mesMin(ym),
      etqLarga: tipoCorte ? `${mesAnioMin} (corte al ${fd(clave)})` : mesAnioMin,
      colTxt: tipoCorte ? `Corte al ${fd(clave)}` : `${mesAnio}${parcial ? ' (parcial)' : ''}`,
      ventasLbl: etiquetaVentas(doc), comprasLbl: etiquetaCompras(cr),
    };
  }

  /* ---- PDF propio (612 x 1008) ---- */
  const HW = '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'.split(',').map(Number);
  const HB = '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584'.split(',').map(Number);
  const WSP = { '°': 400, 'º': 365, 'ª': 370, '¿': 611, '¡': 333, '·': 278, '–': 556, '—': 1000, '…': 1000, '€': 556, '“': 333, '”': 333, '‘': 222, '’': 222 };
  function charW(ch, b) {
    const T = b ? HB : HW; let c = ch.charCodeAt(0);
    if (c >= 32 && c <= 126) return T[c - 32];
    if (WSP[ch]) return WSP[ch];
    const base = ch.normalize('NFD')[0]; c = base.charCodeAt(0);
    return c >= 32 && c <= 126 ? T[c - 32] : 556;
  }
  const WIN = { '–': '\x96', '—': '\x97', '…': '\x85', '“': '\x93', '”': '\x94', '‘': '\x91', '’': '\x92', '€': '\x80', '−': '-' };
  function pdfEsc(s) { let o = ''; for (const ch of String(s)) { let c = WIN[ch] || ch; if (c.charCodeAt(0) > 255) c = '?'; o += c === '\\' || c === '(' || c === ')' ? '\\' + c : c; } return o; }
  class InfPDF {
    constructor() { this.W = 612; this.H = 1008; this.pages = []; this.newPage(); this.hasImg = false; this.imgData = null; this.imgW = LOGO_W; this.imgH = LOGO_H; }
    newPage() { this.c = []; this.pages.push(this.c); }
    tw(s, size, b) { let w = 0; for (const ch of String(s)) w += charW(ch, b ? 1 : 0); return w * size / 1000; }
    fit(s, maxW, size, b) { s = String(s ?? ''); if (this.tw(s, size, b) <= maxW) return s; while (s.length > 1 && this.tw(s + '…', size, b) > maxW) s = s.slice(0, -1); return s + '…'; }
    text(x, y, s, o = {}) {
      s = String(s ?? ''); if (!s) return;
      const size = o.size || 9, b = o.bold ? 1 : 0, it = o.italic ? 1 : 0;
      const w = this.tw(s, size, b);
      if (o.align === 'right') x -= w; else if (o.align === 'center') x -= w / 2;
      const col = o.color || [0.12, 0.12, 0.12];
      const font = b ? (it ? '/F4' : '/F2') : (it ? '/F3' : '/F1');
      this.c.push(`BT ${col.map((v) => v.toFixed(3)).join(' ')} rg ${font} ${size} Tf ${x.toFixed(2)} ${(this.H - y).toFixed(2)} Td (${pdfEsc(s)}) Tj ET`);
    }
    line(x1, y1, x2, y2, w = 0.5, g = 0.6) { this.c.push(`${g} G ${w} w ${x1.toFixed(2)} ${(this.H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.H - y2).toFixed(2)} l S`); }
    rect(x, y, w, h, rgb) { this.c.push(`${rgb.map((v) => v.toFixed(3)).join(' ')} rg ${x.toFixed(2)} ${(this.H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
    stroke(x, y, w, h, g = 0.75, lw = 0.5) {
      const yb = this.H - y - h;
      this.c.push(`${g} G ${lw} w ${x.toFixed(2)} ${yb.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    }
    poly(pts, rgb) {
      const s = pts.map((p, i) => `${p[0].toFixed(2)} ${(this.H - p[1]).toFixed(2)} ${i ? 'l' : 'm'}`).join(' ');
      this.c.push(`${rgb.map((v) => v.toFixed(3)).join(' ')} rg ${s} h f`);
    }
    tri(x, y, w, h, rgb, hacia = 'der') {
      if (hacia === 'arriba') this.poly([[x + w / 2, y], [x + w, y + h], [x, y + h]], rgb);
      else this.poly([[x, y], [x + w, y + h / 2], [x, y + h]], rgb);
    }
    circle(cx, cy, r, rgb) {
      const k = 0.5523 * r;
      const y = (yy) => this.H - yy;
      this.c.push(`${rgb.map((v) => v.toFixed(3)).join(' ')} rg ${(cx + r).toFixed(2)} ${y(cy).toFixed(2)} m ` +
        `${(cx + r).toFixed(2)} ${y(cy - k).toFixed(2)} ${(cx + k).toFixed(2)} ${y(cy - r).toFixed(2)} ${cx.toFixed(2)} ${y(cy - r).toFixed(2)} c ` +
        `${(cx - k).toFixed(2)} ${y(cy - r).toFixed(2)} ${(cx - r).toFixed(2)} ${y(cy - k).toFixed(2)} ${(cx - r).toFixed(2)} ${y(cy).toFixed(2)} c ` +
        `${(cx - r).toFixed(2)} ${y(cy + k).toFixed(2)} ${(cx - k).toFixed(2)} ${y(cy + r).toFixed(2)} ${cx.toFixed(2)} ${y(cy + r).toFixed(2)} c ` +
        `${(cx + k).toFixed(2)} ${y(cy + r).toFixed(2)} ${(cx + r).toFixed(2)} ${y(cy + k).toFixed(2)} ${(cx + r).toFixed(2)} ${y(cy).toFixed(2)} c f`);
    }
    setJpg(b64, w, h) { if (!b64 || this.hasImg) return; try { this.imgData = atob(b64); this.imgW = w || LOGO_W; this.imgH = h || LOGO_H; this.hasImg = true; } catch (e) { this.hasImg = false; } }
    image(x, y, w, h) {
      if (!this.hasImg || !this.imgData) return;
      this.c.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(this.H - y - h).toFixed(2)} cm /Im1 Do Q`);
    }
    out() {
      const o = []; const add = (s) => { o.push(s); return o.length; };
      add('<< /Type /Catalog /Pages 2 0 R >>'); add('');
      add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>');
      add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-BoldOblique /Encoding /WinAnsiEncoding >>');
      let imgRef = null;
      if (this.hasImg && this.imgData) {
        imgRef = add(`<< /Type /XObject /Subtype /Image /Width ${this.imgW} /Height ${this.imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${this.imgData.length} >>\nstream\n${this.imgData}\nendstream`);
      }
      const kids = [];
      for (const pg of this.pages) {
        const st = pg.join('\n'); const cn = add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`);
        const xo = imgRef ? ` /XObject << /Im1 ${imgRef} 0 R >>` : '';
        kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >>${xo} >> /Contents ${cn} 0 R >>`));
      }
      o[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
      let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offs = [];
      o.forEach((b, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
      const xr = out.length;
      out += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n` + offs.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${o.length + 1} /Root 1 0 R /Info << /Producer (Partida Doble) >> >>\nstartxref\n${xr}\n%%EOF`;
      const u = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255; return u;
    }
  }

  const COL_TXT = [0.13, 0.13, 0.13], COL_G = [0.42, 0.45, 0.43], COL_BLUE = [0.749, 0.894, 0.937], COL_YEL = [1, 0.95, 0.15];
  const AZUL_BARRA = [0.16, 0.66, 0.84], ROJO = [0.65, 0.12, 0.12];

  return function informeIvaPDF(e, semanal, fecha, hoyIso) {
    e = e || {}; semanal = semanal || {};
    const docSel = semanal[fecha];
    if (!docSel) return null;
    hoyIso = hoyIso || new Date().toLocaleDateString('sv-SE');

    /* ---- Períodos ---- */
    const claves = Object.keys(semanal).filter((k) => semanal[k]);
    const ymSel = mesDatos(docSel, fecha);
    const perB = construirPeriodo(docSel, fecha, ymSel, hoyIso);
    // El informe se compara con el informe guardado inmediatamente anterior (del mismo tipo de
    // clave: fecha de corte o mes), no con el informe del mes anterior.
    const claveMes = (k) => /^\d{4}-\d{2}$/.test(k);
    let prevKey = null, perA = null;
    for (const k of claves) {
      if (k === fecha || claveMes(k) !== claveMes(fecha) || k >= fecha) continue;
      if (!prevKey || k > prevKey) prevKey = k;
    }
    if (prevKey) {
      const d = semanal[prevKey];
      perA = construirPeriodo(d, prevKey, mesDatos(d, prevKey), hoyIso);
    }
    const mismoMes = !!(perA && perA.ym === perB.ym);

    /* ---- Documento ---- */
    const pdf = new InfPDF();
    pdf.setJpg(LOGO_B64, LOGO_W, LOGO_H);
    const W = pdf.W, H = pdf.H, M = 54, RIGHT = 578, ANCHO = RIGHT - M;
    const PARAX = 72, PARAW = RIGHT - PARAX;
    let y = 0;
    const FECHA_TITULO = /^\d{4}-\d{2}$/.test(fecha)
      ? `RESUMEN MENSUAL ${fecha.slice(5, 7)}.${fecha.slice(2, 4)}`
      : `RESUMEN SEMANA ${String(fecha).slice(8, 10)}.${String(fecha).slice(5, 7)}`;
    const FECHA_REF = /^\d{4}-\d{2}$/.test(fecha) ? (hoyIso || (fecha + '-01')) : fecha;
    const FECHA_SUB = fechaLarga(FECHA_REF);

    const cabecera = () => {
      pdf.rect(36.5, 36, 537.9, 69.6, [0, 0, 0]);
      pdf.image(41, 42, 61, 57);
      pdf.text(280, 80, FECHA_TITULO, { bold: 1, size: 21.5, color: [1, 1, 1], align: 'center' });
      pdf.text(566, 100, `Información actualizada al ${FECHA_SUB}`, { italic: 1, size: 8.2, color: [0.92, 0.92, 0.92], align: 'right' });
      y = 128;
    };
    const nuevaPagina = () => { pdf.newPage(); cabecera(); };
    const lugar = (h) => { if (y + h > H - 46) nuevaPagina(); };

    /* ---- Texto con negritas y párrafos ---- */
    function tokens(texto) {
      const out = []; let bold = false;
      const partes = String(texto ?? '').split('**');
      for (let i = 0; i < partes.length; i++) {
        const ws = partes[i].split(/\s+/).filter(Boolean);
        for (const w of ws) out.push({ w, bold });
        bold = !bold;
      }
      return out;
    }
    function parrafo(texto, o = {}) {
      const size = o.size || 9.2, lh = o.lh || 12.5, x = o.x ?? PARAX, maxW = o.maxW ?? PARAW;
      const color = o.color || COL_TXT;
      const toks = Array.isArray(texto) ? texto : tokens(texto);
      const esp = pdf.tw(' ', size, 0);
      const lineas = []; let lin = [], ancho = 0;
      for (const tk of toks) {
        const ww = pdf.tw(tk.w, size, tk.bold ? 1 : 0);
        if (lin.length && ancho + esp + ww > maxW) { lineas.push(lin); lin = []; ancho = 0; }
        if (lin.length) ancho += esp;
        lin.push(tk); ancho += ww;
      }
      if (lin.length) lineas.push(lin);
      for (const ln of lineas) {
        lugar(lh);
        let cx = x;
        ln.forEach((tk, i) => {
          if (i) cx += esp;
          pdf.text(cx, y + size, tk.w, { size, bold: tk.bold, color });
          cx += pdf.tw(tk.w, size, tk.bold ? 1 : 0);
        });
        y += lh;
      }
      y += o.gap ?? 4.5;
    }
    const icono = (tipo, x, yy) => {
      if (tipo === 'warn') {
        pdf.tri(x, yy - 1, 9, 8.5, [0.96, 0.78, 0.16], 'arriba');
        pdf.rect(x + 4.2, yy + 1.2, 0.9, 3.6, [0.25, 0.2, 0.05]);
        pdf.rect(x + 4.2, yy + 5.5, 0.9, 0.9, [0.25, 0.2, 0.05]);
      } else if (tipo === 'mano') {
        pdf.circle(x + 4.5, yy + 4, 4.2, [0.98, 0.8, 0.25]);
        pdf.tri(x + 2.4, yy + 1.5, 4.2, 5, [0.85, 0.45, 0.1], 'der');
      } else if (tipo === 'pin') {
        pdf.circle(x + 4.5, yy + 4, 4.2, [0.93, 0.35, 0.45]);
        pdf.circle(x + 4.5, yy + 4, 1.5, [1, 1, 1]);
      } else {
        pdf.circle(x + 4.5, yy + 4, 4.2, [0.98, 0.8, 0.25]);
      }
    };
    const callout = (tipo, texto) => {
      const size = 9.2, lh = 12.5;
      lugar(lh * 2);
      icono(tipo, PARAX, y);
      parrafo(texto, { x: PARAX + 14, maxW: PARAW - 14, size, lh, gap: 6 });
    };
    const titulo = (n, txt) => {
      lugar(26); y += 4;
      pdf.text(M, y + 10, `${n}.`, { bold: 1, size: 10.4, color: COL_TXT });
      pdf.text(M + 17.5, y + 10, txt, { bold: 1, size: 10.4, color: COL_TXT });
      y += 17;
    };

    /* ---- Tablas ---- */
    function miniResumen(per, x, yy, w) {
      const t = per.t;
      const headerY = yy + 10;
      pdf.text(x + w / 2, yy + 7, per.etiqueta, { bold: 1, size: 7.1, align: 'center' });
      pdf.line(x, yy + 10.5, x + w, yy + 10.5, 1.1, ROJO[0]);
      const cLab = x + 44, cEx = x + 82, cNet = x + 126, cIva = x + 164, cOtros = x + 208, cTot = x + w;
      const hs = 5.0, rs = 6.2;
      pdf.text(cEx, headerY + 10, 'EXENTO', { bold: 1, size: hs, align: 'right' });
      pdf.text(cNet, headerY + 10, 'NETO', { bold: 1, size: hs, align: 'right' });
      pdf.rect(cIva - 24, headerY + 1, 27, 11.5, COL_YEL);
      pdf.text(cIva, headerY + 10, 'IVA', { bold: 1, size: hs, align: 'right' });
      pdf.text(cOtros, headerY + 10, 'OTROS IMPTOS', { bold: 1, size: hs - 0.9, align: 'right' });
      pdf.text(cTot, headerY + 10, 'TOTAL', { bold: 1, size: hs, align: 'right' });
      const r1 = headerY + 24, r2 = r1 + 12, r3 = r2 + 12;
      pdf.text(cLab, r1, 'VENTAS', { size: rs, align: 'right' });
      pdf.text(cEx, r1, t.vExento ? fmt(t.vExento) : '-', { size: rs, align: 'right' });
      pdf.text(cNet, r1, fmt(t.vNeto), { size: rs, align: 'right' });
      pdf.rect(cIva - 24, r1 - 8, 27, 11, COL_YEL);
      pdf.text(cIva, r1, fmt(t.debito), { size: rs, align: 'right' });
      pdf.text(cOtros, r1, '-', { size: rs, align: 'right' });
      pdf.text(cTot, r1, fmt(t.vTotal), { size: rs, align: 'right' });
      pdf.text(cLab, r2, 'COMPRAS', { size: rs, align: 'right' });
      pdf.text(cEx, r2, t.cExento ? fmt(t.cExento) : '-', { size: rs, align: 'right' });
      pdf.text(cNet, r2, fmt(t.cNeto), { size: rs, align: 'right' });
      pdf.rect(cIva - 24, r2 - 8, 27, 11, COL_YEL);
      pdf.text(cIva, r2, fmt(t.credito), { size: rs, align: 'right' });
      pdf.text(cOtros, r2, t.cOtros ? fmt(t.cOtros) : '-', { size: rs, align: 'right' });
      pdf.text(cTot, r2, fmt(t.cTotal), { size: rs, align: 'right' });
      pdf.line(cLab - 40, r2 + 3.5, cTot, r2 + 3.5, 0.7, 0.15);
      pdf.text(cLab, r3 + 1, 'IVA', { size: rs, align: 'right' });
      pdf.rect(cIva - 24, r3 - 8, 27, 12, COL_YEL);
      pdf.text(cIva, r3 + 1, t.iva ? fmt(t.iva) : (t.rem ? '-' + fmt(t.rem) : '0'), { bold: 1, size: rs, align: 'right' });
      const r4 = r3 + 16;
      pdf.text(x + 12, r4, 'PPM', { size: rs });
      pdf.text(cNet, r4, fmt(t.basePPM), { size: rs, align: 'right' });
      pdf.text(cOtros, r4, String(t.tasa).replace('.', ','), { size: rs, align: 'right' });
      pdf.text(cTot, r4, fmt(t.ppm), { size: rs, align: 'right' });
      const r5 = r4 + 10;
      pdf.rect(x, r5 - 1, w, 12, COL_YEL);
      pdf.text(x + 2, r5 + 8, 'F29', { bold: 1, size: 7.2 });
      pdf.text(cIva, r5 + 8, fmt(t.f29), { bold: 1, size: 7.2, align: 'right' });
      return r5 + 16 - yy;
    }

    function tarjetaTributaria(perA_, perB_) {
      const x = PARAX, w = PARAW;
      const cols = perA_ ? 3 : 2;
      const wLab = perA_ ? 230 : 330, wCol = (w - wLab) / (cols - 1);
      lugar(84);
      pdf.rect(x, y, w, 15, COL_BLUE);
      pdf.text(x + 8, y + 10.5, 'Resumen tributario', { bold: 1, size: 8.6 });
      if (perA_) pdf.text(x + wLab + wCol, y + 10.5, perA_.colTxt, { bold: 1, size: 8.2, align: 'right' });
      pdf.text(x + w, y + 10.5, perB_.colTxt, { bold: 1, size: 8.2, align: 'right' });
      y += 15;
      const filas = [
        ['IVA por pagar', (p) => fmt(p.t.iva), (p) => fmt(p.t.iva)],
        ['Remanente de IVA', (p) => fmt(p.t.rem), (p) => fmt(p.t.rem)],
        ['PPM', (p) => fmt(p.t.ppm), (p) => fmt(p.t.ppm)],
        ['F29 estimado', (p) => fmt(p.t.f29), (p) => fmt(p.t.f29)],
      ];
      filas.forEach((f, i) => {
        const tot = i === filas.length - 1;
        lugar(14);
        if (tot) pdf.rect(x, y, w, 14, COL_BLUE);
        pdf.text(x + 8, y + 10, f[0], { bold: tot ? 1 : 0, size: 8.4 });
        if (perA_) pdf.text(x + wLab + wCol, y + 10, f[1](perA_), { bold: tot ? 1 : 0, size: 8.4, align: 'right' });
        pdf.text(x + w, y + 10, f[2](perB_), { bold: tot ? 1 : 0, size: 8.4, align: 'right' });
        if (!tot) pdf.line(x, y + 13.5, x + w, y + 13.5, 0.4, 0.9);
        y += 14;
      });
      y += 10;
    }

    function tablaProveedores(per) {
      const x = PARAX, w = PARAW;
      const cols = [x + 300, x + 390, x + 466, x + w];
      const hdrs = ['Razón Social', `Monto Total`, '% Participación', 'Recuento'];
      const cab = () => {
        pdf.rect(x, y, w, 18, COL_BLUE);
        pdf.text(x + 4, y + 7.5, hdrs[0], { bold: 1, size: 7.6 });
        pdf.text(cols[1], y + 7.5, hdrs[1], { bold: 1, size: 7.4, align: 'right' });
        pdf.text(cols[1], y + 15.5, `(${per.nombre})`, { bold: 1, size: 7.2, align: 'right' });
        pdf.text(cols[2], y + 11, hdrs[2], { bold: 1, size: 7.4, align: 'right' });
        pdf.text(cols[3], y + 11, hdrs[3], { bold: 1, size: 7.4, align: 'right' });
        y += 18;
      };
      lugar(60); cab();
      const lista = per.pv.lista;
      const maxFilas = 28;
      const vis = lista.slice(0, maxFilas);
      for (const p of vis) {
        if (y + 12.4 > H - 46) { nuevaPagina(); cab(); }
        pdf.text(x + 4, y + 9, pdf.fit(p.razon.toUpperCase(), cols[0] - x - 12, 7.2, 0), { size: 7.2 });
        pdf.text(cols[1], y + 9, fmt(p.total), { size: 7.2, align: 'right' });
        pdf.text(cols[2], y + 9, pc(p.pct), { size: 7.2, align: 'right' });
        pdf.text(cols[3], y + 9, String(p.docs), { size: 7.2, align: 'right' });
        y += 12.4;
      }
      if (lista.length > maxFilas) {
        const resto = lista.slice(maxFilas);
        lugar(12.4);
        pdf.text(x + 4, y + 9, `Otros ${resto.length} proveedores`, { size: 7.2, color: COL_G });
        pdf.text(cols[1], y + 9, fmt(resto.reduce((s, p) => s + p.total, 0)), { size: 7.2, align: 'right' });
        pdf.text(cols[2], y + 9, pc(resto.reduce((s, p) => s + p.pct, 0)), { size: 7.2, align: 'right' });
        pdf.text(cols[3], y + 9, String(resto.reduce((s, p) => s + p.docs, 0)), { size: 7.2, align: 'right' });
        y += 12.4;
      }
      lugar(15);
      pdf.rect(x, y, w, 14, COL_BLUE);
      pdf.text(x + 4, y + 10, 'Total general', { bold: 1, size: 7.6 });
      pdf.text(cols[1], y + 10, fmt(per.pv.total), { bold: 1, size: 7.4, align: 'right' });
      pdf.text(cols[2], y + 10, '100,00%', { bold: 1, size: 7.4, align: 'right' });
      pdf.text(cols[3], y + 10, String(lista.reduce((s, p) => s + p.docs, 0)), { bold: 1, size: 7.4, align: 'right' });
      y += 24;
    }

    function graficoProveedores(per) {
      const top = per.pv.lista.slice(0, 10);
      if (!top.length) return;
      const x = PARAX, w = PARAW, rowH = 22, alto = top.length * rowH + 26;
      lugar(alto + 10);
      const y0 = y;
      pdf.stroke(x, y0, w, alto, 0.72, 0.6);
      const maxV = Math.max(...top.map((p) => Math.abs(p.total)), 1);
      const labW = 188, barX = x + labW + 14, barMax = w - labW - 14 - 62;
      top.forEach((p, i) => {
        const cy = y0 + 18 + i * rowH;
        pdf.text(barX - 8, cy + 7, pdf.fit(p.razon.toUpperCase(), labW - 6, 6.4, 0), { size: 6.4, align: 'right' });
        const bw = Math.max(2, Math.abs(p.total) / maxV * barMax);
        pdf.rect(barX, cy, bw, 9, AZUL_BARRA);
        pdf.text(barX + bw + 3, cy + 6.5, pc(p.pct), { size: 6.1, color: COL_G });
        pdf.text(x + w - 8, cy + 7.5, fmt(p.total), { size: 6.8, align: 'right' });
        pdf.text(barX, cy + 17, String(p.docs), { size: 5.9, color: COL_G });
      });
      y += alto + 12;
    }

    /* ---- Frases de apoyo ---- */
    const pct = (a, b) => (b ? a / b * 100 : 0);
    const varFrase = (d, plural = true) => d > 0 ? (plural ? 'aumentaron' : 'creció') : d < 0 ? (plural ? 'disminuyeron' : 'disminuyó') : (plural ? 'se mantuvieron sin cambio' : 'se mantuvo sin cambio');
    const deltaTxt = (d) => P(Math.abs(d));
    const perLabel = (per) => per.etqLarga;
    const refPrev = perA ? `informe anterior (${perA.tipoCorte ? `corte al ${fd(perA.clave)}` : perLabel(perA)})` : 'informe anterior';
    const top5Pct = (per) => pct(per.pv.lista.slice(0, 5).reduce((s, p) => s + p.total, 0), per.pv.total);
    const top2Pct = (per) => pct(per.pv.lista.slice(0, 2).reduce((s, p) => s + p.total, 0), per.pv.total);
    const nomProv = (p) => `**${limpiarNombre(p.razon).toUpperCase()}**`;
    const comprasDetalle = (per) => {
      const cr = per.cr, partes = [];
      const plural = (n, s, p) => n === 1 ? s : p;
      if (cr.afectasN) partes.push(`${cr.afectasN} ${plural(cr.afectasN, 'factura afecta', 'facturas afectas')} por ${P(cr.afectasM)}`);
      if (cr.exentasN) partes.push(`${cr.exentasN} ${plural(cr.exentasN, 'factura exenta', 'facturas exentas')} por ${P(cr.exentasM)}`);
      if (cr.ncN) partes.push(`${cr.ncN} ${plural(cr.ncN, 'nota de crédito', 'notas de crédito')} por ${P(cr.ncM)}`);
      return partes;
    };

    /* ===================== CONTENIDO ===================== */
    cabecera();

    /* 1. Objetivo */
    titulo(1, 'Objetivo del informe:');
    if (perA && mismoMes) {
      parrafo(`El presente informe compara el informe anterior, con datos al corte del ${fd(perA.clave)}, con el informe actual, con datos al corte del ${fd(perB.clave)}, ambos de ${perB.mesAnioMin}, utilizando la información disponible en el Servicio de Impuestos Internos (SII) al ${fechaLarga(FECHA_REF)}. Su propósito es mostrar cómo evolucionan las ventas, las compras y las obligaciones tributarias del período entre un informe y el siguiente, analizar el abastecimiento y apoyar la planificación de caja del negocio.`);
      callout('warn', `**Corte al ${fd(perB.clave)}** corresponde a un avance parcial de ${perB.mesAnioMin}. Los montos son acumulados del mes e incluyen los documentos informados hasta la fecha de corte, por lo que pueden cambiar a medida que se incorporen nuevos documentos en el SII.`);
    } else if (perA) {
      parrafo(`El presente informe compara el informe anterior, ${perLabel(perA)}, con el informe actual, ${perLabel(perB)}, utilizando la información disponible en el Servicio de Impuestos Internos (SII) al ${fechaLarga(FECHA_REF)}. Su propósito es explicar las obligaciones tributarias de cada período, analizar el abastecimiento y apoyar la planificación de caja del negocio.`);
      callout('warn', `**${perA.nombre}** corresponde al informe anterior, ${perA.parcial ? 'con datos parciales' : 'de un mes terminado'}, pendiente de validación y declaración; ${perB.nombre} corresponde al informe actual, ${perB.parcial ? 'con datos parciales' : 'de un mes terminado en el SII'}. Los resultados no deben compensarse entre períodos.`);
    } else {
      parrafo(`El presente informe entrega una visión clara del comportamiento de las ventas y compras registradas en ${perLabel(perB)}, utilizando la información disponible en el Servicio de Impuestos Internos (SII) al ${fechaLarga(FECHA_REF)}. Su propósito es explicar las obligaciones tributarias del período, analizar el abastecimiento y apoyar la planificación de caja del negocio.`);
      callout('warn', perB.parcial ? `**${perB.nombre}** corresponde a un avance parcial${perB.tipoCorte ? '' : ` de ${perB.mesAnioMin}`}; los resultados pueden cambiar a medida que se incorporen nuevos documentos en el SII.` : `**${perB.nombre}** corresponde a un mes terminado en el SII, pendiente de validación y declaración.`);
    }

    /* 2. Resumen general de ventas y compras */
    titulo(2, 'Resumen general de ventas y compras');
    if (perA) {
      const a = perA.t, b = perB.t;
      const tieneNC = perA.cr.ncN > 0;
      parrafo(`El informe anterior, ${perA.tipoCorte ? `con datos al corte del ${fd(perA.clave)}` : perLabel(perA)}, registra en el SII ${fmt(a.vDocs)} ${perA.ventasLbl}, con ventas netas de ${P(a.vNeto)} e IVA Débito de ${P(a.debito)}. El total informado asciende a ${P(a.vTotal)}. Las compras afectas netas${tieneNC ? ', descontada la nota de crédito,' : ''} alcanzan ${P(a.cNeto)}, con IVA Crédito de ${P(a.credito)}, compras exentas de ${P(a.cExento)} y otros impuestos de ${P(a.cOtros)}.`);
      parrafo(`Por su parte, el informe actual${perB.tipoCorte ? `, con datos al corte del ${fd(perB.clave)},` : ''} presenta ${fmt(b.vDocs)} ${perB.ventasLbl}, correspondientes a ventas afectas netas por ${P(b.vNeto)}, ventas exentas por ${P(b.vExento)} e IVA Débito por ${P(b.debito)}, alcanzando un total de ${P(b.vTotal)}. En cuanto a las compras, se registran ${perB.cr.total} ${perB.comprasLbl}, por un monto neto de ${P(b.cNeto)}, IVA Crédito recuperable de ${P(b.credito)} y otros impuestos por ${P(b.cOtros)}, alcanzando un total documentado de ${P(b.cTotal)}.`);
      lugar(108);
      const wCard = (PARAW - 14) / 2;
      miniResumen(perA, PARAX, y, wCard);
      miniResumen(perB, PARAX + wCard + 14, y, wCard);
      y += 113;

      const dVent = b.vNeto - a.vNeto, dCom = b.cNeto - a.cNeto, dDeb = b.debito - a.debito, dCre = b.credito - a.credito;
      const dIva = (b.iva + b.rem) - (a.iva + a.rem);
      callout('pin', `**En términos de gestión,** respecto del ${refPrev}, las ventas netas ${varFrase(dVent)} ${deltaTxt(dVent)} y las compras afectas netas ${varFrase(dCom)} ${deltaTxt(dCom)}. El IVA Débito ${varFrase(dDeb, false)} ${deltaTxt(dDeb)} y el crédito fiscal ${varFrase(dCre, false)} ${deltaTxt(dCre)}, ${dIva >= 0 ? 'incrementando' : 'reduciendo'} el IVA por pagar en ${deltaTxt(dIva)}. Este cambio debe incorporarse en la reserva de caja para la declaración de ${perLabel(perB)}.`);
    } else {
      const b = perB.t;
      parrafo(`En ${perLabel(perB)}, el SII registra ${fmt(b.vDocs)} ${perB.ventasLbl}, con ventas netas de ${P(b.vNeto)} e IVA Débito de ${P(b.debito)}. El total informado asciende a ${P(b.vTotal)}. Las compras afectas netas alcanzan ${P(b.cNeto)}, con IVA Crédito de ${P(b.credito)}, compras exentas de ${P(b.cExento)} y otros impuestos de ${P(b.cOtros)}.`);
      lugar(108);
      miniResumen(perB, PARAX, y, (PARAW - 14) / 2);
      y += 113;
      const fraseCred = b.credito >= b.debito
        ? `El crédito fiscal supera al débito en ${P(b.credito - b.debito)}, generando un remanente de ${P(b.rem)}.`
        : `El crédito fiscal cubre aproximadamente el ${pc(pct(b.credito, b.debito))} del débito, quedando ${P(b.iva)} por pagar.`;
      callout('pin', `**En términos de gestión,** el período registra ventas netas por ${P(b.vNeto)} y compras afectas netas por ${P(b.cNeto)}. ${fraseCred}`);
    }

    /* 3. ¿Qué significa este resultado? */
    titulo(3, '¿Qué significa este resultado?');
    if (perA) {
      const a = perA.t, b = perB.t;
      const pctCubre = pct(a.credito + a.remAnt, a.debito);
      const fraseA = a.rem
        ? `En el informe anterior, ${perLabel(perA)}, el crédito fiscal ${a.remAnt ? 'considerando el remanente anterior ' : ''}cubre el ${pc(pctCubre)} del IVA Débito, quedando un remanente de ${P(a.rem)}.`
        : `En el informe anterior, ${perLabel(perA)}, el IVA Crédito ${a.remAnt ? 'considerando el remanente anterior ' : ''}compensa aproximadamente el ${pc(pctCubre)} del IVA Débito, quedando ${P(a.iva)} por pagar.`;
      const fraseB = b.rem
        ? `En el informe actual, ${perLabel(perB)}, los ${fmt(b.vDocs)} ${perB.ventasLbl} informados representan ventas totales de ${P(b.vTotal)}, incluyendo ${P(b.vExento)} exentos. Las compras afectas netas ascienden a ${P(b.cNeto)} y generan un crédito fiscal de ${P(b.credito)}, superior al débito de ${P(b.debito)}. Esta diferencia genera un remanente ${perB.parcial ? 'preliminar ' : ''}de ${P(b.rem)} para ${perLabel(perB)}. No constituye una devolución inmediata${mismoMes ? '' : ` ni reduce el IVA de ${perLabel(perA)}`}. A medida que se incorporen nuevas ventas y compras, el remanente podría disminuir o convertirse en IVA por pagar.`
        : `En el informe actual, ${perLabel(perB)}, los ${fmt(b.vDocs)} ${perB.ventasLbl} informados representan ventas totales de ${P(b.vTotal)}, incluyendo ${P(b.vExento)} exentos. Las compras afectas netas ascienden a ${P(b.cNeto)} y generan un crédito fiscal de ${P(b.credito)}, inferior al débito de ${P(b.debito)}. La diferencia determina un IVA por pagar ${perB.parcial ? 'preliminar ' : ''}de ${P(b.iva)} para ${perLabel(perB)}. A medida que se incorporen nuevas ventas y compras, el monto podría aumentar o disminuir.`;
      parrafo(`${fraseA} ${fraseB}`);
      const comprasSuperan = b.cNeto > (b.vNeto + b.vExento);
      callout('mano', comprasSuperan
        ? `**Desde una perspectiva de gestión,** las compras superan las ventas netas y exentas registradas hasta la fecha. Conviene revisar si el abastecimiento responde a la demanda esperada de ${perLabel(perB)} y a la reposición de inventarios, evitando inmovilizar recursos en productos de baja rotación o perecibles. Esta relación no permite determinar por sí sola la rentabilidad del negocio.`
        : `**Desde una perspectiva de gestión,** las ventas registradas superan las compras del período. Conviene verificar que el abastecimiento cubra la demanda esperada, revisar la rotación de inventarios y mantener un control de los plazos de pago. Esta relación no permite determinar por sí sola la rentabilidad del negocio.`);
    } else {
      const b = perB.t;
      const pctCubre = pct(b.credito + b.remAnt, b.debito);
      parrafo(b.rem
        ? `En ${perLabel(perB)}, el IVA Crédito ${b.remAnt ? 'considerando el remanente anterior ' : ''}compensa aproximadamente el ${pc(pctCubre)} del IVA Débito, quedando un remanente de ${P(b.rem)}. Las compras afectas netas ascienden a ${P(b.cNeto)} y generan un crédito fiscal de ${P(b.credito)}. Esta diferencia no constituye una devolución inmediata; a medida que se incorporen nuevas ventas y compras, el remanente podría disminuir o convertirse en IVA por pagar.`
        : `En ${perLabel(perB)}, el IVA Crédito compensa aproximadamente el ${pc(pctCubre)} del IVA Débito, quedando ${P(b.iva)} por pagar. Las compras afectas netas ascienden a ${P(b.cNeto)} y generan un crédito fiscal de ${P(b.credito)}, inferior al débito de ${P(b.debito)}.`);
      callout('mano', b.cNeto > (b.vNeto + b.vExento)
        ? `**Desde una perspectiva de gestión,** las compras superan las ventas netas y exentas registradas. Conviene revisar si el abastecimiento responde a la demanda esperada y a la reposición de inventarios, evitando inmovilizar recursos en productos de baja rotación. Esta relación no permite determinar por sí sola la rentabilidad del negocio.`
        : `**Desde una perspectiva de gestión,** las ventas registradas superan las compras del período. Conviene verificar que el abastecimiento cubra la demanda esperada y mantener seguimiento de la rotación de inventarios. Esta relación no permite determinar por sí sola la rentabilidad del negocio.`);
    }

    /* 4. PPM */
    titulo(4, 'Pagos Provisionales Mensuales (PPM)');
    {
      const b = perB.t, a = perA ? perA.t : null;
      const tasaTxt = String(b.tasa).replace('.', ',');
      if (perA) {
        const tasaA = String(a.tasa).replace('.', ',');
        if (Math.abs(a.tasa - b.tasa) < 1e-9) {
          parrafo(`El PPM constituye un anticipo del Impuesto a la Renta anual. Manteniendo la tasa de ${tasaTxt}% utilizada en los informes anteriores, el informe anterior, ${perLabel(perA)}, presenta un PPM estimado de ${P(a.ppm)} sobre ${P(a.basePPM)}. Para el informe actual, ${perLabel(perB)}, se considera una base de ${P(b.basePPM)}, incluyendo las ventas exentas del giro, obteniendo un PPM aproximado de ${P(b.ppm)}.`);
        } else {
          parrafo(`El PPM constituye un anticipo del Impuesto a la Renta anual. Con la tasa de ${tasaA}% registrada para el informe anterior, ${perLabel(perA)}, el PPM estimado es de ${P(a.ppm)} sobre ${P(a.basePPM)}. Para el informe actual, ${perLabel(perB)}, con la tasa de ${tasaTxt}%, se considera una base de ${P(b.basePPM)}, incluyendo las ventas exentas del giro, obteniendo un PPM aproximado de ${P(b.ppm)}.`);
        }
      } else {
        parrafo(`El PPM constituye un anticipo del Impuesto a la Renta anual. Con la tasa de ${tasaTxt}% aplicada a una base de ${P(b.basePPM)}, que incluye las ventas exentas del giro, ${perLabel(perB)} presenta un PPM estimado de ${P(b.ppm)}.`);
      }
      tarjetaTributaria(perA, perB);
      if (perA) {
        const dd = b.f29 - a.f29;
        const fraseF29 = dd === 0
          ? `El F29 estimado del informe actual, ${perLabel(perB)}, se mantiene en ${P(b.f29)} respecto del informe anterior.`
          : `El F29 estimado del informe actual, ${perLabel(perB)}, ${dd > 0 ? 'aumentó' : 'disminuyó'} ${deltaTxt(dd)} respecto del informe anterior, pasando de ${P(a.f29)} a ${P(b.f29)}.`;
        callout('pin', `${fraseF29} Se recomienda reservar aproximadamente ${P(b.f29)} para la declaración de ${perLabel(perB)}, independientemente de cómo evolucione el resto del período. Las estimaciones consideran únicamente IVA y PPM, sujetas a la revisión de la propuesta del F29 y otros ajustes aplicables.`);
      } else {
        callout('pin', `Se recomienda reservar el monto estimado de ${perLabel(perB)} independientemente del resultado parcial del período. Las estimaciones consideran únicamente IVA y PPM, sujetas a la revisión de la propuesta del F29 y otros ajustes aplicables.`);
      }
    }

    /* 5. Documentos recibidos (facturas de compra) */
    titulo(5, 'Documentos recibidos (facturas de compra)');
    try {
      const parrafos5 = [];
      [perA, perB].forEach((per) => {
        if (!per) return;
        const partes = comprasDetalle(per);
        let intro;
        if (per === perA) intro = `El informe anterior, ${perLabel(per)}, contiene ${fmt(per.cr.total)} documentos de compra${partes.length ? ': ' + partes.join(', ') : ''}.`;
        else if (per.cr.afectasN === per.cr.total && per.cr.total > 0) intro = `Para el informe actual, ${perLabel(perB)}, el SII registra ${fmt(per.cr.total)} facturas afectas por ${P(per.cr.afectasM)}.`;
        else intro = `Para el informe actual, ${perLabel(perB)}, el SII registra ${fmt(per.cr.total)} documentos de compra${partes.length ? ': ' + partes.join(', ') : ''}.`;
        let tot = intro;
        if (per === perA) tot += per.cr.ncN ? ` El total documentado, descontada la nota de crédito, asciende a ${P(per.t.cTotal)}.` : ` El total documentado asciende a ${P(per.t.cTotal)}.`;
        else tot += ` El total documentado asciende a ${P(per.t.cTotal)}${per.t.cOtros ? `, incluyendo ${P(per.t.cOtros)} de otros impuestos, separados del IVA Crédito recuperable` : ''}.`;
        if (per === perB && perA) {
          const ddocs = per.cr.total - perA.cr.total;
          const dmonto = per.t.cTotal - perA.t.cTotal;
          if (ddocs || dmonto) tot += ` Respecto del informe anterior se incorporaron ${ddocs === 0 ? 'sin documentos nuevos' : `${Math.abs(ddocs)} documento${Math.abs(ddocs) === 1 ? '' : 's'} ${ddocs > 0 ? 'adicionales' : 'menos'}`} y ${dmonto >= 0 ? 'se sumaron ' : 'se restaron '}${P(Math.abs(dmonto))} en compras documentadas.`;
        }
        if (per.doc && per.doc.fuente === 'SII') tot += ` Los montos y la cantidad de documentos provienen del Registro de Compras del SII.`;
        parrafos5.push(tot);
      });
      for (const p of parrafos5) parrafo(p);
      if (perA) tablaProveedores(perA);
      tablaProveedores(perB);
    } catch (err) { /* nunca dejar el PDF sin el resto de secciones */ }

    /* 6. Proveedores con mayor participación */
    titulo(6, 'Proveedores con mayor participación en tus compras');
    if (perA && perA.pv.lista.length) {
      const a = perA, la = a.pv.lista;
      let t = `En el informe anterior, ${perLabel(a)}, las compras documentadas se distribuyen entre ${fmt(la.length)} proveedores, por un total de ${P(a.pv.total)}.`;
      if (la.length >= 2) t += ` ${nomProv(la[0])} mantiene la mayor participación con ${P(la[0].total)} (${pc(la[0].pct)}), seguida de ${nomProv(la[1])} con ${P(la[1].total)} (${pc(la[1].pct)}).`;
      else t += ` ${nomProv(la[0])} concentra la totalidad de las compras con ${P(la[0].total)}.`;
      if (la.length >= 2) t += ` Los cinco principales proveedores concentran el ${pc(top5Pct(a))} de las compras del período.`;
      parrafo(t);
    }
    if (perB.pv.lista.length) {
      const b = perB, lb = b.pv.lista;
      let t = `En el informe actual, ${perLabel(b)}, las compras documentadas se distribuyen entre ${fmt(lb.length)} proveedores${lb.length && lb.every((p) => p.docs === 1) ? ', con una factura por cada uno' : ''}.`;
      if (lb.length >= 2) {
        t += ` ${nomProv(lb[0])} lidera con ${P(lb[0].total)} (${pc(lb[0].pct)}), seguida de ${nomProv(lb[1])} con ${P(lb[1].total)} (${pc(lb[1].pct)}). Ambos concentran aproximadamente el ${pc(top2Pct(b))} del total registrado.`;
      } else {
        t += ` ${nomProv(lb[0])} lidera con ${P(lb[0].total)} (${pc(lb[0].pct)}).`;
      }
      const dest = lb.slice(2, 5);
      if (dest.length) t += ` También destacan ${dest.map((x) => `${nomProv(x)} (${P(x.total)})`).join(', ')}.`;
      if (lb.length >= 2) t += ` Los cinco principales reúnen ${P(lb.slice(0, 5).reduce((s, p) => s + p.total, 0))}, aproximadamente el ${pc(top5Pct(b))} del total.`;
      if (perB.parcial && !perA) t += ` Dado que se trata de un período inicial, esta concentración no es directamente comparable con la de un mes completo.`;
      parrafo(t);
      const dosPrincipales = lb.slice(0, 2).map((x) => limpiarNombre(x.razon)).join(' y ');
      callout('mano', perB.parcial && !perA
        ? `**Desde una perspectiva de gestión,** conviene revisar especialmente los productos adquiridos a los dos proveedores principales (${dosPrincipales}), sus precios unitarios, plazos de pago y rotación esperada. ${lb.every((p) => p.docs === 1) ? 'Como todos presentan un solo documento, todavía no es posible establecer patrones de frecuencia de reposición.' : 'El seguimiento de la frecuencia de compra permitirá identificar patrones de reposición.'} El seguimiento periódico permitirá identificar si las compras iniciales responden a una necesidad puntual o a una tendencia de abastecimiento.`
        : `**Desde una perspectiva de gestión,** conviene revisar los productos adquiridos a los principales proveedores (${dosPrincipales}), sus precios unitarios, plazos de pago y rotación esperada, manteniendo seguimiento de la frecuencia de reposición durante el período.`);
      graficoProveedores(perB);
    }

    /* 7. Conclusión del período */
    titulo(7, 'Conclusión del período:');
    if (perA) {
      const a = perA.t, b = perB.t;
      const d = b.f29 - a.f29;
      let t = `El informe anterior, ${perLabel(perA)}, determina un Formulario 29 estimado de ${P(a.f29)}, compuesto por ${P(a.iva)} de IVA y ${P(a.ppm)} de PPM. El informe actual, ${perLabel(perB)}, determina un Formulario 29 estimado de ${P(b.f29)}, compuesto por ${P(b.iva)} de IVA y ${P(b.ppm)} de PPM, ${d === 0 ? 'sin variación respecto del informe anterior' : `${d > 0 ? 'superior en' : 'inferior en'} ${P(Math.abs(d))} respecto del informe anterior`}.`;
      if (b.rem) t += ` Actualmente el crédito fiscal supera al débito en ${P(b.rem)}, por lo que se proyecta un remanente de IVA y un F29 de ${P(b.f29)} correspondiente al PPM.${perB.parcial ? ' Este resultado es parcial y está sujeto a los movimientos del resto del mes.' : ''}`;
      else t += ` El crédito fiscal es inferior al débito, proyectándose un IVA por pagar de ${P(b.iva)}.${perB.parcial ? ' Este resultado es parcial y está sujeto a los movimientos del resto del mes.' : ''}`;
      parrafo(t);
      parrafo(`**Desde una perspectiva de gestión,** la prioridad es reservar los recursos para el pago de impuestos de ${perLabel(perB)} y compatibilizarlos con los compromisos de abastecimiento del período. ${top2Pct(perB) >= 40 ? 'La concentración de compras en pocos proveedores hace conveniente revisar los productos adquiridos, su rotación y las fechas de pago, especialmente ante posibles cambios de demanda.' : 'Conviene revisar los productos adquiridos, su rotación y las fechas de pago ante posibles cambios de demanda.'} Asimismo, considerando las incorporaciones tardías de ventas observadas en períodos anteriores, resulta fundamental contar con los cierres diarios de caja y las liquidaciones de medios de pago para validar la integridad de los ingresos antes de declarar ${perLabel(perB)}.`);
    } else {
      const b = perB.t;
      parrafo(`Al ${fechaLarga(FECHA_REF)}, ${perLabel(perB)} determina un Formulario 29 estimado de ${P(b.f29)}, compuesto por ${P(b.iva)} de IVA y ${P(b.ppm)} de PPM${b.rem ? `, con un remanente de crédito fiscal de ${P(b.rem)}` : ''}. Las ventas totales alcanzan ${P(b.vTotal)} y las compras documentadas ${P(b.cTotal)}. Las estimaciones consideran únicamente IVA y PPM y están sujetas a la revisión de la propuesta del F29 y otros ajustes aplicables.`);
      parrafo(`**Desde una perspectiva de gestión,** conviene compatibilizar el pago de impuestos con los compromisos de abastecimiento del período, revisar la rotación de inventarios y mantener cierres diarios de caja y liquidaciones de medios de pago para validar la integridad de los ingresos.`);
    }

    /* 8. Recomendaciones */
    titulo(8, 'Recomendaciones:');
    if (perA) {
      const a = perA.t, b = perB.t;
      parrafo(`Para el cierre de ${perLabel(perB)}, se recomienda conciliar las ventas con los respaldos de caja y las liquidaciones de tarjetas, verificar los respaldos de los documentos de compra incorporados desde el informe anterior y confirmar la correcta aplicación de ${perB.cr.ncN ? 'la nota de crédito registrada durante el período' : 'los ajustes registrados'}. Asimismo, corresponde revisar la propuesta del F29 y reservar aproximadamente ${P(b.f29)}, contemplando un margen para eventuales ajustes.`);
      parrafo(`Para el período siguiente, se recomienda mantener un seguimiento semanal de las ventas afectas y exentas, verificar la recepción de facturas y monitorear la evolución del ${b.rem ? 'remanente de IVA' : 'IVA por pagar'}. En abastecimiento, conviene comparar precios, condiciones de pago y rotación de los productos adquiridos a los principales proveedores, procurando evitar compras excesivas y mermas.`);
      parrafo(`La prioridad será cerrar ${perLabel(perB)} con registros completos y conciliados, manteniendo una adecuada disponibilidad de caja para financiar las operaciones del negocio.`);
    } else {
      const b = perB.t;
      parrafo(`Para el período, se recomienda conciliar las ventas con los respaldos de caja y las liquidaciones de medios de pago, verificar la recepción de facturas y confirmar la correcta aplicación de notas de crédito y ajustes. Asimismo, corresponde revisar la propuesta del F29 y reservar aproximadamente ${P(b.f29)}, contemplando un margen para eventuales ajustes.`);
      parrafo(`En abastecimiento, conviene comparar precios, condiciones de pago y rotación de los productos adquiridos a los principales proveedores, procurando evitar compras excesivas y mermas, y mantener un seguimiento periódico de las ventas afectas y exentas.`);
    }


    return { bytes: pdf.out(), nombre: `informe_iva_${rutClean(e.rut)}_${fecha}.pdf` };
  };
})();

/* Envoltorio del cliente: arma el PDF del corte guardado con los datos de la empresa activa. */
function repSemanalPDF(fecha) {
  return informeIvaPDF(emp() || {}, S.semanal || {}, fecha, hoy());
}
