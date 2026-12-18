// Lógica pura de la contabilización automática de documentos del SII (sin Deno ni red),
// para poder probarla con node --test. La usa supabase/functions/sii-auto/index.ts.

export const CLAVES_BASE: Record<string, string> = {
  clientes: '1102001', proveedores: '2101001', ivaCF: '1104001', ivaDF: '2102001', ventas: '4101001', ventasEx: '4101002',
  compras: '5101002', resultado: '3103001', utilidades: '3102001', ivaRet: '2102005', honGasto: '5201003', honRet: '2102002',
  honPagar: '2101004', depGasto: '5201008', depAcum: '1202001', remGasto: '5201001', leyesGasto: '5201002', remPagar: '2103001',
  leyesPagar: '2103002', iuPagar: '2102003', antRem: '1105002', otrosDescRem: '2101002',
};
export const CORTO: Record<number, string> = { 33: 'F33', 34: 'F34', 39: 'B39', 41: 'B41', 46: 'FC46', 56: 'ND56', 61: 'NC61', 914: 'DIN' };
export const TIPOS_COMPRA_AUTO = [33, 34, 46, 56, 61];
export const TIPOS_VENTA_AUTO = [33, 34, 56, 61];

export const rutClean = (r: unknown) => String(r ?? '').replace(/[^0-9kK]/g, '').toUpperCase();
export const nro = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : 0; };
export const docKey = (d: any) => `${+d.tipo || 0}|${String(d.folio ?? '').trim()}|${rutClean(d.rut)}`;
export const honKey = (h: any) => `${String(h.numero ?? h.folio ?? '').trim().replace(/^0+(?=\d)/, '')}|${rutClean(h.rut)}`;
const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function tasaHon(y: number) { const T: Record<number, number> = { 2023: 13.75, 2024: 13.75, 2025: 14.5, 2026: 15.25, 2027: 16 }; return T[y] ?? (y >= 2028 ? 17 : 13); }

/* Valida el RUT con módulo 11 (mismo algoritmo que rutOk del front). */
export function rutOk(rut: unknown): boolean {
  const c = rutClean(rut); if (c.length < 2) return false;
  const cuerpo = c.slice(0, -1), dv = c.slice(-1);
  if (!/^\d+$/.test(cuerpo)) return false;
  let suma = 0, mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) { suma += Number(cuerpo[i]) * mult; mult = mult === 7 ? 2 : mult + 1; }
  const resto = 11 - (suma % 11); const esperado = resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
  return esperado === dv;
}

/* Observaciones que impiden contabilizar solo (réplica acotada de obsDoc del front). */
export function obsAuto(kind: string, d: any, nm?: Record<string, string>): string[] {
  const o: string[] = []; const t = +d.tipo;
  const iva = nro(d.iva), neto = nro(d.neto), exento = nro(d.exento), total = nro(d.total);
  if (d.rut && !rutOk(d.rut)) o.push('RUT inválido');
  if ([33, 56, 61, 46, 914].includes(t) && neto && Math.abs(iva - Math.round(neto * 0.19)) > 2) o.push('IVA no es 19% del neto');
  if ([33, 56, 61, 46, 914].includes(t) && !neto && !iva && !exento) o.push('Sin montos');
  const comp = exento + neto + iva;
  if (Math.abs(comp - total) > 2) o.push('Total no calza con sus componentes');
  if ([34, 41].includes(t) && iva) o.push('Documento exento con IVA');
  if (nro(d.ivaUC)) o.push('Tiene IVA de uso común');
  if (nro(d.ivaNoRec)) o.push('Tiene IVA no recuperable');
  if (nm && d.rut && nm[rutClean(d.rut)] && nm[rutClean(d.rut)] !== norm(d.razon)) o.push('El RUT tiene otra razón social en otros documentos');
  return o;
}

type Linea = { cuenta: string; debe: number; haber: number; rut?: string; ref?: string };

function lineasDoc(kind: string, d: any, k: Record<string, string>): Linea[] {
  const L: Linea[] = []; const s = +d.tipo === 61 ? -1 : 1;
  const add = (cuenta: string, monto: number, lado: 'D' | 'H', aux?: boolean) => {
    monto = Math.round(monto || 0); if (!monto) return;
    let debe = 0, haber = 0; if ((lado === 'D') === (s > 0)) debe = monto; else haber = monto;
    L.push({ cuenta, debe, haber, ...(aux && d.rut ? { rut: rutClean(d.rut), ref: String(d.folio) } : {}) });
  };
  const total = Math.round(+d.total || 0), iva = Math.round(+d.iva || 0);
  if (kind === 'compras') {
    add(d.cuenta || k.compras, total - iva, 'D'); add(k.ivaCF, iva, 'D');
    if (+d.tipo === 46) { add(k.proveedores, total - iva, 'H', true); add(k.ivaRet, iva, 'H'); }
    else add(k.proveedores, total, 'H', true);
  } else {
    const ex = Math.round(+d.exento || 0);
    add(k.clientes, total, 'D', true); add(d.cuenta || k.ventas, total - iva - ex, 'H');
    add((d.cuenta && d.cuenta !== k.ventas) ? d.cuenta : k.ventasEx, ex, 'H'); add(k.ivaDF, iva, 'H');
  }
  return L;
}

export function asientoDeDoc(kind: string, d: any, numero: number, idA: string, k: Record<string, string>) {
  return {
    id: idA, numero, fecha: d.fecha, tipo: 'Traspaso',
    glosa: `${kind === 'compras' ? 'Compra' : 'Venta'} ${CORTO[+d.tipo] || d.tipo} N°${d.folio} ${d.razon || ''}`.trim(),
    lineas: lineasDoc(kind, d, k), origen: { kind, docId: d.id },
  };
}

export function asientoHon(h: any, numero: number, idA: string, k: Record<string, string>) {
  const L: Linea[] = [{ cuenta: h.cuenta || k.honGasto, debe: h.bruto, haber: 0 }];
  if (h.retenida !== false && h.ret) L.push({ cuenta: k.honRet, debe: 0, haber: h.ret });
  L.push({ cuenta: k.honPagar, debe: 0, haber: h.bruto - (h.retenida !== false ? h.ret : 0), ...(h.rut ? { rut: h.rut, ref: String(h.numero) } : {}) });
  return { id: idA, numero, fecha: h.fecha, tipo: 'Traspaso', glosa: `Boleta honorarios N°${h.numero} ${h.nombre || ''}`.trim(), lineas: L, origen: { kind: 'honorarios', hid: h.id } };
}
