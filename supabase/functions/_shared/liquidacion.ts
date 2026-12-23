// Genera el PDF de una liquidación de remuneraciones en el servidor (sin librerías),
// para el envío programado por correo. Réplica de repLiq + pdfReport de js/40-pdf.js.

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const NF = new Intl.NumberFormat('es-CL');
const F = (n: any) => { n = Math.round(+n || 0); return n < 0 ? '(' + NF.format(-n) + ')' : NF.format(n); };
const FZ = (n: any) => (Math.round(+n || 0) === 0 ? '' : F(n));
const fd = (f: any) => (f ? String(f).slice(8, 10) + '-' + String(f).slice(5, 7) + '-' + String(f).slice(0, 4) : '');
const rutClean = (r: any) => String(r || '').replace(/[^0-9kK]/g, '').toUpperCase();
const rutFmt = (r: any) => { const c = rutClean(r); if (c.length < 2) return String(r || ''); return c.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + c.slice(-1); };

const HW = '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584'.split(',').map(Number);
const HB = '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584'.split(',').map(Number);
const WSP: Record<string, number> = { '°': 400, 'º': 365, 'ª': 370, '¿': 611, '¡': 333, '·': 278, '–': 556, '—': 1000, '…': 1000, '€': 556, '“': 333, '”': 333, '‘': 222, '’': 222 };
function charW(ch: string, b: number) { const T = b ? HB : HW; let c = ch.charCodeAt(0); if (c >= 32 && c <= 126) return T[c - 32]; if (WSP[ch]) return WSP[ch]; const base = ch.normalize('NFD')[0]; c = base.charCodeAt(0); return c >= 32 && c <= 126 ? T[c - 32] : 556; }
const WIN: Record<string, string> = { '–': '\x96', '—': '\x97', '…': '\x85', '“': '\x93', '”': '\x94', '‘': '\x91', '’': '\x92', '€': '\x80', '−': '-' };
function pdfEsc(s: any) { let o = ''; for (const ch of String(s)) { let c: string = WIN[ch] || ch; if (c.charCodeAt(0) > 255) c = '?'; o += c === '\\' || c === '(' || c === ')' ? '\\' + c : c; } return o; }

class MiniPDF {
  W: number; H: number; pages: string[][]; c: string[] = [];
  constructor(land?: boolean) { this.W = land ? 841.89 : 595.28; this.H = land ? 595.28 : 841.89; this.pages = []; this.newPage(); }
  newPage() { this.c = []; this.pages.push(this.c); }
  tw(s: any, size: number, b: number) { let w = 0; for (const ch of String(s)) w += charW(ch, b); return w * size / 1000; }
  fit(s: any, maxW: number, size: number, b: number) { s = String(s ?? ''); if (this.tw(s, size, b) <= maxW) return s; while (s.length > 1 && this.tw(s + '…', size, b) > maxW) s = s.slice(0, -1); return s + '…'; }
  text(x: number, y: number, s: any, o: any = {}) {
    s = String(s ?? ''); if (!s) return; const size = o.size || 9, b = o.bold ? 1 : 0; const w = this.tw(s, size, b);
    if (o.align === 'right') x -= w; else if (o.align === 'center') x -= w / 2;
    const col = o.color || [0.08, 0.13, 0.11];
    this.c.push(`BT ${col.map((v: number) => v.toFixed(3)).join(' ')} rg /F${b + 1} ${size} Tf ${x.toFixed(2)} ${(this.H - y).toFixed(2)} Td (${pdfEsc(s)}) Tj ET`);
  }
  line(x1: number, y1: number, x2: number, y2: number, w = 0.5, g = 0.6) { this.c.push(`${g} G ${w} w ${x1.toFixed(2)} ${(this.H - y1).toFixed(2)} m ${x2.toFixed(2)} ${(this.H - y2).toFixed(2)} l S`); }
  rect(x: number, y: number, w: number, h: number, rgb: number[]) { this.c.push(`${rgb.map((v) => v.toFixed(3)).join(' ')} rg ${x.toFixed(2)} ${(this.H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`); }
  out() {
    const o: string[] = []; const add = (s: string) => { o.push(s); return o.length; }; add('<< /Type /Catalog /Pages 2 0 R >>'); add('');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids: number[] = []; for (const pg of this.pages) { const st = pg.join('\n'); const cn = add(`<< /Length ${st.length} >>\nstream\n${st}\nendstream`); kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.W} ${this.H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${cn} 0 R >>`)); }
    o[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'; const offs: number[] = []; o.forEach((b, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${b}\nendobj\n`; });
    const xr = out.length;
    out += `xref\n0 ${o.length + 1}\n0000000000 65535 f \n` + offs.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${o.length + 1} /Root 1 0 R /Info << /Producer (Partida Doble) >> >>\nstartxref\n${xr}\n%%EOF`;
    const u = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) u[i] = out.charCodeAt(i) & 255; return u;
  }
}
const GRAY = [0.38, 0.45, 0.41];
const sum = (arr: any[], f: (x: any) => number) => (arr || []).reduce((s, x) => s + (+f(x) || 0), 0);

function pdfReportLiq(empresa: any, { title, sub, cols, rows, firmas }: any) {
  const pdf = new MiniPDF(false); const M = 36; const usable = pdf.W - 2 * M;
  const tw = sum(cols, (c) => c.w); const xs: number[] = []; let x = M; const ws = cols.map((c: any) => c.w / tw * usable); cols.forEach((c: any, i: number) => { xs.push(x); x += ws[i]; });
  let y: number;
  const header = (withHead: boolean) => {
    y = M; pdf.text(M, y + 9, empresa.razon || '', { bold: 1, size: 11 });
    pdf.text(M, y + 21, `RUT ${rutFmt(empresa.rut)}${empresa.giro ? ' · ' + empresa.giro : ''}`, { size: 7.5, color: GRAY });
    if (empresa.direccion) pdf.text(M, y + 31, `${empresa.direccion}${empresa.comuna ? ', ' + empresa.comuna : ''}`, { size: 7.5, color: GRAY });
    pdf.text(pdf.W - M, y + 9, title, { bold: 1, size: 12, align: 'right' }); if (sub) pdf.text(pdf.W - M, y + 21, sub, { size: 7.5, align: 'right', color: GRAY });
    y += 40; pdf.line(M, y, pdf.W - M, y, 0.8, 0.2); y += 6;
    if (withHead && cols.some((c: any) => c.h)) { y += 17; }
  };
  header(true); const bottom = pdf.H - M - 24;
  for (const r of rows) {
    const st = r.style || ''; const cells = r.cells || r; const fs = r.size || 7.5; const h = st === 'gap' ? 8 : (r.h || 13);
    if (y + h > bottom) { pdf.newPage(); header(false); }
    if (st === 'gap') { y += h; continue; }
    if (st === 'title') { pdf.text(M, y + 10, cells[0], { bold: 1, size: 10 }); y += h + 2; continue; }
    if (st === 'sub' || st === 'tot') pdf.rect(M, y, usable, h, [0.95, 0.965, 0.955]);
    if (st === 'tot') pdf.line(M, y, pdf.W - M, y, 0.8, 0.15);
    cells.forEach((v: any, i: number) => { const c = cols[i]; if (!c || v == null || v === '') return; const ind = r.indent && c.align !== 'right' ? 10 : 0; const cw = ws[i] - 8 - ind; const s = pdf.fit(v, cw, fs, st || r.bold ? 1 : 0); pdf.text(c.align === 'right' ? xs[i] + ws[i] - 4 : xs[i] + 4 + ind, y + h - 4, s, { size: fs, bold: !!st || !!r.bold, align: c.align }); });
    if (!st) pdf.line(M, y + h, pdf.W - M, y + h, 0.3, 0.86); y += h;
  }
  if (firmas && firmas.length) {
    if (y + 80 > bottom) { pdf.newPage(); header(false); }
    y += 60; const fw = usable / firmas.length;
    firmas.forEach((f: any[], i: number) => { const cx = M + fw * i + fw / 2; pdf.line(cx - 75, y, cx + 75, y, 0.6, 0.25); pdf.text(cx, y + 11, f[0], { size: 8, bold: 1, align: 'center' }); if (f[1]) pdf.text(cx, y + 21, f[1], { size: 7.5, align: 'center', color: GRAY }); });
  }
  const n = pdf.pages.length;
  pdf.pages.forEach((pg, i) => { pdf.c = pg; pdf.text(M, pdf.H - M + 8, `Emitido el ${fd(new Date().toISOString().slice(0, 10))} con Partida Doble`, { size: 6.5, color: GRAY }); pdf.text(pdf.W - M, pdf.H - M + 8, `Página ${i + 1} de ${n}`, { size: 6.5, align: 'right', color: GRAY }); });
  return pdf.out();
}

function numPalabras(n: number): string {
  n = Math.round(Math.abs(n)); if (n === 0) return 'cero';
  const U = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
  const D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
  const C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
  const c99 = (x: number): string => x < 30 ? U[x] : D[Math.floor(x / 10)] + (x % 10 ? ' y ' + U[x % 10] : '');
  const c999 = (x: number): string => x === 100 ? 'cien' : (x >= 100 ? C[Math.floor(x / 100)] + (x % 100 ? ' ' + c99(x % 100) : '') : c99(x));
  const ap = (t: string) => t.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
  const mil = (x: number): string => { const m = Math.floor(x / 1000), r = x % 1000; return (m ? (m === 1 ? 'mil' : ap(c999(m)) + ' mil') + (r ? ' ' : '') : '') + (r ? c999(r) : ''); };
  const mill = Math.floor(n / 1e6), r = n % 1e6;
  return ((mill ? (mill === 1 ? 'un millón' : ap(mil(mill)) + ' millones') + (r ? ' ' : '') : '') + (r ? mil(r) : '')).trim();
}

// RepLiq del front: arma el representante y el nombre del archivo.
export function repLiqPDF(empresa: any, trabajador: any, l: any, ym: string): { nombre: string; bytes: Uint8Array } | null {
  if (!l) return null;
  const per = `${MESES[Number(ym.slice(5, 7)) - 1] || ''} ${ym.slice(0, 4)}`.trim();
  const c = l.c || {}; const t = trabajador || {}; const rows: any[] = [];
  const r = (a: any, b: any, st?: string) => { if (b || st) rows.push({ style: st, cells: [a, typeof b === 'number' ? F(b) : b] }); };
  rows.push({ cells: [`Trabajador: ${l.nombre}`, `RUT ${rutFmt(l.rut)}`] }); r('Cargo', l.cargo || '—'); r('Fecha de ingreso', t.ingreso ? fd(t.ingreso) : '—');
  r('Contrato', l.contrato === 'plazo_fijo' ? 'Plazo fijo' : 'Indefinido'); r('Previsión', `AFP ${l.afp} · ${l.salud}`); r('Días trabajados', String(c.dias)); rows.push({ style: 'gap' });
  r('Haberes imponibles', '', 'sub'); r('Sueldo base proporcional', c.prop); r(`Horas extra (${l.hx || 0} h)`, c.hx); r('Bonos', c.bonos); r('Gratificación legal', c.grat); r('Total imponible', c.imp, 'sub');
  r('Haberes no imponibles', '', 'sub'); r('Colación', c.col); r('Movilización', c.mov); r(`Asignación familiar (tramo ${c.tramo})`, c.asig); r('Otros haberes', c.onI); r('Total haberes', c.hab, 'tot'); rows.push({ style: 'gap' });
  r('Descuentos', '', 'sub'); r(`AFP ${l.afp} (${String(c.afpT).replace('.', ',')}%)`, c.afp); r(`Salud ${l.salud} (7%)`, c.leg); r('Adicional de salud', c.adic); r('Seguro de cesantía', c.afcT); r('Impuesto único', c.iu); r('Anticipos', c.ant); r('Otros descuentos', c.od); r('Total descuentos', c.desc, 'sub');
  r('Líquido a pagar', c.liq, 'tot'); rows.push({ cells: [`Son: ${numPalabras(c.liq).replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un')} pesos.`, ''] }); rows.push({ style: 'gap' });
  rows.push({ cells: [`Base tributable ${F(c.trib)} · UTM ${F(c.utm)} · UF ${new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 }).format(c.uf)}`, ''] });
  rows.push({ cells: [`Aportes del empleador: reforma previsional ${F(c.ref)}, cesantía ${F(c.afcE)}, mutual ${F(c.mut)}`, ''] });
  const rep = { title: 'Liquidación de remuneraciones', sub: per, cols: [{ h: '', w: 5 }, { h: '', w: 1.6, align: 'right' }], rows, firmas: [['Empleador', empresa.repLegal || empresa.razon], ['Trabajador', `${l.nombre} · ${rutFmt(l.rut)}`]] };
  const nombre = `liquidacion_${rutClean(l.rut) || l.tid}_${ym}.pdf`;
  return { nombre, bytes: pdfReportLiq(empresa, rep) };
}
