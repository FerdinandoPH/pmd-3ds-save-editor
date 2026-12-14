// Interfaz del editor. La lógica del formato vive en saveformat.js, los textos
// en i18n.js y el empaquetado en zip.js.
'use strict';

let save = null;      // partida cargada (ver PMD.cargar)
let edicion = {};     // copia de trabajo de las listas, por clave
let nombres = {};     // id de objeto -> nombre, en el juego e idioma activos
let idsOrdenados = [];

// --- idioma -------------------------------------------------------------------

function tablaNombres() {
  const juego = save ? save.juego : 'gti';
  return (typeof ITEM_NAMES !== 'undefined' && (ITEM_NAMES[juego] || {})[I18N.idioma()]) || {};
}

function aplicarIdioma(codigo) {
  const usado = I18N.usar(codigo);
  try { localStorage.setItem(CLAVE_IDIOMA, usado); } catch (e) { /* modo privado */ }
  document.documentElement.lang = usado;

  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }

  nombres = tablaNombres();
  idsOrdenados = Object.keys(nombres)
    .map(Number)
    .sort((a, b) => nombres[a].localeCompare(nombres[b], usado));

  $('#idioma').value = usado;
  repintarMensajes();
  if (save) pintarEditor();
}

// --- carga -------------------------------------------------------------------

async function recibirFicheros(lista) {
  const el = $('#estado-carga');
  const entradas = await desempaquetar(lista, el);
  if (!entradas) { save = null; return; }

  const crudos = {};
  const ignorados = [];
  for (const { nombre, datos } of entradas) {
    if (PMD.NOMBRES_FICHERO.includes(nombre)) crudos[nombre] = datos;
    else ignorados.push(nombre);
  }
  const sobra = () => (ignorados.length ? ' ' + t('ignorados', ignorados.join(', ')) : '');

  const juego = PMD.detectar(crudos);
  if (!juego) {
    save = null;
    estado(el, () => t('faltaGameData') + sobra(), 'error');
    return;
  }
  try {
    save = await PMD.cargar(juego, crudos);
  } catch (e) {
    save = null;
    estado(el, () => (e.clave ? t(e.clave, ...(e.datos || [])) : t('noSeInterpreta', e.message)),
           'error');
    return;
  }
  if (!save.plausible) {
    save = null;
    estado(el, () => t('noEsEsteJuego'), 'error');
    return;
  }

  const falta = () => (save.crudos.game_header ? '' : ' ' + t('sinGameHeader') + '.');
  estado(el, () => t('detectado', t(juego === 'psmd' ? 'juegoPsmd' : 'juegoGti'))
                 + ' ' + t('cargado') + falta() + sobra(),
         save.crudos.game_header ? 'ok' : 'error');

  // Copia de trabajo: se edita esta y sólo se toca el guardado al descargar, para
  // que dejarlo a medias no estropee nada.
  edicion = {};
  for (const clave of Object.keys(save.listas)) {
    edicion[clave] = save.listas[clave].items.map((it) => ({ ...it }));
  }
  aplicarIdioma(I18N.idioma());   // reordena los nombres del juego detectado y pinta
}

// --- edición -----------------------------------------------------------------

function selectorObjeto(seleccionado, alCambiar) {
  const sel = document.createElement('select');
  if (!(seleccionado in nombres)) {
    const o = document.createElement('option');
    o.value = seleccionado;
    o.textContent = t('sinNombre', seleccionado);
    sel.append(o);
  }
  for (const id of idsOrdenados) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = nombres[id];
    sel.append(o);
  }
  sel.value = String(seleccionado);
  sel.addEventListener('change', () => alCambiar(Number(sel.value)));
  return sel;
}

function campoCantidad(valor, alCambiar) {
  const inp = document.createElement('input');
  inp.type = 'number';
  inp.min = 0;
  inp.max = PMD.MAX_QUANTITY;
  inp.value = valor;
  inp.style.width = '6rem';
  inp.addEventListener('change', () => {
    const v = Math.max(0, Math.min(PMD.MAX_QUANTITY, Number(inp.value) | 0));
    inp.value = v;
    alCambiar(v);
  });
  return inp;
}

/**
 * Cambiar de objeto puede cambiar el tamaño del registro (en Megamisterioso los
 * Brazales ocupan más), así que al elegir uno se lleva consigo su plantilla.
 */
function cambiarObjeto(it, id) {
  const anchoViejo = PMD.bitsDeRegistro(save.juego, it.id);
  it.id = id;
  if (PMD.bitsDeRegistro(save.juego, id) !== anchoViejo) it.extra = 0;
}

/**
 * Pinta la tabla de una lista. Al añadir o quitar filas se modifica la lista in
 * situ y se repinta, porque cambian la numeración y los botones.
 */
function pintarTabla(tablaSel, lista, items, conCantidad, alCambiarNumero) {
  const repintar = () => {
    pintarTabla(tablaSel, lista, items, conCantidad, alCambiarNumero);
    alCambiarNumero();
  };
  const tbody = $(tablaSel + ' tbody');
  tbody.replaceChildren();
  items.forEach((it, i) => {
    const tr = document.createElement('tr');
    const tdN = document.createElement('td');
    tdN.textContent = i + 1;
    const tdObj = document.createElement('td');
    tdObj.append(selectorObjeto(it.id, (v) => cambiarObjeto(it, v)));
    tr.append(tdN, tdObj);
    if (conCantidad) {
      const tdC = document.createElement('td');
      tdC.append(campoCantidad(it.quantity, (v) => { it.quantity = v; }));
      tr.append(tdC);
    }
    const tdAcc = document.createElement('td');
    const quitar = document.createElement('button');
    quitar.type = 'button';
    quitar.className = 'menor';
    quitar.textContent = t('quitar');
    quitar.addEventListener('click', () => { items.splice(i, 1); repintar(); });
    tdAcc.append(quitar);
    tr.append(tdAcc);
    tbody.append(tr);
  });

  const tr = document.createElement('tr');
  const td = document.createElement('td');
  td.colSpan = conCantidad ? 4 : 3;
  const anadir = document.createElement('button');
  anadir.type = 'button';
  anadir.className = 'menor';
  anadir.textContent = t('anadir');
  anadir.disabled = items.length >= lista.capacity;
  anadir.addEventListener('click', () => {
    items.push(PMD.nuevoItem(idsOrdenados[0] ?? 1, 1));
    repintar();
  });
  td.append(anadir);
  tr.append(td);
  tbody.append(tr);
}

function pintarEditor() {
  $('#dinero').value = save.money;
  const hayBanco = save.bank !== null;
  $('#campo-banco').hidden = !hayBanco;
  if (hayBanco) $('#banco').value = save.bank;

  for (const clave of ['bolsa', 'almacen']) {
    const lista = save.listas[clave];
    const info = $('#' + clave + '-info');
    const conCantidad = !!lista.conCantidad;
    const items = edicion[clave];
    const refrescar = () => {
      info.textContent = t(conCantidad ? 'entradas' : 'ranuras', items.length, lista.capacity);
    };
    refrescar();
    pintarTabla('#' + clave, lista, items, conCantidad, refrescar);
  }

  $('#nota-equipo').hidden = save.juego !== 'psmd';
  $('#paso-editar').hidden = false;
  $('#paso-descargar').hidden = false;
}

// --- descarga ----------------------------------------------------------------

async function alDescargar() {
  const el = $('#estado-descarga');
  const valido = (v) => Number.isInteger(v) && v >= 0 && v <= 0xffffffff;
  const dinero = Number($('#dinero').value);
  if (!valido(dinero)) {
    estado(el, () => t('dineroFuera', 0xffffffff), 'error');
    return;
  }
  const cambios = { money: dinero, listas: edicion };
  if (save.bank !== null) {
    const banco = Number($('#banco').value);
    if (!valido(banco)) {
      estado(el, () => t('bancoFuera', 0xffffffff), 'error');
      return;
    }
    cambios.bank = banco;
  }

  let ficheros;
  try {
    ficheros = await PMD.construir(save, cambios);
  } catch (e) {
    estado(el, () => (e.clave ? t(e.clave, ...(e.datos || [])) : e.message), 'error');
    return;
  }

  descargarBlob('guardado.zip', ZIP.crear(ficheros));
  estado(el, () => t('descargado'), 'ok');
}

// --- arranque ----------------------------------------------------------------

prepararSelectorIdioma();

$('#ficheros').addEventListener('change', (e) => recibirFicheros(e.target.files));
$('#descargar').addEventListener('click', alDescargar);
prepararZona(recibirFicheros);
