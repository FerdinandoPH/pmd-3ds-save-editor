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

// `checksumFase`: el fichero mide ceil((L + 8) / 8) bytes, así que L queda en una
// ventana de 8 posiciones. Lo que la fija es que L mod 8 es constante por fichero:
// todo lo de longitud variable son registros de 72 bits, múltiplos de 8. Las fases
// están medidas contra el emulador, fichero a fichero.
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
    checksumFase: { game_data: 2, game_system: 4, game_header: 2 },
    // game_data acaba en 4 parejas de 32+32 bits pequeñas: sirven para alinear L.
    checksumCola: { game_data: true },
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
 * Posición del byte de checksum dentro de un fichero de guardado.
 *
 * El fichero mide ceil((L + 8) / 8) bytes, así que L cae en una ventana de 8
 * posiciones. La fase de perfil (L mod 8) sirve de primera opción, pero no es
 * constante en todas las partidas: algo de longitud variable no es múltiplo de 8
 * bits. Se descartan los L que dejarían un bit a uno en el relleno de detrás del
 * checksum, y entre los que quedan:
 *  1. si el perfil lo pide (`checksumCola`), se mira la cola del stream, que son
 *     palabras de 32 bits pequeñas (ver `colaAlineada`);
 *  2. si no, vale la fase del perfil, siempre que sobreviva;
 *  3. y si no, el único L cuyo byte coincide con el popcount.
 */
function checksumBit(data, perfil, fichero) {
  const fase = perfil.checksumFase[fichero];
  if (fase === undefined) throw new Error('fichero desconocido: ' + fichero);
  const bits = data.length * 8;
  const tope = bits - 8;                        // mayor posición posible
  let ultimo = bits - 1;                        // último bit a uno del fichero
  while (ultimo >= 0 && !((data[ultimo >> 3] >> (ultimo & 7)) & 1)) ultimo--;
  const minimo = Math.max(tope - 7, ultimo - 7);  // el checksum debe cubrir ese bit

  if (perfil.checksumCola && perfil.checksumCola[fichero]) {
    const L = colaAlineada(data, minimo, tope);
    if (L !== null) return L;
  }

  const porFase = tope - (((tope - fase) % 8) + 8) % 8;  // mayor L <= tope con L ≡ fase
  if (porFase >= minimo) return porFase;

  const aciertos = [];
  for (let L = minimo; L <= tope; L++) {
    if (readBits(data, L, 8) === (popcountHasta(data, L) & 0xff)) aciertos.push(L);
  }
  if (aciertos.length === 1) return aciertos[0];
  throw errorClave('sinChecksum', fichero);
}

/**
 * El stream de `game_data` de Gates acaba en 4 parejas de (32 + 32) bits, justo
 * antes del checksum. Son números pequeños (en las partidas vistas, (n, 1) y una
 * pareja a cero). Leídas con la rejilla corrida a la derecha, cada palabra se
 * lleva el bit bajo de la siguiente en su bit alto y sale enorme; corridas a la
 * izquierda, salen duplicadas pero pequeñas. La rejilla buena es, pues, la más a la
 * derecha en la que las 8 palabras son pequeñas. Si ninguna rejilla de la ventana
 * es descartable la cola no informa, y se devuelve null.
 */
function colaAlineada(data, minimo, tope) {
  const pequena = (L) => {
    for (let i = 1; i <= 8; i++) {
      if (L - 32 * i < 0 || readBits(data, L - 32 * i, 32) >= 2 ** 24) return false;
    }
    return true;
  };
  for (let L = tope; L >= minimo; L--) {
    if (pequena(L)) return L === tope ? null : L;
  }
  return null;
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
  for (const n of necesarios) {
    if (!streams[n]) throw errorClave('faltaFichero', n);
  }

  // Sólo se calcula el checksum de los ficheros que el editor puede llegar a
  // tocar: la fase de los demás no está medida y no hace falta, porque salen
  // igual que entraron.
  const checksum = {};
  for (const n of necesarios) {
    const pos = checksumBit(streams[n], perfil, n);
    checksum[n] = { pos, byte: readBits(streams[n], pos, 8) };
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
  return {
    juego, perfil, crudos: ficheros, streams, checksum, listas,
    money: readBits(streams[perfil.dinero.fichero], perfil.dinero.bit, perfil.dinero.bits),
    plausible: Object.values(listas).every(coherente),
  };
}

// --- escritura ----------------------------------------------------------------

/**
 * Reconstruye un fichero aplicando los cambios de una lista y, si toca, del dinero.
 *
 * Al insertar o quitar un registro, todo lo que va detrás se desplaza y el byte de
 * checksum se mueve con ello; como los registros miden múltiplos de 8 bits la fase
 * de L se conserva y el fichero crece o mengua un número entero de bytes. El
 * contenido de la cola no cambia, así que el checksum se ajusta por diferencia:
 * basta comparar el popcount de la parte reescrita antes y después.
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
    .map(([clave]) => ({ lista: save.listas[clave], items: cambios.listas[clave] }))
    .sort((a, b) => b.lista.bit - a.lista.bit);

  let out = new Uint8Array(origen);
  let nuevoL = L;

  for (const { lista, items } of afectadas) {
    const finViejo = lista.fin;
    const anchoNuevo = bitsDeLista(juego, items);
    const finNuevo = lista.inicio + anchoNuevo;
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

  // El checksum se compara sobre todo el fichero salvo sus propios 8 bits.
  const previo = save.checksum[fichero].byte;
  const delta = popcountSinChecksum(out, nuevoL) - popcountSinChecksum(origen, L);
  const nuevo = (previo + delta) & 0xff;
  writeBits(out, nuevoL, 8, nuevo);
  return { bytes: out, checksum: { previo, nuevo, delta }, checksumPos: nuevoL };
}

function popcountSinChecksum(data, pos) {
  let n = popcountHasta(data, data.length * 8);
  for (let i = 0; i < 8; i++) n -= (data[(pos + i) >> 3] >> ((pos + i) & 7)) & 1;
  return n;
}

/**
 * Aplica los cambios y devuelve los ficheros listos para guardar, ya envueltos.
 * `cambios` es { money, listas: { bolsa: [...], almacen: [...] } }.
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
  for (const clave of Object.keys(cambios.listas || {})) {
    tocados.add(perfil.listas[clave].fichero);
  }

  const salida = [];
  for (const n of NOMBRES_FICHERO) {
    if (!save.crudos[n]) continue;
    if (!tocados.has(n)) { salida.push({ nombre: n, datos: save.crudos[n] }); continue; }
    const r = reconstruir(save, n, { money: cambios.money, listas: cambios.listas || {} });
    salida.push({ nombre: n, datos: await perfil.codec.cerrar(r.bytes), checksum: r.checksum });
  }
  return salida;
}

return { PERFILES, NOMBRES_FICHERO, REGISTRO_BITS, MAX_QUANTITY, ITEM_FLAGS,
         nuevoItem, readBits, writeBits, copyBits, popcountHasta, checksumBit,
         bitsDeRegistro, bitsDeLista, leerLista, escribirItems,
         firmados, localizarBolsa, detectar, cargar, construir, reconstruir };
})();
