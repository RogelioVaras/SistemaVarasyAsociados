// Función de Supabase: Asientos recurrentes y depreciación propuestos (por confirmar).
//
// Cada mañana (cron de pg_cron) recorre las empresas y arma propuestas en
// empresas/{id}/recurrentes/{AAAA-MM} = { ym, items:[...] } SIN contabilizar nada:
//   - Plantillas marcadas como recurrentes (plantilla.rec = { activo:true, dia:1..28 }):
//     cuando el día del mes llega al día configurado y no existe ya propuesta ni asiento
//     para esa plantilla y mes, agrega la propuesta con fecha ym-dia.
//   - Depreciación del activo fijo: si hay bienes y la suma de depMes(b, ym) es > 0 y no
//     existe asiento de depreciación ni propuesta para el mes, agrega la propuesta con
//     fecha del último día del mes.
// La app muestra las propuestas en Registrar comprobante contable ("Asientos por confirmar")
// y el usuario las confirma o descarta. El resumen diario de cartera avisa cuántas hay.
//
// Acción: { accion: 'programados' } con x-clave-servidor. Acepta { empresaId, periodo, simular }.

import { urlBase, claveServicio } from '../_shared/sii.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-clave-servidor',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const pad = (n: number) => String(n).padStart(2, '0');
const errMsg = (e: any) => String(e?.message || e || 'error').slice(0, 300);
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const prevYm = (ym: string) => { let [y, m] = ym.split('-').map(Number); m--; if (!m) { m = 12; y--; } return `${y}-${pad(m)}`; };
const mesesEntre = (a: string, b: string) => { const [y1, m1] = a.split('-').map(Number), [y2, m2] = b.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1); };

const CLAVES_DEP: Record<string, string> = { depGasto: '5201008', depAcum: '1202001' };

/* Depreciación lineal: mismo cálculo que js/16-activo-fijo.js (depAcum / depMes). */
function depAcum(b: any, ym: string): number {
  if (!b.fecha || !(+b.vida)) return 0;
  const ini = String(b.fecha).slice(0, 7);
  let n = mesesEntre(ini, ym);
  if (b.baja && ym > String(b.baja).slice(0, 7)) n = mesesEntre(ini, String(b.baja).slice(0, 7));
  const tot = Math.round(+b.vida * 12);
  n = Math.max(0, Math.min(n, tot));
  return Math.round(((+b.valor || 0) - (+b.residual || 0)) * n / tot);
}
const depMes = (b: any, ym: string) => depAcum(b, ym) - depAcum(b, prevYm(ym));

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

function lineasValidas(L: any): boolean {
  if (!Array.isArray(L) || L.length < 2) return false;
  let D = 0, H = 0;
  for (const l of L) {
    if (!l || !l.cuenta) return false;
    const d = Math.round(+l.debe || 0), h = Math.round(+l.haber || 0);
    if (d < 0 || h < 0 || (!d && !h)) return false;
    if (d && h) return false;
    D += d; H += h;
  }
  return D > 0 && Math.abs(D - H) <= 0.5;
}

async function procesarEmpresa(id: string, data: any, ym: string, diaHoy: number, simular: boolean) {
  const cerrado = String(data.cerradoHasta || '');
  if (cerrado && cerrado >= ym) return { empresaId: id, estado: 'periodo_cerrado' };
  const plantillas: any[] = Array.isArray(data.plantillas) ? data.plantillas : [];
  const activosDoc = await docDe(`empresas/${id}/renta/activos`);
  const bienes: any[] = Array.isArray(activosDoc?.bienes) ? activosDoc.bienes : [];
  const recs = plantillas.filter((p) => p && p.rec && p.rec.activo);
  if (!recs.length && !bienes.length) return { empresaId: id, estado: 'sin_recurrentes' };

  // Asientos ya contabilizados (para no proponer de nuevo)
  const diarios = await docsDe(`empresas/${id}/diario`);
  const yaRec = new Set<string>(), yaDep = new Set<string>();
  for (const d of diarios) {
    if (!String(d.path).includes(`/${ym.slice(0, 4)}-`)) continue;
    for (const a of (d.data?.asientos || [])) {
      if (a.origen && a.origen.kind === 'recurrente' && a.origen.ym === ym && a.origen.plantillaId) yaRec.add(String(a.origen.plantillaId));
      if (a.origen && a.origen.kind === 'dep' && a.origen.ym === ym) yaDep.add('dep');
    }
  }

  const ruta = `empresas/${id}/recurrentes/${ym}`;
  const doc = (await docDe(ruta)) || { ym, items: [] };
  doc.items = Array.isArray(doc.items) ? doc.items : [];
  const yaPropRec = new Set<string>(doc.items.filter((x: any) => x.tipo === 'plantilla').map((x: any) => String(x.plantillaId)));
  const yaPropDep = doc.items.some((x: any) => x.tipo === 'dep');
  let nP = 0, nD = 0; const ejemplos: any[] = [];
  const empezar = doc.items.length;

  for (const p of recs) {
    const dia = Math.min(Math.max(1, Math.round(+p.rec.dia || 1)), 28);
    if (dia > diaHoy) continue;
    if (yaRec.has(String(p.id)) || yaPropRec.has(String(p.id))) continue;
    if (!lineasValidas(p.lineas)) continue;
    const lineas = p.lineas.map((l: any) => ({ cuenta: String(l.cuenta), debe: Math.round(+l.debe || 0), haber: Math.round(+l.haber || 0), ...(l.glosa ? { glosa: String(l.glosa) } : {}), ...(l.rut ? { rut: String(l.rut) } : {}), ...(l.ref ? { ref: String(l.ref) } : {}) }));
    doc.items.push({ id: crypto.randomUUID(), tipo: 'plantilla', plantillaId: p.id, nombre: p.nombre || p.glosa || 'Plantilla', fecha: `${ym}-${pad(dia)}`, tipoAsiento: p.tipo || 'Traspaso', glosa: p.glosa || p.nombre || 'Asiento recurrente', lineas, creado: new Date().toISOString() });
    yaPropRec.add(String(p.id)); nP++;
    if (ejemplos.length < 6) ejemplos.push({ tipo: 'plantilla', nombre: p.nombre, dia, monto: lineas.reduce((s: number, l: any) => s + l.debe, 0) });
  }

  if (bienes.length && !yaDep.has('dep') && !yaPropDep) {
    const v = bienes.reduce((s, b) => s + depMes(b, ym), 0);
    if (v > 0) {
      const k = { ...CLAVES_DEP, ...(data.claves || {}) };
      const [yy, mm] = ym.split('-').map(Number); const ultimo = new Date(yy, mm, 0).getDate();
      doc.items.push({ id: crypto.randomUUID(), tipo: 'dep', nombre: 'Depreciación del mes', fecha: `${ym}-${pad(ultimo)}`, tipoAsiento: 'Ajuste', glosa: `Depreciación ${MESES[mm - 1]} ${yy}`, lineas: [{ cuenta: k.depGasto, debe: v, haber: 0 }, { cuenta: k.depAcum, debe: 0, haber: v }], creado: new Date().toISOString() });
      nD++; if (ejemplos.length < 6) ejemplos.push({ tipo: 'dep', monto: v, fecha: `${ym}-${pad(ultimo)}` });
    }
  }

  const nuevos = doc.items.length - empezar;
  if (nuevos > 0 && !simular) await upsertDoc(ruta, `empresas/${id}/recurrentes`, id, doc);
  return { empresaId: id, estado: simular ? 'simulacion' : (nuevos ? 'propuestos' : 'sin_nuevos'), ym, propuestos: { plantillas: nP, depreciacion: nD }, pendientes: doc.items.length, ejemplos };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, mensaje: 'Método no permitido.' });
  if (!urlBase() || !claveServicio()) return json({ ok: false, mensaje: 'Falta configuración del servidor.' }, 500);
  let body: any = null; try { body = await req.json(); } catch { return json({ ok: false, mensaje: 'Faltan datos.' }); }
  if (String(body?.accion || '') !== 'programados') return json({ ok: false, mensaje: 'Acción no reconocida.' });
  const token = req.headers.get('x-clave-servidor') || '';
  const claves = [Deno.env.get('CLAVE_CRON'), Deno.env.get('CLAVE_SERVIDOR')].filter(Boolean);
  if (!token || !claves.includes(token)) return json({ ok: false, mensaje: 'No autorizado.' }, 403);

  const simular = body?.simular === true;
  const soloEmpresa = body?.empresaId ? String(body.empresaId) : '';
  const hoy = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.fecha || '')) ? String(body.fecha) : hoyChile();
  const ym = /^\d{4}-\d{2}$/.test(String(body?.periodo || '')) ? String(body.periodo) : hoy.slice(0, 7);
  const diaHoy = Number(hoy.slice(8, 10));
  const empresas = await docsDe('empresas');
  const resultados: any[] = [];
  for (const d of empresas) {
    const id = String(d.path || '').split('/')[1]; if (!id) continue;
    if (soloEmpresa && id !== soloEmpresa) continue;
    try { resultados.push(await procesarEmpresa(id, d.data || {}, ym, diaHoy, simular)); }
    catch (e) { resultados.push({ empresaId: id, estado: 'error', error: errMsg(e) }); }
  }
  return json({ ok: true, fecha: hoy, periodo: ym, resultados });
});
