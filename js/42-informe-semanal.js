/* Partida Doble · Informe semanal de IVA: carga del RCV del SII, cálculo del F29 proyectado
   y comparación con el corte anterior. Los datos de cada corte se guardan en
   empresas/{id}/semanal/{fecha}; el informe se calcula al dibujar, así nunca queda desfasado. */

const SEM_TASA_DEF = 0.125;            // tasa de PPM usada en los informes de Hormiguita
const SEM_SGN = t => +t === 61 ? -1 : 1; // una nota de crédito rebaja compras y crédito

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
  const iva = Math.max(0, debito - credito), rem = Math.max(0, credito - debito);
  const tasa = +doc.tasaPPM > 0 ? +doc.tasaPPM : SEM_TASA_DEF;
  const ppm = Math.max(0, Math.round(vNeto * tasa / 100));
  return {
    vNeto: Math.round(vNeto), vExento: Math.round(vExento), vTotal: Math.round(vTotal),
    vDocs: Math.round(sum(v, x => x.docs || 0)),
    debito, cNeto: Math.round(cNeto), cExento: Math.round(cExento), cIva: Math.round(cIva),
    cOtros: Math.round(cOtros), cTotal: Math.round(cTotal), credito, iva, rem,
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

async function semGuardarCorte(fecha, patch) {
  const base = clone(S.semanal[fecha] || { fecha, creado: new Date().toISOString(), creadoPor: S.uid });
  Object.assign(base, patch, { mod: new Date().toISOString(), modPor: S.uid });
  await putE(`semanal/${fecha}`, base);
}

/* ---- Pantalla ---- */

function vInformeSemanal() {
  const e = emp();
  if (!e) return head('Informe semanal', '') + noEmp();
  if (!S.loaded.semanal) return loading();
  const f = S.f.sem || (S.f.sem = { fecha: hoy(), tasa: e.tasaPPM || SEM_TASA_DEF });
  const cortes = Object.keys(S.semanal || {}).sort().reverse();
  const vigente = S.semanal[f.fecha] ? f.fecha : cortes[0];
  const doc = vigente ? S.semanal[vigente] : null;
  const t = semTotales(doc);
  const prevKey = cortes.filter(k => k < (vigente || '')).sort().reverse()[0];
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

  return head('Informe semanal de IVA', `Corte al ${fd(vigente || f.fecha)} · carga el Registro de Compras y el Resumen de Ventas que bajas del SII. El informe se calcula al instante y queda guardado por fecha de corte.`,
      doc ? `<button class="btn" data-act="pdf" data-what="semanal" data-id="${esc(vigente)}">Descargar PDF</button>` : '') +
    `<div class="sheet"><div class="sheet-h"><h2>1. Fecha de corte y tasa</h2><span class="sub">Cada corte guarda sus propios registros</span></div><div class="sheet-b"><div class="form">
      <label>Fecha de corte<input id="sem-fecha" type="date" data-f="sem.fecha" value="${esc(f.fecha)}"></label>
      <label>Tasa PPM (%)<input id="sem-tasa" class="num" data-f="sem.tasa" value="${esc(f.tasa)}" inputmode="decimal"></label>
    </div><p class="muted" style="font-size:12.5px;margin:10px 0 0">Para el PPM se usa la tasa de la empresa (${esc(e.tasaPPM || SEM_TASA_DEF)}%); puedes cambiarla solo para este informe.</p></div></div>

     <div class="grid2"><div class="sheet"><div class="sheet-h"><h2>2. Compras del período</h2><span class="sub">Registro de Compras del SII (CSV)</span></div><div class="sheet-b">
      <div class="row" style="flex-wrap:wrap;gap:8px"><input type="file" accept=".csv,.txt" data-file="semcompras"><span class="muted">o pega el listado abajo</span></div>
      <textarea id="sem-comp-txt" placeholder="Nro;Tipo Doc;... (pega acá el CSV del SII)" style="width:100%;min-height:80px;margin-top:8px"></textarea>
      <div class="row" style="margin-top:10px"><button class="btn pri" data-act="sem-comp">Cargar compras en este corte</button>
      ${doc && doc.compras && doc.compras.length ? `<span class="muted">${doc.compras.length} documentos guardados en el corte ${fd(vigente)}</span>` : '<span class="muted">Sin compras cargadas en este corte</span>'}</div></div></div>
     <div class="sheet"><div class="sheet-h"><h2>3. Ventas del período</h2><span class="sub">Resumen de Ventas del SII</span></div><div class="sheet-b">
      <div class="row" style="flex-wrap:wrap;gap:8px"><input type="file" accept=".csv,.txt" data-file="semventas"><span class="muted">o pega el resumen abajo</span></div>
      <textarea id="sem-vent-txt" placeholder="Tipo Documento;Total Documentos;Monto Exento;Monto Neto;Monto IVA;Monto Total" style="width:100%;min-height:60px;margin-top:8px"></textarea>
      <div class="row" style="margin-top:10px"><button class="btn pri" data-act="sem-vent">Cargar ventas en este corte</button>
      ${doc && doc.ventas && doc.ventas.length ? `<span class="muted">${doc.ventas.length} línea(s) guardadas en el corte ${fd(vigente)}</span>` : '<span class="muted">Sin ventas cargadas en este corte</span>'}</div></div></div></div>

     ${doc ? `<div class="kpis">
      <div class="kpi"><span>Ventas netas</span><b>${fmt(t.vNeto)}</b><small>${t.vDocs} documentos</small></div>
      <div class="kpi"><span>IVA débito</span><b>${fmt(t.debito)}</b><small>compras afectas ${fmt(t.cNeto)}</small></div>
      <div class="kpi"><span>IVA crédito</span><b>${fmt(t.credito)}</b><small>${t.docs} documentos, ${t.provs} proveedores</small></div>
      <div class="kpi"><span>${t.rem ? 'Remanente' : 'IVA por pagar'}</span><b>${fmt(t.rem || t.iva)}</b><small>PPM ${fmt(t.ppm)}</small></div>
      <div class="kpi"><span>F29 proyectado</span><b style="color:var(--accent)">${fmt(t.f29)}</b><small>IVA + PPM</small></div></div>

     <div class="sheet"><div class="sheet-h"><h2>Comparación con el corte anterior</h2><span class="sub">${prevKey ? 'Corte al ' + fd(prevKey) : 'Todavía no hay un corte anterior'}</span></div>
      <div class="scroll"><table><thead><tr><th>Concepto</th><th class="n">Corte ${fd(vigente)}</th><th class="n">${prevKey ? 'Corte ' + fd(prevKey) : 'Anterior'}</th><th class="n">Diferencia</th></tr></thead><tbody>
      ${fila('Ventas netas', t.vNeto, tp.vNeto)}
      ${fila('IVA débito', t.debito, tp.debito)}
      ${fila('Compras afectas netas', t.cNeto, tp.cNeto)}
      ${fila('IVA crédito', t.credito, tp.credito)}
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
      </tbody></table></div></div>` : `<div class="sheet"><div class="empty"><h3>Sin datos en este corte</h3><p>Carga el Registro de Compras y el Resumen de Ventas del SII para ver el informe.</p></div></div>`}

     <div class="sheet"><div class="sheet-h"><h2>Cortes guardados</h2><span class="sub">${cortes.length}</span></div>
      ${cortes.length ? `<div class="scroll"><table><thead><tr><th>Fecha de corte</th><th class="n">Ventas netas</th><th class="n">IVA por pagar</th><th class="n">PPM</th><th class="n">F29</th><th>Documentos</th><th></th></tr></thead><tbody>
      ${cortes.map(k => { const x = semTotales(S.semanal[k]); return `<tr${k === vigente ? ' class="picked"' : ''}><td class="c">${fd(k)}</td><td class="n">${fmt(x.vNeto)}</td><td class="n">${fmt(x.iva)}</td><td class="n">${fmt(x.ppm)}</td><td class="n"><b>${fmt(x.f29)}</b></td><td class="n">${x.docs}</td><td><div class="row" style="justify-content:flex-end"><button class="btn sm" data-act="pdf" data-what="semanal" data-id="${k}">PDF</button>${confirmBtn('semDel:' + k, 'Eliminar')}</div></td></tr>`; }).join('')}
      </tbody></table></div>` : '<div class="empty"><h3>Todavía no hay cortes</h3><p>Elige la fecha y carga las compras y las ventas del período.</p></div>'}</div>`;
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

  const cabecera = () => {
    y = M;
    pdf.text(M, y + 9, e.razon || '', { bold: 1, size: 11 });
    pdf.text(M, y + 21, `RUT ${rutFmt(e.rut)}${e.giro ? ' · ' + e.giro : ''}`, { size: 7.5, color: g });
    pdf.text(pdf.W - M, y + 9, 'Informe semanal de IVA', { bold: 1, size: 12, align: 'right' });
    pdf.text(pdf.W - M, y + 21, `Corte al ${fd(fecha)}`, { size: 7.5, align: 'right', color: g });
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
    { cells: [t.rem ? 'Remanente de crédito fiscal' : 'IVA por pagar', F(t.rem || t.iva)] },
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
  return { bytes: pdf.out(), nombre: `informe_semanal_${rutClean(e.rut)}_${fecha}.pdf` };
}
