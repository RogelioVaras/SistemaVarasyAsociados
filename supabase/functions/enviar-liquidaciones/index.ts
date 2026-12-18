// Función de Supabase: envía la liquidación de sueldo por correo usando Brevo.
//
// Acciones (POST JSON):
//   { empresaId, empresa, periodo, liquidaciones: [{ email, nombre, pdf, filename }] }
//       → envío manual desde la app (exige sesión y rol dueño/editor en la empresa).
//   { accion: 'programados', fecha? }  con cabecera x-clave-servidor
//       → la llama el cron diario: a las empresas con envío programado activo cuyo día
//         coincide les arma el PDF de cada liquidación del mes anterior y lo manda al
//         correo del trabajador (ficha en renta/personal). Deja el resultado en
//         remu/<periodo>.envios y en empresa.remuEnvio.
//
// Configuración (Supabase → Edge Functions → Secrets):
//   BREVO_API_KEY  clave de Brevo con permiso para enviar correo transaccional
//   REMITENTE      correo remitente verificado (por defecto Notificaciones@vyasociados.cl)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { repLiqPDF } from '../_shared/liquidacion.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-clave-servidor',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const prevYm = (ym: string) => { let [y, m] = ym.split('-').map(Number); m--; if (!m) { m = 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; };
const perLabel = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1] || ''} ${ym.slice(0, 4)}`.trim();
const b64 = (u8: Uint8Array): string => {
  let s = ''; const paso = 0x8000;
  for (let i = 0; i < u8.length; i += paso) s += String.fromCharCode.apply(null, u8.subarray(i, i + paso) as any);
  return btoa(s);
};
const hoyChile = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/* ---- REST de documentos con la clave de servicio (para el envío programado) ---- */
const urlBase = () => Deno.env.get('SUPABASE_URL') || '';
const claveServicio = () => Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const cabSrv = () => ({ apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}`, 'Content-Type': 'application/json' });
async function docsDe(parent: string): Promise<Array<{ path: string; data: any }>> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?parent=eq.${encodeURIComponent(parent)}&select=path,data`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron leer los documentos.');
  return await r.json();
}
async function docDe(path: string): Promise<any | null> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent(path)}&select=path,data&limit=1`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudo leer ' + path + '.');
  const rows = await r.json();
  return rows && rows.length ? (rows[0].data || null) : null;
}
async function upsertDoc(path: string, parent: string, empresaId: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?on_conflict=path`, {
    method: 'POST', headers: { ...cabSrv(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ path, parent, empresa_id: empresaId, data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo guardar ' + path + '.');
}
async function patchEmpresa(empresaId: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent('empresas/' + empresaId)}`, {
    method: 'PATCH', headers: { ...cabSrv(), Prefer: 'return=minimal' },
    body: JSON.stringify({ data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo actualizar la empresa.');
}

async function correoLiquidacion(key: string, remitente: string, empresa: string, periodo: string, para: string, nombre: string, pdf: string, archivo: string) {
  const html =
    `<p>Estimado(a) ${nombre}:</p>` +
    `<p>Adjuntamos su liquidación de sueldo de <b>${periodo}</b>${empresa ? ` de ${empresa}` : ''}.</p>` +
    `<p>Si tiene dudas sobre los montos o descuentos, responda este mismo correo.</p>` +
    `<p>Saludos cordiales.</p>`;
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: remitente, name: empresa || 'Remuneraciones' },
      to: [{ email: para, name: nombre || para }],
      replyTo: { email: remitente },
      subject: `Liquidación de sueldo ${periodo}${empresa ? ' · ' + empresa : ''}`,
      htmlContent: html,
      attachment: [{ content: pdf, name: archivo }],
    }),
  });
  if (!r.ok) {
    const detalle = (await r.text()).slice(0, 300);
    const error = r.status === 401 ? 'CLAVE_INVALIDA' : r.status === 400 ? 'DESTINO_O_REMITENTE' : 'PROVEEDOR';
    return { ok: false, error, detalle };
  }
  return { ok: true };
}

/* ---- Envío programado ---- */

async function procesarEnvioProgramado(empresaId: string, dataIn: any, fecha: string, periodo: string) {
  const data = { ...(dataIn || {}) };
  const envCfg = data.remuEnvio || {};
  const base = { ...envCfg, ultimoIntento: fecha };
  const liqDoc = await docDe(`empresas/${empresaId}/remu/${periodo}`);
  const liqs: any[] = Array.isArray(liqDoc?.liqs) ? liqDoc.liqs : [];
  if (!liqs.length) {
    data.remuEnvio = { ...base, ultimoEstado: 'sin_liquidaciones', ultimoError: `No hay liquidaciones en ${perLabel(periodo)}` };
    await patchEmpresa(empresaId, data);
    return { empresaId, estado: 'sin_liquidaciones' };
  }
  const personal = await docDe(`empresas/${empresaId}/renta/personal`);
  const trabs: any[] = Array.isArray(personal?.trabajadores) ? personal.trabajadores : [];
  const key = Deno.env.get('BREVO_API_KEY');
  if (!key) throw new Error('Falta BREVO_API_KEY en Supabase.');
  const remitente = Deno.env.get('REMITENTE') || 'Notificaciones@vyasociados.cl';
  const empresa = String(data.razon || '').slice(0, 120);
  const etiqueta = perLabel(periodo);
  const envios = { ...(liqDoc.envios || {}) };
  let enviadas = 0, fallidas = 0, sinCorreo = 0, errorMsg = '';
  for (const l of liqs) {
    const t = trabs.find((x: any) => x.id === l.tid) || {};
    const email = String(t.email || '').trim().toLowerCase();
    if (!emailOk(email)) { sinCorreo++; envios[l.tid] = { t: new Date().toISOString(), email: '', ok: false, error: 'Sin correo en la ficha' }; continue; }
    let pdf: { nombre: string; bytes: Uint8Array } | null = null;
    try { pdf = repLiqPDF({ ...data, razon: empresa || data.razon, rut: data.rut }, t, l, periodo); }
    catch (e) { errorMsg = 'No se pudo armar el PDF: ' + ((e as any)?.message || 'error'); }
    if (!pdf) { fallidas++; envios[l.tid] = { t: new Date().toISOString(), email, ok: false, error: errorMsg || 'Sin PDF' }; continue; }
    const r = await correoLiquidacion(key, remitente, empresa, etiqueta, email, String(l.nombre || ''), b64(pdf.bytes), pdf.nombre);
    if (r.ok) { enviadas++; envios[l.tid] = { t: new Date().toISOString(), email, ok: true }; }
    else { fallidas++; errorMsg = r.error || 'Brevo rechazó el envío'; envios[l.tid] = { t: new Date().toISOString(), email, ok: false, error: errorMsg }; }
    await new Promise((ok) => setTimeout(ok, 300));
  }
  await upsertDoc(`empresas/${empresaId}/remu/${periodo}`, `empresas/${empresaId}/remu`, empresaId, { ...liqDoc, ym: liqDoc?.ym || periodo, liqs, envios });
  data.remuEnvio = {
    ...base, ultimoEstado: fallidas ? 'error' : 'ok', ultimoError: errorMsg.slice(0, 300),
    ...(enviadas ? { ultimoEnvio: fecha } : {}), enviadas, fallidas, sinCorreo,
  };
  await patchEmpresa(empresaId, data);
  return { empresaId, estado: fallidas ? 'error' : 'enviado', enviadas, fallidas, sinCorreo, periodo };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'METODO' }, 405);

  let body: any = null;
  try { body = await req.json(); } catch { return json({ ok: false, error: 'CUERPO' }, 400); }

  // Envío programado (cron): no usa sesión de usuario, exige x-clave-servidor.
  if (String(body?.accion || '') === 'programados') {
    const token = req.headers.get('x-clave-servidor') || '';
    const claves = [Deno.env.get('CLAVE_CRON'), Deno.env.get('CLAVE_SERVIDOR')].filter(Boolean);
    if (!token || !claves.includes(token)) return json({ ok: false, error: '403' }, 403);
    const fechaForzada = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.fecha || '')) ? String(body.fecha) : '';
    const fecha = fechaForzada || hoyChile();
    const day = Number(fecha.slice(8, 10));
    const periodo = prevYm(fecha.slice(0, 7));
    const empresas = await docsDe('empresas');
    const resultados: any[] = [];
    for (const d of empresas) {
      const id = String(d.path || '').split('/')[1];
      if (!id) continue;
      const data = d.data || {};
      const cfg = data.remuEnvio || {};
      if (!cfg.activo) continue;
      const dia = Math.min(Math.max(1, Math.round(+cfg.dia || 1)), 28);
      if (dia !== day) continue;
      if (cfg.ultimoIntento === fecha) { resultados.push({ empresaId: id, estado: 'ya_intentado' }); continue; }
      try {
        const res = await procesarEnvioProgramado(id, data, fecha, periodo);
        resultados.push(res);
      } catch (e) {
        const msg = (e as any)?.message || 'Error al enviar las liquidaciones.';
        try {
          const d2 = { ...data, remuEnvio: { ...cfg, ultimoIntento: fecha, ultimoEstado: 'error', ultimoError: String(msg).slice(0, 300) } };
          await patchEmpresa(id, d2);
        } catch { /* no enmascarar */ }
        resultados.push({ empresaId: id, estado: 'error', error: msg });
      }
    }
    return json({ ok: true, fecha, periodo, resultados });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !anon) return json({ ok: false, error: 'SIN_CONFIGURACION' }, 500);

  const auth = req.headers.get('Authorization') || '';
  const sb = createClient(url, anon, { global: { headers: { Authorization: auth } } });
  const { data: quien } = await sb.auth.getUser();
  if (!quien?.user) return json({ ok: false, error: '401' }, 401);

  const empresaId = String(body?.empresaId || '');
  const lista: any[] = Array.isArray(body?.liquidaciones) ? body.liquidaciones : [];
  if (!empresaId || !lista.length) return json({ ok: false, error: 'FALTAN_DATOS' }, 400);
  if (lista.length > 20) return json({ ok: false, error: 'DEMASIADAS' }, 400);

  // Solo dueño o editor de la empresa puede enviar liquidaciones.
  const { data: rol } = await sb
    .from('miembros')
    .select('rol')
    .eq('empresa_id', empresaId)
    .eq('user_id', quien.user.id)
    .maybeSingle();
  if (!rol || !['dueno', 'editor'].includes(rol.rol)) return json({ ok: false, error: '403' }, 403);

  const key = Deno.env.get('BREVO_API_KEY');
  if (!key) return json({ ok: false, error: 'SIN_CLAVE' }, 200);
  const remitente = Deno.env.get('REMITENTE') || 'Notificaciones@vyasociados.cl';
  const empresa = String(body?.empresa || '').slice(0, 120);
  const periodo = String(body?.periodo || '').slice(0, 40);

  const enviadas: string[] = [];
  for (const l of lista) {
    const para = String(l?.email || '').trim().toLowerCase();
    const nombre = String(l?.nombre || '').slice(0, 120);
    const pdf = String(l?.pdf || '');
    const archivo = String(l?.filename || 'liquidacion.pdf').replace(/[^\w.\-]/g, '_');
    if (!emailOk(para)) return json({ ok: false, error: 'CORREO_INVALIDO' }, 200);
    if (!pdf) return json({ ok: false, error: 'SIN_PDF' }, 200);
    if (pdf.length > 3_000_000) return json({ ok: false, error: 'PDF_MUY_GRANDE' }, 200);
    const r = await correoLiquidacion(key, remitente, empresa, periodo, para, nombre, pdf, archivo);
    if (!r.ok) return json({ ok: false, error: r.error, detalle: r.detalle }, 200);
    enviadas.push(para);
  }

  return json({ ok: true, enviadas });
});
