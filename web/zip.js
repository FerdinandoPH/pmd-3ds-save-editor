// ZIP mínimo, sin dependencias. Al escribir, los ficheros van sin comprimir
// (método 0), que es lo único que hace falta aquí y evita traer una librería
// para tres ficheros de unos pocos kilobytes. Al leer sí hay que aceptar lo que
// venga: el ZIP lo hace el usuario con su gestor de archivos, así que se admite
// también deflate, que se descomprime con DecompressionStream del navegador.

const ZIP = (function () {
'use strict';

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(datos) {
  let c = 0xffffffff;
  for (let i = 0; i < datos.length; i++) c = TABLA_CRC[(c ^ datos[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Fecha y hora en el formato MS-DOS que usa el ZIP. */
function fechaDos(d) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const fecha = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, fecha };
}

/**
 * Construye un ZIP a partir de `[{ nombre, datos }]` y lo devuelve como Blob.
 * Los nombres deben ser ASCII: los ficheros de guardado lo son.
 */
function crear(ficheros, cuando) {
  const { hora, fecha } = fechaDos(cuando || new Date());
  const trozos = [];
  const central = [];
  let desplazamiento = 0;

  for (const f of ficheros) {
    const nombre = new TextEncoder().encode(f.nombre);
    const crc = crc32(f.datos);
    const n = f.datos.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);   // firma de cabecera local
    local.setUint16(4, 20, true);           // versión necesaria
    local.setUint16(6, 0, true);            // sin banderas
    local.setUint16(8, 0, true);            // método 0: sin comprimir
    local.setUint16(10, hora, true);
    local.setUint16(12, fecha, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, n, true);           // tamaño comprimido
    local.setUint32(22, n, true);           // tamaño original
    local.setUint16(26, nombre.length, true);
    local.setUint16(28, 0, true);           // sin campo extra
    trozos.push(new Uint8Array(local.buffer), nombre, f.datos);

    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);     // firma de entrada del directorio
    dir.setUint16(4, 20, true);             // versión que lo creó
    dir.setUint16(6, 20, true);
    dir.setUint16(8, 0, true);
    dir.setUint16(10, 0, true);
    dir.setUint16(12, hora, true);
    dir.setUint16(14, fecha, true);
    dir.setUint32(16, crc, true);
    dir.setUint32(20, n, true);
    dir.setUint32(24, n, true);
    dir.setUint16(28, nombre.length, true);
    dir.setUint32(42, desplazamiento, true);
    central.push(new Uint8Array(dir.buffer), nombre);

    desplazamiento += 30 + nombre.length + n;
  }

  const inicioCentral = desplazamiento;
  let tamCentral = 0;
  for (const t of central) tamCentral += t.length;

  const fin = new DataView(new ArrayBuffer(22));
  fin.setUint32(0, 0x06054b50, true);       // firma del final del directorio
  fin.setUint16(8, ficheros.length, true);
  fin.setUint16(10, ficheros.length, true);
  fin.setUint32(12, tamCentral, true);
  fin.setUint32(16, inicioCentral, true);

  return new Blob([...trozos, ...central, new Uint8Array(fin.buffer)],
                  { type: 'application/zip' });
}


/** Busca hacia atrás la firma del final del directorio central. */
function finDirectorio(v, n) {
  const desde = Math.max(0, n - 22 - 0xffff);
  for (let i = n - 22; i >= desde; i--) {
    if (v.getUint32(i, true) === 0x06054b50) return i;
  }
  return -1;
}

async function inflar(datos, metodo) {
  if (metodo === 0) return datos;
  if (metodo !== 8) throw new Error('método de compresión ' + metodo);
  const ds = new DecompressionStream('deflate-raw');
  const salida = new Response(new Blob([datos]).stream().pipeThrough(ds));
  return new Uint8Array(await salida.arrayBuffer());
}

/**
 * Lee un ZIP y devuelve `[{ nombre, datos }]`, con el nombre ya sin carpetas.
 * Se recorre el directorio central, no las cabeceras locales, porque son las
 * únicas que llevan los tamaños fiables cuando hay descriptor de datos.
 */
async function leer(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fin = finDirectorio(v, bytes.length);
  if (fin < 0) throw new Error('no es un ZIP');

  const cuantos = v.getUint16(fin + 10, true);
  let p = v.getUint32(fin + 16, true);
  const salida = [];

  for (let i = 0; i < cuantos; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('directorio ilegible');
    const metodo = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const comprimido = v.getUint32(p + 20, true);
    const largoNombre = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const nombre = new TextDecoder().decode(
      bytes.subarray(p + 46, p + 46 + largoNombre));
    p += 46 + largoNombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);

    // Carpetas y los metadatos que mete macOS al comprimir.
    if (nombre.endsWith('/') || nombre.startsWith('__MACOSX/')) continue;

    if (v.getUint32(local, true) !== 0x04034b50) throw new Error('entrada ilegible');
    const inicio = local + 30 + v.getUint16(local + 26, true)
                           + v.getUint16(local + 28, true);
    const datos = await inflar(bytes.subarray(inicio, inicio + comprimido), metodo);
    if (crc32(datos) !== crc) throw new Error('el ZIP viene dañado: ' + nombre);
    salida.push({ nombre: nombre.slice(nombre.lastIndexOf('/') + 1), datos });
  }
  return salida;
}

return { crear, leer, crc32 };
})();
