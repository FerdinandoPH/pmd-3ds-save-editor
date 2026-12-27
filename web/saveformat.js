// Lectura y escritura del guardado de los dos Pokémon Mundo Misterioso de 3DS:
// Portales al Infinito (gti) y Mundo Megamisterioso (psmd).
//
// Se carga como script clásico (sin módulos) para que el editor funcione abriendo
// index.html con doble clic: file:// bloquea los módulos ES por CORS.
//
// Los dos juegos usan el mismo motor, así que el guardado es un bitstream con los
// bits en orden LSB primero dentro de cada byte, y al final del stream lógico hay
// un byte de checksum. Si no cuadra, el juego **borra la partida entera**, así que
// actualizarlo no es opcional.
//
// Sobre el checksum: no es un popcount del fichero. El acumulador del juego suma el
// *valor del byte* en las transferencias de 8 bits o más, y sólo suma bits sueltos
// cuando la transferencia es bit a bit. Se mezclan ambos casos, así que no se puede
// recalcular desde cero sin reimplementar todo el serializador. Lo que sí se puede,
// y es exacto, es actualizarlo por diferencia: los campos que edita este editor
// (dinero, id y cantidad de objeto) se transfieren bit a bit, luego basta sumar al
// checksum existente la variación de bits a uno. Detalles en docs/save_format.md y
// docs/save_format_psmd.md.
//
// Lo que cambia entre juegos vive en PERFILES; el resto del fichero es común.

const PMD = (function () {
'use strict';

const NOMBRES_FICHERO = ['game_data', 'game_header', 'game_system'];
const REGISTRO_BITS = 72;      // id 12 | flags 32 | cantidad 12 | a 8 | b 8
const MAX_QUANTITY = 4095;     // el campo son 12 bits

// Todos los registros del guardado real llevan estos valores en los campos que no
// interpretamos. Una ranura nueva con ceros el juego la enseña como «Objeto
// Misterioso», así que las nuevas se crean con esta plantilla.
const ITEM_FLAGS = 0xc0000000;
const ITEM_A = 255;
const ITEM_B = 255;

// --- envoltorio del fichero ---------------------------------------------------

const PIE_PSMD = [0x50, 0x32, 0x46, 0x54];   // "P2FT"
const PIE_PSMD_BYTES = 16;                   // "P2FT" + 12 ceros

const CRUDO = {
  async abrir(bytes) { return new Uint8Array(bytes); },
  async cerrar(bytes) { return bytes; },
};

// Supermisterioso guarda cada fichero comprimido con zlib y con el pie P2FT
// detrás. Usa zlib de serie con el nivel por defecto, que es justo lo que produce
// CompressionStream, así que un fichero sin cambios se reconstruye byte a byte.
const ZLIB_P2FT = {
  async abrir(bytes) {
    const util = new Uint8Array(bytes).subarray(0, bytes.length - PIE_PSMD_BYTES);
    return new Uint8Array(await transformar(util, 'DecompressionStream', 'deflate'));
  },
  async cerrar(bytes) {
    const z = new Uint8Array(await transformar(bytes, 'CompressionStream', 'deflate'));
    const out = new Uint8Array(z.length + PIE_PSMD_BYTES);
    out.set(z, 0);
    out.set(PIE_PSMD, z.length);
    return out;
  },
};

async function transformar(bytes, clase, formato) {
  const Stream = globalThis[clase];
  if (!Stream) throw errorClave('sinCompresion');
  const flujo = new Blob([bytes]).stream().pipeThrough(new Stream(formato));
  return new Response(flujo).arrayBuffer();
}

// --- perfiles -----------------------------------------------------------------

// Dónde está el byte de checksum de cada fichero (ver `checksumBit`):
//  - `checksum`: un modo por fichero, 'cola' o 'popcount'.
//  - `checksumFase`: L mod 8 medido en el emulador sobre la partida europea. No es
//    constante entre partidas (en las americanas sale otra), así que sólo decide
//    los empates del modo 'popcount' y los ficheros sin modo.
const PERFILES = {
  gti: {
    nombre: 'Portales al Infinito',
    codec: CRUDO,
    // La cabecera de cada lista trae capacidad y cuenta, 32 bits cada una.
    cabeceraBits: 64,
    conCapacidad: true,
    dinero: { fichero: 'game_data', bit: 40, bits: 32 },
    listas: {
      bolsa:   { fichero: 'game_data',   bit: 4146, conCantidad: false },
      almacen: { fichero: 'game_system', bit: 942,  conCantidad: true },
    },
    // El banco va justo detrás del almacén, así que se mueve con él.
    banco: { fichero: 'game_system', tras: 'almacen', bits: 32 },
    checksum: { game_data: 'cola', game_system: 'popcount', game_header: 'popcount' },
    checksumFase: { game_data: 2, game_system: 4, game_header: 2 },
    // Tabla de movimientos: un registro de 48 bits por id (el 0 está vacío). Su
    // posición depende de lo que haya delante, así que se localiza al cargar.
    // Van tres tablas seguidas; la primera es la que cambia al entrenar y las
    // otras parecen guardar los valores de base (en todas las partidas vistas, las
    // dos son idénticas).
    movimientos: {
      fichero: 'game_data', total: 559, salto: 33408,
      // Movimientos de dos turnos: su registro sólo vale para los PP, y potencia y
      // precisión del golpe van en otro, pasado el último id. Confirmados: Excavar, Vuelo.
      golpe: { 91: 564, 19: 569 },
      // Los de golpe aún sin localizar (Rayo Solar, Bote).
      sinGolpe: [76, 340],
    },
  },
  psmd: {
    nombre: 'Mundo Megamisterioso',
    codec: ZLIB_P2FT,
    // Aquí la lista sólo lleva la cuenta; la capacidad no está en el guardado.
    cabeceraBits: 32,
    conCapacidad: false,
    dinero: { fichero: 'game_system', bit: 2869, bits: 32 },
    listas: {
      // La bolsa no está en un bit fijo: delante de ella, en el mismo fichero, va
      // el almacén, que es de longitud variable, así que se localiza al cargar.
      bolsa:   { fichero: 'game_system', tras: 'almacen', conCantidad: false, capacidad: 40 },
      almacen: { fichero: 'game_system', bit: 3029, conCantidad: true, capacidad: 1000 },
    },
    checksum: { game_system: 'popcount' },
    checksumFase: { game_system: 1, game_data: 0, game_header: 0 },
  },
};

/** Registro nuevo para una ranura que antes no existía. */
function nuevoItem(id, quantity) {
  return { id, flags: ITEM_FLAGS, quantity: quantity === undefined ? 1 : quantity,
           a: ITEM_A, b: ITEM_B, extra: null };
}

// --- bits ---------------------------------------------------------------------

function readBits(data, pos, n) {
  let v = 0;
  for (let i = 0; i < n; i++) {
    const p = pos + i;
    v += ((data[p >> 3] >> (p & 7)) & 1) * 2 ** i;
  }
  return v;
}

function writeBits(data, pos, n, value) {
  for (let i = 0; i < n; i++) {
    const p = pos + i;
    if (Math.floor(value / 2 ** i) % 2) data[p >> 3] |= 1 << (p & 7);
    else data[p >> 3] &= ~(1 << (p & 7)) & 0xff;
  }
}

/** Copia n bits de src[desde] a dst[hasta]. */
function copyBits(src, desde, dst, hasta, n) {
  for (let i = 0; i < n; i++) {
    const p = desde + i, q = hasta + i;
    if ((src[p >> 3] >> (p & 7)) & 1) dst[q >> 3] |= 1 << (q & 7);
    else dst[q >> 3] &= ~(1 << (q & 7)) & 0xff;
  }
}

/** Bits a uno en data[0 .. n-1]. */
function popcountHasta(data, n) {
  let c = 0;
  for (let i = 0; i < n; i++) c += (data[i >> 3] >> (i & 7)) & 1;
  return c;
}

/**
 * Posición L del byte de checksum dentro de un fichero de guardado.
 *
 * El juego no recorta el fichero al guardar: si el stream nuevo es más corto que
 * el anterior, detrás del checksum quedan restos del guardado viejo. Así que L no
 * se puede sacar del tamaño del fichero en general. Según el modo del perfil:
 *
 *  - 'popcount': el checksum es el popcount de los bits 0..L-1 (en estos ficheros
 *    todo se transfiere bit a bit). Se busca en los 8 últimos bits posibles; si
 *    coincide en más de uno, decide la fase medida. No vale para buscar más atrás:
 *    en un fichero largo, uno de cada 256 bits coincide por casualidad.
 *  - 'cola': el stream de `game_data` de Portales acaba en tres parejas de 32+32
 *    bits (n, 1) y una (0, 0), y después el checksum. Se busca el primer L con esa
 *    forma a partir de `desde` (el final de la bolsa): lo que haya detrás del
 *    primero son restos de un guardado anterior más largo, que acababa igual.
 *  - sin modo: el mayor L ≤ tamaño − 8 con L ≡ `checksumFase` (mod 8).
 *
 * Si no se encuentra, se lanza `sinChecksum`: es mejor no editar que escribir el
 * checksum en otro sitio, porque entonces el juego borra la partida.
 */
function checksumBit(data, perfil, fichero, desde) {
  const tope = data.length * 8 - 8;             // mayor posición posible
  const modo = perfil.checksum && perfil.checksum[fichero];
  const fase = perfil.checksumFase[fichero];
  if (modo === 'popcount') {
    let aciertos = [];
    for (let L = Math.max(0, tope - 7); L <= tope; L++) {
      if (readBits(data, L, 8) === (popcountHasta(data, L) & 0xff)) aciertos.push(L);
    }
    // Tras un cambio, un byte vecino puede cumplir también por casualidad. El
    // verdadero es el que sólo tiene ceros de relleno detrás hasta el final.
    if (aciertos.length > 1) {
      const sinRestos = aciertos.filter((L) => {
        for (let b = L + 8; b < data.length * 8; b++) if (readBits(data, b, 1)) return false;
        return true;
      });
      if (sinRestos.length) aciertos = sinRestos;
    }
    if (aciertos.length > 1) aciertos = aciertos.filter((L) => L % 8 === fase);
    if (aciertos.length === 1) return aciertos[0];
    throw errorClave('sinChecksum', fichero);
  }
  if (modo === 'cola') {
    for (let L = Math.max(desde || 0, 224); L <= tope; L++) {
      if (esCola(data, L)) return L;
    }
    throw errorClave('sinChecksum', fichero);
  }
  if (fase === undefined) throw new Error('fichero desconocido: ' + fichero);
  return tope - (((tope - fase) % 8) + 8) % 8;  // el mayor L <= tope con L ≡ fase
}

/** ¿Acaba en L una cola (n, 1) (n, 1) (n, 1) (0, 0) de palabras de 32 bits? */
function esCola(data, L) {
  // Primero lo que más descarta, para que recorrer el fichero entero sea rápido.
  return readBits(data, L - 32, 32) === 0 && readBits(data, L - 64, 32) === 0
    && readBits(data, L - 96, 32) === 1 && readBits(data, L - 160, 32) === 1
    && readBits(data, L - 224, 32) === 1;
}

// --- listas de objetos --------------------------------------------------------

/** Bits que ocupa el registro de un objeto: 72, o 88 en los Brazales de PSMD. */
function bitsDeRegistro(juego, id) {
  const tabla = (typeof ITEM_EXTRA_BITS !== 'undefined' && ITEM_EXTRA_BITS[juego]) || {};
  return REGISTRO_BITS + (tabla[id] || 0);
}

function leerLista(data, perfil, juego, def) {
  const bit = def.bit;
  const capacity = perfil.conCapacidad ? readBits(data, bit, 32) : def.capacidad;
  const count = readBits(data, bit + perfil.cabeceraBits - 32, 32);
  const inicio = bit + perfil.cabeceraBits;
  const items = [];
  let p = inicio;
  for (let i = 0; i < count && p + REGISTRO_BITS <= data.length * 8; i++) {
    const id = readBits(data, p, 12);
    const ancho = bitsDeRegistro(juego, id);
    items.push({
      id,
      flags: readBits(data, p + 12, 32),
      quantity: readBits(data, p + 44, 12),
      a: readBits(data, p + 56, 8),
      b: readBits(data, p + 64, 8),
      // Los bits de más se conservan tal cual: no sabemos qué guardan, pero
      // pertenecen al objeto y perderlos lo estropearía.
      extra: ancho > REGISTRO_BITS ? readBits(data, p + REGISTRO_BITS, ancho - REGISTRO_BITS) : null,
    });
    p += ancho;
  }
  return { ...def, capacity, count, items, inicio, fin: p, cabeceraBits: perfil.cabeceraBits };
}

/** Bits que ocupará la lista de `items` (sin cabecera). */
function bitsDeLista(juego, items) {
  let n = 0;
  for (const it of items) n += bitsDeRegistro(juego, it.id);
  return n;
}

// Se escribe el registro entero, no sólo id y cantidad: al añadir ranuras el hueco
// viene a cero, y al mover una ranura hay que llevarse con ella los campos que aún
// no interpretamos (flags, a, b y los bits de más).
function escribirItems(data, juego, inicio, items) {
  let p = inicio;
  for (const it of items) {
    const ancho = bitsDeRegistro(juego, it.id);
    writeBits(data, p, 12, it.id);
    writeBits(data, p + 12, 32, it.flags || 0);
    writeBits(data, p + 44, 12, it.quantity);
    writeBits(data, p + 56, 8, it.a || 0);
    writeBits(data, p + 64, 8, it.b || 0);
    if (ancho > REGISTRO_BITS) {
      writeBits(data, p + REGISTRO_BITS, ancho - REGISTRO_BITS, it.extra || 0);
    }
    p += ancho;
  }
  return p;
}

// --- movimientos --------------------------------------------------------------

const MOVIMIENTO_BITS = 48;    // mejoras 12 | potencia 8 | precisión 8 | PP 8 | progreso 12
const CAMPOS_MOVIMIENTO = {
  power:    { bit: 12, min: 0, max: 99 },
  accuracy: { bit: 20, min: 1, max: 101 },   // 101: no falla nunca
  pp:       { bit: 28, min: 1, max: 99 },
};

/**
 * ¿Hay en `base` una tabla de movimientos? Descarta al primer registro raro.
 * `limpia` exige además a cero los campos de entrenamiento (bits 0–11 y 36–47) y
 * el registro 0 entero: así son las tablas de base, pero no la que se entrena,
 * que lleva ahí el contador de mejoras y el progreso hacia la siguiente.
 */
function esTablaDeMovimientos(data, base, total, limpia) {
  if (base < 0 || base + (total + 1) * MOVIMIENTO_BITS > data.length * 8) return false;
  if (limpia && (readBits(data, base, 24) || readBits(data, base + 24, 24))) return false;
  for (let i = 1; i <= total; i++) {
    const p = base + i * MOVIMIENTO_BITS;
    const pp = readBits(data, p + 28, 8);
    if (pp < 1 || pp > 127 || readBits(data, p + 20, 8) > 101) return false;
    if (limpia && (readBits(data, p, 12) || readBits(data, p + 36, 12))) return false;
  }
  return true;
}

/**
 * Lee la tabla de movimientos. Devuelve null si no aparece exactamente una terna
 * de tablas: mejor no editar nada que escribir donde no es. Se ancla en las dos
 * de base, que van limpias; la entrenada se comprueba sólo por rangos.
 */
function leerMovimientos(data, def) {
  const { total, salto } = def;
  const bases = [];
  const tope = data.length * 8 - 2 * salto - (total + 1) * MOVIMIENTO_BITS;
  for (let base = 0; base <= tope; base++) {
    if (esTablaDeMovimientos(data, base + salto, total, true)
        && esTablaDeMovimientos(data, base + 2 * salto, total, true)
        && esTablaDeMovimientos(data, base, total, false)) bases.push(base);
  }
  if (bases.length !== 1) return null;

  const leer = (p) => {
    const m = {};
    for (const [campo, { bit }] of Object.entries(CAMPOS_MOVIMIENTO)) {
      m[campo] = readBits(data, p + bit, 8);
    }
    return m;
  };
  const lista = [];
  for (let id = 1; id <= total; id++) {
    const p = bases[0] + id * MOVIMIENTO_BITS;
    const actual = leer(p);
    if (!actual.accuracy) continue;      // ids sin datos
    const m = { id, ...actual, base: leer(p + salto) };
    if (def.golpe[id]) {
      const g = bases[0] + def.golpe[id] * MOVIMIENTO_BITS;
      const { power, accuracy } = leer(g);
      const base = leer(g + salto);
      Object.assign(m, { power, accuracy });
      Object.assign(m.base, { power: base.power, accuracy: base.accuracy });
    }
    if (def.sinGolpe.includes(id)) m.fijos = ['power', 'accuracy'];
    lista.push(m);
  }
  return { bit: bases[0], lista };
}

/** `cambios` es [{ id, power?, accuracy?, pp? }]. */
function escribirMovimientos(data, base, cambios, def) {
  for (const cambio of cambios) {
    for (const [campo, { bit }] of Object.entries(CAMPOS_MOVIMIENTO)) {
      if (cambio[campo] !== undefined) {
        const id = (campo !== 'pp' && def.golpe[cambio.id]) || cambio.id;
        writeBits(data, base + id * MOVIMIENTO_BITS + bit, 8, cambio[campo]);
      }
    }
  }
}

// --- Pokémon reclutados -------------------------------------------------------

// Todos los reclutas están en `game_system`, en registros precedidos por la
// longitud del apodo (11, en 32 bits). Los del equipo activo tienen además una
// ficha en `game_data`, que es la que manda mientras están en el equipo.
// Desplazamientos en docs/save_format.md §8.
const APODO_CARACTERES = 11;
// Bit, antes del apodo, que está a uno sólo en los miembros reclutados.
const MIEMBRO_BIT = -118;
// Y éste, sólo en los que van ahora en el equipo.
const EQUIPO_BIT = -116;
// Distancia, en bits, entre la EXP de la ficha de `game_data` y el apodo. Es
// ~1206 en las partidas europeas y 1239 en las americanas, así que se busca en
// un margen amplio y se acepta sólo una ficha que coincida con el recluta.
const FICHA_DESDE = 1300;
const FICHA_HASTA = 1150;
const CAMPOS_POKEMON = {
  level: { min: 1, max: 100 },
  exp:   { min: 0, max: 9999999 },
  hp:    { min: 1, max: 999 },
  atk:   { min: 1, max: 255 },
  def:   { min: 1, max: 255 },
  spa:   { min: 1, max: 255 },
  spd:   { min: 1, max: 255 },
};
// campo -> [bit desde el apodo, ancho] en game_system
const RECLUTA = {
  level: [176, 7], hp: [183, 10], exp: [193, 32],
  atk: [225, 8], def: [233, 8], spa: [241, 8], spd: [249, 8],
};
// campo -> bits desde la EXP en game_data (32 bits cada uno; el primero se lee)
const EQUIPO = {
  level: [-32], exp: [0], hp: [-128, -160],
  atk: [192, 352], def: [224, 384], spa: [256, 416], spd: [288, 448],
};

// Movimientos conocidos: cuatro huecos de 21 bits (id 10 | PP 7 | marcas 4). En
// `game_system` empiezan a 340 bits del apodo y el juego no mantiene ahí los PP.
// En la ficha de `game_data` la posición respecto a la EXP sólo se ha medido en
// una partida (1123), así que se busca y se exige que los cuatro ids coincidan.
const HUECOS = 4;
const HUECO_BITS = 21;
const HUECOS_BIT = 340;
const HUECOS_DESDE = 900;
const HUECOS_HASTA = 1400;
// Marcas de un movimiento recién puesto en un hueco vacío: las que lleva casi
// todo movimiento (parece ser «activado»).
const MARCAS_NUEVO = 2;

const leerHuecos = (data, bit) => Array.from({ length: HUECOS },
  (_, i) => readBits(data, bit + HUECO_BITS * i, 10));

function localizarHuecos(data, ficha, ids) {
  const hallados = [];
  for (let d = HUECOS_DESDE; d <= HUECOS_HASTA; d++) {
    if (leerHuecos(data, ficha + d).every((id, i) => id === ids[i])) hallados.push(ficha + d);
  }
  return hallados.length === 1 ? hallados[0] : null;
}

/** `movimientos` queda a null si no se puede editar con seguridad. */
function leerMovimientosDe(streams, p) {
  const ids = leerHuecos(streams.game_system, p.bit + HUECOS_BIT);
  p.movimientos = ids[0] ? ids : null;
  p.huecosFicha = null;
  if (p.movimientos && p.equipo !== null) {
    p.huecosFicha = localizarHuecos(streams.game_data, p.equipo, ids);
    if (p.huecosFicha === null) p.movimientos = null;
  }
}

/** ¿Son `nuevos` cuatro huecos válidos para sustituir a los de `p`? */
function huecosValidos(save, p, nuevos) {
  if (!p.movimientos || !save.movimientos || !Array.isArray(nuevos)
      || nuevos.length !== HUECOS) return false;
  const usados = nuevos.filter((id) => id !== 0);
  return nuevos.every((id, i) => {
    if (id === p.movimientos[i]) return true;              // sin tocar
    if (id === 0) return false;                            // no se borran
    return (i === 0 || nuevos[i - 1] !== 0)                // sin huecos en medio
      && usados.filter((x) => x === id).length === 1
      && save.movimientos.lista.some((m) => m.id === id);
  });
}

function escribirHuecos(out, fichero, save, p, nuevos) {
  const base = fichero === 'game_system' ? p.bit + HUECOS_BIT : p.huecosFicha;
  if (base === null) return;
  nuevos.forEach((id, i) => {
    if (id === p.movimientos[i]) return;
    const bit = base + HUECO_BITS * i;
    writeBits(out, bit, 10, id);
    if (fichero === 'game_data') {
      writeBits(out, bit + 10, 7, save.movimientos.lista.find((m) => m.id === id).pp);
    }
    if (!p.movimientos[i]) writeBits(out, bit + 17, 4, MARCAS_NUEVO);
  });
}

function leerApodo(data, bit) {
  let texto = '', fin = false;
  for (let i = 0; i < APODO_CARACTERES; i++) {
    const c = readBits(data, bit + 16 * i, 16);
    if (!c) fin = true;
    else if (fin || c < 32 || (c >= 0xd800 && c < 0xe000)) return null;
    else texto += String.fromCharCode(c);
  }
  return fin && texto ? texto : null;
}

function leerReclutas(data) {
  const lista = [];
  const tope = data.length * 8 - 257;
  // Los campos se leen hasta 118 bits antes del apodo: no empezar antes.
  for (let bit = Math.max(32, -MIEMBRO_BIT, -EQUIPO_BIT); bit <= tope; bit++) {
    if (!cuentaEs(data, bit - 32, APODO_CARACTERES)) continue;
    const nombre = leerApodo(data, bit);
    // Hay registros de Pokémon que no están en la lista de miembros del jugador.
    if (!nombre || !readBits(data, bit + MIEMBRO_BIT, 1)) continue;
    const p = { id: lista.length, bit, nombre, equipo: null,
                enEquipo: readBits(data, bit + EQUIPO_BIT, 1) === 1 };
    for (const [campo, [d, n]] of Object.entries(RECLUTA)) p[campo] = readBits(data, bit + d, n);
    if (p.level < 1 || p.level > 100 || p.hp < 1 || p.hp > 999 || p.exp > 0xffffff) continue;
    lista.push(p);
  }
  return lista;
}

function esFichaDeEquipo(data, e) {
  const u = (d) => readBits(data, e + d, 32);
  const entre = (d, max) => u(d) >= 1 && u(d) <= max;
  return e >= 160 && entre(-32, 100) && entre(-160, 999) && entre(-128, 999)
    && u(-96) === u(-64) && u(0) <= 0xffffff && u(64) === 0 && u(96) === 0
    // Las estadísticas caben en 8 bits en `game_system`: una ficha con más no es válida.
    && [160, 192, 224, 256, 288, 320, 352, 384, 416, 448].every((d) => entre(d, CAMPOS_POKEMON.atk.max));
}

/**
 * Enlaza cada miembro del equipo con su ficha de `game_data`. Las de quien ya no
 * va en el equipo pueden seguir ahí con datos viejos, así que se ignoran.
 */
function enlazarEquipo(data, reclutas) {
  const nombres = new Set(reclutas.map((p) => p.nombre));
  const iniciales = new Set([...nombres].map((n) => n.charCodeAt(0)));
  const tope = data.length * 8 - APODO_CARACTERES * 16;
  for (let bit = FICHA_DESDE; bit <= tope; bit++) {
    if (!iniciales.has(readBits(data, bit, 16))) continue;
    const nombre = leerApodo(data, bit);
    if (!nombre || !nombres.has(nombre)) continue;
    // Una ficha leída con un bit de desfase puede pasar por buena (valores al
    // doble o a la mitad), y `game_data` conserva fichas viejas. Por eso sólo vale
    // una ficha con el mismo nivel y EXP que el recluta; si ninguna coincide, el
    // miembro se queda sin enlazar y no se puede editar.
    const libres = reclutas.filter(
      (p) => p.enEquipo && p.nombre === nombre && p.equipo === null);
    const fichas = [];
    for (let e = bit - FICHA_DESDE; e <= bit - FICHA_HASTA; e++) {
      if (esFichaDeEquipo(data, e)) fichas.push(e);
    }
    const valor = (e, campo) => readBits(data, e + EQUIPO[campo][0], 32);
    let mejor = null;
    for (const p of libres) {
      const exactas = fichas.filter((e) => valor(e, 'level') === p.level && valor(e, 'exp') === p.exp);
      for (const e of exactas) {
        // Desempate, por si hay dos miembros con el mismo apodo, nivel y EXP.
        let distancia = 0;
        for (const campo of ['def', 'spa', 'spd']) {
          const v = valor(e, campo);
          distancia += Math.abs(v - p[campo]) / (Math.max(v, p[campo]) || 1);
        }
        if (!mejor || distancia < mejor.distancia) mejor = { p, e, distancia };
      }
    }
    if (!mejor) continue;
    const { p, e } = mejor;
    p.equipo = e;
    for (const [campo, [d]] of Object.entries(EQUIPO)) p[campo] = readBits(data, e + d, 32);
  }
}

function leerPokemon(streams) {
  const lista = leerReclutas(streams.game_system);
  enlazarEquipo(streams.game_data, lista);
  // Miembros del equipo cuya ficha de `game_data` no se ha encontrado: editarlos
  // sólo cambiaría `game_system`, que el juego ignora mientras están en el equipo.
  for (const p of lista) {
    p.sinFicha = p.enEquipo && p.equipo === null;
    leerMovimientosDe(streams, p);
  }
  return lista;
}

/** Escribe en `out` (una copia de `fichero`) los cambios de los Pokémon. */
function escribirPokemon(out, fichero, save, cambios) {
  for (const cambio of cambios) {
    const p = save.pokemon[cambio.id];
    if (cambio.moves) escribirHuecos(out, fichero, save, p, cambio.moves);
    for (const campo of Object.keys(CAMPOS_POKEMON)) {
      const v = cambio[campo];
      if (v === undefined) continue;
      if (fichero === 'game_system') {
        const [d, n] = RECLUTA[campo];
        writeBits(out, p.bit + d, n, v);
      } else if (fichero === 'game_data' && p.equipo !== null) {
        const destinos = [...EQUIPO[campo]];
        // El ataque aparece repetido justo delante de cada bloque.
        if (campo === 'atk') {
          for (const d of [160, 320]) {
            if (readBits(out, p.equipo + d, 32) === p.atk) destinos.push(d);
          }
        }
        for (const d of destinos) writeBits(out, p.equipo + d, 32, v);
      }
    }
  }
}

// --- carga --------------------------------------------------------------------

function errorClave(clave, ...datos) {
  const e = new Error(clave + (datos.length ? ': ' + datos.join(', ') : ''));
  e.clave = clave;
  e.datos = datos;
  return e;
}

/** Reconoce el juego por el envoltorio del fichero, sin llegar a interpretarlo. */
function detectar(ficheros) {
  const uno = ficheros.game_data || ficheros.game_system || ficheros.game_header;
  if (!uno) return null;
  const esPsmd = uno.length > PIE_PSMD_BYTES + 2 && uno[0] === 0x78
    && PIE_PSMD.every((b, i) => uno[uno.length - PIE_PSMD_BYTES + i] === b);
  return esPsmd ? 'psmd' : 'gti';
}

/**
 * Un registro de objeto de verdad siempre trae los dos bits altos de `flags`
 * puestos y `a`/`b` a 255. Es lo que distingue una lista real de una ristra de
 * bits que por casualidad se deja leer como tal.
 */
function firmados(items) {
  return items.every((i) => i.a === ITEM_A && i.b === ITEM_B && (i.flags >>> 30) === 3);
}

function coherente(lista) {
  return lista.count >= 0 && lista.count <= lista.capacity
    && lista.items.length === lista.count && firmados(lista.items);
}

// Entre el almacén y la bolsa hay 16 listas de 8 objetos y una de 32, y las
// anteriores tienen ancho variable, así que no vale medir desde el almacén. Lo
// estable es el hueco entre el final de esa lista de 32 y la cabecera de la bolsa.
const ANCLA_PSMD = { cuenta: 32, hueco: 4209 };

/** Compara una cuenta de 32 bits abandonando al primer bit que no cuadra. */
function cuentaEs(data, bit, valor) {
  for (let i = 0; i < 32; i++) {
    const p = bit + i;
    if (((data[p >> 3] >> (p & 7)) & 1) !== ((valor >>> i) & 1)) return false;
  }
  return true;
}

/** Bit de la cabecera de la bolsa, buscando el ancla a partir de `desde`. */
function localizarBolsa(data, perfil, juego, desde) {
  const tope = data.length * 8 - perfil.cabeceraBits;
  for (let bit = desde; bit < tope; bit++) {
    if (!cuentaEs(data, bit, ANCLA_PSMD.cuenta)) continue;
    let ancla;
    try {
      ancla = leerLista(data, perfil, juego,
                        { bit, conCantidad: false, capacidad: ANCLA_PSMD.cuenta });
    } catch (e) { continue; }
    if (ancla.items.length === ancla.count && firmados(ancla.items)) {
      return ancla.fin + ANCLA_PSMD.hueco;
    }
  }
  throw errorClave('sinBolsa');
}

/**
 * Interpreta un guardado ya reconocido. `ficheros` es {nombre: Uint8Array} con los
 * bytes tal como están en disco; devuelve los streams ya desenvueltos.
 */
async function cargar(juego, ficheros) {
  const perfil = PERFILES[juego];
  const streams = {};
  for (const n of NOMBRES_FICHERO) {
    if (ficheros[n]) streams[n] = await perfil.codec.abrir(ficheros[n]);
  }
  const necesarios = new Set([perfil.dinero.fichero]);
  for (const l of Object.values(perfil.listas)) necesarios.add(l.fichero);
  if (perfil.banco) necesarios.add(perfil.banco.fichero);
  for (const n of necesarios) {
    if (!streams[n]) throw errorClave('faltaFichero', n);
  }

  // Las listas ancladas van al final: necesitan la posición de aquella en la que
  // se apoyan.
  const listas = {};
  const orden = Object.entries(perfil.listas)
    .sort((a, b) => (a[1].tras ? 1 : 0) - (b[1].tras ? 1 : 0));
  for (const [clave, def] of orden) {
    const stream = streams[def.fichero];
    const situada = def.tras
      ? { ...def, bit: localizarBolsa(stream, perfil, juego, listas[def.tras].fin) }
      : def;
    listas[clave] = leerLista(stream, perfil, juego, situada);
  }

  // Sólo se busca el checksum de los ficheros que el editor puede llegar a tocar:
  // los demás salen igual que entraron. El stream sigue, como poco, hasta el final
  // de sus listas, así que el checksum se busca a partir de ahí.
  const checksum = {};
  for (const n of necesarios) {
    const desde = Math.max(0, ...Object.values(listas)
      .filter((l) => l.fichero === n).map((l) => l.fin));
    const pos = checksumBit(streams[n], perfil, n, desde);
    checksum[n] = { pos, byte: readBits(streams[n], pos, 8) };
  }

  const banco = perfil.banco;
  return {
    juego, perfil, crudos: ficheros, streams, checksum, listas,
    money: readBits(streams[perfil.dinero.fichero], perfil.dinero.bit, perfil.dinero.bits),
    bank: banco ? readBits(streams[banco.fichero], listas[banco.tras].fin, banco.bits) : null,
    plausible: Object.values(listas).every(coherente),
  };
}

// --- escritura ----------------------------------------------------------------

/**
 * Reconstruye un fichero aplicando los cambios de las listas y, si toca, del dinero
 * y del banco.
 *
 * Al insertar o quitar un registro, todo lo que va detrás se desplaza y el byte de
 * checksum se mueve con ello. El fichero nuevo acaba justo tras el checksum: si el
 * viejo traía restos de un guardado anterior, se pierden, y no pasa nada porque el
 * juego no los lee. El contenido de la cola no cambia, así que el checksum se
 * ajusta por diferencia: basta comparar el popcount de los bits que cubre (0..L-1)
 * antes y después.
 */
function reconstruir(save, fichero, cambios) {
  const { juego, perfil } = save;
  const origen = save.streams[fichero];
  const L = save.checksum[fichero].pos;

  // Listas de este fichero, de la última a la primera: al cambiar el tamaño de una
  // se desplaza todo lo que va detrás, incluidas las demás listas, así que hay que
  // ir de atrás hacia delante para que las posiciones ya leídas sigan valiendo.
  const afectadas = Object.entries(perfil.listas)
    .filter(([clave, def]) => def.fichero === fichero && cambios.listas[clave])
    .map(([clave]) => ({ clave, lista: save.listas[clave], items: cambios.listas[clave] }))
    .sort((a, b) => b.lista.bit - a.lista.bit);

  let out = new Uint8Array(origen);
  let nuevoL = L;
  const fines = {};        // dónde acaba cada lista ya reescrita

  // Antes que las listas: si una cambia de tamaño, la tabla se desplaza con ella.
  if (cambios.movimientos && perfil.movimientos.fichero === fichero) {
    escribirMovimientos(out, save.movimientos.bit, cambios.movimientos, perfil.movimientos);
  }

  // Igual que los movimientos: antes de que las listas desplacen nada.
  if (cambios.pokemon) escribirPokemon(out, fichero, save, cambios.pokemon);

  for (const { clave, lista, items } of afectadas) {
    const finViejo = lista.fin;
    const anchoNuevo = bitsDeLista(juego, items);
    const finNuevo = lista.inicio + anchoNuevo;
    fines[clave] = finNuevo;
    if (finNuevo === finViejo) {
      writeBits(out, lista.bit + perfil.cabeceraBits - 32, 32, items.length);
      escribirItems(out, juego, lista.inicio, items);
      continue;
    }
    const desplazado = new Uint8Array(Math.ceil((nuevoL + (finNuevo - finViejo) + 8) / 8));
    copyBits(out, 0, desplazado, 0, lista.inicio);
    copyBits(out, finViejo, desplazado, finNuevo, nuevoL - finViejo);
    nuevoL += finNuevo - finViejo;
    out = desplazado;
    writeBits(out, lista.bit + perfil.cabeceraBits - 32, 32, items.length);
    escribirItems(out, juego, lista.inicio, items);
  }

  if (cambios.money !== undefined && perfil.dinero.fichero === fichero) {
    writeBits(out, perfil.dinero.bit, perfil.dinero.bits, cambios.money);
  }
  const banco = perfil.banco;
  if (cambios.bank !== undefined && banco && banco.fichero === fichero) {
    const fin = fines[banco.tras] !== undefined ? fines[banco.tras] : save.listas[banco.tras].fin;
    writeBits(out, fin, banco.bits, cambios.bank);
  }

  const previo = save.checksum[fichero].byte;
  const delta = popcountHasta(out, nuevoL) - popcountHasta(origen, L);
  const nuevo = (previo + delta) & 0xff;
  writeBits(out, nuevoL, 8, nuevo);
  return { bytes: out, checksum: { previo, nuevo, delta }, checksumPos: nuevoL };
}

/**
 * Aplica los cambios y devuelve los ficheros listos para guardar, ya envueltos.
 * `cambios` es { money, bank, listas: { bolsa: [...], almacen: [...] } }; `bank`
 * sólo en los juegos con banco (`perfil.banco`).
 */
async function construir(save, cambios) {
  const { perfil } = save;
  for (const [clave, items] of Object.entries(cambios.listas || {})) {
    const lista = save.listas[clave];
    if (items.length > lista.capacity) {
      throw errorClave('capacidad' + clave[0].toUpperCase() + clave.slice(1),
                       lista.capacity);
    }
  }

  const tocados = new Set();
  if (cambios.money !== undefined) tocados.add(perfil.dinero.fichero);
  if (cambios.bank !== undefined && perfil.banco) tocados.add(perfil.banco.fichero);
  for (const clave of Object.keys(cambios.listas || {})) {
    tocados.add(perfil.listas[clave].fichero);
  }
  const movimientos = (cambios.movimientos || []).length ? cambios.movimientos : null;
  if (movimientos) {
    for (const m of movimientos) {
      const existe = save.movimientos && save.movimientos.lista.find((x) => x.id === m.id);
      const fijos = (existe && existe.fijos) || [];
      if (fijos.some((campo) => m[campo] !== undefined)) throw errorClave('movimientoInvalido', m.id);
      const valido = Object.entries(CAMPOS_MOVIMIENTO).every(([campo, { min, max }]) =>
        m[campo] === undefined
        || (Number.isInteger(m[campo]) && m[campo] >= min && m[campo] <= max));
      if (!existe || !valido) throw errorClave('movimientoInvalido', m.id);
    }
    tocados.add(perfil.movimientos.fichero);
  }

  const pokemon = (cambios.pokemon || []).length ? cambios.pokemon : null;
  if (pokemon) {
    for (const c of pokemon) {
      const p = save.pokemon && save.pokemon[c.id];
      const valido = Object.entries(CAMPOS_POKEMON).every(([campo, { min, max }]) =>
        c[campo] === undefined
        || (Number.isInteger(c[campo]) && c[campo] >= min && c[campo] <= max));
      if (!p || !valido) throw errorClave('pokemonInvalido', p ? p.nombre : c.id);
      if (p.sinFicha) throw errorClave('pokemonSinFicha', p.nombre);
      if (c.moves !== undefined && !huecosValidos(save, p, c.moves)) {
        throw errorClave('pokemonMovimientos', p.nombre);
      }
      tocados.add('game_system');
      if (p.equipo !== null) tocados.add('game_data');
    }
  }

  const salida = [];
  for (const n of NOMBRES_FICHERO) {
    if (!save.crudos[n]) continue;
    if (!tocados.has(n)) { salida.push({ nombre: n, datos: save.crudos[n] }); continue; }
    const r = reconstruir(save, n, { money: cambios.money, bank: cambios.bank,
                                     listas: cambios.listas || {}, movimientos, pokemon });
    salida.push({ nombre: n, datos: await perfil.codec.cerrar(r.bytes), checksum: r.checksum });
  }
  return salida;
}

return { PERFILES, NOMBRES_FICHERO, REGISTRO_BITS, MAX_QUANTITY, ITEM_FLAGS,
         nuevoItem, readBits, writeBits, copyBits, popcountHasta, checksumBit,
         bitsDeRegistro, bitsDeLista, leerLista, escribirItems,
         CAMPOS_MOVIMIENTO, leerMovimientos, CAMPOS_POKEMON, leerPokemon,
         firmados, localizarBolsa, detectar, cargar, construir, reconstruir };
})();
