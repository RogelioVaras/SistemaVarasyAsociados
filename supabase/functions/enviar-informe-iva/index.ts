// Función de Supabase: envía por correo el Informe de IVA (manual y programado).
//
// Acciones (POST JSON):
//   { accion: 'enviar', empresaId, clave, para, pdf, filename, etiqueta, resumen }
//       → envío manual del PDF ya armado por la app; exige sesión y rol dueño/editor.
//   { accion: 'programados' }  con cabecera x-clave-servidor
//       → la llama el cron diario: revisa las empresas con envío programado activo y, si hoy
//         corresponde, actualiza los datos del SII del período, guarda el informe y lo envía.
//         Para pruebas internas acepta { fecha: 'AAAA-MM-DD', empresaId } (solo con la clave).
//
// La clave de Brevo (BREVO_API_KEY) y el remitente (REMITENTE) son secretos de Supabase.

import {
  SiiError, usuarioDe, rolEn, leerEmpresa, leerCred, traerRcvDeSii, urlBase, claveServicio,
} from '../_shared/sii.ts';
import { repSemanalPDF, semTotales, semEtiqueta, fmt, hoyChile } from '../_shared/informe.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-clave-servidor',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const b64 = (u8: Uint8Array): string => {
  let s = '';
  const paso = 0x8000;
  for (let i = 0; i < u8.length; i += paso) s += String.fromCharCode.apply(null, u8.subarray(i, i + paso) as any);
  return btoa(s);
};
const cabSrv = () => ({ apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}`, 'Content-Type': 'application/json' });

function htmlInforme(razon: string, etiqueta: string, t: any): string {
  const fila = (k: string, v: string, bold = false) =>
    `<tr><td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;${bold ? 'font-weight:bold' : ''}">${esc(k)}</td>` +
    `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:right;${bold ? 'font-weight:bold' : ''}">${esc(v)}</td></tr>`;
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1f2937;line-height:1.5;max-width:600px">
<p>Estimado(a):</p>
<p>Adjuntamos el <b>Informe de IVA</b> de <b>${esc(razon)}</b> correspondiente a <b>${esc(etiqueta)}</b>.</p>
<table style="border-collapse:collapse;width:100%;font-size:13px;margin:12px 0">
${fila('IVA débito (ventas)', fmt(t.debito))}
${fila('IVA crédito (compras)', fmt(t.credito))}
${fila('Remanente de crédito fiscal del mes anterior', fmt(t.remAnt || 0))}
${fila(t.rem ? 'Remanente para el período siguiente' : 'IVA por pagar', fmt(t.rem || t.iva))}
${fila(`PPM (${String(t.tasa ?? '').replace('.', ',')}%)`, fmt(t.ppm))}
${fila('Total estimado a pagar (F29)', fmt(t.f29), true)}
</table>
<p>El detalle completo va en el PDF adjunto. Si tiene dudas sobre los montos, responda este mismo correo.</p>
<p>Saludos cordiales.</p>
</div>`;
}

async function enviarBrevo(para: string, nombre: string, asunto: string, html: string, pdf: string, archivo: string) {
  const key = Deno.env.get('BREVO_API_KEY');
  if (!key) return { ok: false, error: 'SIN_CLAVE', detalle: 'Falta la clave de Brevo en Supabase.' };
  const remitente = Deno.env.get('REMITENTE') || 'Notificaciones@vyasociados.cl';
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: remitente, name: nombre || 'Partida Doble' },
      to: [{ email: para }],
      replyTo: { email: remitente },
      subject: asunto,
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

/* ---- REST de documentos con la clave de servicio ---- */

async function docsDe(parent: string): Promise<Array<{ path: string; data: any }>> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?parent=eq.${encodeURIComponent(parent)}&select=path,data`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron leer los documentos.');
  return await r.json();
}
async function upsertDoc(path: string, parent: string, empresaId: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?on_conflict=path`, {
    method: 'POST',
    headers: { ...cabSrv(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ path, parent, empresa_id: empresaId, data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo guardar el documento ' + path + ' (' + r.status + ').');
}
async function actualizarEmpresa(empresaId: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent('empresas/' + empresaId)}`, {
    method: 'PATCH',
    headers: cabSrv(),
    body: JSON.stringify({ data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo actualizar la empresa.');
}

/* ---- Fecha y periodicidad (hora de Chile) ---- */

function partesFechaChile(fechaForzada?: string) {
  const d = new Date();
  const fmtP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const g = (t: string) => fmtP.find((p) => p.type === t)?.value || '';
  let iso = `${g('year')}-${g('month')}-${g('day')}`;
  let y = +g('year'), m = +g('month'), day = +g('day');
  let dow = 0;
  if (fechaForzada && /^\d{4}-\d{2}-\d{2}$/.test(fechaForzada)) {
    iso = fechaForzada; y = +iso.slice(0, 4); m = +iso.slice(5, 7); day = +iso.slice(8, 10);
    const wd = new Date(iso + 'T12:00:00Z').getUTCDay(); dow = wd === 0 ? 7 : wd;
  } else {
    const wdTxt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Santiago', weekday: 'short' }).format(d);
    dow = ({ Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 } as Record<string, number>)[wdTxt] || 1;
  }
  return { iso, y, m, day, dow };
}

function esDiaDeEnvio(envio: any, p: { y: number; m: number; day: number; dow: number }): boolean {
  const per = String(envio?.periodicidad || 'semanal');
  const dia = Math.max(1, Math.round(+envio?.dia || 1));
  if (per === 'mensual') return p.day === Math.min(dia, 28);
  if (per === 'quincenal') {
    const d1 = Math.min(dia, 15), d2 = d1 + 15;
    const ultimo = new Date(p.y, p.m, 0).getDate();
    const segundo = d2 > ultimo ? ultimo : d2;
    return p.day === d1 || p.day === segundo;
  }
  return p.dow === Math.min(dia, 7);
}

const prevYm = (ym: string) => {
  let [y, m] = ym.split('-').map(Number); m--; if (!m) { m = 12; y--; }
  return `${y}-${String(m).padStart(2, '0')}`;
};

/* Remanente que entra al período: F29 (504) o lo que dejó el informe del mes anterior o el inicial. */
async function remanentePara(empresaId: string, data: any, periodo: string, f29Rem: number | null): Promise<{ rem: number; fuente: string }> {
  if (f29Rem !== null && f29Rem !== undefined) return { rem: Math.max(0, Math.round(+f29Rem || 0)), fuente: 'SII · F29 propuesta del período' };
  try {
    const prev = prevYm(periodo);
    const docs = await docsDe(`empresas/${empresaId}/semanal`);
    const candidatos = docs.filter((d) => d.data && (d.data.ym === prev || String(d.path).split('/').pop().slice(0, 7) === prev));
    const orden = candidatos.sort((a, b) => a.path < b.path ? -1 : 1);
    if (orden.length) {
      const t = semTotales(orden[orden.length - 1].data);
      if (t.rem > 0) return { rem: t.rem, fuente: 'Remanente que dejó el informe del mes anterior' };
    }
  } catch { /* sigue con el remanente inicial */ }
  const ini = Math.max(0, Math.round(+((data.informeIva || {}).remInicial) || 0));
  return { rem: ini, fuente: ini ? 'Remanente inicial configurado' : 'Sin remanente anterior' };
}

/* ---- Envío programado de una empresa ---- */

async function procesarEmpresa(empresaId: string, fechaForzada?: string) {
  const emp = await leerEmpresa(empresaId);
  if (!emp) return { empresaId, estado: 'sin_empresa' };
  const data: any = emp.data || {};
  const envio = (data.informeIva || {}).envio || {};
  const cred = await leerCred(empresaId).catch(() => null);
  const p = partesFechaChile(fechaForzada);
  const fecha = p.iso;
  const baseYmd = envio.ultimoIntento === fecha;
  if (baseYmd) return { empresaId, estado: 'ya_intentado' };
  if (!cred) throw new Error('La empresa no tiene credenciales del SII guardadas.');
  if (!emailOk(envio.email)) throw new Error('El correo de destino de la programación no es válido.');

  // Mensual: el día elegido se envía el mes anterior ya cerrado. Semanal/quincenal: el mes en curso.
  const periodo = envio.periodicidad === 'mensual' ? prevYm(fecha.slice(0, 7)) : fecha.slice(0, 7);
  const r = await traerRcvDeSii(emp.rut, cred, empresaId, periodo);
  const ahora = new Date().toISOString();
  const rem = await remanentePara(empresaId, data, periodo, r.f29 ? r.f29.remanenteAnt : null);
  const perInforme = ['semanal', 'quincenal', 'mensual'].includes((data.informeIva || {}).periodicidad) ? data.informeIva.periodicidad : 'semanal';
  const clave = (envio.periodicidad === 'mensual' || perInforme === 'mensual') ? periodo : fecha;
  const tasaPPM = +data.tasaPPM > 0 ? +data.tasaPPM : 0.125;

  // Caché del mes y corte guardado
  await upsertDoc(`empresas/${empresaId}/rcvsii/${periodo}`, `empresas/${empresaId}/rcvsii`, empresaId, {
    ym: periodo, compras: r.compras, ventas: r.ventas,
    remAnt: r.f29 && r.f29.remanenteAnt !== null ? Math.round(+r.f29.remanenteAnt || 0) : null,
    remFuente: r.f29 && r.f29.remanenteAnt !== null ? 'SII · F29 propuesta del período' : 'Sin remanente en el F29',
    f29: r.f29, actualizado: ahora,
  });
  const doc = {
    fecha: clave, ym: periodo, periodicidad: perInforme, compras: r.compras, ventas: r.ventas,
    remAnt: rem.rem, remFuente: rem.fuente, tasaPPM, fuente: 'SII', actualizado: ahora,
    creado: ahora, creadoPor: 'programado', programado: true,
  };
  await upsertDoc(`empresas/${empresaId}/semanal/${clave}`, `empresas/${empresaId}/semanal`, empresaId, doc);

  // PDF con el historial de cortes guardados (para la comparación)
  const docs = await docsDe(`empresas/${empresaId}/semanal`);
  const semanal: Record<string, any> = {};
  for (const d of docs) semanal[d.path.split('/').pop() || ''] = d.data;
  semanal[clave] = doc;
  const pdf = repSemanalPDF({ ...data, razon: emp.razon, rut: emp.rut }, semanal, clave, fecha);
  if (!pdf) throw new Error('No se pudo armar el PDF del informe.');

  const t = semTotales(doc);
  const etiqueta = semEtiqueta(clave);
  const subject = `Informe de IVA ${etiqueta} · ${emp.razon}`;
  const rmail = await enviarBrevo(String(envio.email).trim().toLowerCase(), emp.razon, subject, htmlInforme(emp.razon, etiqueta, t), b64(pdf.bytes), pdf.nombre);
  if (!rmail.ok) throw new Error('Brevo rechazó el envío: ' + (rmail.error || 'sin detalle'));

  // Dejar constancia en la empresa
  data.informeIva = data.informeIva || {};
  data.informeIva.envio = {
    ...envio, ultimo: fecha, ultimoIntento: fecha, ultimoEstado: 'ok', ultimoError: '',
    ultimoClave: clave, ultimoEnvio: ahora,
  };
  await actualizarEmpresa(empresaId, data);
  return { empresaId, estado: 'enviado', clave, para: envio.email };
}

async function registrarError(empresaId: string, fecha: string, msg: string) {
  try {
    const emp = await leerEmpresa(empresaId);
    if (!emp) return;
    const data: any = emp.data || {};
    data.informeIva = data.informeIva || {};
    data.informeIva.envio = {
      ...(data.informeIva.envio || {}), ultimoIntento: fecha, ultimoEstado: 'error', ultimoError: String(msg || '').slice(0, 300), ultimoFallo: new Date().toISOString(),
    };
    await actualizarEmpresa(empresaId, data);
  } catch { /* no enmascarar el error original */ }
}

/* ---- Manejador HTTP ---- */

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, mensaje: 'Método no permitido.' });
  if (!urlBase() || !claveServicio()) return json({ ok: false, mensaje: 'Falta configuración del servidor.' }, 500);

  let body: any = null;
  try { body = await req.json(); } catch { return json({ ok: false, mensaje: 'Faltan datos.' }); }
  const accion = String(body?.accion || '');

  if (accion === 'enviar') {
    const user = await usuarioDe(req);
    if (!user) return json({ ok: false, mensaje: 'Inicia sesión para enviar el informe.' }, 401);
    const empresaId = String(body?.empresaId || '').trim();
    if (!empresaId) return json({ ok: false, mensaje: 'Falta la empresa.' });
    const rol = await rolEn(empresaId, user.id);
    if (!rol || !['dueno', 'editor'].includes(rol)) return json({ ok: false, mensaje: 'Solo el dueño o un editor puede enviar el informe.' }, 403);
    const para = String(body?.para || '').trim().toLowerCase();
    if (!emailOk(para)) return json({ ok: false, mensaje: 'El correo de destino no es válido.' });
    const pdf = String(body?.pdf || '');
    if (!pdf) return json({ ok: false, mensaje: 'Falta el PDF del informe.' });
    if (pdf.length > 3_500_000) return json({ ok: false, mensaje: 'El PDF es demasiado grande para enviarlo por correo.' });
    const emp = await leerEmpresa(empresaId);
    if (!emp) return json({ ok: false, mensaje: 'No se encontró la empresa.' });
    const etiqueta = String(body?.etiqueta || body?.clave || '').slice(0, 80);
    const archivo = String(body?.filename || 'informe_iva.pdf').replace(/[^\w.\-]/g, '_');
    const resumen = body?.resumen || {};
    const r = await enviarBrevo(para, emp.razon, `Informe de IVA ${etiqueta} · ${emp.razon}`.trim(), htmlInforme(emp.razon, etiqueta, resumen), pdf, archivo);
    if (!r.ok) return json({ ok: false, codigo: r.error, mensaje: 'Brevo rechazó el envío: ' + (r.detalle || r.error) });
    return json({ ok: true, para });
  }

  if (accion === 'programados') {
    const token = req.headers.get('x-clave-servidor') || '';
    const claves = [Deno.env.get('CLAVE_CRON'), Deno.env.get('CLAVE_SERVIDOR')].filter(Boolean);
    if (!token || !claves.includes(token)) return json({ ok: false, mensaje: 'No autorizado.' }, 403);

    const fechaForzada = body?.fecha ? String(body.fecha) : undefined;
    const p = partesFechaChile(fechaForzada);
    const soloEmpresa = body?.empresaId ? String(body.empresaId) : '';
    const empresas = await docsDe('empresas');
    const resultados: any[] = [];
    for (const d of empresas) {
      const id = String(d.path || '').split('/')[1];
      if (!id || (soloEmpresa && id !== soloEmpresa)) continue;
      const envio = (((d.data || {}).informeIva || {}).envio) || {};
      if (!envio.activo) continue;
      if (!esDiaDeEnvio(envio, p)) continue;
      if (envio.ultimoIntento === p.iso) { resultados.push({ empresaId: id, estado: 'ya_intentado' }); continue; }
      try {
        const res = await procesarEmpresa(id, fechaForzada);
        resultados.push(res);
      } catch (e) {
        const msg = (e as any)?.message || 'Error al preparar el envío.';
        await registrarError(id, p.iso, msg);
        resultados.push({ empresaId: id, estado: 'error', error: msg });
      }
    }
    return json({ ok: true, fecha: p.iso, revisadas: empresas.length, resultados });
  }

  return json({ ok: false, mensaje: 'Acción no reconocida.' });
});
