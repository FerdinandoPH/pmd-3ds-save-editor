// Página de Pokémon: nivel, experiencia, PS y estadísticas de los reclutas. La
// lógica del formato vive en saveformat.js y lo común en common.js.
'use strict';

const CAMPOS = Object.keys(PMD.CAMPOS_POKEMON);

let save = null;
let edicion = [];    // copia de trabajo, en el mismo orden que save.pokemon

const movidos = (p) => !!p.movimientos
  && edicion[p.id].moves.some((id, i) => id !== p.movimientos[i]);
const editado = (p) => movidos(p) || CAMPOS.some((c) => edicion[p.id][c] !== p[c]);

const nombreMov = (id) => (MOVE_NAMES[I18N.idioma()] || MOVE_NAMES.en)[id]
  || t('sinNombreMovimiento', id);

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
  cargado.pokemon = PMD.leerPokemon(cargado.streams);
  if (!cargado.pokemon.length) return fallar(() => t('sinPokemon'));

  save = cargado;
  const def = save.perfil.movimientos;
  save.movimientos = PMD.leerMovimientos(save.streams[def.fichero], def);
  edicion = save.pokemon.map((p) => ({
    ...Object.fromEntries(CAMPOS.map((c) => [c, p[c]])),
    moves: p.movimientos && [...p.movimientos],
  }));
  estado($('#estado-descarga'), '');
  estado(el, () => t('cargado') + (save.crudos.game_header ? '' : ' ' + t('sinGameHeader') + '.'),
         save.crudos.game_header ? 'ok' : 'error');
  pintar();
}

function campo(p, c, alCambiar) {
  const { min, max } = PMD.CAMPOS_POKEMON[c];
  const copia = edicion[p.id];
  const inp = document.createElement('input');
  inp.type = 'number';
  inp.min = min;
  inp.max = max;
  inp.value = copia[c];
  inp.disabled = p.sinFicha;
  inp.className = 'campo-' + c;
  inp.setAttribute('aria-label', p.nombre + ' ' + t('col_' + c));
  const marcar = () => inp.classList.toggle('editado', copia[c] !== p[c]);
  marcar();
  inp.addEventListener('change', () => {
    const v = inp.value === '' ? p[c] : Math.max(min, Math.min(max, Math.round(Number(inp.value))));
    inp.value = copia[c] = v;
    marcar();
    alCambiar();
  });
  const td = document.createElement('td');
  td.append(inp);
  return td;
}

function celdaMovimientos(p, alCambiar) {
  const td = document.createElement('td');
  td.className = 'huecos';
  if (!p.movimientos || !save.movimientos) {
    td.textContent = t('movimientosNoEditables');
    return td;
  }
  const moves = edicion[p.id].moves;
  const opcion = (id) => new Option(id ? nombreMov(id) : t('huecoVacio'), id);
  const selects = moves.map((_, i) => {
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', p.nombre + ' ' + t('huecoMovimiento', i + 1));
    sel.append(opcion(moves[i]));
    // La lista entera se monta al usarla: son cientos de opciones por hueco.
    let llena = false;
    const llenar = () => {
      if (llena) return;
      llena = true;
      const ids = save.movimientos.lista.map((m) => m.id)
        .sort((a, b) => nombreMov(a).localeCompare(nombreMov(b), I18N.idioma()));
      // Un hueco que ya tenía movimiento no se puede vaciar.
      if (!p.movimientos[i]) ids.unshift(0);
      if (moves[i] && !ids.includes(moves[i])) ids.unshift(moves[i]);
      sel.replaceChildren(...ids.map(opcion));
      sel.value = moves[i];
    };
    sel.addEventListener('pointerdown', llenar);
    sel.addEventListener('focus', llenar);
    sel.addEventListener('change', () => {
      const id = Number(sel.value);
      if (id && moves.some((x, j) => j !== i && x === id)) {
        sel.value = moves[i];    // repetido
        return;
      }
      moves[i] = id;
      // Al vaciar un hueco nuevo, se vacían también los nuevos de detrás.
      if (!id) for (let j = i + 1; j < moves.length; j++) moves[j] = 0;
      marcar();
      alCambiar();
    });
    return sel;
  });
  const marcar = () => selects.forEach((sel, i) => {
    if (Number(sel.value) !== moves[i]) sel.value = moves[i];
    sel.classList.toggle('editado', moves[i] !== p.movimientos[i]);
    sel.disabled = i > 0 && !moves[i - 1];
  });
  marcar();
  td.append(...selects);
  return td;
}

function pintar() {
  const buscado = $('#buscar').value.trim().toLowerCase();
  // El equipo va primero.
  const visibles = save.pokemon
    .filter((p) => p.nombre.toLowerCase().includes(buscado))
    .sort((a, b) => b.enEquipo - a.enEquipo || a.id - b.id);
  const contar = () => {
    $('#pokemon-info').textContent = t('pokemonVistos', visibles.length,
      save.pokemon.filter(editado).length);
  };
  $('#pokemon tbody').replaceChildren(...visibles.map((p) => {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.textContent = p.nombre;
    if (p.enEquipo) {
      const marca = document.createElement('small');
      marca.textContent = p.sinFicha ? t('sinFichaEquipo') : t('enEquipo');
      if (p.sinFicha) marca.className = 'aviso';
      td.append(marca);
    }
    tr.append(td, ...CAMPOS.map((c) => campo(p, c, contar)), celdaMovimientos(p, contar));
    return tr;
  }));
  contar();
  $('#paso-editar').hidden = false;
  $('#paso-descargar').hidden = false;
}

async function alDescargar() {
  const el = $('#estado-descarga');
  const pokemon = [];
  for (const p of save.pokemon) {
    const cambio = { id: p.id };
    for (const c of CAMPOS) if (edicion[p.id][c] !== p[c]) cambio[c] = edicion[p.id][c];
    if (movidos(p)) cambio.moves = edicion[p.id].moves;
    if (Object.keys(cambio).length > 1) pokemon.push(cambio);
  }
  let ficheros;
  try {
    ficheros = await PMD.construir(save, { pokemon });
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
$('#descargar').addEventListener('click', alDescargar);
prepararZona(recibirFicheros);
