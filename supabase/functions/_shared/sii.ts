// Lógica compartida de la conexión con el SII (login con RUT + Clave Tributaria, RCV y F29)
// y del almacenamiento cifrado de credenciales. La usan sii-rcv (consulta desde la app) y
// enviar-informe-iva (envío programado del informe).

export class SiiError extends Error {
  codigo: string;
  constructor(message: string, codigo = 'SII') {
    super(message);
    this.codigo = codigo;
  }
}
export const demora = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/* ---- RUT y utilidades ---- */

export function rutPartes(valor: string): { cuerpo: string; dv: string; conPuntos: string } | null {
  const limpio = String(valor || '').replace(/[^0-9kK]/g, '').toUpperCase();
  if (limpio.length < 2) return null;
  const cuerpo = limpio.slice(0, -1).replace(/^0+/, '') || '0';
  const dv = limpio.slice(-1);
  if (!/^\d+$/.test(cuerpo)) return null;
  let suma = 0, mult = 2;
  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * mult;
    mult = mult === 7 ? 2 : mult + 1;
  }
  const resto = 11 - (suma % 11);
  const esperado = resto === 11 ? '0' : resto === 10 ? 'K' : String(resto);
  if (esperado !== dv) return null;
  const conPuntos = cuerpo.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '-' + dv;
  return { cuerpo, dv, conPuntos };
}

export type Json = Record<string, unknown>;
export const esObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
const nro = (v: unknown): number => {
  if (v === null || v === undefined || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};
const txt = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const tomar = (o: Json, claves: string[]): unknown => {
  for (const k of claves) {
    if (o[k] !== undefined && o[k] !== null) return o[k];
  }
  return undefined;
};
const campo = (o: Json, parte: string): unknown => {
  for (const k of Object.keys(o)) {
    if (k.toLowerCase().includes(parte)) return o[k];
  }
  return undefined;
};
const fechaDmy = (v: unknown): string => {
  const s = txt(v).trim();
  const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : s.slice(0, 10);
};

/* ---- Credenciales cifradas (AES-GCM) ---- */

const b64 = (u8: Uint8Array): string => {
  let s = '';
  for (const b of u8) s += String.fromCharCode(b);
  return btoa(s);
};
const deB64 = (s: string): Uint8Array => {
  const bin = atob(s);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
async function llaveCifrado(): Promise<CryptoKey> {
  const raw = Deno.env.get('SII_CLAVE_CIFRADO') || '';
  if (!raw) throw new Error('Falta configurar el secreto SII_CLAVE_CIFRADO en Supabase.');
  const u = deB64(raw);
  if (u.length !== 32) throw new Error('SII_CLAVE_CIFRADO debe tener 32 bytes en base64.');
  return crypto.subtle.importKey('raw', u, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
export async function cifrar(texto: string, empresaId: string): Promise<string> {
  const k = await llaveCifrado();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(empresaId) },
    k, new TextEncoder().encode(texto),
  );
  return `v1.${b64(iv)}.${b64(new Uint8Array(ct))}`;
}
export async function descifrar(valor: string, empresaId: string): Promise<string> {
  const [v, iv, ct] = String(valor || '').split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('Credencial cifrada inválida.');
  const k = await llaveCifrado();
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: deB64(iv), additionalData: new TextEncoder().encode(empresaId) },
    k, deB64(ct),
  );
  return new TextDecoder().decode(pt);
}

/* ---- REST de Supabase (clave de servicio, solo servidor) ---- */

export const urlBase = () => Deno.env.get('SUPABASE_URL') || '';
export const claveServicio = () => Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const anon = () => Deno.env.get('SUPABASE_ANON_KEY') || '';
const cabSrv = () => ({ apikey: claveServicio(), Authorization: `Bearer ${claveServicio()}`, 'Content-Type': 'application/json' });

export async function usuarioDe(req: Request): Promise<{ id: string } | null> {
  const auth = req.headers.get('Authorization') || '';
  if (!auth) return null;
  const r = await fetch(`${urlBase()}/auth/v1/user`, { headers: { apikey: anon(), Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: String(u.id) } : null;
}
export async function rolEn(empresaId: string, userId: string): Promise<string | null> {
  const q = `${urlBase()}/rest/v1/miembros?empresa_id=eq.${encodeURIComponent(empresaId)}&user_id=eq.${encodeURIComponent(userId)}&select=rol`;
  const r = await fetch(q, { headers: cabSrv() });
  if (!r.ok) return null;
  const rows = await r.json();
  return Array.isArray(rows) && rows[0] ? String(rows[0].rol) : null;
}
export async function leerEmpresa(empresaId: string): Promise<{ rut: string; razon: string; data: Json } | null> {
  const path = encodeURIComponent(`empresas/${empresaId}`);
  const r = await fetch(`${urlBase()}/rest/v1/documentos?path=eq.${path}&select=data`, { headers: cabSrv() });
  if (!r.ok) return null;
  const rows = await r.json();
  const d = Array.isArray(rows) && rows[0] && rows[0].data;
  if (!d) return null;
  return { rut: txt(d.rut), razon: txt(d.razon), data: d };
}
export async function leerCred(empresaId: string): Promise<{ rut_usuario: string; clave_cif: string } | null> {
  const r = await fetch(`${urlBase()}/rest/v1/sii_credenciales?empresa_id=eq.${encodeURIComponent(empresaId)}&select=rut_usuario,clave_cif`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron leer las credenciales del SII.');
  const rows = await r.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}
export async function guardarCred(empresaId: string, rutUsuario: string, claveCif: string, userId: string): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/sii_credenciales?on_conflict=empresa_id`, {
    method: 'POST',
    headers: { ...cabSrv(), Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      empresa_id: empresaId, rut_usuario: rutUsuario, clave_cif: claveCif,
      actualizado: new Date().toISOString(), actualizado_por: userId,
    }),
  });
  if (!r.ok) {
    let det = '';
    try { const j = await r.json(); det = txt(j && j.message); } catch { /* ignora */ }
    throw new Error(det.includes('sii_credenciales') ? 'Falta crear la tabla sii_credenciales en Supabase.' : 'No se pudieron guardar las credenciales.');
  }
}
export async function borrarCred(empresaId: string): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/sii_credenciales?empresa_id=eq.${encodeURIComponent(empresaId)}`, { method: 'DELETE', headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron borrar las credenciales.');
}

/* Credencial opcional solo para el PDF de documentos del SII (columnas pdf_*): se usa cuando
   la credencial principal es el RUT de la empresa y el portal de facturación gratuita exige
   el RUT de una persona autorizada. */
export async function leerCredPdf(empresaId: string): Promise<{ rut_usuario: string; clave_cif: string } | null> {
  const r = await fetch(`${urlBase()}/rest/v1/sii_credenciales?empresa_id=eq.${encodeURIComponent(empresaId)}&select=pdf_rut_usuario,pdf_clave_cif`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron leer las credenciales del SII.');
  const rows = await r.json();
  const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
  if (!row || !row.pdf_rut_usuario || !row.pdf_clave_cif) return null;
  return { rut_usuario: String(row.pdf_rut_usuario), clave_cif: String(row.pdf_clave_cif) };
}
export async function guardarCredPdf(empresaId: string, rutUsuario: string, claveCif: string, userId: string): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/sii_credenciales?empresa_id=eq.${encodeURIComponent(empresaId)}&select=empresa_id`, {
    method: 'PATCH',
    headers: { ...cabSrv(), Prefer: 'return=representation' },
    body: JSON.stringify({
      pdf_rut_usuario: rutUsuario, pdf_clave_cif: claveCif,
      pdf_actualizado: new Date().toISOString(), pdf_actualizado_por: userId,
    }),
  });
  if (!r.ok) throw new Error('No se pudieron guardar las credenciales PDF del SII.');
  const rows = await r.json().catch(() => []);
  if (!Array.isArray(rows) || !rows.length) throw new Error('Primero guarda las credenciales principales del SII.');
}
export async function borrarCredPdf(empresaId: string): Promise<void> {
  const r = await fetch(`${urlBase()}/rest/v1/sii_credenciales?empresa_id=eq.${encodeURIComponent(empresaId)}`, {
    method: 'PATCH',
    headers: cabSrv(),
    body: JSON.stringify({ pdf_rut_usuario: null, pdf_clave_cif: null, pdf_actualizado: new Date().toISOString(), pdf_actualizado_por: null }),
  });
  if (!r.ok) throw new Error('No se pudieron borrar las credenciales PDF del SII.');
}

/* ---- Cliente HTTP del SII con cookies ---- */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const LOGIN_PAGE = 'https://zeusr.sii.cl/AUT2000/InicioAutenticacion/IngresoRutClave.html';
const LOGIN_POST = 'https://zeusr.sii.cl/cgi_AUT2000/CAutInicio.cgi';
const DESTINO = 'https://misiir.sii.cl/cgi_misii/siihome.cgi';
const PORTAL = 'https://www4.sii.cl';
const WRONG_CLAVE = '01.01.203.500.720.20';

type Jar = Map<string, string>;
function absorberCookies(jar: Jar, res: Response): void {
  const h: any = res.headers;
  let lista: string[] = [];
  if (typeof h.getSetCookie === 'function') lista = h.getSetCookie();
  if (!lista.length) {
    const raw = res.headers.get('set-cookie');
    if (raw) lista = raw.split(/,(?=\s*[^;,=\s]+=)/);
  }
  for (const c of lista) {
    const partes = String(c).split(';');
    const par = partes[0] || '';
    const i = par.indexOf('=');
    if (i < 1) continue;
    const nombre = par.slice(0, i).trim();
    const valor = par.slice(i + 1).trim();
    const attrs = partes.slice(1).join(';').toLowerCase();
    if (!valor || /max-age=0\b/.test(attrs) || attrs.includes('01 jan 1970')) jar.delete(nombre);
    else jar.set(nombre, valor);
  }
}
function cabeceraCookies(jar: Jar): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}
async function pedir(jar: Jar, url: string, opts: RequestInit = {}): Promise<{ res: Response; finalUrl: string }> {
  const headers = new Headers(opts.headers || {});
  headers.set('user-agent', UA);
  if (jar.size && !headers.has('cookie')) headers.set('cookie', cabeceraCookies(jar));
  let actual = url;
  let metodo = (opts.method || 'GET').toUpperCase();
  let cuerpo: BodyInit | undefined = opts.body;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(actual, { method: metodo, headers, body: cuerpo, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    absorberCookies(jar, res);
    const loc = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && loc) {
      try { await res.body?.cancel(); } catch { /* ignora */ }
      actual = loc.startsWith('http') ? loc : new URL(loc, actual).toString();
      if (res.status === 303 || (res.status === 301 && metodo === 'POST')) { metodo = 'GET'; cuerpo = undefined; headers.delete('content-type'); }
      continue;
    }
    return { res, finalUrl: actual };
  }
  throw new SiiError('El SII dio demasiadas redirecciones.', 'SII');
}

/* ---- Ingreso al SII (RUT + Clave Tributaria) ---- */

async function siiLogin(jar: Jar, rut: { cuerpo: string; dv: string; conPuntos: string }, clave: string): Promise<void> {
  const page = `${LOGIN_PAGE}?${DESTINO}`;
  await pedir(jar, page, { method: 'GET', headers: { accept: 'text/html,application/xhtml+xml' } });
  const form = new URLSearchParams({
    rut: String(Number(rut.cuerpo)), dv: rut.dv, referencia: DESTINO, '411': '', rutcntr: rut.conPuntos, clave,
  });
  const r = await pedir(jar, LOGIN_POST, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      origin: 'https://zeusr.sii.cl',
      referer: page,
      accept: 'text/html,application/xhtml+xml',
    },
    body: form.toString(),
  });
  if (/salaespera\.sii\.cl/i.test(r.finalUrl) || /salaespera\.sii\.cl/i.test(r.res.headers.get('location') || '')) {
    throw new SiiError('El SII está derivando el ingreso a su sala de espera. Intenta más tarde; no se reintenta automáticamente.', 'SALA_ESPERA');
  }
  const texto = await r.res.text();
  const limpiar = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const i = lineas.findIndex((l) => /El c[oó]digo de este mensaje/i.test(l));
  if (i > 0) {
    const causa = limpiar(lineas[i - 1] || '') || 'El SII rechazó el ingreso.';
    const cod = /El c[oó]digo de este mensaje es\s+([0-9][0-9.]*)/i.exec(lineas[i])?.[1] || '';
    if (cod === WRONG_CLAVE) throw new SiiError('La Clave Tributaria del SII no es correcta.', 'CLAVE_MALA');
    throw new SiiError(`El SII rechazó el ingreso: ${causa}`, 'SII');
  }
  if (!jar.has('TOKEN') && !jar.has('CSESSIONID')) {
    throw new SiiError('El SII no completó el ingreso: revisa el RUT y la Clave Tributaria, o intenta más tarde.', 'CLAVE_MALA');
  }
}

async function sdiPost(jar: Jar, ruta: string, namespace: string, data: Json, referer: string): Promise<Json> {
  const conversationId = jar.get('TOKEN') || '';
  const body = JSON.stringify({
    metaData: { namespace, conversationId, transactionId: crypto.randomUUID(), page: null },
    data,
  });
  const r = await pedir(jar, `${PORTAL}${ruta}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: PORTAL, referer, accept: 'application/json, text/plain, */*' },
    body,
  });
  const texto = await r.res.text();
  let env: Json;
  try { env = JSON.parse(texto); }
  catch {
    if (/IngresoRutClave|Autenticaci/i.test(texto) || r.res.status === 401 || r.res.status === 302) {
      throw new SiiError('La sesión del SII no quedó activa: revisa la Clave Tributaria.', 'SII');
    }
    throw new SiiError('El SII respondió algo inesperado (no es JSON).', 'SII');
  }
  return env;
}

const RCV_OK = new Set<unknown>([0, '0', 3, '3']);
function rechazoRcv(env: Json): string | null {
  const est = env && env.respEstado;
  if (!esObj(est)) return null;
  const code = est.codRespuesta;
  if (code === undefined || code === null || RCV_OK.has(code)) return null;
  return txt(est.msgeRespuesta ?? est.codError) || 'El SII rechazó la consulta del RCV.';
}
const filasDe = (env: Json): Json[] => {
  const d = Array.isArray(env.data) ? env.data : Array.isArray(env.datos) ? env.datos : [];
  return d.filter(esObj);
};

const RCV_REF = 'https://www4.sii.cl/consdcvinternetui/';
async function rcvResumen(jar: Jar, op: 'COMPRA' | 'VENTA', ptrib: string, rut: { cuerpo: string; dv: string }): Promise<Json[]> {
  const env = await sdiPost(
    jar, '/consdcvinternetui/services/data/facadeService/getResumen',
    'cl.sii.sdi.lob.diii.consdcv.data.api.interfaces.FacadeService/getResumen',
    { rutEmisor: rut.cuerpo, dvEmisor: rut.dv, ptributario: ptrib, estadoContab: 'REGISTRO', operacion: op, busquedaInicial: true },
    RCV_REF,
  );
  const err = rechazoRcv(env);
  if (err) throw new SiiError(err, 'SII');
  return filasDe(env);
}
async function rcvDetalleCompra(jar: Jar, ptrib: string, rut: { cuerpo: string; dv: string }, tipo: string): Promise<Json[]> {
  const env = await sdiPost(
    jar, '/consdcvinternetui/services/data/facadeService/getDetalleCompra',
    'cl.sii.sdi.lob.diii.consdcv.data.api.interfaces.FacadeService/getDetalleCompra',
    {
      rutEmisor: rut.cuerpo, dvEmisor: rut.dv, ptributario: ptrib, estadoContab: 'REGISTRO', operacion: 'COMPRA',
      codTipoDoc: tipo, accionRecaptcha: 'RCV_DETC', tokenRecaptcha: 't-o-k-e-n-web',
    },
    RCV_REF,
  );
  const err = rechazoRcv(env);
  if (err) throw new SiiError(err, 'SII');
  return filasDe(env);
}
/* Detalle de ventas del RCV: documentos uno a uno por tipo (misma forma de fila que compras). */
async function rcvDetalleVenta(jar: Jar, ptrib: string, rut: { cuerpo: string; dv: string }, tipo: string): Promise<Json[]> {
  const env = await sdiPost(
    jar, '/consdcvinternetui/services/data/facadeService/getDetalleVenta',
    'cl.sii.sdi.lob.diii.consdcv.data.api.interfaces.FacadeService/getDetalleVenta',
    {
      rutEmisor: rut.cuerpo, dvEmisor: rut.dv, ptributario: ptrib, estadoContab: 'REGISTRO', operacion: 'VENTA',
      codTipoDoc: tipo, accionRecaptcha: 'RCV_DETV', tokenRecaptcha: 't-o-k-e-n-web',
    },
    RCV_REF,
  );
  const err = rechazoRcv(env);
  if (err) throw new SiiError(err, 'SII');
  return filasDe(env);
}

export function mapCompra(r: Json, tipo: number) {
  const rutDigits = txt(tomar(r, ['detRutDoc', 'rutDoc'])).replace(/\D/g, '');
  const dv = txt(tomar(r, ['detDvDoc', 'dvDoc'])).toUpperCase();
  return {
    tipo,
    rut: rutDigits ? rutDigits + dv : '',
    razon: txt(tomar(r, ['detRznSoc', 'rznSoc'])).trim(),
    folio: txt(tomar(r, ['detNroDoc', 'nroDoc'])),
    fecha: fechaDmy(tomar(r, ['detFchDoc', 'fchDoc'])),
    exento: nro(tomar(r, ['detMntExe', 'mntExe'])),
    neto: nro(tomar(r, ['detMntNeto', 'mntNeto'])),
    iva: nro(tomar(r, ['detMntIVA', 'mntIVA'])),
    ivaUC: nro(tomar(r, ['ivaUsoComun', 'detIvaUsoComun', 'detMntIvaUsoComun']) ?? campo(r, 'usocomun')),
    otros: nro(tomar(r, ['valorOtroImpuesto', 'detValorOtroImp', 'detMntOtrosImp']) ?? campo(r, 'otroimp')),
    total: nro(tomar(r, ['detMntTotal', 'mntTotal'])),
  };
}
export function mapVenta(r: Json) {
  const tipo = nro(tomar(r, ['rsmnTipoDocInteger', 'codTipoDoc', 'codigoTipoDoc', 'tipoDoc']) ?? campo(r, 'tipodocinteger'));
  return {
    tipo,
    docs: nro(tomar(r, ['rsmnTotDoc', 'totDoctos', 'totalDocumentos'])),
    exento: nro(tomar(r, ['rsmnMntExe', 'mntExento'])),
    neto: nro(tomar(r, ['rsmnMntNeto', 'mntNeto'])),
    iva: nro(tomar(r, ['rsmnMntIVA', 'mntIVA'])),
    total: nro(tomar(r, ['rsmnMntTotal', 'mntTotal'])),
    tipoTxt: txt(tomar(r, ['dcvNombreTipoDoc', 'descTipoDoc', 'descripcion'])).trim(),
  };
}

/* F29 propuesta del período: código 504 = remanente del mes anterior; 77 = remanente para el siguiente. */
async function f29Propuesta(jar: Jar, rut: { cuerpo: string; dv: string }, ptrib: string) {
  const env = await sdiPost(
    jar, '/propuestaf29ui/services/data/facadeAdapterService/getDeclaracionConCondicionesYTipoPropuesta',
    'cl.sii.sdi.lob.iva.propuestaf29.data.api.interfaces.FacadeAdapterService/getDeclaracionConCondicionesYTipoPropuesta',
    { rutContribuyente: rut.cuerpo, dv: rut.dv, formCodigo: '2', mes: ptrib.slice(4, 6), anno: ptrib.slice(0, 4) },
    'https://www4.sii.cl/propuestaf29ui/',
  );
  const d = env && env.data;
  if (!esObj(d)) return { remanenteAnt: null as number | null, remanenteSig: null as number | null, fuente: '', codigos: [] as F29Codigo[] };
  const lista = Array.isArray(d.listCodPropuestos) ? d.listCodPropuestos.filter(esObj) : [];
  const val = (cod: string): number | null => {
    const x = lista.find((c) => txt(c.codigo) === cod);
    return x && x.valor !== null && x.valor !== undefined && x.valor !== '' ? Math.round(Number(x.valor)) : null;
  };
  const codigos = lista.map((c) => {
    const crudo = c.valor;
    const num = crudo !== null && crudo !== undefined && crudo !== '' && isFinite(Number(crudo)) ? Math.round(Number(crudo)) : null;
    return {
      codigo: txt(c.codigo),
      valor: num,
      concepto: txt(tomar(c, ['concepto', 'descripcion', 'descripcionCorta', 'glosa', 'nombre', 'descripcionConcepto'])).trim(),
    };
  }).filter((x) => x.codigo);
  return { remanenteAnt: val('504'), remanenteSig: val('77'), fuente: 'SII · F29 propuesta', codigos };
}

export interface F29Codigo { codigo: string; valor: number | null; concepto: string }
export interface F29Resumen { remanenteAnt: number | null; remanenteSig: number | null; fuente: string; codigos?: F29Codigo[] }

/* Trae del SII las compras, las ventas y el remanente del F29 de un período AAAA-MM. */
export async function traerRcvDeSii(
  empresaRut: string,
  cred: { rut_usuario: string; clave_cif: string },
  empresaId: string,
  periodo: string,
): Promise<{ compras: ReturnType<typeof mapCompra>[]; ventas: ReturnType<typeof mapVenta>[]; f29: F29Resumen }> {
  const ep = rutPartes(empresaRut);
  if (!ep) throw new SiiError('El RUT de la empresa no es válido.', 'DATOS');
  const up = rutPartes(cred.rut_usuario);
  if (!up) throw new SiiError('El RUT guardado del usuario SII no es válido: vuelve a guardar las credenciales.', 'DATOS');
  let clave = '';
  try { clave = await descifrar(cred.clave_cif, empresaId); }
  catch { throw new SiiError('No se pudo leer la credencial guardada del SII: vuelve a escribir la Clave Tributaria en Administración → Empresas → Editar.', 'DATOS'); }

  const jar: Jar = new Map();
  await siiLogin(jar, up, clave);
  await demora(350);
  const ptrib = periodo.replace('-', '');
  const resumenCompra = await rcvResumen(jar, 'COMPRA', ptrib, ep);
  const tipos = new Set<string>();
  for (const r of resumenCompra) {
    const t = txt(tomar(r, ['rsmnTipoDocInteger', 'codTipoDoc', 'codigoTipoDoc', 'tipoDoc']));
    const d = nro(tomar(r, ['rsmnTotDoc', 'totDoctos', 'totalDocumentos']));
    if (/^\d+$/.test(t) && d > 0) tipos.add(t);
  }
  const compras: ReturnType<typeof mapCompra>[] = [];
  for (const t of [...tipos].sort()) {
    await demora(300);
    const det = await rcvDetalleCompra(jar, ptrib, ep, t);
    for (const r of det) compras.push(mapCompra(r, Number(t)));
  }
  await demora(300);
  const resumenVenta = await rcvResumen(jar, 'VENTA', ptrib, ep);
  const ventas = resumenVenta.map(mapVenta).filter((v) => v.tipo > 0 && (v.docs > 0 || v.total !== 0));

  // El F29 propuesta se consulta con la sesión del propio contribuyente.
  let f29: F29Resumen = { remanenteAnt: null, remanenteSig: null, fuente: '' };
  if (Number(up.cuerpo) === Number(ep.cuerpo)) {
    try { await demora(300); f29 = await f29Propuesta(jar, ep, ptrib); }
    catch { /* el remanente se toma del informe anterior o del remanente inicial */ }
  }
  try { await pedir(jar, 'https://zeusr.sii.cl/cgi_AUT2000/autTermino.cgi', { method: 'GET' }); } catch { /* ignora */ }
  return { compras, ventas, f29 };
}

/* Trae del SII el detalle de ventas del período (documento a documento, por tipo del resumen). */
export async function traerDetalleVentasDeSii(
  empresaRut: string,
  cred: { rut_usuario: string; clave_cif: string },
  empresaId: string,
  periodo: string,
): Promise<{ ventas: ReturnType<typeof mapVenta>[]; docs: Json[]; errores: string[] }> {
  const ep = rutPartes(empresaRut);
  if (!ep) throw new SiiError('El RUT de la empresa no es válido.', 'DATOS');
  const up = rutPartes(cred.rut_usuario);
  if (!up) throw new SiiError('El RUT guardado del usuario SII no es válido: vuelve a guardar las credenciales.', 'DATOS');
  let clave = '';
  try { clave = await descifrar(cred.clave_cif, empresaId); }
  catch { throw new SiiError('No se pudo leer la credencial guardada del SII: vuelve a escribir la Clave Tributaria en Administración → Empresas → Editar.', 'DATOS'); }
  const jar: Jar = new Map();
  await siiLogin(jar, up, clave);
  await demora(350);
  const ptrib = periodo.replace('-', '');
  const resumen = await rcvResumen(jar, 'VENTA', ptrib, ep);
  const ventas = resumen.map(mapVenta).filter((v) => v.tipo > 0 && (v.docs > 0 || v.total !== 0));
  const docs: Json[] = [];
  const errores: string[] = [];
  for (const v of ventas) {
    const t = String(v.tipo);
    if (v.tipo === 48) {
      // El RCV informa las boletas electrónicas como un solo total del mes (sin detalle por documento).
      docs.push({ tipo: 48, agregado: true, docs: v.docs, exento: v.exento, neto: v.neto, iva: v.iva, total: v.total, rut: '', razon: '', folio: '', fecha: '' });
      continue;
    }
    await demora(300);
    try {
      const det = await rcvDetalleVenta(jar, ptrib, ep, t);
      for (const r of det) docs.push({ ...mapCompra(r, Number(t)) });
    } catch (e) {
      errores.push(`${t}: ${(e as Error)?.message || 'sin detalle'}`);
    }
  }
  try { await pedir(jar, 'https://zeusr.sii.cl/cgi_AUT2000/autTermino.cgi', { method: 'GET' }); } catch { /* ignora */ }
  return { ventas, docs, errores };
}

/* ---- Estado de la declaración F29 (Consulta Integral F29 del SII) ----
   La Consulta Integral F29 (www4.sii.cl/sifmConsultaInternet) es una app GWT: se le habla con
   su sobre GWT-RPC getFoliosConsulta, que devuelve el folio, el estado (Vigente, Anulada…), las
   observaciones (SINOBS / CONOBS) y la fecha de presentación. El sobre lleva dos constantes que
   cambian cuando el SII recompila la app (permutación y hash de la política de serialización):
   si dejan de servir se leen de los archivos públicos de la app y se reintenta una vez.
   Si GWT no responde, se usa la consulta SDI getDeclaracionConEstados de propuestaf29ui, que
   informa si hay declaración vigente y su fecha (sin observaciones ni folio). */

export interface F29EstadoSii {
  declarado: boolean; estado: string; observaciones: string; folio: string; fecha: string; moneda: string;
  fuente: string; periodo: string; consultado: string;
}

const F29_GWT_BASE = 'https://www4.sii.cl/sifmConsultaInternet';
const F29_GWT_RUTA = 'svcConsulta';
const F29_GWT_IFACE = 'cl.sii.sdi.diii.sifmConsulta.web.client.consulta.service.SvcConsulta';
const GWT_ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$_';

export function gwtLong(n: number): string {
  if (!Number.isFinite(n) || n < 0) throw new Error('gwtLong: entero inválido.');
  if (n === 0) return 'A';
  let s = '', v = Math.floor(n);
  while (v > 0) { s = GWT_ALFABETO[v % 64] + s; v = Math.floor(v / 64); }
  return s;
}
export function gwtLongLeer(s: string): number {
  let v = 0;
  for (const ch of s) {
    const i = GWT_ALFABETO.indexOf(ch);
    if (i < 0) throw new Error('Long GWT inválido.');
    v = v * 64 + i;
  }
  return v;
}
export function sobreFoliosF29(rutCuerpo: string, periodo: number, hash: string): string {
  const rut = String(Number(rutCuerpo));
  return `7|0|21|${F29_GWT_BASE}/|${hash}|${F29_GWT_IFACE}|getFoliosConsulta|`
    + 'java.lang.String/2004016611|J|cl.sii.sdi.sifm.commons.to.parser.LogAuditoriaDTO/2405597199|'
    + 'IVAEXP|29|DPS|Internet|106|DIFM2008_SIFM|203|2|10.20.111.207|3600|'
    + 'java.lang.Integer/3438268394|C||java.util.HashMap/1797211028|'
    + '1|2|3|4|7|5|5|6|6|5|5|7|8|9|'
    + gwtLong(periodo) + '|' + gwtLong(Number(rutCuerpo)) + '|'
    + '10|11|7|12|13|14|15|15|16|17|18|' + rut + '|18|' + rut + '|19|20|21|0|';
}
/* Respuesta GWT //OK[...]: devuelve el stream de valores (índices resueltos a la tabla de strings). */
export function leerGwt(cuerpo: string): (number | string)[] {
  const t = cuerpo.trim();
  if (t.startsWith('//EX')) throw new Error('GWT: ' + t.slice(0, 200));
  if (!t.startsWith('//OK')) throw new Error('GWT no respondió //OK: ' + t.slice(0, 150));
  const arr = t.slice(4).trim().replace(/^\[/, '').replace(/\]$/, '');
  const iT = arr.indexOf('['), jT = arr.lastIndexOf(']');
  if (iT < 0 || jT < iT) throw new Error('GWT: respuesta sin tabla de strings.');
  const tabla = JSON.parse(arr.slice(iT, jT + 1)) as string[];
  const antes = arr.slice(0, iT).replace(/,\s*$/, '');
  const toks = antes ? antes.split(',').map((x) => x.trim()).filter(Boolean) : [];
  return toks.map((tok) => {
    if (tok.startsWith("'") && tok.endsWith("'")) return gwtLongLeer(tok.slice(1, -1));
    const n = Number(tok);
    if (!Number.isInteger(n)) return tok;
    if (n >= 1 && n <= tabla.length) return tabla[n - 1];
    return n;
  });
}
async function gwtConstantesF29(jar: Jar): Promise<{ permutacion: string; hash: string } | null> {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  try {
    const p1 = await pedir(jar, `${F29_GWT_BASE}/sifmConsulta.nocache.js`, { headers: { accept: '*/*' } });
    const nocache = await p1.res.text();
    const perms = [...new Set(nocache.match(/(?<![0-9A-Fa-f])[0-9A-F]{32}(?![0-9A-Fa-f])/g) || [])];
    for (const perm of perms.slice(0, 8)) {
      for (const ext of ['cache.js', 'cache.html']) {
        try {
          const rb = await pedir(jar, `${F29_GWT_BASE}/${perm}.${ext}`, { headers: { accept: '*/*' } });
          const bundle = await rb.res.text();
          if (!bundle || bundle.length < 500) continue;
          const refs = [`'${F29_GWT_RUTA}'`, `"${F29_GWT_RUTA}"`];
          for (const m of bundle.matchAll(new RegExp(`([A-Za-z_$][\\w$]*)=['"]${F29_GWT_RUTA}['"]`, 'g'))) refs.push(esc(m[1]));
          for (const ref of refs) {
            const mm = bundle.match(new RegExp(`(?<![\\w$])${ref}\\s*,\\s*['"]([0-9A-F]{32})['"]`));
            if (mm) return { permutacion: perm, hash: mm[1] };
          }
        } catch { /* siguiente permutación */ }
      }
    }
  } catch { /* app no disponible */ }
  return null;
}
async function f29EstadoPorGwt(jar: Jar, rutCuerpo: string, periodo: number): Promise<(number | string)[]> {
  let c = { permutacion: '2B652D623FCB54033FB7DD3635124407', hash: 'EAC02ECE1F11D7A35EBE0540E19D4C61' };
  const enviar = async (k: { permutacion: string; hash: string }) => {
    const r = await pedir(jar, `${F29_GWT_BASE}/${F29_GWT_RUTA}`, {
      method: 'POST',
      headers: {
        'content-type': 'text/x-gwt-rpc; charset=utf-8',
        'x-gwt-permutation': k.permutacion,
        'x-gwt-module-base': `${F29_GWT_BASE}/`,
        origin: 'https://www4.sii.cl',
        referer: `${F29_GWT_BASE}/index.html?dest=cifxx&form=29`,
        accept: '*/*',
      },
      body: sobreFoliosF29(rutCuerpo, periodo, k.hash),
    });
    return await r.res.text();
  };
  const texto = await enviar(c);
  try { return leerGwt(texto); }
  catch (e) {
    const msg = String((e as Error)?.message || '') + ' ' + texto.slice(0, 300);
    if (!/IncompatibleRemoteServiceException/i.test(msg)) throw e;
    const nuevas = await gwtConstantesF29(jar);
    if (!nuevas) throw e;
    c = nuevas;
    return leerGwt(await enviar(c));
  }
}
export function extraerEstadoF29(stream: (number | string)[]) {
  const iFolios: number[] = [];
  stream.forEach((v, i) => { if (typeof v === 'number' && v >= 1_000_000_000 && v <= 9_999_999_999) iFolios.push(i); });
  const base = { declarado: false, estado: '', observaciones: '', folio: '', fecha: '', moneda: '' };
  if (!iFolios.length) return base;
  const folio = stream[iFolios[0]] as number;
  const buscar = (re: RegExp) => stream.find((v): v is string => typeof v === 'string' && re.test(v)) || '';
  return {
    declarado: true,
    estado: buscar(/^(Vigente|Anulada|Reemplazada|No Vigente)$/i),
    observaciones: buscar(/^(SINOBS|CONOBS|OBS)/),
    folio: String(folio),
    fecha: buscar(/^\d{2}\/\d{2}\/\d{4}$/),
    moneda: buscar(/^(CLP|USD)$/),
  };
}
async function f29EstadoPorRest(jar: Jar, ep: { cuerpo: string; dv: string }, periodo: string) {
  const env = await sdiPost(
    jar,
    '/propuestaf29ui/services/data/facadeAdapterService/getDeclaracionConEstados',
    'cl.sii.sdi.lob.iva.propuestaf29.data.api.interfaces.FacadeAdapterService/getDeclaracionConEstados',
    { rut: ep.cuerpo, dv: ep.dv, formId: '2', mes: periodo.slice(4, 6), anno: periodo.slice(0, 4) },
    'https://www4.sii.cl/propuestaf29ui/',
  );
  const errs = Array.isArray(env?.errors) ? (env.errors as Json[]).filter(esObj) : [];
  if (errs.length) throw new SiiError(txt(errs[0]?.descripcion) || 'El SII rechazó la consulta del estado del F29.', 'SII');
  const filas = (Array.isArray(env?.data) ? (env.data as unknown[]) : []).filter(esObj);
  const vig = filas.find((f) => /^\s*vigente\s*$/i.test(txt(f.estado)));
  if (!vig) return { declarado: false, estado: '', observaciones: '', folio: '', fecha: '', moneda: '' };
  const fm = txt(vig.declFechaCreacion).match(/\d{2}[\/-]\d{2}[\/-]\d{4}/);
  return {
    declarado: true,
    estado: txt(vig.estado).trim(),
    observaciones: '',
    folio: txt(tomar(vig, ['folio', 'declFolio', 'numFolio'])).trim(),
    fecha: fm ? fm[0].replace(/-/g, '/') : '',
    moneda: txt(vig.moneda).trim(),
  };
}

/* Consulta el estado del F29 de un período AAAA-MM en el portal del SII. */
export async function traerEstadoF29DeSii(
  empresaRut: string,
  cred: { rut_usuario: string; clave_cif: string },
  empresaId: string,
  periodo: string,
): Promise<F29EstadoSii> {
  const ep = rutPartes(empresaRut);
  if (!ep) throw new SiiError('El RUT de la empresa no es válido.', 'DATOS');
  const up = rutPartes(cred.rut_usuario);
  if (!up) throw new SiiError('El RUT guardado del usuario SII no es válido: vuelve a guardar las credenciales.', 'DATOS');
  let clave = '';
  try { clave = await descifrar(cred.clave_cif, empresaId); }
  catch { throw new SiiError('No se pudo leer la credencial guardada del SII: vuelve a escribir la Clave Tributaria en Administración → Empresas → Editar.', 'DATOS'); }
  const jar: Jar = new Map();
  await siiLogin(jar, up, clave);
  try {
    const ptrib = periodo.replace('-', '');
    let r: { declarado: boolean; estado: string; observaciones: string; folio: string; fecha: string; moneda: string } | null = null;
    let fuente = '';
    // La Consulta Integral es session-RUT: solo se intenta si la sesión es del mismo RUT de la empresa.
    if (Number(up.cuerpo) === Number(ep.cuerpo)) {
      try {
        await demora(300);
        r = extraerEstadoF29(await f29EstadoPorGwt(jar, ep.cuerpo, Number(ptrib)));
        fuente = 'Consulta Integral F29';
      } catch { r = null; }
    }
    if (!r) {
      await demora(300);
      r = await f29EstadoPorRest(jar, ep, ptrib);
      fuente = 'Estado de la declaración F29';
    }
    return { ...r, fuente, periodo, consultado: new Date().toISOString() };
  } finally {
    try { await pedir(jar, 'https://zeusr.sii.cl/cgi_AUT2000/autTermino.cgi', { method: 'GET' }); } catch { /* ignora */ }
  }
}

/* ---- Boletas de honorarios electrónicas recibidas (loa.sii.cl, CGI con mapas JS incrustados) ---- */

export interface BheBoleta {
  folio: string; fecha: string; rut: string; nombre: string;
  bruto: number; liquido: number; ret: number; estado: string; anulada: boolean; codBarras: string;
}

/* Replica en el servidor las asignaciones literales de un mapa JS incrustado (xml_values,
   arr_informe_mensual) sin ejecutar la página: cadenas, formatMiles('n') y números simples. */
function leerMapaInline(html: string, nombre: string): Record<string, string> | null {
  const declarado = new RegExp(`\\b${nombre}\\s*=\\s*new\\s+Array\\s*\\(`).test(html);
  const out: Record<string, string> = {};
  let asignado = false;
  const re = new RegExp(`\\b${nombre}\\s*\\[\\s*(['"])([^'"]*)\\1\\s*\\]\\s*(\\+?)=(?!=)\\s*`, 'g');
  const FIN = '[ \\t]*(?:;|\\r?\\n|$)';
  const COMILLA = new RegExp('^([\'"])((?:\\\\.|(?!\\1)[^\\\\])*)\\1' + FIN);
  const MILES = new RegExp('^formatMiles\\(\\s*([\'"])(-?\\d+)\\1\\s*(?:,[^()]*)?\\)' + FIN);
  const NUM = new RegExp('^(-?\\d+(?:\\.\\d+)?)' + FIN);
  const literal = (rhs: string): string | undefined => {
    const q = COMILLA.exec(rhs); if (q) return (q[2] ?? '').replace(/\\(.)/g, '$1');
    const m = MILES.exec(rhs); if (m) return m[2];
    const n = NUM.exec(rhs); if (n) return n[1];
    return undefined;
  };
  for (let m = re.exec(html); m !== null; m = re.exec(html)) {
    asignado = true;
    const key = m[2] ?? '';
    const valor = literal(html.slice(re.lastIndex, re.lastIndex + 2048));
    if (m[3] !== '+') { if (valor === undefined) delete out[key]; else out[key] = valor; continue; }
    const base = out[key];
    if (base !== undefined && /^-?\d+$/.test(base) && valor !== undefined && /^-?\d+$/.test(valor)) out[key] = String(Number(base) + Number(valor));
    else delete out[key];
  }
  return declarado || asignado ? out : null;
}

export async function traerBheRecibidasDeSii(
  empresaRut: string,
  cred: { rut_usuario: string; clave_cif: string },
  empresaId: string,
  periodo: string,
): Promise<{ boletas: BheBoleta[]; totales: Json; total: number | null }> {
  const ep = rutPartes(empresaRut);
  if (!ep) throw new SiiError('El RUT de la empresa no es válido.', 'DATOS');
  const up = rutPartes(cred.rut_usuario);
  if (!up) throw new SiiError('El RUT guardado del usuario SII no es válido: vuelve a guardar las credenciales.', 'DATOS');
  if (Number(up.cuerpo) !== Number(ep.cuerpo)) {
    throw new SiiError('Las boletas de honorarios solo se pueden consultar con la Clave Tributaria del propio contribuyente (no sirve un mandatario).', 'SII');
  }
  let clave = '';
  try { clave = await descifrar(cred.clave_cif, empresaId); }
  catch { throw new SiiError('No se pudo leer la credencial guardada del SII: vuelve a escribir la Clave Tributaria en Administración → Empresas → Editar.', 'DATOS'); }
  const jar: Jar = new Map();
  await siiLogin(jar, up, clave);
  await demora(300);
  const [anio, mes] = periodo.split('-');
  const boletas: BheBoleta[] = [];
  const vistos = new Set<string>();
  let total: number | null = null;
  let totales: Json = {};
  try {
    for (let pagina = 0; pagina < 60; pagina++) {
      if (pagina > 0) await demora(300);
      const url = `https://loa.sii.cl/cgi_IMT/TMBCOC_InformeMensualBheRec.cgi?cbanoinformemensual=${anio}&cbmesinformemensual=${mes}&rut_arrastre=${Number(ep.cuerpo)}&dv_arrastre=${ep.dv}&pagina_solicitada=${pagina}`;
      const r = await pedir(jar, url, { method: 'GET', headers: { accept: 'text/html,application/xhtml+xml' } });
      if (/zeusr\.sii\.cl|InicioAutenticacion/i.test(r.finalUrl)) throw new SiiError('La sesión del SII no quedó activa: revisa la Clave Tributaria.', 'SII');
      const crudo = new Uint8Array(await r.res.arrayBuffer());
      const html = new TextDecoder('iso-8859-1').decode(crudo);
      const meta = leerMapaInline(html, 'xml_values');
      if (!meta) throw new SiiError('El SII no entregó el informe de boletas de honorarios del período. Verifica la sesión y el período.', 'SII');
      if (pagina === 0) {
        total = meta['total_boletas'] !== undefined && meta['total_boletas'] !== '' ? nro(meta['total_boletas']) : null;
        totales = {
          honorarios: nro(meta['suma_honorarios']), retencionReceptor: nro(meta['suma_retencion_receptor']),
          liquido: nro(meta['suma_liquido']),
        };
      }
      const filas = leerMapaInline(html, 'arr_informe_mensual') || {};
      const porFila = new Map<number, Json>();
      for (const [k, v] of Object.entries(filas)) {
        const mm = /^(.+)_(\d+)$/.exec(k);
        if (!mm) continue;
        const i = Number(mm[2]);
        const o = porFila.get(i) || {};
        o[mm[1]] = v;
        porFila.set(i, o);
      }
      let nuevas = 0;
      for (const [, row] of [...porFila.entries()].sort((a, b) => a[0] - b[0])) {
        const folio = txt(row.nroboleta).trim();
        const rut = (txt(row.rutemisor).replace(/\D/g, '').replace(/^0+/, '') || '') + txt(row.dvemisor).trim().toUpperCase();
        const key = `${folio}|${rut}`;
        if (vistos.has(key)) continue;
        vistos.add(key);
        const estado = txt(row.estado).trim().toUpperCase();
        boletas.push({
          folio, fecha: fechaDmy(row.fecha_boleta), rut, nombre: txt(row.nombre_emisor).trim(),
          bruto: nro(row.totalhonorarios), liquido: nro(row.honorariosliquidos), ret: nro(row.retencion_receptor),
          estado, anulada: estado === 'S', codBarras: txt(row.codigobarras).trim(),
        });
        nuevas++;
      }
      if (total !== null && boletas.length >= total) break;
      if (nuevas === 0) break;
    }
  } finally {
    try { await pedir(jar, 'https://zeusr.sii.cl/cgi_AUT2000/autTermino.cgi', { method: 'GET' }); } catch { /* ignora */ }
  }
  return { boletas, totales, total };
}

/* ---- PDF de documentos desde los portales del SII ---- */

export interface PdfDocSii {
  tipoDoc: 'compra' | 'venta' | 'honorario';
  folio: string;
  rut: string;
  fecha: string;
  codBarras?: string;
}

const MIPE = 'https://www1.sii.cl/cgi-bin/Portal001';
const BHE_PDF = 'https://loa.sii.cl/cgi_IMT/TMBCOT_ConsultaBoletaPdf.cgi';
const esPdf = (u8: Uint8Array): boolean => u8.length > 4 && u8[0] === 0x25 && u8[1] === 0x50 && u8[2] === 0x44 && u8[3] === 0x46;
const soloDig = (s: unknown): string => String(s ?? '').replace(/\D/g, '');

/* Filas del listado MIPYME (documentos recibidos o emitidos): cada fila con enlace al detalle
   trae su CODIGO y las celdas de la tabla ya sin HTML. */
function filasMipe(html: string): Array<{ codigo: string; celdas: string[] }> {
  const limpiar = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&aacute;/g, 'á').replace(/&eacute;/g, 'é').replace(/&iacute;/g, 'í').replace(/&oacute;/g, 'ó').replace(/&uacute;/g, 'ú').replace(/&ntilde;/g, 'ñ').replace(/\s+/g, ' ').trim();
  const out: Array<{ codigo: string; celdas: string[] }> = [];
  for (const f of html.matchAll(/<tr[\s\S]*?<\/tr>/gi)) {
    const codigo = /[?&]CODIGO=(\d+)/.exec(f[0])?.[1] || '';
    if (!codigo) continue;
    const celdas = [...f[0].matchAll(/<td[^>]*>([\s\S]*?)(?=<\/td>|<td)/gi)].map((c) => limpiar(c[1]));
    out.push({ codigo, celdas });
  }
  return out;
}

/* GET a una página del portal con reintentos si el SII responde un error pasajero. */
async function pedirPortal(jar: Jar, url: string, referer: string): Promise<{ res: Response; bytes: Uint8Array; finalUrl: string }> {
  let ultimo: { res: Response; bytes: Uint8Array; finalUrl: string } | null = null;
  for (let intento = 0; intento < 3; intento++) {
    if (intento > 0) await demora(1500 * intento);
    const r = await pedir(jar, url, { method: 'GET', headers: { accept: 'text/html,application/xhtml+xml', referer } });
    const bytes = new Uint8Array(await r.res.arrayBuffer());
    ultimo = { res: r.res, bytes, finalUrl: r.finalUrl };
    const inicio = new TextDecoder('iso-8859-1').decode(bytes.slice(0, 4000));
    const pasajero = r.res.status >= 500 || /Por el momento no se puede responder|Error al contribuyente/i.test(inicio);
    if (!pasajero) return ultimo;
  }
  return ultimo!;
}

/* ¿El texto (valor de una opción o etiqueta) corresponde al RUT de la empresa? */
function calzaRut(texto: string, ep: { cuerpo: string; dv: string }): boolean {
  const s = String(texto || '');
  const full = (ep.cuerpo + ep.dv).toUpperCase();
  const d = soloDig(s);
  if (!d) return false;
  const quitar = (x: string) => x.replace(/^0+/, '');
  if (d === full || quitar(d) === quitar(full) || d === ep.cuerpo) return true;
  const m = /(\d{1,3}(?:\.?\d{3})+)\s*-?\s*([\dkK])/.exec(s);
  if (m) return quitar(soloDig(m[1]) + m[2].toUpperCase()) === quitar(full);
  return false;
}

function avisoDePagina(html: string): string {
  const m = /alert\('([\s\S]*?)'\)/i.exec(html);
  return (m ? m[1] : html).replace(/\\n/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

/* Entra a la opción del portal MIPYME (1 recibidos, 2 emitidos). El SII deja pasar directo
   cuando la sesión es del propio contribuyente; si es de una persona autorizada (representante
   legal) muestra la lista de empresas y hay que elegir la de esta empresa con un POST. Si el
   SII rechaza el RUT de la empresa en este portal, lanza un aviso claro. */
async function prepararMipe(jar: Jar, ep: { cuerpo: string; dv: string }, opcion: 1 | 2): Promise<void> {
  const selUrl = `${MIPE}/mipeSelEmpresa.cgi?DESDE_DONDE_URL=OPCION%3D${opcion}%26TIPO%3D4`;
  const r = await pedir(jar, selUrl, { method: 'GET', headers: { accept: 'text/html,application/xhtml+xml' } });
  const html = new TextDecoder('iso-8859-1').decode(new Uint8Array(await r.res.arrayBuffer()));
  if (/no es posible hacerlo con el/i.test(html) && /RUT y Clave/i.test(html)) {
    throw new SiiError('El SII no permite ver los PDF con el RUT de la empresa. En Administración → Empresas → Editar, en el bloque Credenciales SII para PDF de documentos, guarda el RUT y la Clave Tributaria de una persona autorizada (representante legal) de la empresa.', 'REPRESENTANTE');
  }
  if (/mipeAdminDocs(Rcp|Emi)\.cgi/i.test(html) || /mipeLaunchPage\.cgi/i.test(r.finalUrl)) return;
  const form = /<form[^>]*>[\s\S]*?<\/form>/i.exec(html)?.[0] || '';
  if (!form) {
    const t = avisoDePagina(html).slice(0, 200);
    throw new SiiError(t ? `El SII no dejó entrar al portal de facturación gratuita: ${t}` : 'El SII no dejó entrar al portal de facturación gratuita.', 'SII');
  }
  const action = /action=["']?([^"'\s>]+)/i.exec(form)?.[1] || '/cgi-bin/Portal001/mipeSelEmpresa.cgi';
  const campos = new Map<string, string>();
  for (const m of form.matchAll(/<input[^>]*>/gi)) {
    const nom = /name=["']?([^"'\s>]*)/i.exec(m[0])?.[1] || '';
    const val = /value=["']?([^"' >]*)/i.exec(m[0])?.[1] || '';
    const tipo = /type=["']?([^"'\s>]*)/i.exec(m[0])?.[1]?.toLowerCase() || '';
    if (!nom || tipo === 'submit' || tipo === 'button' || tipo === 'image') continue;
    campos.set(nom, val);
  }
  let elegido: { campo: string; valor: string } | null = null;
  for (const sel of form.matchAll(/<select[^>]*name=["']?([^"'\s>]*)[^>]*>([\s\S]*?)<\/select>/gi)) {
    const nom = sel[1];
    const ops = [...sel[2].matchAll(/<option[^>]*value=["']?([^"' >]*)[^>]*>([^<]*)</gi)].map((o) => ({ v: o[1].trim(), t: o[2].trim() }));
    const hit = ops.find((o) => calzaRut(o.v, ep) || calzaRut(o.t, ep));
    if (hit) { elegido = { campo: nom, valor: hit.v }; break; }
    if (ops.length && !campos.has(nom)) campos.set(nom, ops[0].v);
  }
  if (!elegido) {
    for (const m of form.matchAll(/<input[^>]*>/gi)) {
      const nom = /name=["']?([^"'\s>]*)/i.exec(m[0])?.[1] || '';
      const val = /value=["']?([^"' >]*)/i.exec(m[0])?.[1] || '';
      const tipo = /type=["']?([^"'\s>]*)/i.exec(m[0])?.[1]?.toLowerCase() || '';
      if (nom && tipo !== 'hidden' && calzaRut(val, ep)) { elegido = { campo: nom, valor: val }; break; }
    }
  }
  if (!elegido && campos.has('RUT_EMP') && calzaRut(campos.get('RUT_EMP') || '', ep)) {
    elegido = { campo: 'RUT_EMP', valor: campos.get('RUT_EMP') || '' };
  }
  if (!elegido) {
    elegido = { campo: 'RUT_EMP', valor: `${ep.cuerpo}-${ep.dv}` };
  }
  campos.set(elegido.campo, elegido.valor);
  const destino = action.startsWith('http') ? action : new URL(action, 'https://www1.sii.cl').toString();
  const body = [...campos.entries()].map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  await demora(400);
  const post = await pedir(jar, destino, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://www1.sii.cl', referer: selUrl, accept: 'text/html,application/xhtml+xml' }, body,
  });
  const ph = new TextDecoder('iso-8859-1').decode(new Uint8Array(await post.res.arrayBuffer()));
  if (/no es posible hacerlo con el/i.test(ph) && /RUT y Clave/i.test(ph)) {
    throw new SiiError('El SII no permite ver los PDF con el RUT de la empresa. En Administración → Empresas → Editar, en el bloque Credenciales SII para PDF de documentos, guarda el RUT y la Clave Tributaria de una persona autorizada (representante legal) de la empresa.', 'REPRESENTANTE');
  }
  await demora(500);
}

/* Busca el documento en el listado del portal de facturación gratuita (MIPYME) del mes de su
   fecha y devuelve su PDF. opcion 1 = documentos recibidos (compras), 2 = emitidos (ventas). */
async function pdfMipe(jar: Jar, ep: { cuerpo: string; dv: string }, opcion: 1 | 2, p: PdfDocSii): Promise<Uint8Array> {
  const refLanzador = `${MIPE}/mipeLaunchPage.cgi?OPCION=${opcion}&TIPO=4`;
  await prepararMipe(jar, ep, opcion);
  await demora(600);
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(p.fecha) ? p.fecha : '';
  let desde = '', hasta = '';
  if (fecha) {
    const [yy, mm] = fecha.split('-');
    desde = `${yy}-${mm}-01`;
    hasta = `${yy}-${mm}-${String(new Date(Number(yy), Number(mm), 0).getDate()).padStart(2, '0')}`;
  }
  const folio = String(p.folio || '').trim();
  const rut = soloDig(p.rut);
  const cgi = opcion === 1 ? 'mipeAdminDocsRcp.cgi' : 'mipeAdminDocsEmi.cgi';
  const campoRut = opcion === 1 ? 'RUT_EMI' : 'RUT_RECP';
  for (let pag = 1; pag <= 15; pag++) {
    const q = new URLSearchParams({ [campoRut]: '', FOLIO: '', RZN_SOC: '', FEC_DESDE: desde, FEC_HASTA: hasta, TPO_DOC: '', ESTADO: '', ORDEN: '', NUM_PAG: String(pag) });
    const r = await pedirPortal(jar, `${MIPE}/${cgi}?${q.toString()}`, refLanzador);
    const html = new TextDecoder('iso-8859-1').decode(r.bytes);
    if (/zeusr\.sii\.cl|InicioAutenticacion/i.test(r.finalUrl)) {
      throw new SiiError('La sesión del SII no quedó activa: revisa la Clave Tributaria.', 'SII');
    }
    const filas = filasMipe(html);
    if (!filas.length) break;
    const hit = filas.find((f) => f.celdas.some((c) => c.trim() === folio) && (!rut || f.celdas.some((c) => {
      const d = soloDig(c);
      return !!d && (d === rut || d.replace(/^0+/, '') === rut.replace(/^0+/, ''));
    })));
    if (hit) {
      await demora(400);
      const rp = await pedir(jar, `${MIPE}/mipeShowPdf.cgi?CODIGO=${hit.codigo}`, { method: 'GET', headers: { accept: 'application/pdf,*/*', referer: refLanzador } });
      const bytes = new Uint8Array(await rp.res.arrayBuffer());
      if (esPdf(bytes)) return bytes;
      throw new SiiError('El SII no entregó el PDF de este documento. Intenta más tarde o descárgalo desde el sistema del proveedor.', 'SII');
    }
    if (filas.length < 100) break;
    await demora(700);
  }
  throw new SiiError('El SII no tiene este documento en el portal de facturación gratuita. Puede ser un documento que ese portal no publica; descárgalo desde el sistema del proveedor.', 'NO_ENCONTRADO');
}

/* PDF de una boleta de honorarios recibida: se pide por su código de barras al CGI del portal
   de boletas (loa.sii.cl). El origen RECIBIDOS es obligatorio; sin él el SII niega el archivo. */
async function pdfBhe(jar: Jar, p: PdfDocSii): Promise<Uint8Array> {
  const cod = String(p.codBarras || '').trim();
  if (!/^[0-9A-Za-z]{20}$/.test(cod)) {
    throw new SiiError('La boleta no tiene el código de barras del SII: vuelve a traer las boletas del mes.', 'DATOS');
  }
  const url = `${BHE_PDF}?txt_codigobarras=${encodeURIComponent(cod)}&veroriginal=si&origen=RECIBIDOS`;
  await demora(300);
  const r = await pedir(jar, url, { method: 'GET', headers: { accept: 'application/pdf,*/*', referer: 'https://loa.sii.cl/cgi_IMT/TMBCOC_InformeMensualBheRec.cgi' } });
  const bytes = new Uint8Array(await r.res.arrayBuffer());
  if (esPdf(bytes)) return bytes;
  const html = new TextDecoder('iso-8859-1').decode(bytes);
  const bloque = /Sr\. Contribuyente:([\s\S]*?)<\/table>/i.exec(html)?.[1];
  const msg = bloque ? bloque.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() : '';
  throw new SiiError(msg ? `El SII no entregó el PDF de la boleta: ${msg}` : 'El SII no devolvió un PDF de la boleta de honorarios.', 'SII');
}

export async function bajarPdfDeSii(
  empresaRut: string,
  cred: { rut_usuario: string; clave_cif: string },
  empresaId: string,
  p: PdfDocSii,
): Promise<{ bytes: Uint8Array; nombre: string }> {
  const ep = rutPartes(empresaRut);
  if (!ep) throw new SiiError('El RUT de la empresa no es válido.', 'DATOS');
  const up = rutPartes(cred.rut_usuario);
  if (!up) throw new SiiError('El RUT guardado del usuario SII no es válido: vuelve a guardar las credenciales.', 'DATOS');
  let clave = '';
  try { clave = await descifrar(cred.clave_cif, empresaId); }
  catch { throw new SiiError('No se pudo leer la credencial guardada del SII: vuelve a escribir la Clave Tributaria en Administración → Empresas → Editar.', 'DATOS'); }
  const jar: Jar = new Map();
  await siiLogin(jar, up, clave);
  let bytes: Uint8Array;
  let nombre: string;
  const rutNom = soloDig(p.rut) || ep.cuerpo;
  const folioNom = String(p.folio || '').replace(/[^0-9A-Za-z_-]/g, '').slice(0, 30) || 'sin_folio';
  try {
    if (p.tipoDoc === 'honorario') {
      if (Number(up.cuerpo) !== Number(ep.cuerpo)) {
        throw new SiiError('Las boletas de honorarios solo se pueden consultar con la Clave Tributaria del propio contribuyente (no sirve un mandatario).', 'SII');
      }
      bytes = await pdfBhe(jar, p);
      nombre = `boleta_honorarios_${folioNom}_${rutNom}.pdf`;
    } else {
      bytes = await pdfMipe(jar, ep, p.tipoDoc === 'compra' ? 1 : 2, p);
      nombre = `documento_${p.tipoDoc}_${folioNom}_${rutNom}.pdf`;
    }
  } finally {
    try { await pedir(jar, 'https://zeusr.sii.cl/cgi_AUT2000/autTermino.cgi', { method: 'GET' }); } catch { /* ignora */ }
  }
  return { bytes, nombre };
}
