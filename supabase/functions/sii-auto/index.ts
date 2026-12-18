// Función de Supabase: Automatización SII.
//
// Cada noche (cron de pg_cron) recorre las empresas con la automatización activada:
//   1. Trae del SII el Registro de Compras, el detalle de Ventas y las boletas de honorarios
//      del período y los deja guardados en rcvsii/... (igual que el botón "Traer del SII").
//   2. Contabiliza SOLO los documentos que tienen una regla de cuenta por RUT y que no traen
//      observaciones (RUT válido, IVA = 19% del neto, total que calza, sin IVA uso común ni
//      no recuperable, período abierto). El resto queda pendiente en la app para revisión.
//   3. Anota el resultado en empresa.siiAuto y en la bitácora (audit) como "SII automático".
//
// Acciones (POST JSON):
//   { accion: 'programados' }  con cabecera x-clave-servidor (cron)
//   { accion: 'programados', empresaId, periodo: 'AAAA-MM', simular: true }  (prueba, no escribe)
//
// La contabilización vive en _shared/sii-auto-core.ts (probada con node --test).

import {
  leerCred, traerRcvDeSii, traerDetalleVentasDeSii, traerBheRecibidasDeSii, urlBase, claveServicio,
} from '../_shared/sii.ts';
import {
  CLAVES_BASE, TIPOS_COMPRA_AUTO, TIPOS_VENTA_AUTO, rutClean, nro, docKey, honKey, tasaHon, rutOk,
  obsAuto, asientoDeDoc, asientoHon, CORTO,
} from '../_shared/sii-auto-core.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-clave-servidor',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const prevYm = (ym: string) => { let [y, m] = ym.split('-').map(Number); m--; if (!m) { m = 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; };
const norm = (s: any) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const errMsg = (e: any) => String(e?.message || e || 'error').slice(0, 300);

/* ---- REST de documentos con la clave de servicio ---- */

async function docsDe(parent: string): Promise<Array<{ path: string; data: any }>> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?parent=eq.${encodeURIComponent(parent)}&select=path,data`, { headers: { apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}` } });
  if (!r.ok) throw new Error('No se pudieron leer los documentos de ' + parent + '.');
  return await r.json();
}
async function docDe(path: string): Promise<any | null> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent(path)}&select=path,data&limit=1`, { headers: { apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}` } });
  if (!r.ok) throw new Error('No se pudo leer ' + path + '.');
  const rows = await r.json();
  return rows && rows.length ? (rows[0].data || null) : null;
}
async function upsertDoc(path: string, parent: string, empresaId: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?on_conflict=path`, {
    method: 'POST',
    headers: { apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ path, parent, empresa_id: empresaId, data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo guardar ' + path + ' (' + r.status + ').');
}
async function patchEmpresa(empresaId: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent('empresas/' + empresaId)}`, {
    method: 'PATCH',
    headers: { apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo actualizar la empresa.');
}

/* ---- Procesamiento de una empresa ---- */

async function procesarEmpresa(id: string, dataIn: any, periodo: string, simular: boolean) {
  const data = dataIn || {};
  const cred = await leerCred(id).catch(() => null);
  if (!cred) return { empresaId: id, estado: 'sin_credencial' };
  const rutEmp = String(data.rut || '');
  if (!rutEmp) return { empresaId: id, estado: 'sin_rut' };

  let r: any = null; const avisos: string[] = [];
  r = await traerRcvDeSii(rutEmp, cred, id, periodo);
  let ventasDet: any = null, honRes: any = null;
  try { ventasDet = await traerDetalleVentasDeSii(rutEmp, cred, id, periodo); }
  catch (e) { avisos.push('Ventas: ' + errMsg(e)); }
  try { honRes = await traerBheRecibidasDeSii(rutEmp, cred, id, periodo); }
  catch (e) { avisos.push('Honorarios: ' + errMsg(e)); }
  const ahora = new Date().toISOString();

  // Documentos existentes (rcv y diario)
  const rcvDocs = await docsDe(`empresas/${id}/rcv`);
  const diarioDocs = await docsDe(`empresas/${id}/diario`);
  const rcvMap = new Map<string, any>(rcvDocs.map((d) => [d.path, d.data || {}]));
  const diaMap = new Map<string, any>(diarioDocs.map((d) => [d.path, d.data || {}]));
  if (!rcvMap.has(`empresas/${id}/rcv/${periodo}`)) rcvMap.set(`empresas/${id}/rcv/${periodo}`, { compras: [], ventas: [] });
  if (!diaMap.has(`empresas/${id}/diario/${periodo}`)) diaMap.set(`empresas/${id}/diario/${periodo}`, { asientos: [] });
  const rcvPer = rcvMap.get(`empresas/${id}/rcv/${periodo}`);
  rcvPer.compras = rcvPer.compras || []; rcvPer.ventas = rcvPer.ventas || []; rcvPer.honorarios = rcvPer.honorarios || [];

  const exCompras = new Set<string>(), exVentas = new Set<string>(), exHon = new Set<string>();
  const nmCompras: Record<string, string> = {}, nmVentas: Record<string, string> = {};
  const registrarNm = (map: Record<string, string>, rut: string, razon: string) => {
    const k = rutClean(rut); if (!k) return; const v = norm(razon); if (!v) return;
    if (!map[k]) map[k] = v; else if (map[k] !== v) map[k] = '*varias*';
  };
  for (const doc of rcvMap.values()) {
    for (const d of doc.compras || []) { exCompras.add(docKey(d)); registrarNm(nmCompras, d.rut, d.razon); }
    for (const d of doc.ventas || []) { exVentas.add(docKey(d)); registrarNm(nmVentas, d.rut, d.razon); }
    for (const h of doc.honorarios || []) exHon.add(honKey({ numero: h.numero, rut: h.rut }));
  }

  const claves: Record<string, string> = { ...CLAVES_BASE, ...(data.claves || {}) };
  const planCodes = new Set<string>([...(Array.isArray(data.plan) ? data.plan : []).map((c: any) => c.codigo), ...Object.values(CLAVES_BASE), ...Object.values(claves)]);
  const reglas = data.reglas || {};
  const cerrado = String(data.cerradoHasta || '');
  const reglaDe = (kind: string, rut: string): string | null => {
    const c = (reglas[kind] || {})[rutClean(rut)]; return c && planCodes.has(c) ? c : null;
  };

  const maxNum: Record<string, number> = {};
  for (const [path, doc] of diaMap) {
    const m = /\/(\d{4})-\d{2}$/.exec(path); if (!m) continue; const anio = m[1];
    for (const a of doc.asientos || []) maxNum[anio] = Math.max(maxNum[anio] || 0, +a.numero || 0);
  }
  const nextNum = (anio: string) => { maxNum[anio] = (maxNum[anio] || 0) + 1; return maxNum[anio]; };
  const diaPer = diaMap.get(`empresas/${id}/diario/${periodo}`);
  diaPer.asientos = diaPer.asientos || [];
  const auditPorYm = new Map<string, any>();
  const agregarAudit = async (ym: string, e: any) => {
    let doc = auditPorYm.get(ym);
    if (!doc) { doc = (await docDe(`empresas/${id}/audit/${ym}`)) || { log: [] }; doc.log = doc.log || []; auditPorYm.set(ym, doc); }
    doc.log.push(e);
  };

  const omit = { sinRegla: 0, observados: 0, cerrados: 0, invalidos: 0, tipoNoAuto: 0 };
  const ejemplos: any[] = [];
  let nC = 0, nV = 0, nH = 0;

  /* --- Compras --- */
  for (const d of r.compras || []) {
    const tipo = +d.tipo || 0;
    if (!TIPOS_COMPRA_AUTO.includes(tipo)) { omit.tipoNoAuto++; continue; }
    if (exCompras.has(docKey(d))) continue;
    const fecha = String(d.fecha || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { omit.invalidos++; continue; }
    if (cerrado && fecha <= cerrado) { omit.cerrados++; continue; }
    const cuenta = reglaDe('compras', d.rut);
    if (!cuenta) { omit.sinRegla++; continue; }
    const obs = obsAuto('compras', d, nmCompras[rutClean(d.rut)]);
    if (obs.length) { omit.observados++; continue; }
    const docId = crypto.randomUUID(); const ym = fecha.slice(0, 7);
    const doc: any = { id: docId, tipo, folio: String(d.folio ?? '').trim(), fecha, rut: rutClean(d.rut), razon: String(d.razon || '').trim(),
      exento: nro(d.exento), neto: nro(d.neto), iva: nro(d.iva), total: nro(d.total), cuenta, ivaNoRec: 0, ivaUC: 0 };
    const a = asientoDeDoc('compras', doc, nextNum(fecha.slice(0, 4)), crypto.randomUUID(), claves);
    doc.asientoId = a.id;
    exCompras.add(docKey(doc)); nC++;
    if (ejemplos.length < 8) ejemplos.push({ tipo: 'compra', doc: `${CORTO[tipo] || tipo} ${doc.folio}`, razon: doc.razon, cuenta, total: doc.total });
    if (!simular) {
      const rcvY = rcvMap.get(`empresas/${id}/rcv/${ym}`) || { compras: [], ventas: [] };
      rcvY.compras = rcvY.compras || []; rcvY.compras.push(doc); rcvMap.set(`empresas/${id}/rcv/${ym}`, rcvY);
      const diaY = diaMap.get(`empresas/${id}/diario/${ym}`) || { asientos: [] };
      diaY.asientos = diaY.asientos || []; diaY.asientos.push(a); diaMap.set(`empresas/${id}/diario/${ym}`, diaY);
      await agregarAudit(ym, { t: ahora, un: 'SII automático', accion: 'crear', tipo: 'Documento de compra', ref: `${CORTO[tipo] || tipo} ${doc.folio} ${doc.razon}`.trim(), despues: `${ym} · total ${doc.total} · cuenta ${cuenta}` });
    }
  }

  /* --- Ventas (solo documentos individuales; las boletas agregadas tipo 48 quedan manuales) --- */
  for (const d of (ventasDet && Array.isArray(ventasDet.docs)) ? ventasDet.docs : []) {
    const tipo = +d.tipo || 0;
    if (d.agregado || tipo === 48) { omit.tipoNoAuto++; continue; }
    if (!TIPOS_VENTA_AUTO.includes(tipo)) { omit.tipoNoAuto++; continue; }
    if (exVentas.has(docKey(d))) continue;
    const fecha = String(d.fecha || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { omit.invalidos++; continue; }
    if (cerrado && fecha <= cerrado) { omit.cerrados++; continue; }
    const cuenta = reglaDe('ventas', d.rut);
    if (!cuenta) { omit.sinRegla++; continue; }
    const obs = obsAuto('ventas', d, nmVentas[rutClean(d.rut)]);
    if (obs.length) { omit.observados++; continue; }
    const docId = crypto.randomUUID(); const ym = fecha.slice(0, 7);
    const doc: any = { id: docId, tipo, folio: String(d.folio ?? '').trim(), fecha, rut: rutClean(d.rut), razon: String(d.razon || '').trim(),
      exento: nro(d.exento), neto: nro(d.neto), iva: nro(d.iva), total: nro(d.total), cuenta };
    const a = asientoDeDoc('ventas', doc, nextNum(fecha.slice(0, 4)), crypto.randomUUID(), claves);
    doc.asientoId = a.id;
    exVentas.add(docKey(doc)); nV++;
    if (ejemplos.length < 8) ejemplos.push({ tipo: 'venta', doc: `${CORTO[tipo] || tipo} ${doc.folio}`, razon: doc.razon, cuenta, total: doc.total });
    if (!simular) {
      const rcvY = rcvMap.get(`empresas/${id}/rcv/${ym}`) || { compras: [], ventas: [] };
      rcvY.ventas = rcvY.ventas || []; rcvY.ventas.push(doc); rcvMap.set(`empresas/${id}/rcv/${ym}`, rcvY);
      const diaY = diaMap.get(`empresas/${id}/diario/${ym}`) || { asientos: [] };
      diaY.asientos = diaY.asientos || []; diaY.asientos.push(a); diaMap.set(`empresas/${id}/diario/${ym}`, diaY);
      await agregarAudit(ym, { t: ahora, un: 'SII automático', accion: 'crear', tipo: 'Documento de venta', ref: `${CORTO[tipo] || tipo} ${doc.folio} ${doc.razon}`.trim(), despues: `${ym} · total ${doc.total} · cuenta ${cuenta}` });
    }
  }

  /* --- Boletas de honorarios recibidas --- */
  for (const b of (honRes && Array.isArray(honRes.boletas)) ? honRes.boletas : []) {
    if (b.anulada) continue;
    if (exHon.has(honKey({ numero: b.folio, rut: b.rut }))) continue;
    const fecha = String(b.fecha || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) { omit.invalidos++; continue; }
    if (cerrado && fecha <= cerrado) { omit.cerrados++; continue; }
    if (!rutOk(b.rut)) { omit.observados++; continue; }
    const bruto = nro(b.bruto); if (bruto <= 0) { omit.observados++; continue; }
    const cuenta = reglaDe('honorarios', b.rut);
    if (!cuenta) { omit.sinRegla++; continue; }
    const ym = fecha.slice(0, 7); const anio = +fecha.slice(0, 4);
    const h: any = { id: crypto.randomUUID(), fecha, numero: String(b.folio || '').trim(), rut: rutClean(b.rut), nombre: String(b.nombre || '').trim(),
      bruto, ret: Math.round(bruto * tasaHon(anio) / 100), retenida: true, cuenta };
    const a = asientoHon(h, nextNum(fecha.slice(0, 4)), crypto.randomUUID(), claves);
    h.asientoId = a.id;
    exHon.add(honKey({ numero: h.numero, rut: h.rut })); nH++;
    if (ejemplos.length < 8) ejemplos.push({ tipo: 'honorarios', doc: `Boleta ${h.numero}`, razon: h.nombre, cuenta, total: bruto });
    if (!simular) {
      const rcvY = rcvMap.get(`empresas/${id}/rcv/${ym}`) || { compras: [], ventas: [] };
      rcvY.honorarios = rcvY.honorarios || []; rcvY.honorarios.push(h); rcvMap.set(`empresas/${id}/rcv/${ym}`, rcvY);
      const diaY = diaMap.get(`empresas/${id}/diario/${ym}`) || { asientos: [] };
      diaY.asientos = diaY.asientos || []; diaY.asientos.push(a); diaMap.set(`empresas/${id}/diario/${ym}`, diaY);
      await agregarAudit(ym, { t: ahora, un: 'SII automático', accion: 'crear', tipo: 'Boleta de honorarios', ref: `N°${h.numero} ${h.nombre}`.trim(), despues: `${ym} · bruto ${bruto} · cuenta ${cuenta}` });
    }
  }

  if (simular) {
    return { empresaId: id, estado: 'simulacion', periodo, encontraria: { compras: nC, ventas: nV, honorarios: nH }, omitidos: omit, avisos, ejemplos, rcvsii: {
      compras: (r.compras || []).length, ventas: (ventasDet?.docs || []).length, honorarios: (honRes?.boletas || []).length } };
  }

  // Guardar caché del SII (mismos documentos que usa la app)
  await upsertDoc(`empresas/${id}/rcvsii/${periodo}`, `empresas/${id}/rcvsii`, id, {
    ym: periodo, compras: r.compras || [], ventas: r.ventas || [],
    remAnt: r.f29 && r.f29.remanenteAnt !== null && r.f29.remanenteAnt !== undefined ? Math.round(+r.f29.remanenteAnt || 0) : null,
    remFuente: r.f29 && r.f29.remanenteAnt !== null ? 'SII · F29 propuesta del período' : 'Sin remanente en el F29',
    f29: r.f29, actualizado: ahora,
  });
  if (ventasDet) await upsertDoc(`empresas/${id}/rcvsii/ventas-${periodo}`, `empresas/${id}/rcvsii`, id, { ym: periodo, tipo: 'ventas', docs: ventasDet.docs || [], resumen: ventasDet.ventas || [], errores: ventasDet.errores || [], actualizado: ahora });
  if (honRes) await upsertDoc(`empresas/${id}/rcvsii/hon-${periodo}`, `empresas/${id}/rcvsii`, id, { ym: periodo, tipo: 'honorarios', boletas: honRes.boletas || [], totales: honRes.totales || {}, total: honRes.total, actualizado: ahora });

  // Guardar documentos tocados y bitácora
  if (nC + nV + nH > 0) {
    for (const [p, doc] of rcvMap) if (p.startsWith(`empresas/${id}/rcv/`)) await upsertDoc(p, `empresas/${id}/rcv`, id, doc);
    for (const [p, doc] of diaMap) if (p.startsWith(`empresas/${id}/diario/`)) await upsertDoc(p, `empresas/${id}/diario`, id, doc);
    for (const [ym, doc] of auditPorYm) await upsertDoc(`empresas/${id}/audit/${ym}`, `empresas/${id}/audit`, id, doc);
  }
  data.siiAuto = { ...(data.siiAuto || {}), ultimoPeriodo: periodo, ultimaFecha: ahora, compras: nC, ventas: nV, honorarios: nH, omitidos: omit, avisos: avisos.slice(0, 5), ultimoEstado: avisos.length && !nC && !nV && !nH ? 'aviso' : 'ok' };
  await patchEmpresa(id, data);
  return { empresaId: id, estado: 'ok', periodo, registrados: { compras: nC, ventas: nV, honorarios: nH }, omitidos: omit, avisos };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, mensaje: 'Método no permitido.' });
  if (!urlBase() || !claveServicio()) return json({ ok: false, mensaje: 'Falta configuración del servidor.' }, 500);
  let body: any = null;
  try { body = await req.json(); } catch { return json({ ok: false, mensaje: 'Faltan datos.' }); }
  const accion = String(body?.accion || '');
  if (accion !== 'programados') return json({ ok: false, mensaje: 'Acción no reconocida.' });

  const token = req.headers.get('x-clave-servidor') || '';
  const claves = [Deno.env.get('CLAVE_CRON'), Deno.env.get('CLAVE_SERVIDOR')].filter(Boolean);
  if (!token || !claves.includes(token)) return json({ ok: false, mensaje: 'No autorizado.' }, 403);

  const simular = body?.simular === true;
  const soloEmpresa = body?.empresaId ? String(body.empresaId) : '';
  const hoy = hoyChile();
  const periodo = /^\d{4}-\d{2}$/.test(String(body?.periodo || '')) ? String(body.periodo) : (Number(hoy.slice(8, 10)) <= 3 ? prevYm(hoy.slice(0, 7)) : hoy.slice(0, 7));
  const empresas = await docsDe('empresas');
  const resultados: any[] = [];
  for (const d of empresas) {
    const id = String(d.path || '').split('/')[1];
    if (!id) continue;
    if (soloEmpresa && id !== soloEmpresa) continue;
    const data = d.data || {};
    if (!simular && !(data.siiAuto && data.siiAuto.activo)) continue;
    if (!soloEmpresa && !simular && data.siiAuto?.ultimoPeriodo === periodo && data.siiAuto?.ultimaFecha?.slice(0, 10) === hoy) continue;
    try {
      resultados.push(await procesarEmpresa(id, data, periodo, simular));
    } catch (e) {
      const msg = errMsg(e);
      if (!simular) {
        try {
          const data2 = { ...data, siiAuto: { ...(data.siiAuto || {}), ultimaFecha: new Date().toISOString(), ultimoPeriodo: periodo, ultimoEstado: 'error', ultimoError: msg } };
          await patchEmpresa(id, data2);
        } catch { /* no enmascarar */ }
      }
      resultados.push({ empresaId: id, estado: 'error', error: msg });
    }
    await new Promise((ok) => setTimeout(ok, 400));
  }
  return json({ ok: true, fecha: hoy, periodo, resultados });
});
