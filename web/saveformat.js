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
// El checksum suma el valor de cada byte transferido en operaciones de 8+ bits,
// pero suma bits individuales en rutas bit a bit. La contribución de cantidad es
// específica del tipo de objeto en GTI USA: Lustrous Metal (657) usa la ruta bit
// a bit; la lógica europea validada conserva la suma por transferencia.
// Se ajusta por diferencia, preservando el resto de la suma original. Detalles en
// docs/save_format.md y docs/save_format_psmd.md.
//
// Lo que cambia entre juegos vive en PERFILES; el resto del fichero es común.

const PMD = (function () {
'use strict';

const NOMBRES_FICHERO = ['game_data', 'game_header', 'game_system'];
const REGISTRO_BITS = 72;      // id 12 | flags 32 | cantidad 12 | a 8 | b 8
const MAX_QUANTITY = 4095;     // el campo son 12 bits
// Máximos confirmados en el almacén del GTI USA: Lustrous Metal (657), 8;
// Well Water (674), 90.
const MAX_QUANTITY_ITEM_US = { gti: { 657: 8, 674: 90 } };

// En GTI USA, Lustrous Metal (657) suma los bits de la cantidad individualmente;
// Losa de Piedra (661) y los demás ids comprobados suman el valor numérico.
const QUANTITY_CHECKSUM_BITWISE_US = { gti: { 657: true } };

function maxQuantity(juego, id, usa) {
  const limits = usa && MAX_QUANTITY_ITEM_US[juego];
  return (limits && limits[id]) || MAX_QUANTITY;
}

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
    // En GTI cada lista trae capacidad y cuenta de 32 bits cada una.
    cabeceraBits: 64,
    bitsCapacidad: 32,
    bitsCuenta: 32,
    conCapacidad: true,
    dinero: { fichero: 'game_data', bit: 40, bits: 32 },
    listas: {
      bolsa:   { fichero: 'game_data',   bit: 4146, conCantidad: false },
      almacen: { fichero: 'game_system', bit: 942,  conCantidad: true },
    },
    checksumFase: { game_data: 2, game_system: 4, game_header: 2 },
    prefijoUS: 51,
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

/** Checksum contribution of one integer transfer through FUN_004728B8. */
function contribucionTransferencia(valor, bits) {
  let suma = 0;
  while (bits >= 8) {
    suma += valor & 0xff;
    valor = Math.floor(valor / 256);
    bits -= 8;
  }
  while (bits-- > 0) {
    suma += valor & 1;
    valor = Math.floor(valor / 2);
  }
  return suma;
}

function popcountValor(valor, bits) {
  let suma = 0;
  for (let i = 0; i < bits; i++) suma += Math.floor(valor / 2 ** i) % 2;
  return suma;
}

function contribucionItem(item, juego, usa) {
  const cantidad = usa && QUANTITY_CHECKSUM_BITWISE_US[juego]
    && QUANTITY_CHECKSUM_BITWISE_US[juego][item.id]
    ? popcountValor(item.quantity, 12)
    : contribucionTransferencia(item.quantity, 12);
  return contribucionTransferencia(item.id, 12)
    + contribucionTransferencia(item.flags >>> 0, 32)
    + cantidad
    + contribucionTransferencia(item.a, 8)
    + contribucionTransferencia(item.b, 8);
}

function deltaLista(anterior, nuevo, juego, usa) {
  let delta = contribucionTransferencia(nuevo.length, 32)
    - contribucionTransferencia(anterior.length, 32);
  for (const item of anterior) delta -= contribucionItem(item, juego, usa);
  for (const item of nuevo) delta += contribucionItem(item, juego, usa);
  return delta;
}

/** Posición del byte de checksum dentro de un fichero de guardado. */
function checksumBit(data, perfil, fichero) {
  const fase = perfil.checksumFase[fichero];
  if (fase === undefined) throw new Error('fichero desconocido: ' + fichero);
  const tope = data.length * 8 - 8;             // mayor posición posible
  return tope - (((tope - fase) % 8) + 8) % 8;  // el mayor L <= tope con L ≡ fase
}

// --- listas de objetos --------------------------------------------------------

/** Bits que ocupa el registro de un objeto: 72, o 88 en los Brazales de PSMD. */
function bitsDeRegistro(juego, id) {
  const tabla = (typeof ITEM_EXTRA_BITS !== 'undefined' && ITEM_EXTRA_BITS[juego]) || {};
  return REGISTRO_BITS + (tabla[id] || 0);
}

function leerLista(data, perfil, juego, def) {
  const bit = def.bit;
  const bitsCapacidad = perfil.bitsCapacidad || perfil.cabeceraBits / 2;
  const bitsCuenta = perfil.bitsCuenta || perfil.cabeceraBits - bitsCapacidad;
  const capacity = perfil.conCapacidad ? readBits(data, bit, bitsCapacidad) : def.capacidad;
  const count = readBits(data, bit + bitsCapacidad, bitsCuenta);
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

function listaCoherente(data, bit, cantidadBits, perfil, juego, conCantidad) {
  const lista = leerLista(data, perfil, juego, { bit, conCantidad });
  return coherente(lista) ? lista : null;
}

/** Locate the USA export's storage list, whose stream has a variable prelude. */
function localizarAlmacenUS(data, perfil, juego) {
  const desde = 0;
  const hasta = data.length * 8 - 64;
  for (let bit = desde; bit < hasta; bit++) {
    const capacity = readBits(data, bit, 32);
    const count = readBits(data, bit + 32, 32);
    if (capacity !== 739 || count > capacity) continue;
    const lista = listaCoherente(data, bit, 64, perfil, juego, true);
    if (lista) return lista;
  }
  throw errorClave('noSeInterpreta', 'almacén no encontrado');
}

function bolsaUSAValida(lista) {
  return lista.capacity === 48 && lista.count === 10 && lista.items.length === 10
    && lista.items.slice(0, 8).every((item) => firmados([item]))
    && lista.items.slice(8).every((item) => Number.isInteger(item.id)
      && item.id > 0 && item.id < 1000);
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

function juegoPrefix(save, fichero) {
  const bytes = save.crudos[fichero];
  return save.juego === 'gti' && bytes && bytes[0] === 0x17
    && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 0
    ? save.perfil.prefijoUS : 0;
}

function concatBytes(prefijo, cuerpo) {
  const salida = new Uint8Array(prefijo.length + cuerpo.length);
  salida.set(prefijo);
  salida.set(cuerpo, prefijo.length);
  return salida;
}

/** Reconoce el juego por el envoltorio del fichero, sin llegar a interpretarlo. */
function detectar(ficheros) {
  const uno = ficheros.game_data || ficheros.game_system || ficheros.game_header;
  if (!uno) return null;
  const tienePrefijoUS = (bytes) => bytes && bytes[0] === 0x17
    && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 0;
  const esPsmd = !tienePrefijoUS(uno) && uno.length > PIE_PSMD_BYTES + 2 && uno[0] === 0x78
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
  const prefijos = {};
  for (const n of NOMBRES_FICHERO) {
    if (ficheros[n]) {
      const prefijo = juego === 'gti' && ficheros[n][0] === 0x17
        && ficheros[n][1] === 0 && ficheros[n][2] === 0 && ficheros[n][3] === 0
        ? perfil.prefijoUS : 0;
      prefijos[n] = prefijo;
      streams[n] = await perfil.codec.abrir(ficheros[n].subarray(prefijo));
    }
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
    if (juego === 'gti' && clave === 'almacen' && prefijos[def.fichero]) {
      listas[clave] = localizarAlmacenUS(stream, perfil, juego);
    } else {
      const situada = def.tras
        ? { ...def, bit: localizarBolsa(stream, perfil, juego, listas[def.tras].fin) }
        : def;
      listas[clave] = leerLista(stream, perfil, juego, situada);
    }
  }
  return {
    juego, perfil, crudos: ficheros, prefijos, streams, checksum, listas,
    money: readBits(streams[perfil.dinero.fichero], perfil.dinero.bit, perfil.dinero.bits),
    plausible: Object.values(listas).every((lista) => coherente(lista)
      || (juego === 'gti' && lista === listas.bolsa && bolsaUSAValida(lista))),
  };
}

// --- escritura ----------------------------------------------------------------

/**
 * Reconstruye un fichero aplicando los cambios de una lista y, si toca, del dinero.
 *
 * Al insertar o quitar un registro, todo lo que va detrás se desplaza y el byte de
 * checksum se mueve con ello; como los registros miden múltiplos de 8 bits la fase
 * de L se conserva y el fichero crece o mengua un número entero de bytes. El
 * contenido de la cola no cambia. El checksum se ajusta por diferencia de las
 * contribuciones de cada campo serializado; las transferencias de 8+ bits suman
 * el valor de cada byte y los bits sueltos se suman individualmente.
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

  const previo = save.checksum[fichero].byte;
  let delta = 0;
  if (juego === 'gti') {
    if (cambios.money !== undefined && perfil.dinero.fichero === fichero) {
      delta += contribucionTransferencia(cambios.money, perfil.dinero.bits)
        - contribucionTransferencia(save.money, perfil.dinero.bits);
    }
    for (const [clave, items] of Object.entries(cambios.listas || {})) {
      if (perfil.listas[clave].fichero !== fichero) continue;
      delta += deltaLista(save.listas[clave].items, items, juego,
                          !!save.prefijos[fichero]);
    }
  } else {
    // PSMD's checksum is bitwise for all fields currently edited.
    delta = popcountHasta(out, nuevoL) - popcountHasta(origen, L);
  }
  const nuevo = (previo + delta) & 0xff;
  writeBits(out, nuevoL, 8, nuevo);
  return { bytes: out, checksum: { previo, nuevo, delta }, checksumPos: nuevoL };
}

/**
 * Aplica los cambios y devuelve los ficheros listos para guardar, ya envueltos.
 * `cambios` es { money, listas: { bolsa: [...], almacen: [...] } }.
 */
async function construir(save, cambios) {
  const { perfil } = save;
  for (const [clave, items] of Object.entries(cambios.listas || {})) {
    if (!perfil.listas[clave].conCantidad) continue;
    for (const item of items) {
      const fichero = perfil.listas[clave].fichero;
      const max = maxQuantity(save.juego, item.id,
                              !!(save.prefijos && save.prefijos[fichero]));
      if (item.quantity > max) {
        throw errorClave('cantidadMaxima', item.id, max);
      }
    }
  }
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
    const prefijo = juegoPrefix(save, n) || (save.prefijos && save.prefijos[n]) || 0;
    const cuerpo = await perfil.codec.cerrar(r.bytes);
    const datos = prefijo ? concatBytes(save.crudos[n].subarray(0, prefijo), cuerpo) : cuerpo;
    salida.push({ nombre: n, datos, checksum: r.checksum });
  }
  return salida;
}

return { PERFILES, NOMBRES_FICHERO, REGISTRO_BITS, MAX_QUANTITY, ITEM_FLAGS,
         maxQuantity,
         nuevoItem, readBits, writeBits, copyBits, popcountHasta, checksumBit,
         bitsDeRegistro, bitsDeLista, leerLista, escribirItems,
         firmados, localizarBolsa, detectar, cargar, construir, reconstruir };
})();
