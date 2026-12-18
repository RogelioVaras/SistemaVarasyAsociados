// Función de Supabase: Buzón de facturas de compra recibidas por correo.
//
// Acciones (POST JSON, cabecera x-clave-servidor):
//   { accion: 'estado' }  → { ok, uid }  (cursor de IMAP guardado en config/buzon-facturas)
//   { accion: 'recibir', uid, adjuntos: [{ de, asunto, fecha, nombre, pdfBase64 }] }
//       → guarda cada PDF como documento pendiente en buzon-facturas/<id> (empresa_id null)
//         y mueve el cursor. La app lo lee en Registros → Buzón de facturas, extrae los
//         datos con pdf.js y llena el formulario de Registrar factura de compra.
//   { accion: 'borrar', id } → elimina un PDF pendiente (lo llama la app con JWT de usuario).

import { usuarioDe, urlBase, claveServicio } from '../_shared/sii.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-clave-servidor',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const cabSrv = () => ({ apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}`, 'Content-Type': 'application/json' });

async function docDe(path: string): Promise<any | null> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent(path)}&select=path,data&limit=1`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudo leer ' + path + '.');
  const rows = await r.json();
  return rows && rows.length ? (rows[0].data || null) : null;
}
async function upsertDoc(path: string, parent: string, empresaId: string | null, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?on_conflict=path`, {
    method: 'POST', headers: { ...cabSrv(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ path, parent, empresa_id: empresaId, data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo guardar ' + path + ' (' + r.status + ').');
}
async function borrarDoc(path: string): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent(path)}`, { method: 'DELETE', headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudo borrar ' + path + '.');
}

const claveOk = (req: Request) => {
  const token = req.headers.get('x-clave-servidor') || '';
  const claves = [Deno.env.get('CLAVE_CRON'), Deno.env.get('CLAVE_SERVIDOR')].filter(Boolean);
  return !!token && claves.includes(token);
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, mensaje: 'Método no permitido.' });
  if (!urlBase() || !claveServicio()) return json({ ok: false, mensaje: 'Falta configuración del servidor.' }, 500);
  let body: any = null; try { body = await req.json(); } catch { return json({ ok: false, mensaje: 'Faltan datos.' }); }
  const accion = String(body?.accion || '');

  if (accion === 'borrar') {
    const user = await usuarioDe(req);
    if (!user) return json({ ok: false, mensaje: 'Inicia sesión.' }, 401);
    const id = String(body?.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!id) return json({ ok: false, mensaje: 'Falta el documento.' });
    await borrarDoc(`buzon-facturas/${id}`);
    return json({ ok: true });
  }

  if (!claveOk(req)) return json({ ok: false, mensaje: 'No autorizado.' }, 403);

  if (accion === 'estado') {
    const cfg = (await docDe('config/buzon-facturas')) || {};
    return json({ ok: true, uid: cfg.uid ?? null });
  }

  if (accion === 'recibir') {
    const adjuntos: any[] = Array.isArray(body?.adjuntos) ? body.adjuntos : [];
    let guardados = 0;
    for (const a of adjuntos.slice(0, 20)) {
      const pdf = String(a?.pdfBase64 || ''); if (!pdf || pdf.length > 8_000_000) continue;
      const id = crypto.randomUUID();
      await upsertDoc(`buzon-facturas/${id}`, 'buzon-facturas', null, {
        id, de: String(a?.de || '').slice(0, 160), asunto: String(a?.asunto || '').slice(0, 200),
        fecha: String(a?.fecha || '').slice(0, 60), nombre: String(a?.nombre || 'factura.pdf').slice(0, 120),
        pdfBase64: pdf, creado: new Date().toISOString(),
      });
      guardados++;
    }
    const cfg = { uid: body?.uid ?? null, ultimaFecha: new Date().toISOString(), ultimoGuardados: guardados };
    await upsertDoc('config/buzon-facturas', 'config', null, cfg);
    return json({ ok: true, guardados, uid: cfg.uid });
  }

  return json({ ok: false, mensaje: 'Acción no reconocida.' });
});
