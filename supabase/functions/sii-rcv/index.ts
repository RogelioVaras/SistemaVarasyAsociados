// Función de Supabase: conexión con el SII para el Informe de IVA.
//
// Acciones (POST JSON con el JWT del usuario de la app):
//   { accion: 'guardar', empresaId, rutUsuario, clave }  → guarda la Clave Tributaria cifrada (dueño)
//   { accion: 'borrar',  empresaId }                     → borra la credencial (dueño)
//   { accion: 'estado',  empresaId }                     → { guardado, usuario }
//   { accion: 'rcv',     empresaId, periodo: 'AAAA-MM' } → compras, ventas, remanente del F29
//
// La Clave Tributaria nunca se devuelve a la app: se cifra con AES-GCM (secreto SII_CLAVE_CIFRADO)
// y solo se descifra en memoria para iniciar sesión en zeusr.sii.cl. La tabla sii_credenciales
// no tiene políticas RLS: solo la clave de servicio de esta función puede leerla.
//
// El acceso al SII replica el contrato observado: GET de la página de ingreso (cookies F5),
// POST del formulario (sin captcha ni CSRF) y llamadas JSON al portal del RCV y del F29.
// Una sola sesión por consulta, con pausas cortas entre llamadas y cierre al final.

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const LOGIN_PAGE = 'https://zeusr.sii.cl/AUT2000/InicioAutenticacion/IngresoRutClave.html';
const LOGIN_POST = 'https://zeusr.sii.cl/cgi_AUT2000/CAutInicio.cgi';
const DESTINO = 'https://misiir.sii.cl/cgi_misii/siihome.cgi';
const PORTAL = 'https://www4.sii.cl';
const WRONG_CLAVE = '01.01.203.500.720.20';

class SiiError extends Error {
  codigo: string;
  constructor(message: string, codigo = 'SII') {
    super(message);
    this.codigo = codigo;
  }
}
const demora = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/* ---- RUT y utilidades ---- */

function rutPartes(valor: string): { cuerpo: string; dv: string; conPuntos: string } | null {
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

type Json = Record<string, unknown>;
const esObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v);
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
async function cifrar(texto: string, empresaId: string): Promise<string> {
  const k = await llaveCifrado();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(empresaId) },
    k, new TextEncoder().encode(texto),
  );
  return `v1.${b64(iv)}.${b64(new Uint8Array(ct))}`;
}
async function descifrar(valor: string, empresaId: string): Promise<string> {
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

const base = () => Deno.env.get('SUPABASE_URL') || '';
const srv = () => Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const anon = () => Deno.env.get('SUPABASE_ANON_KEY') || '';
const cabSrv = () => ({ apikey: srv(), Authorization: `Bearer ${srv()}`, 'Content-Type': 'application/json' });

async function usuarioDe(req: Request): Promise<{ id: string } | null> {
  const auth = req.headers.get('Authorization') || '';
  if (!auth) return null;
  const r = await fetch(`${base()}/auth/v1/user`, { headers: { apikey: anon(), Authorization: auth } });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? { id: String(u.id) } : null;
}
async function rolEn(empresaId: string, userId: string): Promise<string | null> {
  const q = `${base()}/rest/v1/miembros?empresa_id=eq.${encodeURIComponent(empresaId)}&user_id=eq.${encodeURIComponent(userId)}&select=rol`;
  const r = await fetch(q, { headers: cabSrv() });
  if (!r.ok) return null;
  const rows = await r.json();
  return Array.isArray(rows) && rows[0] ? String(rows[0].rol) : null;
}
async function leerEmpresa(empresaId: string): Promise<{ rut: string; razon: string } | null> {
  const path = encodeURIComponent(`empresas/${empresaId}`);
  const r = await fetch(`${base()}/rest/v1/documentos?path=eq.${path}&select=data`, { headers: cabSrv() });
  if (!r.ok) return null;
  const rows = await r.json();
  const d = Array.isArray(rows) && rows[0] && rows[0].data;
  if (!d) return null;
  return { rut: txt(d.rut), razon: txt(d.razon) };
}
async function leerCred(empresaId: string): Promise<{ rut_usuario: string; clave_cif: string } | null> {
  const r = await fetch(`${base()}/rest/v1/sii_credenciales?empresa_id=eq.${encodeURIComponent(empresaId)}&select=rut_usuario,clave_cif`, { headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron leer las credenciales del SII.');
  const rows = await r.json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}
async function guardarCred(empresaId: string, rutUsuario: string, claveCif: string, userId: string): Promise<void> {
  const r = await fetch(`${base()}/rest/v1/sii_credenciales?on_conflict=empresa_id`, {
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
async function borrarCred(empresaId: string): Promise<void> {
  const r = await fetch(`${base()}/rest/v1/sii_credenciales?empresa_id=eq.${encodeURIComponent(empresaId)}`, { method: 'DELETE', headers: cabSrv() });
  if (!r.ok) throw new Error('No se pudieron borrar las credenciales.');
}

/* ---- Cliente HTTP del SII con cookies ---- */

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

function mapCompra(r: Json, tipo: number) {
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
function mapVenta(r: Json) {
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
  if (!esObj(d)) return { remanenteAnt: null as number | null, remanenteSig: null as number | null, fuente: '' };
  const lista = Array.isArray(d.listCodPropuestos) ? d.listCodPropuestos.filter(esObj) : [];
  const val = (cod: string): number | null => {
    const x = lista.find((c) => txt(c.codigo) === cod);
    return x && x.valor !== null && x.valor !== undefined && x.valor !== '' ? Math.round(Number(x.valor)) : null;
  };
  return { remanenteAnt: val('504'), remanenteSig: val('77'), fuente: 'SII · F29 propuesta' };
}

/* ---- Manejador HTTP ---- */

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, mensaje: 'Método no permitido.' });
  if (!base() || !srv() || !anon()) return json({ ok: false, mensaje: 'Falta configuración del servidor.' }, 500);

  const user = await usuarioDe(req);
  if (!user) return json({ ok: false, codigo: '401', mensaje: 'Inicia sesión para usar la conexión con el SII.' }, 401);

  let body: any = null;
  try { body = await req.json(); } catch { return json({ ok: false, mensaje: 'Faltan datos.' }); }
  const empresaId = String(body?.empresaId || '').trim();
  if (!empresaId) return json({ ok: false, mensaje: 'Falta la empresa.' });
  const rol = await rolEn(empresaId, user.id);
  if (!rol) return json({ ok: false, mensaje: 'No tienes acceso a esta empresa.' }, 403);

  const accion = String(body?.accion || '');

  if (accion === 'estado') {
    try {
      const c = await leerCred(empresaId);
      return json({ ok: true, guardado: !!c, usuario: c ? c.rut_usuario : '' });
    } catch (e) {
      return json({ ok: false, mensaje: (e as any)?.message || 'No se pudo consultar la credencial.' });
    }
  }

  if (accion === 'guardar') {
    if (rol !== 'dueno') return json({ ok: false, mensaje: 'Solo el dueño de la empresa puede guardar las credenciales del SII.' });
    const partes = rutPartes(String(body?.rutUsuario || ''));
    if (!partes) return json({ ok: false, mensaje: 'El RUT del usuario SII no es válido: revisa el número y el dígito verificador.' });
    const clave = String(body?.clave || '').trim();
    if (!clave) return json({ ok: false, mensaje: 'Falta la Clave Tributaria del SII.' });
    try {
      const cif = await cifrar(clave, empresaId);
      await guardarCred(empresaId, `${partes.cuerpo}-${partes.dv}`, cif, user.id);
      return json({ ok: true, usuario: `${partes.cuerpo}-${partes.dv}` });
    } catch (e) {
      return json({ ok: false, mensaje: (e as any)?.message || 'No se pudieron guardar las credenciales.' });
    }
  }

  if (accion === 'borrar') {
    if (rol !== 'dueno') return json({ ok: false, mensaje: 'Solo el dueño de la empresa puede borrar las credenciales del SII.' });
    try { await borrarCred(empresaId); return json({ ok: true }); }
    catch (e) { return json({ ok: false, mensaje: (e as any)?.message || 'No se pudieron borrar las credenciales.' }); }
  }

  if (accion === 'rcv') {
    if (rol !== 'dueno' && rol !== 'editor') return json({ ok: false, mensaje: 'Solo el dueño o un editor de la empresa puede consultar el SII.' });
    const periodo = String(body?.periodo || '');
    const m = periodo.match(/^(\d{4})-(\d{2})$/);
    if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return json({ ok: false, mensaje: 'El período debe tener la forma AAAA-MM.' });
    if (periodo < '2017-08') return json({ ok: false, mensaje: 'El SII lleva el RCV desde agosto de 2017.' });
    const hoyYm = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);
    if (periodo > hoyYm) return json({ ok: false, mensaje: 'Ese período todavía no termina; elige el mes en curso o uno anterior.' });

    const cred = await leerCred(empresaId).catch(() => null);
    if (!cred) return json({ ok: false, codigo: 'SIN_CREDENCIALES', mensaje: 'Primero guarda las credenciales del SII en Administración → Empresas → Editar.' });
    const empresa = await leerEmpresa(empresaId);
    if (!empresa) return json({ ok: false, mensaje: 'No se encontró la empresa.' });
    const ep = rutPartes(empresa.rut), up = rutPartes(cred.rut_usuario);
    if (!ep) return json({ ok: false, mensaje: 'El RUT de la empresa no es válido.' });
    if (!up) return json({ ok: false, mensaje: 'El RUT guardado del usuario SII no es válido: vuelve a guardar las credenciales.' });

    let clave = '';
    try { clave = await descifrar(cred.clave_cif, empresaId); }
    catch { return json({ ok: false, mensaje: 'No se pudo leer la credencial guardada del SII: vuelve a escribir la Clave Tributaria en Administración → Empresas → Editar.' }); }

    const jar: Jar = new Map();
    try {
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
      let f29 = { remanenteAnt: null as number | null, remanenteSig: null as number | null, fuente: '' };
      if (Number(up.cuerpo) === Number(ep.cuerpo)) {
        try { await demora(300); f29 = await f29Propuesta(jar, ep, ptrib); }
        catch { /* el remanente se toma del informe anterior o del remanente inicial */ }
      }
      try { await pedir(jar, 'https://zeusr.sii.cl/cgi_AUT2000/autTermino.cgi', { method: 'GET' }); } catch { /* ignora */ }

      return json({ ok: true, periodo, actualizado: new Date().toISOString(), compras, ventas, f29 });
    } catch (e) {
      const codigo = (e as any)?.codigo || 'SII';
      return json({ ok: false, codigo, mensaje: (e as any)?.message || 'No se pudo consultar el SII.' });
    }
  }

  return json({ ok: false, mensaje: 'Acción no reconocida.' });
});
