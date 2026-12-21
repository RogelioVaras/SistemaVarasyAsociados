// Función de Supabase: conexión con el SII para el Informe de IVA.
//
// Acciones (POST JSON con el JWT del usuario de la app):
//   { accion: 'guardar', empresaId, rutUsuario, clave }  → guarda la Clave Tributaria cifrada (dueño)
//   { accion: 'borrar',  empresaId }                     → borra la credencial (dueño)
//   { accion: 'estado',  empresaId }                     → { guardado, usuario }
//   { accion: 'rcv',     empresaId, periodo: 'AAAA-MM' } → compras, ventas, remanente del F29
//
// La lógica del SII y del cifrado vive en ../_shared/sii.ts (la comparte enviar-informe-iva).

import {
  SiiError, rutPartes, usuarioDe, rolEn, leerEmpresa, leerCred, guardarCred, borrarCred,
  leerCredPdf, guardarCredPdf, borrarCredPdf,
  cifrar, urlBase, claveServicio, traerRcvDeSii, traerDetalleVentasDeSii, traerBheRecibidasDeSii, bajarPdfDeSii,
  traerEstadoF29DeSii,
} from '../_shared/sii.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/* Validación común del período AAAA-MM para las consultas del SII. */
function periodoInvalido(periodo: string): string | null {
  const m = periodo.match(/^(\d{4})-(\d{2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return 'El período debe tener la forma AAAA-MM.';
  if (periodo < '2017-08') return 'El SII lleva el RCV desde agosto de 2017.';
  const hoyYm = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);
  if (periodo > hoyYm) return 'Ese período todavía no termina; elige el mes en curso o uno anterior.';
  return null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, mensaje: 'Método no permitido.' });
  if (!urlBase() || !claveServicio()) return json({ ok: false, mensaje: 'Falta configuración del servidor.' }, 500);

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
      const cp = await leerCredPdf(empresaId).catch(() => null);
      return json({ ok: true, guardado: !!c, usuario: c ? c.rut_usuario : '', pdfGuardado: !!cp, pdfUsuario: cp ? cp.rut_usuario : '' });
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

  /* Credencial opcional solo para el PDF de documentos del SII (persona autorizada). */
  if (accion === 'guardar-pdf') {
    if (rol !== 'dueno') return json({ ok: false, mensaje: 'Solo el dueño de la empresa puede guardar las credenciales del SII.' });
    const partes = rutPartes(String(body?.rutUsuario || ''));
    if (!partes) return json({ ok: false, mensaje: 'El RUT del usuario SII para PDF no es válido: revisa el número y el dígito verificador.' });
    const clave = String(body?.clave || '').trim();
    if (!clave) return json({ ok: false, mensaje: 'Falta la Clave Tributaria del SII para PDF.' });
    try {
      const principal = await leerCred(empresaId);
      if (!principal) return json({ ok: false, mensaje: 'Primero guarda las credenciales principales del SII.' });
      const cif = await cifrar(clave, empresaId);
      await guardarCredPdf(empresaId, `${partes.cuerpo}-${partes.dv}`, cif, user.id);
      return json({ ok: true, usuario: `${partes.cuerpo}-${partes.dv}` });
    } catch (e) { return json({ ok: false, mensaje: (e as any)?.message || 'No se pudieron guardar las credenciales PDF del SII.' }); }
  }

  if (accion === 'borrar-pdf') {
    if (rol !== 'dueno') return json({ ok: false, mensaje: 'Solo el dueño de la empresa puede borrar las credenciales del SII.' });
    try { await borrarCredPdf(empresaId); return json({ ok: true }); }
    catch (e) { return json({ ok: false, mensaje: (e as any)?.message || 'No se pudieron borrar las credenciales PDF del SII.' }); }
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

    try {
      const r = await traerRcvDeSii(empresa.rut, cred, empresaId, periodo);
      return json({ ok: true, periodo, actualizado: new Date().toISOString(), compras: r.compras, ventas: r.ventas, f29: r.f29 });
    } catch (e) {
      const codigo = e instanceof SiiError ? e.codigo : ((e as any)?.codigo || 'SII');
      return json({ ok: false, codigo, mensaje: (e as any)?.message || 'No se pudo consultar el SII.' });
    }
  }

  /* Estado de la declaración F29 del período en el portal del SII (declarado, observaciones, folio). */
  if (accion === 'f29-estado') {
    if (rol !== 'dueno' && rol !== 'editor') return json({ ok: false, mensaje: 'Solo el dueño o un editor de la empresa puede consultar el SII.' });
    const periodo = String(body?.periodo || '');
    const inval = periodoInvalido(periodo);
    if (inval) return json({ ok: false, mensaje: inval });
    const cred = await leerCred(empresaId).catch(() => null);
    if (!cred) return json({ ok: false, codigo: 'SIN_CREDENCIALES', mensaje: 'Primero guarda las credenciales del SII en Administración → Empresas → Editar.' });
    const empresa = await leerEmpresa(empresaId);
    if (!empresa) return json({ ok: false, mensaje: 'No se encontró la empresa.' });
    try {
      const r = await traerEstadoF29DeSii(empresa.rut, cred, empresaId, periodo);
      return json({ ok: true, ...r });
    } catch (e) {
      const codigo = e instanceof SiiError ? e.codigo : ((e as any)?.codigo || 'SII');
      return json({ ok: false, codigo, mensaje: (e as any)?.message || 'No se pudo consultar el estado del F29 en el SII.' });
    }
  }

  /* Detalle de ventas del RCV (documento a documento) y boletas de honorarios recibidas. */
  if (accion === 'rcv-ventas' || accion === 'bhe-recibidas') {
    if (rol !== 'dueno' && rol !== 'editor') return json({ ok: false, mensaje: 'Solo el dueño o un editor de la empresa puede consultar el SII.' });
    const periodo = String(body?.periodo || '');
    const inval = periodoInvalido(periodo);
    if (inval) return json({ ok: false, mensaje: inval });
    const cred = await leerCred(empresaId).catch(() => null);
    if (!cred) return json({ ok: false, codigo: 'SIN_CREDENCIALES', mensaje: 'Primero guarda las credenciales del SII en Administración → Empresas → Editar.' });
    const empresa = await leerEmpresa(empresaId);
    if (!empresa) return json({ ok: false, mensaje: 'No se encontró la empresa.' });
    try {
      if (accion === 'rcv-ventas') {
        const r = await traerDetalleVentasDeSii(empresa.rut, cred, empresaId, periodo);
        return json({ ok: true, periodo, actualizado: new Date().toISOString(), ventas: r.ventas, docs: r.docs, errores: r.errores });
      }
      const r = await traerBheRecibidasDeSii(empresa.rut, cred, empresaId, periodo);
      return json({ ok: true, periodo, actualizado: new Date().toISOString(), boletas: r.boletas, totales: r.totales, total: r.total });
    } catch (e) {
      const codigo = e instanceof SiiError ? e.codigo : ((e as any)?.codigo || 'SII');
      return json({ ok: false, codigo, mensaje: (e as any)?.message || 'No se pudo consultar el SII.' });
    }
  }

  /* PDF de un documento desde los portales del SII: responde el archivo (application/pdf) o un
     JSON con el aviso cuando el portal no lo tiene. */
  if (accion === 'pdf') {
    if (rol !== 'dueno' && rol !== 'editor') return json({ ok: false, mensaje: 'Solo el dueño o un editor de la empresa puede consultar el SII.' });
    const tipoDoc = String(body?.tipoDoc || '');
    if (tipoDoc !== 'compra' && tipoDoc !== 'venta' && tipoDoc !== 'honorario') {
      return json({ ok: false, mensaje: 'Tipo de documento no reconocido.' });
    }
    const folio = String(body?.folio || '').trim();
    if (!folio) return json({ ok: false, mensaje: 'Falta el folio del documento.' });
    const cred = await leerCred(empresaId).catch(() => null);
    if (!cred) return json({ ok: false, codigo: 'SIN_CREDENCIALES', mensaje: 'Primero guarda las credenciales del SII en Administración → Empresas → Editar.' });
    const empresa = await leerEmpresa(empresaId);
    if (!empresa) return json({ ok: false, mensaje: 'No se encontró la empresa.' });
    try {
      const credPdf = await leerCredPdf(empresaId).catch(() => null);
      const r = await bajarPdfDeSii(empresa.rut, credPdf || cred, empresaId, {
        tipoDoc, folio, rut: String(body?.rut || ''), fecha: String(body?.fecha || ''), codBarras: String(body?.codBarras || ''),
      });
      const nombre = r.nombre.replace(/[^0-9A-Za-z_.-]/g, '_');
      return new Response(new Blob([r.bytes], { type: 'application/pdf' }), {
        status: 200,
        headers: {
          ...CORS, 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${nombre}"`,
          'Cache-Control': 'no-store', 'Access-Control-Expose-Headers': 'Content-Disposition',
        },
      });
    } catch (e) {
      const codigo = e instanceof SiiError ? e.codigo : ((e as any)?.codigo || 'SII');
      return json({ ok: false, codigo, mensaje: (e as any)?.message || 'No se pudo obtener el PDF desde el SII.' });
    }
  }

  return json({ ok: false, mensaje: 'Acción no reconocida.' });
});
