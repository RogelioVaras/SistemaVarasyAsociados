// Función de Supabase: Resumen diario de la cartera por correo.
//
// Acciones (POST JSON):
//   { accion: 'programados' }  con cabecera x-clave-servidor
//       → la llama el cron diario de pg_cron. Revisa todas las empresas y envía un
//         solo correo al destinatario guardado en config/resumen-cartera con lo que
//         necesita atención (F29 por vencer, documentos del SII sin contabilizar,
//         cartola o conciliación pendiente, sueldos sin calcular o sin centralizar,
//         asientos descuadrados). Si no hay nada pendiente, no envía nada.
//         Para pruebas internas acepta { fecha: 'AAAA-MM-DD' } (solo con la clave).
//   { accion: 'probar' }  con sesión de usuario
//       → envía el resumen ahora mismo al correo configurado (aunque esté vacío).
//
// La clave de Brevo (BREVO_API_KEY) y el remitente (REMITENTE) son secretos de Supabase,
// los mismos que usa enviar-informe-iva.

import { usuarioDe, urlBase, claveServicio } from '../_shared/sii.ts';
import { fmt, hoyChile } from '../_shared/informe.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-clave-servidor',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const cabSrv = () => ({ apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}`, 'Content-Type': 'application/json' });

/* ---- REST de documentos con la clave de servicio ---- */

async function docsDe(parent: string): Promise<Array<{ path: string; data: any }>> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?parent=eq.${encodeURIComponent(parent)}&select=path,data`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron leer los documentos de ' + parent + '.');
  return await r.json();
}
async function docDe(path: string): Promise<any | null> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent(path)}&select=path,data&limit=1`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudo leer ' + path + '.');
  const rows = await r.json();
  return rows && rows.length ? (rows[0].data || null) : null;
}
async function actualizarConfig(data: any): Promise<void> {
  const path = 'config/resumen-cartera';
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent(path)}`, {
    method: 'PATCH', headers: { ...cabSrv(), Prefer: 'return=minimal' },
    body: JSON.stringify({ data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo actualizar la configuración del resumen.');
}

/* ---- Fechas ---- */

const prevYm = (ym: string) => {
  let [y, m] = ym.split('-').map(Number); m--; if (!m) { m = 12; y--; }
  return `${y}-${String(m).padStart(2, '0')}`;
};
const diasEntre = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const campoTxt = (ym: string) => `${MESES[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;

/* ---- Revisión de una empresa ---- */

type Alerta = { nivel: 'alta' | 'media'; texto: string };

async function alertasDeEmpresa(id: string, data: any, ym: string, iso: string): Promise<Alerta[]> {
  const out: Alerta[] = [];

  // F29 del mes anterior sin declarar
  const prev = prevYm(ym);
  const tareas = data.tareas || {};
  const cerrado = String(data.cerradoHasta || '');
  if (!tareas['F29-' + prev] && !(cerrado && cerrado >= prev)) {
    const vence = `${ym}-20`;
    const d = diasEntre(iso, vence);
    if (d < 0) out.push({ nivel: 'alta', texto: `F29 de ${campoTxt(prev)} venció hace ${-d} días y no está marcado como declarado` });
    else if (d <= 7) out.push({ nivel: 'media', texto: `F29 de ${campoTxt(prev)} vence en ${d === 0 ? 'hoy' : d + ' día(s)'} (${vence})` });
  }

  const rcv = (await docDe(`empresas/${id}/rcv/${ym}`)) || {};
  const compras: any[] = Array.isArray(rcv.compras) ? rcv.compras : [];
  const ventas: any[] = Array.isArray(rcv.ventas) ? rcv.ventas : [];
  const honorarios: any[] = Array.isArray(rcv.honorarios) ? rcv.honorarios : [];
  if (!compras.length && !ventas.length && !honorarios.length) {
    out.push({ nivel: 'media', texto: `Sin compras ni ventas registradas en ${campoTxt(ym)}` });
  }

  // Documentos del SII del mes que faltan por contabilizar
  const rutLimpio = (v: unknown) => String(v ?? '').replace(/[^0-9kK]/g, '').toUpperCase();
  const kc = (d: any) => `${Number(d.tipo) || 0}|${String(d.folio ?? '').trim()}|${rutLimpio(d.rut)}`;
  const kh = (h: any) => `${String(h.numero ?? h.folio ?? '').trim().replace(/^0+(?=\d)/, '')}|${rutLimpio(h.rut)}`;
  let pc = 0, pv = 0, ph = 0;
  const rcs = await docDe(`empresas/${id}/rcvsii/${ym}`);
  if (rcs && Array.isArray(rcs.compras)) {
    const reg = new Set(compras.map(kc));
    pc = rcs.compras.filter((d: any) => !reg.has(kc(d))).length;
  }
  const rvs = await docDe(`empresas/${id}/rcvsii/ventas-${ym}`);
  if (rvs && Array.isArray(rvs.docs)) {
    const reg = new Set(ventas.map(kc));
    const bolMes = ventas.filter((d: any) => String(d.fecha || '').slice(0, 7) === ym && [39, 41, 48].includes(Number(d.tipo)));
    const bolTotal = bolMes.reduce((s: number, d: any) => s + (+d.total || 0), 0);
    for (const d of rvs.docs) {
      if (d.agregado || Number(d.tipo) === 48) {
        if (!(bolMes.length > 0 && Math.abs(bolTotal - (+d.total || 0)) <= 5)) pv++;
      } else if (!reg.has(kc(d))) pv++;
    }
  }
  const rhs = await docDe(`empresas/${id}/rcvsii/hon-${ym}`);
  if (rhs && Array.isArray(rhs.boletas)) {
    const reg = new Set(honorarios.map((h: any) => kh({ numero: h.numero, rut: h.rut })));
    ph = rhs.boletas.filter((b: any) => !b.anulada && !reg.has(kh({ folio: b.folio, rut: b.rut }))).length;
  }
  if (pc + pv + ph > 0) {
    out.push({ nivel: 'media', texto: `Documentos del SII del mes sin contabilizar: ${pc + pv + ph} (compras ${pc}, ventas ${pv}, honorarios ${ph})` });
  }

  // Asientos descuadrados del año y centralización de remuneraciones
  const diarios = await docsDe(`empresas/${id}/diario`);
  const anio = ym.slice(0, 4);
  let desc = 0, remuCentralizada = false;
  for (const dd of diarios) {
    const p = String(dd.path || '');
    if (!p.includes(`/${anio}-`)) continue;
    const asientos: any[] = Array.isArray(dd.data?.asientos) ? dd.data.asientos : [];
    for (const a of asientos) {
      const D = (a.lineas || []).reduce((s: number, l: any) => s + (+l.debe || 0), 0);
      const H = (a.lineas || []).reduce((s: number, l: any) => s + (+l.haber || 0), 0);
      if (Math.abs(D - H) > 0.5) desc++;
      if (p.endsWith('/' + ym) && a.origen && a.origen.kind === 'remu' && a.origen.ym === ym) remuCentralizada = true;
    }
  }
  if (desc) out.push({ nivel: 'alta', texto: `${desc} asiento(s) descuadrado(s) en ${anio}` });

  // Banco
  const plan: any[] | null = Array.isArray(data.plan) ? data.plan : null;
  const hayBanco = !plan || plan.some((c: any) => c.banco);
  if (hayBanco) {
    const b = await docDe(`empresas/${id}/banco/${ym}`);
    const movs: any[] = Array.isArray(b?.movs) ? b.movs : [];
    if (!movs.length) out.push({ nivel: 'media', texto: 'Cartola del mes sin cargar' });
    const pend = movs.filter((m: any) => !m.match).length;
    if (pend) out.push({ nivel: 'media', texto: `${pend} movimiento(s) del banco por conciliar` });
  }

  // Remuneraciones
  const personal = await docDe(`empresas/${id}/renta/personal`);
  const trabs: any[] = Array.isArray(personal?.trabajadores) ? personal.trabajadores : [];
  const [yy, mm] = ym.split('-').map(Number);
  const finMes = `${ym}-${String(new Date(yy, mm, 0).getDate()).padStart(2, '0')}`;
  const activos = trabs.filter((t: any) => (!t.ingreso || t.ingreso <= finMes) && (!t.termino || t.termino >= `${ym}-01`)).length;
  const rem = await docDe(`empresas/${id}/remu/${ym}`);
  const liqs: any[] = Array.isArray(rem?.liqs) ? rem.liqs : [];
  if (activos && !liqs.length) out.push({ nivel: 'media', texto: `Remuneraciones del mes sin calcular (${activos} trabajador(es))` });
  if (liqs.length && !remuCentralizada) out.push({ nivel: 'media', texto: 'Remuneraciones calculadas sin centralizar (falta el comprobante del mes)' });

  return out;
}

async function revisarCartera(iso: string) {
  const ym = iso.slice(0, 7);
  const empresas = await docsDe('empresas');
  const filas: Array<{ razon: string; rut: string; alertas: Alerta[] }> = [];
  let totalAlertas = 0, conAlertas = 0;
  for (const d of empresas) {
    const id = String(d.path || '').split('/')[1];
    if (!id) continue;
    const data = d.data || {};
    let alertas: Alerta[] = [];
    try {
      alertas = await alertasDeEmpresa(id, data, ym, iso);
    } catch (e) {
      alertas = [{ nivel: 'alta', texto: 'No se pudieron revisar los datos de esta empresa: ' + ((e as any)?.message || 'error') }];
    }
    if (alertas.length) {
      conAlertas++;
      totalAlertas += alertas.length;
      filas.push({ razon: data.razon || id, rut: data.rut || '', alertas });
    }
  }
  filas.sort((a, b) => {
    const na = a.alertas.filter((x) => x.nivel === 'alta').length, nb = b.alertas.filter((x) => x.nivel === 'alta').length;
    return nb - na || a.razon.localeCompare(b.razon);
  });
  return { revisadas: empresas.length, conAlertas, totalAlertas, filas };
}

/* ---- Correo ---- */

function htmlResumen(iso: string, r: Awaited<ReturnType<typeof revisarCartera>>): string {
  const bloques = r.filas.map((f) => {
    const items = f.alertas.map((a) =>
      `<li style="margin:4px 0;color:${a.nivel === 'alta' ? '#b0352b' : '#9a6200'}">${esc(a.texto)}</li>`).join('');
    return `<div style="margin:16px 0 0;padding:12px 14px;border:1px solid #d0dbd4;border-radius:8px;background:#fff">
<div style="font-weight:bold;font-size:14px;color:#14221c">${esc(f.razon)}${f.rut ? ` <span style="font-weight:normal;color:#5a6b62">· ${esc(f.rut)}</span>` : ''}</div>
<ul style="margin:8px 0 0;padding-left:20px;font-size:13px">${items}</ul></div>`;
  }).join('');
  const cuerpo = r.conAlertas
    ? bloques + `<p style="margin:16px 0 0;font-size:13px;color:#5a6b62">Empresas al día: ${r.revisadas - r.conAlertas} de ${r.revisadas}.</p>`
    : `<p style="margin:12px 0 0;font-size:14px;color:#2c7a4d">Sin alertas: todas las empresas están al día.</p>`;
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1f2937;line-height:1.5;max-width:640px">
<p>Resumen de la cartera al <b>${esc(iso)}</b>.</p>
<p style="margin:12px 0 0">Esto es lo que necesita atención:</p>
${cuerpo}
<p style="margin:18px 0 0;font-size:12px;color:#5a6b62">Generado automáticamente por Partida Doble al revisar ${r.revisadas} empresa(s). Entra a la app para resolverlo. Si no hay nada pendiente, este correo no se envía.</p>
</div>`;
}

async function enviarBrevo(para: string, asunto: string, html: string) {
  const key = Deno.env.get('BREVO_API_KEY');
  if (!key) return { ok: false, error: 'SIN_CLAVE' };
  const remitente = Deno.env.get('REMITENTE') || 'Notificaciones@vyasociados.cl';
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: remitente, name: 'Partida Doble' },
      to: [{ email: para }],
      replyTo: { email: remitente },
      subject: asunto,
      htmlContent: html,
    }),
  });
  if (!r.ok) return { ok: false, error: 'PROVEEDOR', status: r.status };
  return { ok: true };
}

/* ---- Manejador HTTP ---- */

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, mensaje: 'Método no permitido.' });
  if (!urlBase() || !claveServicio()) return json({ ok: false, mensaje: 'Falta configuración del servidor.' }, 500);

  let body: any = null;
  try { body = await req.json(); } catch { return json({ ok: false, mensaje: 'Faltan datos.' }); }
  const accion = String(body?.accion || '');

  if (accion === 'programados') {
    const token = req.headers.get('x-clave-servidor') || '';
    const claves = [Deno.env.get('CLAVE_CRON'), Deno.env.get('CLAVE_SERVIDOR')].filter(Boolean);
    if (!token || !claves.includes(token)) return json({ ok: false, mensaje: 'No autorizado.' }, 403);

    const fechaForzada = /^\d{4}-\d{2}-\d{2}$/.test(String(body?.fecha || '')) ? String(body.fecha) : '';
    const iso = fechaForzada || hoyChile();
    const cfg = (await docDe('config/resumen-cartera')) || {};
    if (!cfg.activo || !emailOk(cfg.email)) return json({ ok: true, estado: 'inactivo' });
    if (cfg.ultimoIntento === iso) return json({ ok: true, estado: 'ya_intentado', fecha: iso });
    try {
      const r = await revisarCartera(iso);
      if (r.conAlertas > 0) {
        const m = await enviarBrevo(String(cfg.email).trim().toLowerCase(), `Resumen de cartera ${iso} · ${r.conAlertas} empresa(s) con pendientes`, htmlResumen(iso, r));
        if (!m.ok) throw new Error('Brevo rechazó el envío (' + (m.error || 'sin detalle') + ').');
      }
      await actualizarConfig({
        ...cfg, ultimoIntento: iso, ultimoEstado: r.conAlertas > 0 ? 'enviado' : 'sin_alertas', ultimoError: '',
        ...(r.conAlertas > 0 ? { ultimoEnvio: iso } : {}),
        empresas: r.revisadas, conAlertas: r.conAlertas, alertas: r.totalAlertas,
      });
      return json({ ok: true, fecha: iso, empresas: r.revisadas, conAlertas: r.conAlertas, alertas: r.totalAlertas, enviado: r.conAlertas > 0 });
    } catch (e) {
      const msg = (e as any)?.message || 'Error al preparar el resumen.';
      try { await actualizarConfig({ ...cfg, ultimoIntento: iso, ultimoEstado: 'error', ultimoError: String(msg).slice(0, 300) }); } catch { /* no enmascarar */ }
      return json({ ok: false, mensaje: msg }, 200);
    }
  }

  if (accion === 'probar') {
    const user = await usuarioDe(req);
    if (!user) return json({ ok: false, mensaje: 'Inicia sesión para enviar la prueba.' }, 401);
    const cfg = (await docDe('config/resumen-cartera')) || {};
    if (!emailOk(cfg.email)) return json({ ok: false, mensaje: 'Primero guarda y activa el correo del resumen.' });
    const iso = hoyChile();
    const r = await revisarCartera(iso);
    const m = await enviarBrevo(String(cfg.email).trim().toLowerCase(), `Resumen de cartera ${iso} · prueba · ${r.conAlertas} empresa(s) con pendientes`, htmlResumen(iso, r));
    if (!m.ok) return json({ ok: false, mensaje: 'Brevo rechazó el envío.' });
    return json({ ok: true, para: String(cfg.email).trim().toLowerCase(), empresas: r.revisadas, conAlertas: r.conAlertas, alertas: r.totalAlertas });
  }

  return json({ ok: false, mensaje: 'Acción no reconocida.' });
});
