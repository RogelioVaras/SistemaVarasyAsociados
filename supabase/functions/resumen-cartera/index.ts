// Función de Supabase: Resumen diario de la cartera por correo.
//
// Acciones (POST JSON):
//   { accion: 'programados' }  con cabecera x-clave-servidor
//       → la llama el cron diario de pg_cron. Revisa todas las empresas y envía un
//         correo a cada destinatario guardado en config/resumen-cartera (lista
//         `emails`, o `email` en configs antiguas) con lo que necesita atención
//         (F29 por vencer, documentos del SII sin contabilizar, cartola o
//         conciliación pendiente, sueldos sin calcular o sin centralizar,
//         asientos descuadrados). Si no hay nada pendiente, no envía nada.
//         Para pruebas internas acepta { fecha: 'AAAA-MM-DD' } (solo con la clave).
//   { accion: 'probar' }  con sesión de usuario
//       → envía el resumen ahora mismo a cada correo configurado (aunque esté vacío).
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
/* Destinatarios guardados en config/resumen-cartera: la lista `emails` o, en configs
   antiguas, el correo único `email`. Se validan, se normalizan y se quitan repetidos. */
const emailsDe = (cfg: any): string[] => {
  const raw: any[] = Array.isArray(cfg?.emails) && cfg.emails.length ? cfg.emails : [cfg?.email];
  const out: string[] = [];
  for (const e of raw) {
    const s = String(e ?? '').trim().toLowerCase();
    if (emailOk(s) && !out.includes(s)) out.push(s);
  }
  return out;
};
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

async function guardarDoc(path: string, parent: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?on_conflict=path`, {
    method: 'POST', headers: { ...cabSrv(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ path, parent, empresa_id: null, data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo guardar ' + path + '.');
}

/* ---- Indicadores UF y UTM (mindicador.cl) ---- */

async function traerIndicador(ruta: string, anio: string): Promise<Array<{ fecha: string; valor: number }>> {
  const r = await fetch(`https://mindicador.cl/api/${ruta}/${anio}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return [];
  const j = await r.json();
  return Array.isArray(j?.serie) ? j.serie.map((x: any) => ({ fecha: String(x?.fecha || '').slice(0, 10), valor: Number(x?.valor) })).filter((x: any) => x.fecha && isFinite(x.valor) && x.valor > 0) : [];
}
const ufDelMes = (serie: Array<{ fecha: string; valor: number }>, ym: string) => {
  let best: { fecha: string; valor: number } | null = null;
  for (const x of serie) if (x.fecha.slice(0, 7) === ym && (!best || x.fecha > best.fecha)) best = x;
  return best;
};
const utmDelMes = (serie: Array<{ fecha: string; valor: number }>, ym: string) => {
  const x = serie.find((v) => v.fecha.slice(0, 7) === ym);
  return x ? { fecha: x.fecha, valor: Math.round(x.valor) } : null;
};

/* Actualiza config/indicadores con la UF y UTM publicadas. Guarda en silencio los valores
   del mes en curso (la UF cambia día a día) y devuelve avisos solo cuando aparece la UTM
   de un mes nuevo o queda guardada la UF final del mes anterior. */
async function actualizarIndicadores(iso: string): Promise<{ cambios: string[]; uf: number | null; utm: number | null }> {
  const ym = iso.slice(0, 7), prev = prevYm(ym);
  const anio = ym.slice(0, 4), anioPrev = prev.slice(0, 4);
  const [ufSerie, utmSerie, ufSeriePrev, utmSeriePrev] = await Promise.all([
    traerIndicador('uf', anio).catch(() => [] as any[]),
    traerIndicador('utm', anio).catch(() => [] as any[]),
    anioPrev === anio ? Promise.resolve(null) : traerIndicador('uf', anioPrev).catch(() => [] as any[]),
    anioPrev === anio ? Promise.resolve(null) : traerIndicador('utm', anioPrev).catch(() => [] as any[]),
  ]);
  const cfg = (await docDe('config/indicadores')) || { utm: {} };
  cfg.uf = cfg.uf || {}; cfg.utm = cfg.utm || {}; cfg.auto = cfg.auto || {}; const avisados: string[] = Array.isArray(cfg.auto.avisados) ? cfg.auto.avisados : [];
  const cambios: string[] = []; let tocado = false;
  const avisar = (clave: string, texto: string) => { if (!avisados.includes(clave)) { cambios.push(texto); avisados.push(clave); } };
  /* Revisa todos los meses del año en curso (y diciembre del año anterior): completa las UF y
     UTM que faltaban o corrige las que cambiaron, para que nunca quede un mes sin UTM. */
  const meses = new Set<string>();
  for (let m = 1; m <= 12; m++) meses.add(`${anio}-${String(m).padStart(2, '0')}`);
  meses.add(prev);
  for (const y of meses) {
    const ufS = y.slice(0, 4) === anio ? ufSerie : (ufSeriePrev || []);
    const utmS = y.slice(0, 4) === anio ? utmSerie : (utmSeriePrev || []);
    const ufM = ufDelMes(ufS, y);
    if (ufM && Math.abs((+cfg.uf[y] || 0) - ufM.valor) > 0.001) {
      cfg.uf[y] = ufM.valor; tocado = true;
      if (y === prev) avisar('uf-final-' + prev, `UF de ${campoTxt(prev)} quedó en $${Number(ufM.valor).toLocaleString('es-CL')}`);
    }
    const utmM = utmDelMes(utmS, y);
    if (utmM && cfg.utm[y] !== utmM.valor) {
      const antes = cfg.utm[y]; cfg.utm[y] = utmM.valor; tocado = true;
      if (antes == null) avisar('utm-' + y, `UTM de ${campoTxt(y)} publicada: $${utmM.valor.toLocaleString('es-CL')}`);
      else if (y !== ym) avisar('utm-fix-' + y + '-' + utmM.valor, `UTM de ${campoTxt(y)} corregida a $${utmM.valor.toLocaleString('es-CL')} (antes $${Number(antes).toLocaleString('es-CL')})`);
    }
  }
  if (tocado || cambios.length) { cfg.auto = { ...(cfg.auto || {}), ultimaFecha: new Date().toISOString(), avisados: avisados.slice(-30) }; await guardarDoc('config/indicadores', 'config', cfg); }
  const ufCur = ufDelMes(ufSerie, ym), utmCur = utmDelMes(utmSerie, ym);
  return { cambios, uf: ufCur ? ufCur.valor : (cfg.uf[ym] ?? null), utm: utmCur ? utmCur.valor : (cfg.utm[ym] ?? null) };
}

async function actualizarEmpresaDoc(id: string, data: any): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${encodeURIComponent('empresas/' + id)}`, {
    method: 'PATCH', headers: { ...cabSrv(), Prefer: 'return=minimal' },
    body: JSON.stringify({ data, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error('No se pudo actualizar la empresa.');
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

  // F29 del mes anterior sin declarar (si el SII ya lo muestra declarado en la ficha, no hay alerta)
  const prev = prevYm(ym);
  const tareas = data.tareas || {};
  const cerrado = String(data.cerradoHasta || '');
  const estF29 = (data.f29estado || {})[prev] || null;
  if (!(estF29 && estF29.declarado) && !tareas['F29-' + prev] && !(cerrado && cerrado >= prev)) {
    const vence = `${ym}-20`;
    const d = diasEntre(iso, vence);
    const nota = estF29 ? 'el SII no registra la declaración' : 'no está marcado como declarado';
    if (d < 0) out.push({ nivel: 'alta', texto: `F29 de ${campoTxt(prev)} venció hace ${-d} días y ${nota}` });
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

  // Declaraciones juradas próximas (misma tabla que el Calendario tributario)
  {
    const anioIso = Number(iso.slice(0, 4));
    const DJ: Record<number, Record<string, string>> = { 2027: { '1879': '03-29', '1887': '03-29', '1847': '06-30', '1926': '06-30', 'F22': '04-30' } };
    const DJT: Record<string, string> = { '1879': 'DJ 1879 (retenciones de honorarios)', '1887': 'DJ 1887 (sueldos)', '1847': 'DJ 1847 (balance de 8 columnas)', '1926': 'DJ 1926 (base imponible y pérdidas)', 'F22': 'Formulario 22 (renta anual)' };
    const tabla = DJ[anioIso] || DJ[2027];
    for (const [dj, md] of Object.entries(tabla)) {
      const fecha = `${anioIso}-${md}`; const d = diasEntre(iso, fecha); if (d < 0 || d > 30) continue;
      if (tareas[`${dj}-AT${anioIso}`]) continue;
      out.push({ nivel: 'media', texto: `${DJT[dj]} vence el ${fecha} (en ${d} día(s)): prepara el borrador` });
    }
  }

  // Asientos recurrentes o depreciación propuestos pendientes de confirmar
  try {
    const rec = await docDe(`empresas/${id}/recurrentes/${ym}`);
    const nRec = Array.isArray(rec?.items) ? rec.items.length : 0;
    if (nRec) out.push({ nivel: 'media', texto: `${nRec} asiento(s) por confirmar (recurrentes o depreciación)` });
  } catch { /* si falla, no bloquea el resumen */ }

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
    // Si el período del mes anterior ya está cerrado, o el SII ya lo muestra declarado en la
    // ficha de la empresa, el F29 se marca solo en el calendario.
    const prevMes = prevYm(ym);
    const estPrev = (data.f29estado || {})[prevMes] || null;
    const porCierre = data.cerradoHasta && String(data.cerradoHasta) >= prevMes;
    if (porCierre || (estPrev && estPrev.declarado)) {
      const tareas = data.tareas || {};
      if (!tareas['F29-' + prevMes]) {
        data.tareas = { ...tareas, ['F29-' + prevMes]: true };
        try { await actualizarEmpresaDoc(id, data); } catch { /* no bloquea el resumen */ }
      }
    }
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

function htmlResumen(iso: string, r: Awaited<ReturnType<typeof revisarCartera>>, ind?: any): string {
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
${ind && (ind.uf || ind.utm) ? `<p style="margin:8px 0 0;font-size:13px;color:#5a6b62">Indicadores del mes: ${ind.uf ? `UF $${Number(ind.uf).toLocaleString('es-CL')}` : ''}${ind.uf && ind.utm ? ' · ' : ''}${ind.utm ? `UTM $${Number(ind.utm).toLocaleString('es-CL')}` : ''}</p>` : ''}
${ind && ind.cambios && ind.cambios.length ? `<ul style="margin:6px 0 0;padding-left:20px;font-size:13px;color:#1d5870">${ind.cambios.map((c: string) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
<p style="margin:12px 0 0">Esto es lo que necesita atención:</p>
${cuerpo}
<p style="margin:18px 0 0;font-size:12px;color:#5a6b62">Generado automáticamente por Partida Doble al revisar ${r.revisadas} empresa(s). Entra a la app para resolverlo. Si no hay nada pendiente, este correo no se envía.</p>
</div>`;
}

/* Manda el mismo correo a cada destinatario por separado (cada uno ve solo su dirección).
   Si una dirección falla, se intenta el resto; ok:false solo si no salió ninguna. */
async function enviarBrevo(para: string | string[], asunto: string, html: string) {
  const key = Deno.env.get('BREVO_API_KEY');
  const destinos = (Array.isArray(para) ? para : [para]).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  if (!key) return { ok: false, error: 'SIN_CLAVE', enviados: 0, fallidos: destinos };
  const remitente = Deno.env.get('REMITENTE') || 'Notificaciones@vyasociados.cl';
  const ok: string[] = [];
  const fallidos: string[] = [];
  let status = 0;
  for (const email of destinos) {
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          sender: { email: remitente, name: 'Partida Doble' },
          to: [{ email }],
          replyTo: { email: remitente },
          subject: asunto,
          htmlContent: html,
        }),
      });
      if (r.ok) ok.push(email); else { fallidos.push(email); status = r.status; }
    } catch { fallidos.push(email); }
  }
  if (!ok.length) return { ok: false, error: 'PROVEEDOR', status, enviados: 0, fallidos };
  return { ok: true, enviados: ok.length, fallidos };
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
    let ind: any = { cambios: [], uf: null, utm: null };
    try {
      const ic = await docDe('config/indicadores');
      if (ic?.auto?.ultimaFecha?.slice(0, 10) !== iso) ind = await actualizarIndicadores(iso);
      else { const ym = iso.slice(0, 7); ind = { cambios: [], uf: ic?.uf?.[ym] ?? null, utm: ic?.utm?.[ym] ?? null }; }
    } catch { /* el resumen sigue aunque falle mindicador */ }
    const cfg = (await docDe('config/resumen-cartera')) || {};
    const correos = emailsDe(cfg);
    if (!cfg.activo || !correos.length) return json({ ok: true, estado: 'inactivo', indicadores: ind.cambios || [] });
    if (cfg.ultimoIntento === iso) return json({ ok: true, estado: 'ya_intentado', fecha: iso, indicadores: ind.cambios || [] });
    try {
      const r = await revisarCartera(iso);
      const hayCambios = r.conAlertas > 0 || (ind.cambios && ind.cambios.length > 0);
      let enviados = 0;
      let fallidos: string[] = [];
      let avisoParcial = '';
      if (hayCambios) {
        const asunto = r.conAlertas > 0 ? `Resumen de cartera ${iso} · ${r.conAlertas} empresa(s) con pendientes` : `Indicadores actualizados ${iso}`;
        const m = await enviarBrevo(correos, asunto, htmlResumen(iso, r, ind));
        if (!m.ok) throw new Error('Brevo rechazó el envío (' + (m.error || 'sin detalle') + ').');
        enviados = m.enviados || 0;
        fallidos = m.fallidos || [];
        if (fallidos.length) avisoParcial = 'No se pudo enviar a: ' + fallidos.join(', ') + '.';
      }
      await actualizarConfig({
        ...cfg, emails: correos, email: correos[0], ultimoIntento: iso, ultimoEstado: hayCambios ? 'enviado' : 'sin_alertas', ultimoError: avisoParcial,
        ...(hayCambios ? { ultimoEnvio: iso } : {}),
        empresas: r.revisadas, conAlertas: r.conAlertas, alertas: r.totalAlertas, indicadores: ind.cambios || [],
      });
      return json({ ok: true, fecha: iso, empresas: r.revisadas, conAlertas: r.conAlertas, alertas: r.totalAlertas, enviado: hayCambios, enviados, fallidos, indicadores: ind.cambios || [] });
    } catch (e) {
      const msg = (e as any)?.message || 'Error al preparar el resumen.';
      try { await actualizarConfig({ ...cfg, emails: correos, email: correos[0], ultimoIntento: iso, ultimoEstado: 'error', ultimoError: String(msg).slice(0, 300) }); } catch { /* no enmascarar */ }
      return json({ ok: false, mensaje: msg }, 200);
    }
  }

  if (accion === 'probar') {
    const user = await usuarioDe(req);
    if (!user) return json({ ok: false, mensaje: 'Inicia sesión para enviar la prueba.' }, 401);
    const cfg = (await docDe('config/resumen-cartera')) || {};
    const correos = emailsDe(cfg);
    if (!correos.length) return json({ ok: false, mensaje: 'Primero guarda y activa el correo del resumen.' });
    const iso = hoyChile();
    const r = await revisarCartera(iso);
    let ind: any = { cambios: [], uf: null, utm: null };
    try { ind = await actualizarIndicadores(iso); } catch { /* sigue sin indicadores */ }
    const m = await enviarBrevo(correos, `Resumen de cartera ${iso} · prueba · ${r.conAlertas} empresa(s) con pendientes`, htmlResumen(iso, r, ind));
    if (!m.ok) return json({ ok: false, mensaje: 'Brevo rechazó el envío.' });
    return json({ ok: true, para: correos.join(', '), enviados: m.enviados || 0, fallidos: m.fallidos || [], empresas: r.revisadas, conAlertas: r.conAlertas, alertas: r.totalAlertas, indicadores: ind.cambios || [] });
  }

  return json({ ok: false, mensaje: 'Acción no reconocida.' });
});
