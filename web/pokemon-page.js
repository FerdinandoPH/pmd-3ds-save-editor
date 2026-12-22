// Página de Pokémon: nivel, experiencia, PS y estadísticas de los reclutas. La
// lógica del formato vive en saveformat.js y lo común en common.js.
'use strict';

const CAMPOS = Object.keys(PMD.CAMPOS_POKEMON);

let save = null;
let edicion = [];    // copia de trabajo, en el mismo orden que save.pokemon

const editado = (p) => CAMPOS.some((c) => edicion[p.id][c] !== p[c]);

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
  edicion = save.pokemon.map((p) => Object.fromEntries(CAMPOS.map((c) => [c, p[c]])));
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
    tr.append(td, ...CAMPOS.map((c) => campo(p, c, contar)));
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
