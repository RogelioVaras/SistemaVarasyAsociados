// Cliente SMTP + IMAP mínimo (TLS directo) para enviar correo por la casilla de
// Hostinger (Notificaciones@vyasociados.cl) y guardar la copia en la carpeta Enviados.
// Sin dependencias: usa Deno.connectTls y los streams estándar del socket.
//
// Reutiliza la idea del cliente del bot (bot-negocio/src/imap.js), adaptado a Deno.

const ENC = new TextEncoder();
const DEC = new TextDecoder();

function unir(a: Uint8Array, b: Uint8Array): Uint8Array {
  const salida = new Uint8Array(a.length + b.length);
  salida.set(a, 0);
  salida.set(b, a.length);
  return salida;
}

// Lector con buffer: entrega líneas (terminadas en CRLF) y bloques de bytes.
export class Lector {
  reader: any;
  buf: Uint8Array = new Uint8Array(0);
  constructor(stream: any) {
    this.reader = stream.getReader();
  }
  async llenar() {
    const { value, done } = await this.reader.read();
    if (done) throw new Error('La conexión con el correo se cerró');
    this.buf = unir(this.buf, value);
  }
  async linea(): Promise<string> {
    for (;;) {
      for (let i = 0; i + 1 < this.buf.length; i++) {
        if (this.buf[i] === 13 && this.buf[i + 1] === 10) {
          const texto = DEC.decode(this.buf.subarray(0, i));
          this.buf = this.buf.subarray(i + 2);
          return texto;
        }
      }
      await this.llenar();
    }
  }
  async bytes(cantidad: number): Promise<Uint8Array> {
    while (this.buf.length < cantidad) await this.llenar();
    const salida = this.buf.slice(0, cantidad);
    this.buf = this.buf.subarray(cantidad);
    return salida;
  }
  liberar() {
    try { this.reader.releaseLock(); } catch { /* da igual al cerrar */ }
  }
}

const cita = (texto: string) => '"' + String(texto).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';

// base64 de un texto UTF-8 sin pasar por charCodeAt en bucles largos.
export function textoABase64(texto: string): string {
  const bytes = ENC.encode(String(texto || ''));
  let binario = '';
  const paso = 0x8000;
  for (let i = 0; i < bytes.length; i += paso) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + paso) as any);
  }
  return btoa(binario);
}

export function envolverBase64(b64: string, ancho = 76): string {
  const s = String(b64 || '').replace(/\s+/g, '');
  const partes: string[] = [];
  for (let i = 0; i < s.length; i += ancho) partes.push(s.slice(i, i + ancho));
  return partes.join('\r\n');
}

/* ---- Armado del mensaje MIME (HTML + adjuntos en base64) ---- */

export interface Adjunto { nombre: string; tipo?: string; base64: string }

export function armarMensaje(op: {
  deNombre?: string;
  deCorreo: string;
  para: string;
  asunto: string;
  html: string;
  adjuntos?: Adjunto[];
  fecha?: Date;
  messageId?: string;
}): { raw: string; messageId: string } {
  const bnd = '=_PD_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const fecha = op.fecha || new Date();
  const dom = String(op.deCorreo).split('@')[1] || 'localhost';
  const messageId = op.messageId || `<${fecha.getTime()}.${Math.random().toString(36).slice(2, 10)}@${dom}>`;
  const nom = String(op.deNombre || '').trim();
  const from = nom
    ? (/^[\x20-\x7E]*$/.test(nom) && !/["\\]/.test(nom)
      ? `"${nom}" <${op.deCorreo}>`
      : `=?UTF-8?B?${textoABase64(nom)}?= <${op.deCorreo}>`)
    : op.deCorreo;
  const cabeceras = [
    `From: ${from}`,
    `To: ${op.para}`,
    `Subject: =?UTF-8?B?${textoABase64(op.asunto)}?=`,
    `Date: ${fecha.toUTCString().replace(/GMT$/, '+0000')}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${bnd}"`,
  ];
  const partes: string[] = [];
  partes.push(
    `--${bnd}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n` +
    envolverBase64(textoABase64(op.html)),
  );
  for (const a of op.adjuntos || []) {
    const tipo = a.tipo || 'application/octet-stream';
    const nombre = String(a.nombre || 'adjunto').replace(/["\r\n]/g, '_');
    partes.push(
      `--${bnd}\r\nContent-Type: ${tipo}; name="${nombre}"\r\nContent-Transfer-Encoding: base64\r\n` +
      `Content-Disposition: attachment; filename="${nombre}"\r\n\r\n` + envolverBase64(a.base64),
    );
  }
  const raw = cabeceras.join('\r\n') + '\r\n\r\n' + partes.join('\r\n') + `\r\n--${bnd}--\r\n`;
  return { raw, messageId };
}

/* ---- SMTP ---- */

export class ClienteSmtp {
  socket: any;
  writer: any;
  lector: Lector;
  constructor(socket: any) {
    this.socket = socket;
    this.writer = socket.writable.getWriter();
    this.lector = new Lector(socket.readable);
  }
  async escribir(texto: string) {
    await this.writer.write(ENC.encode(texto));
  }
  async leerRespuesta(): Promise<string[]> {
    const lineas: string[] = [];
    for (;;) {
      const l = await this.lector.linea();
      lineas.push(l);
      if (l.length < 4 || l[3] !== '-') break;
    }
    return lineas;
  }
  async esperar(esperado: string): Promise<{ codigo: number; texto: string }> {
    const lineas = await this.leerRespuesta();
    const ultima = lineas[lineas.length - 1] || '';
    const codigo = Number(ultima.slice(0, 3));
    if (!esperado.includes(String(codigo).charAt(0)) || codigo >= 400) {
      throw new Error('El servidor de envío respondió: ' + ultima.slice(0, 160));
    }
    return { codigo, texto: lineas.join('\n') };
  }
  async enviar(op: { usuario: string; clave: string; de: string; para: string; mensaje: string }): Promise<{ respuesta: string }> {
    await this.esperar('2'); // 220 saludo
    await this.escribir('EHLO partida-doble\r\n');
    await this.esperar('2');
    await this.escribir('AUTH LOGIN\r\n');
    await this.esperar('3');
    await this.escribir(textoABase64(op.usuario) + '\r\n');
    await this.esperar('3');
    await this.escribir(textoABase64(op.clave) + '\r\n');
    await this.esperar('2');
    await this.escribir(`MAIL FROM:<${op.de}>\r\n`);
    await this.esperar('2');
    await this.escribir(`RCPT TO:<${op.para}>\r\n`);
    await this.esperar('2');
    await this.escribir('DATA\r\n');
    await this.esperar('3');
    const cuerpo = String(op.mensaje).replace(/\r?\n/g, '\r\n').replace(/(^|\r\n)\./g, '$1..');
    await this.escribir(cuerpo.endsWith('\r\n') ? cuerpo + '.\r\n' : cuerpo + '\r\n.\r\n');
    const res = await this.esperar('2');
    try { await this.escribir('QUIT\r\n'); } catch { /* da igual */ }
    return { respuesta: res.texto };
  }
  async cerrar() {
    try { this.lector.liberar(); await this.socket.close(); } catch { /* da igual */ }
  }
}

/* ---- IMAP ---- */

const MESES_IMAP = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export class ClienteImap {
  socket: any;
  writer: any;
  lector: Lector;
  n = 0;
  constructor(socket: any) {
    this.socket = socket;
    this.writer = socket.writable.getWriter();
    this.lector = new Lector(socket.readable);
  }
  async escribir(texto: string) {
    await this.writer.write(ENC.encode(texto));
  }
  async comando(texto: string): Promise<{ ok: boolean; estado: string; partes: any[] }> {
    const marca = 'a' + ++this.n;
    await this.escribir(`${marca} ${texto}\r\n`);
    const partes: any[] = [];
    for (;;) {
      const linea = await this.lector.linea();
      const literal = /\{(\d+)\}$/.exec(linea);
      if (literal) {
        const datos = await this.lector.bytes(Number(literal[1]));
        partes.push({ linea, datos });
        continue;
      }
      partes.push({ linea });
      if (linea.startsWith(marca + ' ')) {
        return { ok: /\sOK\b/i.test(linea), estado: linea, partes };
      }
    }
  }
  async entrar(usuario: string, clave: string) {
    const saludo = await this.lector.linea();
    if (!/^\*\s+OK/i.test(saludo)) throw new Error('El servidor de correo no respondió como IMAP: ' + saludo.slice(0, 80));
    const r = await this.comando(`LOGIN ${cita(usuario)} ${cita(clave)}`);
    if (!r.ok) throw new Error('Usuario o clave de correo incorrectos (el servidor dijo: ' + r.estado.slice(0, 100) + ')');
  }
  async listarCarpetas(): Promise<Array<{ atributos: string; separador: string; nombre: string }>> {
    const r = await this.comando('LIST "" "*"');
    const out: Array<{ atributos: string; separador: string; nombre: string }> = [];
    for (const p of r.partes) {
      if (!/^\*\s+LIST/i.test(p.linea)) continue;
      const m = /^\*\s+LIST\s+\(([^)]*)\)\s+(?:"((?:[^"\\]|\\.)*)"|NIL)\s+(.*)$/i.exec(p.linea);
      if (!m) continue;
      let nombre = String(m[3] || '').trim();
      const q = /^"(.*)"$/.exec(nombre);
      if (q) nombre = q[1].replace(/\\(.)/g, '$1');
      out.push({ atributos: m[1] || '', separador: m[2] || '', nombre });
    }
    return out;
  }
  async abrir(carpeta: string) {
    return await this.comando(`SELECT ${cita(carpeta)}`);
  }
  // Guarda un mensaje completo en la carpeta indicada, marcado como leído.
  async agregar(carpeta: string, mensaje: string, fecha: Date = new Date()) {
    const bytes = ENC.encode(String(mensaje));
    const p2 = (n: number) => String(n).padStart(2, '0');
    const f = `${p2(fecha.getUTCDate())}-${MESES_IMAP[fecha.getUTCMonth()]}-${fecha.getUTCFullYear()} ` +
      `${p2(fecha.getUTCHours())}:${p2(fecha.getUTCMinutes())}:${p2(fecha.getUTCSeconds())} +0000`;
    const marca = 'a' + ++this.n;
    await this.escribir(`${marca} APPEND ${cita(carpeta)} (\\Seen) "${f}" {${bytes.length}}\r\n`);
    let linea = await this.lector.linea();
    if (!linea.startsWith('+')) throw new Error('IMAP no aceptó guardar la copia: ' + linea.slice(0, 120));
    await this.writer.write(bytes);
    await this.escribir('\r\n');
    for (;;) {
      linea = await this.lector.linea();
      const lit = /\{(\d+)\}$/.exec(linea);
      if (lit) { await this.lector.bytes(Number(lit[1])); continue; }
      if (linea.startsWith(marca + ' ')) {
        if (!/\sOK\b/i.test(linea)) throw new Error('IMAP rechazó guardar la copia: ' + linea.slice(0, 120));
        return true;
      }
    }
  }
  async salir() {
    try { await this.comando('LOGOUT'); } catch { /* da igual */ }
    try { this.lector.liberar(); await this.socket.close(); } catch { /* da igual */ }
  }
}

/* ---- Conexión TLS con Deno ---- */

export async function abrirTls(hostname: string, port: number): Promise<any> {
  const D = (globalThis as any).Deno;
  if (!D || typeof D.connectTls !== 'function') throw new Error('Este servidor no permite conexiones TLS directas.');
  return await D.connectTls({ hostname, port });
}

// Busca la carpeta de Enviados: primero por el atributo \Sent y, si no, por nombre.
export async function carpetaEnviadosDe(cliente: ClienteImap, preferida = ''): Promise<string> {
  if (preferida) return preferida;
  let carpetas: Array<{ atributos: string; separador: string; nombre: string }> = [];
  try { carpetas = await cliente.listarCarpetas(); } catch { /* sigue con los nombres típicos */ }
  const porAtributo = carpetas.find((c) => /\\Sent\b/i.test(c.atributos));
  if (porAtributo) return porAtributo.nombre;
  const porNombre = carpetas.find((c) => /(^|[./\s])(sent|enviados|sent items|elementos enviados)$/i.test(c.nombre));
  if (porNombre) return porNombre.nombre;
  const tipicas = ['INBOX.Sent', 'Sent', 'INBOX.Enviados', 'Enviados', 'INBOX.Sent Items'];
  const nombres = new Set(carpetas.map((c) => c.nombre));
  for (const t of tipicas) if (nombres.has(t)) return t;
  return tipicas[0];
}
