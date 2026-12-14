// Página de movimientos: potencia, precisión y PP. La lógica del formato vive en
// saveformat.js y lo común con el inventario en common.js.
'use strict';

const CAMPOS = ['power', 'accuracy', 'pp'];

let save = null;
let edicion = new Map();    // id -> copia de trabajo { power, accuracy, pp }

const nombre = (id) => (MOVE_NAMES[I18N.idioma()] || MOVE_NAMES.en)[id]
  || t('sinNombreMovimiento', id);

const editado = (m) => CAMPOS.some((c) => edicion.get(m.id)[c] !== m[c]);
const mejorado = (m) => CAMPOS.some((c) => m[c] !== m.base[c]);

function aplicarIdioma(codigo) {
  const usado = I18N.usar(codigo);
  try { localStorage.setItem(CLAVE_IDIOMA, usado); } catch (e) { /* modo privado */ }
  document.documentElement.lang = usado;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.textContent = t(el.dataset.i18n);
  }
  $('#idioma').value = usado;
  repintarMensajes();
  if (save) pintar();
}

async function recibirFicheros(lista) {
  const el = $('#estado-carga');
  const fallar = (texto) => {
    save = null;
    $('#paso-editar').hidden = $('#paso-descargar').hidden = true;
    estado(el, texto, 'error');
  };
  const entradas = await desempaquetar(lista, el);
  if (!entradas) { save = null; $('#paso-editar').hidden = $('#paso-descargar').hidden = true; return; }

  const crudos = {};
  for (const { nombre: n, datos } of entradas) {
    if (PMD.NOMBRES_FICHERO.includes(n)) crudos[n] = datos;
  }
  const juego = PMD.detectar(crudos);
  if (!juego) return fallar(() => t('faltaGameData'));
  if (juego !== 'gti') return fallar(() => t('soloGti'));
  let cargado;
  try {
    cargado = await PMD.cargar(juego, crudos);
  } catch (e) {
    return fallar(() => (e.clave ? t(e.clave, ...(e.datos || [])) : t('noSeInterpreta', e.message)));
  }
  if (!cargado.plausible) return fallar(() => t('noEsEsteJuego'));
  const def = cargado.perfil.movimientos;
  cargado.movimientos = PMD.leerMovimientos(cargado.streams[def.fichero], def);
  if (!cargado.movimientos) return fallar(() => t('sinMovimientos'));

  save = cargado;
  edicion = new Map(save.movimientos.lista.map((m) =>
    [m.id, { power: m.power, accuracy: m.accuracy, pp: m.pp }]));
  estado($('#estado-descarga'), '');
  estado(el, () => t('cargado') + (save.crudos.game_header ? '' : ' ' + t('sinGameHeader') + '.'),
         save.crudos.game_header ? 'ok' : 'error');
  pintar();
}

function campo(m, c, alCambiar) {
  const { min, max } = PMD.CAMPOS_MOVIMIENTO[c];
  const copia = edicion.get(m.id);
  const inp = document.createElement('input');
  inp.type = 'number';
  inp.min = min;
  inp.max = max;
  inp.value = copia[c];
  inp.setAttribute('aria-label', nombre(m.id) + ' ' + c);
  const marcar = () => inp.classList.toggle('editado', copia[c] !== m[c]);
  marcar();
  inp.addEventListener('change', () => {
    // Vacío: se vuelve al valor de la partida. Un valor que ya venía fuera de
    // rango sólo se recorta si se toca.
    const v = inp.value === '' ? m[c] : Math.max(min, Math.min(max, Math.round(Number(inp.value))));
    inp.value = copia[c] = v;
    marcar();
    alCambiar();
  });
  const base = document.createElement('small');
  base.textContent = t('valorBase', m.base[c]);
  if (m.fijos && m.fijos.includes(c)) {
    // El 0 / 101 guardado aquí no es el del golpe: mejor no enseñarlo.
    inp.type = 'text';
    inp.value = '—';
    inp.disabled = true;
    base.textContent = t('sinLocalizar');
  }
  const td = document.createElement('td');
  td.append(inp, base);
  return td;
}

function pintar() {
  const buscado = $('#buscar').value.trim().toLowerCase();
  const solo = $('#solo-cambiados').checked && !buscado;   // buscar mira en todos
  const visibles = save.movimientos.lista
    .filter((m) => (!solo || mejorado(m) || editado(m))
                && (!buscado || nombre(m.id).toLowerCase().includes(buscado)))
    .sort((a, b) => nombre(a.id).localeCompare(nombre(b.id), I18N.idioma()));

  const contar = () => {
    $('#movimientos-info').textContent = t('movimientosVistos', visibles.length,
      save.movimientos.lista.filter(editado).length);
  };
  const tbody = $('#movimientos tbody');
  tbody.replaceChildren(...visibles.map((m) => {
    const tr = document.createElement('tr');
    for (const texto of [m.id, nombre(m.id)]) {
      const td = document.createElement('td');
      td.textContent = texto;
      tr.append(td);
    }
    tr.append(...CAMPOS.map((c) => campo(m, c, contar)));
    return tr;
  }));
  contar();
  $('#paso-editar').hidden = false;
  $('#paso-descargar').hidden = false;
}

async function alDescargar() {
  const el = $('#estado-descarga');
  const movimientos = [];
  for (const m of save.movimientos.lista) {
    const cambio = { id: m.id };
    for (const c of CAMPOS) if (edicion.get(m.id)[c] !== m[c]) cambio[c] = edicion.get(m.id)[c];
    if (Object.keys(cambio).length > 1) movimientos.push(cambio);
  }
  let ficheros;
  try {
    ficheros = await PMD.construir(save, { movimientos });
  } catch (e) {
    estado(el, () => (e.clave ? t(e.clave, ...(e.datos || [])) : e.message), 'error');
    return;
  }
  descargarBlob('guardado.zip', ZIP.crear(ficheros));
  estado(el, () => t('descargado'), 'ok');
}

prepararSelectorIdioma();
$('#ficheros').addEventListener('change', (e) => recibirFicheros(e.target.files));
$('#buscar').addEventListener('input', () => { if (save) pintar(); });
$('#solo-cambiados').addEventListener('change', () => { if (save) pintar(); });
$('#descargar').addEventListener('click', alDescargar);
prepararZona(recibirFicheros);
