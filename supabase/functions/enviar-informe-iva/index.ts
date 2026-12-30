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
// Si existe CORREO_CLAVE (clave del buzón Hostinger), el envío sale por SMTP de Hostinger
// (CORREO_USUARIO, CORREO_SMTP_HOST, puerto 465) y la copia se guarda en la carpeta Enviados
// por IMAP (CORREO_IMAP_HOST, puerto 993); si no, sigue saliendo por Brevo.
// Cada envío queda en empresa.informeIva.envios y el PDF se archiva en
// empresas/{id}/envios-iva/{id} para bajarlo desde la app (acción pdf-envio).

import {
  SiiError, usuarioDe, rolEn, leerEmpresa, leerCred, traerRcvDeSii, urlBase, claveServicio,
} from '../_shared/sii.ts';
import { repSemanalPDF, semTotales, semEtiqueta, fmt, hoyChile } from '../_shared/informe.ts';
import { armarMensaje, abrirTls, ClienteImap, ClienteSmtp, carpetaEnviadosDe } from '../_shared/correo-imap.ts';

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
  let messageId = '';
  try { messageId = String(((await r.json()) || {}).messageId || ''); } catch { /* sin id */ }
  return { ok: true, messageId, via: 'brevo', copia: false };
}

/* ---- Envío por la casilla de Hostinger + copia en Enviados ---- */

function cfgCorreo() {
  return {
    usuario: Deno.env.get('CORREO_USUARIO') || 'Notificaciones@vyasociados.cl',
    clave: Deno.env.get('CORREO_CLAVE') || '',
    smtpHost: Deno.env.get('CORREO_SMTP_HOST') || 'smtp.hostinger.com',
    smtpPuerto: +(Deno.env.get('CORREO_SMTP_PUERTO') || 465),
    imapHost: Deno.env.get('CORREO_IMAP_HOST') || 'imap.hostinger.com',
    imapPuerto: +(Deno.env.get('CORREO_IMAP_PUERTO') || 993),
    carpeta: Deno.env.get('CORREO_CARPETA_ENVIADOS') || '',
    dominio: Deno.env.get('CORREO_DOMINIO') || 'vyasociados.cl',
  };
}

async function guardarCopiaEnviados(cfg: ReturnType<typeof cfgCorreo>, mensajeCrudo: string, fecha: Date): Promise<{ ok: boolean; carpeta?: string; error?: string }> {
  let imap: ClienteImap | null = null;
  try {
    const sock = await abrirTls(cfg.imapHost, cfg.imapPuerto);
    imap = new ClienteImap(sock);
    await imap.entrar(cfg.usuario, cfg.clave);
    const carpeta = await carpetaEnviadosDe(imap, cfg.carpeta);
    let r = await imap.abrir(carpeta);
    if (!r.ok && !cfg.carpeta) {
      // La carpeta detectada no se puede abrir: probar las otras típicas.
      for (const alt of ['INBOX.Sent', 'Sent', 'INBOX.Enviados', 'Enviados']) {
        if (alt === carpeta) continue;
        r = await imap.abrir(alt);
        if (r.ok) { await imap.agregar(alt, mensajeCrudo, fecha); return { ok: true, carpeta: alt }; }
      }
    }
    await imap.agregar(carpeta, mensajeCrudo, fecha);
    return { ok: true, carpeta };
  } catch (e) {
    return { ok: false, error: String((e as any)?.message || e).slice(0, 200) };
  } finally {
    try { if (imap) await imap.salir(); } catch { /* da igual */ }
  }
}

async function enviarPorHostinger(cfg: ReturnType<typeof cfgCorreo>, para: string, nombre: string, asunto: string, html: string, pdf: string, archivo: string) {
  const fecha = new Date();
  const { raw, messageId } = armarMensaje({
    deNombre: nombre || 'Partida Doble',
    deCorreo: cfg.usuario,
    para,
    asunto,
    html,
    adjuntos: [{ nombre: archivo, tipo: 'application/pdf', base64: pdf }],
    fecha,
    messageId: `<${fecha.getTime()}.${Math.random().toString(36).slice(2, 10)}@${cfg.dominio}>`,
  });
  let smtp: ClienteSmtp | null = null;
  try {
    const sock = await abrirTls(cfg.smtpHost, cfg.smtpPuerto);
    smtp = new ClienteSmtp(sock);
    await smtp.enviar({ usuario: cfg.usuario, clave: cfg.clave, de: cfg.usuario, para, mensaje: raw });
  } catch (e) {
    return { ok: false, error: 'SMTP', detalle: String((e as any)?.message || e).slice(0, 300), via: 'hostinger', copia: false, messageId: '' };
  } finally {
    try { if (smtp) await smtp.cerrar(); } catch { /* da igual */ }
  }
  const copia = await guardarCopiaEnviados(cfg, raw, fecha);
  return { ok: true, error: '', detalle: '', via: 'hostinger', messageId, copia: copia.ok, copiaCarpeta: copia.carpeta || '', copiaError: copia.error || '' };
}

// Elige Hostinger si está configurada la clave del buzón; si no, sigue con Brevo.
async function enviarInforme(para: string, nombre: string, asunto: string, html: string, pdf: string, archivo: string) {
  const cfg = cfgCorreo();
  if (cfg.clave) return await enviarPorHostinger(cfg, para, nombre, asunto, html, pdf, archivo);
  return await enviarBrevo(para, nombre, asunto, html, pdf, archivo) as any;
}

/* ---- Constancia de cada envío (lista en la empresa + copia del PDF archivada) ---- */

const MAX_ENVIOS = 80;

function nuevoIdEnvio(): string {
  return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function agregarEnvio(data: any, reg: any): any {
  data.informeIva = data.informeIva || {};
  const lista = Array.isArray(data.informeIva.envios) ? data.informeIva.envios.slice() : [];
  const { id: regId, t: regT, ...resto } = reg || {};
  const item = { id: regId || nuevoIdEnvio(), t: regT || new Date().toISOString(), ...resto };
  lista.unshift(item);
  data.informeIva.envios = lista.slice(0, MAX_ENVIOS);
  return item;
}

async function archivarPdfEnvio(empresaId: string, id: string, nombre: string, pdfBase64: string): Promise<boolean> {
  try {
    await upsertDoc(`empresas/${empresaId}/envios-iva/${id}`, `empresas/${empresaId}/envios-iva`, empresaId, {
      id, nombre: nombre || 'informe_iva.pdf', pdfBase64, creado: new Date().toISOString(),
    });
    return true;
  } catch { return false; }
}

// Anota el envío en la empresa y archiva el PDF. No lanza error si el respaldo falla.
async function registrarEnvioHecho(empresaId: string, data: any, reg: any, pdfBase64: string, nombreArchivo: string): Promise<any> {
  const item = agregarEnvio(data, reg);
  if (pdfBase64) {
    const archivado = await archivarPdfEnvio(empresaId, item.id, nombreArchivo, pdfBase64);
    item.pdfArchivado = archivado;
  }
  await actualizarEmpresa(empresaId, data);
  return item;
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
  const paraDest = String(envio.email).trim().toLowerCase();
  const pdfB64 = b64(pdf.bytes);
  const rmail = await enviarInforme(paraDest, emp.razon, subject, htmlInforme(emp.razon, etiqueta, t), pdfB64, pdf.nombre);
  if (!rmail.ok) throw new Error('Se rechazó el envío: ' + (rmail.detalle || rmail.error || 'sin detalle'));

  // Dejar constancia en la empresa (último envío + lista) y archivar el PDF enviado
  data.informeIva = data.informeIva || {};
  data.informeIva.envio = {
    ...envio, ultimo: fecha, ultimoIntento: fecha, ultimoEstado: 'ok', ultimoError: '',
    ultimoClave: clave, ultimoEnvio: ahora,
  };
  const item = await registrarEnvioHecho(empresaId, data, {
    clave, etiqueta, para: paraDest, asunto: subject, estado: 'ok', por: 'programado',
    via: rmail.via || '', mensajeId: rmail.messageId || '', copia: !!rmail.copia,
    copiaCarpeta: rmail.copiaCarpeta || '', copiaError: rmail.copiaError || '',
    pdfNombre: pdf.nombre, pdfBytes: pdf.bytes.length,
  }, pdfB64, pdf.nombre);
  return { empresaId, estado: 'enviado', clave, para: paraDest, id: item.id, copia: !!rmail.copia };
}

async function registrarError(empresaId: string, fecha: string, msg: string, extra: any = {}) {
  try {
    const emp = await leerEmpresa(empresaId);
    if (!emp) return;
    const data: any = emp.data || {};
    data.informeIva = data.informeIva || {};
    data.informeIva.envio = {
      ...(data.informeIva.envio || {}), ultimoIntento: fecha, ultimoEstado: 'error', ultimoError: String(msg || '').slice(0, 300), ultimoFallo: new Date().toISOString(),
    };
    agregarEnvio(data, {
      ...extra, estado: 'error', error: String(msg || '').slice(0, 300),
      clave: extra.clave || '', etiqueta: extra.etiqueta || '',
    });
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
    const clave = String(body?.clave || '').slice(0, 40);
    const archivo = String(body?.filename || 'informe_iva.pdf').replace(/[^\w.\-]/g, '_');
    const resumen = body?.resumen || {};
    const subject = `Informe de IVA ${etiqueta} · ${emp.razon}`.trim();
    const html = htmlInforme(emp.razon, etiqueta, resumen);
    const r = await enviarInforme(para, emp.razon, subject, html, pdf, archivo);
    if (!r.ok) {
      try {
        const emp2 = await leerEmpresa(empresaId);
        if (emp2) {
          await registrarEnvioHecho(empresaId, emp2.data || {}, {
            clave, etiqueta, para, asunto: subject, estado: 'error', por: user.id,
            via: r.via || '', mensajeId: '', error: String(r.detalle || r.error || 'sin detalle').slice(0, 300),
          }, '', '');
        }
      } catch { /* no enmascarar el fallo del correo */ }
      return json({ ok: false, codigo: r.error, mensaje: 'Se rechazó el envío: ' + (r.detalle || r.error) });
    }
    let item: any = null;
    try {
      const emp2 = await leerEmpresa(empresaId);
      item = await registrarEnvioHecho(empresaId, (emp2 && emp2.data) || {}, {
        clave, etiqueta, para, asunto: subject, estado: 'ok', por: user.id,
        via: r.via || '', mensajeId: r.messageId || '', copia: !!r.copia,
        copiaCarpeta: r.copiaCarpeta || '', copiaError: r.copiaError || '',
        pdfNombre: archivo,
      }, pdf, archivo);
    } catch { /* el correo ya salió: no se falla la respuesta por el respaldo */ }
    return json({ ok: true, para, mensajeId: r.messageId || '', copia: !!r.copia, copiaCarpeta: r.copiaCarpeta || '', id: item ? item.id : '' });
  }

  if (accion === 'pdf-envio') {
    const user = await usuarioDe(req);
    if (!user) return json({ ok: false, mensaje: 'Inicia sesión para descargar el PDF enviado.' }, 401);
    const empresaId = String(body?.empresaId || '').trim();
    const id = String(body?.id || '').trim();
    if (!empresaId || !/^[a-z0-9]+$/i.test(id)) return json({ ok: false, mensaje: 'Faltan datos del envío.' });
    const rol = await rolEn(empresaId, user.id);
    if (!rol) return json({ ok: false, mensaje: 'No tienes acceso a esta empresa.' }, 403);
    const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent(`empresas/${empresaId}/envios-iva/${id}`)}&select=data`, { headers: cabSrv() });
    if (!r.ok) return json({ ok: false, mensaje: 'No se pudo leer el envío.' });
    const rows = await r.json();
    const d = Array.isArray(rows) && rows[0] ? rows[0].data : null;
    if (!d || !d.pdfBase64) return json({ ok: false, mensaje: 'No se guardó una copia del PDF de ese envío.' });
    return json({ ok: true, pdf: d.pdfBase64, nombre: d.nombre || 'informe_iva.pdf' });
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
        await registrarError(id, p.iso, msg, { para: String(envio.email || ''), via: cfgCorreo().clave ? 'hostinger' : 'brevo' });
        resultados.push({ empresaId: id, estado: 'error', error: msg });
      }
    }
    return json({ ok: true, fecha: p.iso, revisadas: empresas.length, resultados });
  }

  return json({ ok: false, mensaje: 'Acción no reconocida.' });
});
