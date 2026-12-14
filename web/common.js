// Utilidades que comparten el inventario (app.js) y los movimientos (moves-page.js).
'use strict';

const t = I18N.t;
const CLAVE_IDIOMA = 'pmdgti-idioma';

const $ = (sel) => document.querySelector(sel);

// Los mensajes se guardan como función, no como texto ya montado, para poder
// volver a escribirlos si se cambia de idioma con la partida cargada.
const mensajes = new Map();
function estado(el, texto, clase) {
  mensajes.set(el, { texto, clase });
  el.textContent = typeof texto === 'function' ? texto() : texto;
  el.className = 'estado' + (clase ? ' ' + clase : '');
}
function repintarMensajes() {
  for (const [el, { texto, clase }] of mensajes) estado(el, texto, clase);
}

/**
 * Aplana lo que llega del selector o del arrastre: los ZIP se abren y se
 * sustituyen por lo que llevan dentro. Un guardado no se confunde con un ZIP
 * porque para abrirlo tiene que traer la firma y, además, no llamarse como un
 * fichero de guardado.
 */
async function desempaquetar(lista, el) {
  const entradas = [];
  for (const f of lista) {
    const datos = new Uint8Array(await f.arrayBuffer());
    const esZip = !PMD.NOMBRES_FICHERO.includes(f.name) && datos.length > 4
      && datos[0] === 0x50 && datos[1] === 0x4b && datos[2] === 0x03 && datos[3] === 0x04;
    if (!esZip) { entradas.push({ nombre: f.name, datos }); continue; }
    try {
      entradas.push(...await ZIP.leer(datos));
    } catch (e) {
      estado(el, () => t('zipIlegible', f.name, e.message), 'error');
      return null;
    }
  }
  return entradas;
}

function descargarBlob(nombre, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function prepararZona(recibirFicheros) {
  const zona = $('#zona');
  ['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => {
    e.preventDefault(); zona.classList.add('activo');
  }));
  ['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, (e) => {
    e.preventDefault(); zona.classList.remove('activo');
  }));
  zona.addEventListener('drop', async (e) => {
    const files = [];
    for (const item of e.dataTransfer.items || []) {
      const entry = item.webkitGetAsEntry && item.webkitGetAsEntry();
      if (entry && entry.isDirectory) {
        const reader = entry.createReader();
        const entries = await new Promise((res) => reader.readEntries(res));
        for (const sub of entries) {
          if (sub.isFile) files.push(await new Promise((res) => sub.file(res)));
        }
      } else if (item.getAsFile) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    recibirFicheros(files.length ? files : e.dataTransfer.files);
  });
}

function prepararSelectorIdioma() {
  const sel = $('#idioma');
  for (const { codigo, nombre } of I18N.idiomas()) {
    const o = document.createElement('option');
    o.value = codigo;
    o.textContent = nombre;
    sel.append(o);
  }
  sel.addEventListener('change', () => aplicarIdioma(sel.value));

  let guardado = null;
  try { guardado = localStorage.getItem(CLAVE_IDIOMA); } catch (e) { /* modo privado */ }
  aplicarIdioma(guardado || I18N.detectar());
}
