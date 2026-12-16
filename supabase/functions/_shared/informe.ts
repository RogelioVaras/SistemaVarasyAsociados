// @ts-nocheck
// Informe de IVA en el servidor: cálculos, PDF (mismo diseño que js/40-pdf.js + js/42-informe-semanal.js)
// y textos de apoyo para el correo. Lo usa la función enviar-informe-iva (envío automático/programado).

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const NF = new Intl.NumberFormat('es-CL');
export const fmt = (n) => { n = Math.round(+n || 0); return n < 0 ? '(' + NF.format(-n) + ')' : NF.format(n); };
const fz = (n) => Math.round(+n || 0) === 0 ? '' : fmt(n);
const pad = (n) => String(n).padStart(2, '0');
export const fd = (f) => f ? f.slice(8, 10) + '-' + f.slice(5, 7) + '-' + f.slice(0, 4) : '';
const F = (n) => fmt(n), FZ = (n) => fz(n);
const sum = (arr, f) => (arr || []).reduce((s, x) => s + (+f(x) || 0), 0);
const rutClean = (r) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
const rutFmt = (r) => { const c = rutClean(r); if (c.length < 2) return r || ''; return c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + c.slice(-1); };
const AVISO_INFORME = 'Aviso: este informe se genera a partir de los registros contables ingresados por la empresa y no constituye una auditoría ni un informe de auditoría. La administración de la empresa es responsable de la veracidad e integridad de esos registros; el sistema no responde por errores u omisiones de la información registrada ni por las decisiones que se tomen a partir de este informe.';

export const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const semMesTxt = (ym) => `${MESES[+String(ym).slice(5, 7) - 1] || ''} ${String(ym).slice(0, 4)}`.trim();
export const semEtiqueta = (k) => /^\d{4}-\d{2}$/.test(k) ? semMesTxt(k) : fd(k);

const SEM_SGN = (t) => +t === 61 ? -1 : 1;

export function semTotales(doc) {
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
  const ppm = Math.max(0, Math.round(vNeto * tasa / 100));
  return {
    vNeto: Math.round(vNeto), vExento: Math.round(vExento), vTotal: Math.round(vTotal),
    vDocs: Math.round(sum(v, (x) => x.docs || 0)),
    debito, cNeto: Math.round(cNeto), cExento: Math.round(cExento), cIva: Math.round(cIva),
    cOtros: Math.round(cOtros), cTotal: Math.round(cTotal), credito, remAnt, creditoTotal, iva, rem,
    tasa, ppm, f29: iva + ppm,
    docs: c.length, provs: new Set(c.map((x) => x.rut).filter(Boolean)).size,
  };
}

export function semProveedores(doc) {
  const m = new Map();
  for (const x of ((doc && doc.compras) || [])) {
    const k = x.rut || String(x.razon || '').toLowerCase();
    const o = m.get(k) || { rut: x.rut, razon: x.razon, total: 0, docs: 0 };
    o.total += SEM_SGN(x.tipo) * ((+x.total || 0) + (+x.otros || 0));
    o.docs += 1;
    if (x.razon) o.razon = x.razon;
    m.set(k, o);
  }
  const lista = [...m.values()];
  const total = lista.reduce((s, x) => s + x.total, 0) || 0;
  lista.forEach((x) => { x.pct = total ? x.total / total * 100 : 0; });
  return { lista: lista.sort((a, b) => b.total - a.total), total };
}

/* ---- MiniPDF (copia de js/40-pdf.js, sin dependencias) ---- */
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
class MiniPDF {
  constructor(land) { this.W = land ? 841.89 : 595.28; this.H = land ? 595.28 : 841.89; this.pages = []; this.newPage(); }
  newPage() { this.c = []; this.pages.push(this.c); }
  tw(s, size, b) { let w = 0; for (const ch of String(s)) w += charW(ch, b); return w * size / 1000; }
  fit(s, maxW, size, b) { s = String(s ?? ''); if (this.tw(s, size, b) <= maxW) return s; while (s.length > 1 && this.tw(s + '…', size, b) > maxW) s = s.slice(0, -1); return s + '…'; }
  text(x, y, s, o = {}) {
    s = String(s ?? ''); if (!s) return; const size = o.size || 9, b = o.bold ? 1 : 0; const w = this.tw(s, size, b);
    if (o.align === 'right') x -= w; else if (o.align === 'center') x -= w / 2;
    const col = o.color || [0.08, 0.13, 0.11];
    this.c.push(`BT ${col.map((v) => v.toFixed(3)).join(' ')} rg /F${b + 1} ${size} Tf ${x.toFixed(2)} ${(this.H - y).toFixed(2)} Td (${pdfEsc(s)}) Tj ET`);
  }
  line(x1, y1, x2, y2, w = 0.5, g = 0.6) { this.c.push(`${g} G ${w} w ${x1.toFixed(2)} ${(this.H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.H - y2).toFixed(2)} l S`); }
  rect(x, y, w, h, rgb) { this.c.push(`${rgb.map((v) => v.toFixed(3)).join(' ')} rg ${x.toFixed(2)} ${(this.H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
  out() {
    const o = []; const add = (s) => { o.push(s); return o.length; };
    add('<< /Type /Catalog /Pages 2 0 R >>'); add('');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = [];
    for (const pg of this.pages) { const st = pg.join('\n'); const cn = add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`); kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cn} 0 R >>`)); }
    o[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offs = [];
    o.forEach((b, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
    const xr = out.length;
    out += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n` + offs.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${o.length + 1} /Root 1 0 R /Info << /Producer (Partida Doble) >> >>\nstartxref\n${xr}\n%%EOF`;
    const u = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255; return u;
  }
}

/* PDF del Informe de IVA. e = datos de la empresa; semanal = {clave: doc}; fecha = clave del informe. */
export function repSemanalPDF(e, semanal, fecha, hoyIso) {
  e = e || {};
  const doc = (semanal || {})[fecha];
  if (!doc) return null;
  const t = semTotales(doc), prov = semProveedores(doc);
  const cortes = Object.keys(semanal || {}).sort();
  const prevKey = cortes.filter((k) => k < fecha).pop();
  const tp = semTotales(prevKey ? semanal[prevKey] : null);
  const g = [0.38, 0.45, 0.41];
  const pdf = new MiniPDF(false), M = 34, usable = pdf.W - 2 * M;
  let y = 0;
  const signo = (d) => (d > 0 ? '+' : d < 0 ? '-' : '') + fmt(Math.abs(d));
  const subPdf = /^\d{4}-\d{2}$/.test(fecha) ? `Período ${semMesTxt(fecha)}` : `Corte al ${fd(fecha)}`;

  const cabecera = () => {
    y = M;
    pdf.text(M, y + 9, e.razon || '', { bold: 1, size: 11 });
    pdf.text(M, y + 21, `RUT ${rutFmt(e.rut)}${e.giro ? ' · ' + e.giro : ''}`, { size: 7.5, color: g });
    pdf.text(pdf.W - M, y + 9, 'Informe de IVA', { bold: 1, size: 12, align: 'right' });
    pdf.text(pdf.W - M, y + 21, subPdf, { size: 7.5, align: 'right', color: g });
    y += 38; pdf.line(M, y, pdf.W - M, y, 0.8, 0.2); y += 12;
  };
  const lugar = (h) => { if (y + h > pdf.H - M - 26) { pdf.newPage(); cabecera(); } };
  const titulo = (txt) => { lugar(24); pdf.text(M, y + 9, txt, { bold: 1, size: 9.5 }); y += 20; };
  const tabla = (cols, filas) => {
    const tw = sum(cols, (c) => c.w), ws = cols.map((c) => c.w / tw * usable), xs = [];
    let x = M; ws.forEach((w) => { xs.push(x); x += w; });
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
  const filas = prov.lista.slice(0, 12).map((x) => ({ cells: [x.razon || rutFmt(x.rut), F(x.total), x.pct.toFixed(2).replace('.', ',') + '%', String(x.docs)] }));
  const resto = prov.lista.slice(12);
  if (resto.length) filas.push({ cells: [`Otros ${resto.length} proveedores`, F(resto.reduce((s, x) => s + x.total, 0)), resto.reduce((s, x) => s + x.pct, 0).toFixed(2).replace('.', ',') + '%', String(resto.reduce((s, x) => s + x.docs, 0))] });
  filas.push({ style: 'tot', cells: ['Total general', F(prov.total), '100,00%', String(prov.lista.reduce((s, x) => s + x.docs, 0))] });
  tabla([{ h: 'Razón social', w: 4 }, { h: 'Monto total', w: 1.5, align: 'right' }, { h: '%', w: 1, align: 'right' }, { h: 'Doc.', w: .8, align: 'right' }], filas);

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
    pdf.text(M, pdf.H - M + 8, `Emitido el ${fd(hoyIso || hoyChile())} con Partida Doble`, { size: 6.5, color: g });
    pdf.text(pdf.W - M, pdf.H - M + 8, `Página ${i + 1} de ${n}`, { size: 6.5, align: 'right', color: g });
  });
  return { bytes: pdf.out(), nombre: `informe_iva_${rutClean(e.rut)}_${fecha}.pdf` };
}
