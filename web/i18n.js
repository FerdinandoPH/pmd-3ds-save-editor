// Textos de la interfaz. Se carga como script clásico para que index.html
// funcione abriéndolo con doble clic.
//
// Para añadir un idioma basta con copiar un bloque entero y traducirlo, y
// añadir sus nombres de objeto en items.js (tools/gen_items.py).

const I18N = (function () {
'use strict';

const TEXTOS = {
  es: {
    idioma: 'Español',
    titulo: 'Editor de guardado — Pokémon Mundo Misterioso (3DS)',
    cabecera: 'Editor de guardado',
    subtitulo: 'Pokémon Mundo Misterioso para Nintendo 3DS',
    etiquetaIdioma: 'Idioma',

    juegoGti: 'Portales al Infinito',
    juegoPsmd: 'Mundo Megamisterioso',
    detectado: 'Partida de {0}.',

    avisoFuerte: 'Haz una copia de seguridad de tu partida antes de sustituir nada.',
    aviso: 'Si el guardado no le cuadra al juego, la partida se pierde.',

    pasoCargar: '1. Carga la partida',
    explicaCargar: 'Selecciona los ficheros de tu partida (game_data, game_header ' +
                   'y game_system), o arrastra aquí la carpeta o un ZIP que los ' +
                   'contenga. Sirve para las versiones europea y americana. Todo ' +
                   'ocurre en tu navegador: no se envía nada a ningún sitio.',
    soltarAqui: 'o suelta los ficheros aquí',

    pasoEditar: '2. Edita',
    dinero: 'Dinero',
    banco: 'Dinero en el banco',
    bolsa: 'Objetos de la bolsa',
    notaBolsa: 'Cada ranura lleva un objeto: para llevar cinco Semillas Cura hacen ' +
               'falta cinco ranuras.',
    almacen: 'Almacén',
    notaAlmacen: 'Las entradas del almacén sí llevan cantidad.',
    notaEquipo: 'Los objetos que llevan puestos tus Pokémon también ocupan sitio aquí; ' +
                'si los quitas, se los quitas a ellos.',

    columnaObjeto: 'Objeto',
    columnaCantidad: 'Cantidad',
    quitar: 'Quitar',
    anadir: 'Añadir ranura',

    pasoDescargar: '3. Descarga',
    explicaDescargar: 'Descarga el ZIP y copia los ficheros sobre los de tu ' +
                      'partida, con la misma herramienta que usaste para sacarlos.',
    botonDescargar: 'Descargar partida modificada (ZIP)',

    pie: 'Editor no oficial, hecho por afición. Sin relación con Nintendo, ' +
         'The Pokémon Company ni Spike Chunsoft.',

    // Mensajes
    faltaGameData: 'Faltan ficheros. Selecciona los de tu partida: game_data, ' +
                   'game_header y game_system.',
    faltaFichero: 'Falta {0}, y hace falta para esta partida.',
    sinBolsa: 'No se encontró la bolsa dentro del guardado. Puede ser una versión ' +
              'del juego que este editor no conoce.',
    sinChecksum: 'No se pudo situar el checksum de {0}. Puede ser una versión ' +
                 'del juego que este editor no conoce.',
    ignorados: 'Ignorado: {0}, que no se llama como un fichero de guardado.',
    zipIlegible: 'No se pudo abrir el ZIP {0}: {1}',
    noSeInterpreta: 'No se pudo leer el guardado: {0}',
    noEsEsteJuego: 'Esto no parece una partida de estos juegos: las listas de objetos ' +
                   'no se leen de forma coherente. No se edita nada.',
    sinCompresion: 'Tu navegador no puede descomprimir este guardado. Prueba con ' +
                   'Chrome, Edge o Firefox actualizados.',
    cargado: 'Partida cargada.',
    sinGameHeader: 'sin game_header',
    dineroFuera: 'El dinero debe estar entre 0 y {0}.',
    bancoFuera: 'El dinero del banco debe estar entre 0 y {0}.',
    descargado: 'Descargado. Copia los ficheros sobre los de tu partida, con ' +
                'la copia de seguridad hecha.',
    capacidadBolsa: 'La bolsa admite como mucho {0} ranuras.',
    capacidadAlmacen: 'El almacén admite como mucho {0} entradas.',

    ranuras: '{0} de {1} ranuras ocupadas.',
    entradas: '{0} de {1} entradas.',
    sinNombre: 'objeto {0}',
    navInventario: 'Inventario',
    navMovimientos: 'Movimientos',
    navPokemon: 'Pokémon',
    notaPokemon: 'Cambiar el nivel no recalcula las estadísticas ni la experiencia: ajústalas también.',
    columnaPokemon: 'Pokémon',
    col_level: 'Nivel',
    col_exp: 'Exp.',
    col_hp: 'PS',
    col_atk: 'Ataque',
    col_def: 'Defensa',
    col_spa: 'At. Esp.',
    col_spd: 'Def. Esp.',
    enEquipo: 'En el equipo',
    pokemonVistos: '{0} Pokémon, {1} editados.',
    sinPokemon: 'No se han encontrado Pokémon reclutados.',
    pokemonInvalido: 'Valor no válido para {0}.',
    columnaMovimientos: 'Movimientos',
    huecoMovimiento: 'movimiento {0}',
    huecoVacio: '— vacío —',
    movimientosNoEditables: 'No editables',
    pokemonMovimientos: 'Movimientos no válidos para {0}.',
    sinFichaEquipo: 'En el equipo: no se ha encontrado su ficha, no se puede editar',
    pokemonSinFicha: '{0} está en el equipo, pero no se ha encontrado su ficha en game_data: editarlo no tendría efecto.',
    notaMovimientos: 'Sólo para Portales al Infinito. Precisión 101 significa que no ' +
                     'falla nunca. Debajo de cada casilla, el valor de base. Los cambios ' +
                     'de la página de inventario no pasan aquí: descarga allí y carga ' +
                     'aquí ese ZIP.',
    buscar: 'Buscar',
    soloCambiados: 'Sólo los mejorados o editados',
    columnaMovimiento: 'Movimiento',
    columnaPotencia: 'Potencia',
    columnaPrecision: 'Precisión',
    valorBase: 'base {0}',
    sinLocalizar: 'sin localizar',
    movimientosVistos: '{0} movimientos a la vista, {1} editados.',
    soloGti: 'Los movimientos sólo se pueden editar en Portales al Infinito.',
    sinMovimientos: 'No se encontró la tabla de movimientos. No se edita nada.',
    movimientoInvalido: 'Valor no válido en el movimiento {0}.',
    sinNombreMovimiento: 'movimiento {0}',
  },

  en: {
    idioma: 'English',
    titulo: 'Save editor — Pokémon Mystery Dungeon (3DS)',
    cabecera: 'Save editor',
    subtitulo: 'Pokémon Mystery Dungeon for Nintendo 3DS',
    etiquetaIdioma: 'Language',

    juegoGti: 'Gates to Infinity',
    juegoPsmd: 'Super Mystery Dungeon',
    detectado: '{0} save.',

    avisoFuerte: 'Back up your save before replacing anything.',
    aviso: "If the game doesn't accept the save, the adventure is lost.",

    pasoCargar: '1. Load your save',
    explicaCargar: 'Pick the files from your save (game_data, game_header and ' +
                   'game_system), or drop the folder or a ZIP that holds them here. ' +
                   'Works with the European and American versions. Everything ' +
                   'happens in your browser: nothing is uploaded anywhere.',
    soltarAqui: 'or drop the files here',

    pasoEditar: '2. Edit',
    dinero: 'Money',
    banco: 'Money in the bank',
    bolsa: 'Bag items',
    notaBolsa: 'Each slot holds one item: carrying five Heal Seeds takes five slots.',
    almacen: 'Storage',
    notaAlmacen: 'Storage entries do carry a quantity.',
    notaEquipo: 'Items your Pokémon are holding take up room here too; removing one ' +
                'takes it away from them.',

    columnaObjeto: 'Item',
    columnaCantidad: 'Quantity',
    quitar: 'Remove',
    anadir: 'Add slot',

    pasoDescargar: '3. Download',
    explicaDescargar: 'Download the ZIP and copy the files over your save, using ' +
                      'the same tool you used to get them out.',
    botonDescargar: 'Download modified save (ZIP)',

    pie: 'Unofficial fan-made editor. Not affiliated with Nintendo, The Pokémon ' +
         'Company or Spike Chunsoft.',

    faltaGameData: 'Files are missing. Pick the ones from your save: game_data, ' +
                   'game_header and game_system.',
    faltaFichero: '{0} is missing, and this save needs it.',
    sinBolsa: 'The bag could not be found inside the save. This may be a version ' +
              'of the game the editor does not know about.',
    sinChecksum: 'The checksum of {0} could not be located. This may be a version ' +
                 'of the game the editor does not know about.',
    ignorados: 'Ignored: {0} — not named like a save file.',
    zipIlegible: 'The ZIP {0} could not be opened: {1}',
    noSeInterpreta: 'The save could not be read: {0}',
    noEsEsteJuego: "This doesn't look like a save from these games: the item lists " +
                   'make no sense. Nothing will be edited.',
    sinCompresion: 'Your browser cannot decompress this save. Try an up-to-date ' +
                   'Chrome, Edge or Firefox.',
    cargado: 'Save loaded.',
    sinGameHeader: 'no game_header',
    dineroFuera: 'Money must be between 0 and {0}.',
    bancoFuera: 'Bank money must be between 0 and {0}.',
    descargado: 'Downloaded. Copy the files over your save, once you have a ' +
                'backup.',
    capacidadBolsa: 'The bag holds at most {0} slots.',
    capacidadAlmacen: 'The storage holds at most {0} entries.',

    ranuras: '{0} of {1} slots used.',
    entradas: '{0} of {1} entries.',
    sinNombre: 'item {0}',
    navInventario: 'Inventory',
    navMovimientos: 'Moves',
    navPokemon: 'Pokémon',
    notaPokemon: 'Changing the level does not recalculate stats or experience: adjust those too.',
    columnaPokemon: 'Pokémon',
    col_level: 'Level',
    col_exp: 'Exp.',
    col_hp: 'HP',
    col_atk: 'Attack',
    col_def: 'Defense',
    col_spa: 'Sp. Atk',
    col_spd: 'Sp. Def',
    enEquipo: 'In the team',
    pokemonVistos: '{0} Pokémon, {1} edited.',
    sinPokemon: 'No recruited Pokémon were found.',
    pokemonInvalido: 'Invalid value for {0}.',
    columnaMovimientos: 'Moves',
    huecoMovimiento: 'move {0}',
    huecoVacio: '— empty —',
    movimientosNoEditables: 'Not editable',
    pokemonMovimientos: 'Invalid moves for {0}.',
    sinFichaEquipo: 'In the team: its record was not found, so it cannot be edited',
    pokemonSinFicha: '{0} is in the team, but its game_data record was not found: editing it would have no effect.',
    notaMovimientos: 'Gates to Infinity only. Accuracy 101 means the move never misses. ' +
                     'The base value is shown under each box. Edits made on the ' +
                     'inventory page do not carry over: download there, then load that ' +
                     'ZIP here.',
    buscar: 'Search',
    soloCambiados: 'Only boosted or edited moves',
    columnaMovimiento: 'Move',
    columnaPotencia: 'Power',
    columnaPrecision: 'Accuracy',
    valorBase: 'base {0}',
    sinLocalizar: 'not mapped yet',
    movimientosVistos: '{0} moves shown, {1} edited.',
    soloGti: 'Moves can only be edited in Gates to Infinity saves.',
    sinMovimientos: 'The move table could not be found. Nothing will be edited.',
    movimientoInvalido: 'Invalid value for move {0}.',
    sinNombreMovimiento: 'move {0}',
  },
};

const POR_DEFECTO = 'en';
let actual = POR_DEFECTO;

/** Primer idioma del navegador que tengamos traducido. */
function detectar() {
  for (const etiqueta of navigator.languages || [navigator.language || '']) {
    const codigo = String(etiqueta).slice(0, 2).toLowerCase();
    if (TEXTOS[codigo]) return codigo;
  }
  return POR_DEFECTO;
}

function idiomas() {
  return Object.keys(TEXTOS).map((c) => ({ codigo: c, nombre: TEXTOS[c].idioma }));
}

function idioma() { return actual; }

function usar(codigo) {
  actual = TEXTOS[codigo] ? codigo : POR_DEFECTO;
  return actual;
}

/** Texto traducido, con {0}, {1}... sustituidos por los argumentos. */
function t(clave, ...args) {
  const texto = (TEXTOS[actual] || {})[clave] ?? TEXTOS[POR_DEFECTO][clave] ?? clave;
  return texto.replace(/\{(\d+)\}/g, (m, i) => (args[i] === undefined ? m : args[i]));
}

return { t, usar, idioma, idiomas, detectar };
})();
