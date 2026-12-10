#!/usr/bin/env python3
"""Genera web/items.js con los nombres de objeto de los dos juegos.

Portales al Infinito (gti) guarda los mensajes en /message*/common.bin de la
RomFS (SIR0): cadenas consecutivas terminadas en doble cero desde el offset
0x28, y el nombre de un objeto esta en el indice `id + 395`.

Mundo Supermisterioso (psmd) usa un contenedor FARC (message_XX.bin) con un
indice SIR0 de sub-ficheros. Los nombres viven en el sub-fichero mas grande, y
alli van consecutivos en orden de id. Para localizar el principio no vale un
offset fijo, porque cambia con el idioma: se busca por el **hash** de la entrada
del objeto id 2, que es el mismo en todos los idiomas porque se calcula sobre el
nombre simbolico, no sobre el texto.

    python3 tools/gen_items.py > web/items.js
"""
import json
import os
import struct
import sys

# --- Portales al Infinito -----------------------------------------------------

GTI_MSG = "rom_and_code/msg"
GTI_PRIMERA = 0x28
GTI_DESPLAZAMIENTO = 395
GTI_MAX_ID = 738
# Rango de relleno: las dos ROMs marcan las entradas sin usar con silabas
# hangul (U+C0BE en Portales, U+C10C y compañia en Supermisterioso), que no
# aparecen en ningun nombre real de los idiomas que genera este script.
RELLENO = range(0xC000, 0xE000)

# --- Mundo Supermisterioso ----------------------------------------------------

PSMD_MSG = "psmd/rom_and_code/msg"
PSMD_SUBFICHEROS = 808
PSMD_ANCLA = 0x05E1C5FD   # hash de la entrada del objeto id 1 ("Clavo Madera")
PSMD_ANCLA_ID = 1
PSMD_MAX_ID = 900         # (32448 - 12) / 36 registros en item_data_info.bin
PSMD_INFO = "psmd/rom_and_code/msg/item_data_info.bin"
PSMD_INFO_CABECERA = 12
PSMD_INFO_PASO = 36
PSMD_INFO_CATEGORIA = 6   # u16 dentro del registro
PSMD_CAT_BRAZAL = 3       # los Brazales llevan 16 bits extra en el guardado

# codigo del editor -> sufijo del directorio de mensajes en la RomFS. Las ROMs
# traen tambien fr, ge e it, por si algun dia se añaden mas idiomas al editor.
IDIOMAS = {"en": "en", "es": "sp"}


def cadenas_desde(datos, inicio, cuantas):
    """Lee `cuantas` cadenas UTF-16 consecutivas terminadas en doble cero."""
    salida, i = [], inicio
    while len(salida) < cuantas and i + 1 < len(datos):
        j = i
        while j + 1 < len(datos) and datos[j:j + 2] != b"\x00\x00":
            j += 2
        salida.append(datos[i:j].decode("utf-16-le", "replace"))
        i = j + 2
    return salida


def usable(nombre):
    """Descarta huecos: entradas vacias o rellenas."""
    return bool(nombre) and not any(ord(c) in RELLENO for c in nombre)


def nombres_gti(sufijo):
    ruta = os.path.join(GTI_MSG, "common_%s.bin" % sufijo)
    if not os.path.exists(ruta):
        sys.exit("falta %s (extraelo con tools/romfs.py)" % ruta)
    with open(ruta, "rb") as f:
        todas = cadenas_desde(f.read(), GTI_PRIMERA,
                              GTI_MAX_ID + GTI_DESPLAZAMIENTO + 2)
    return {str(i): todas[i + GTI_DESPLAZAMIENTO]
            for i in range(GTI_MAX_ID + 1)
            if usable(todas[i + GTI_DESPLAZAMIENTO])}


def farc_mensajes(ruta):
    """Devuelve (sub-fichero de mensajes, numero de cadenas, offset de tabla)."""
    with open(ruta, "rb") as f:
        d = f.read()
    idx, _idx_tam, datos, _datos_tam = struct.unpack_from("<4I", d, 0x24)
    entradas = [struct.unpack_from("<3I", d, idx + 0x10 + 12 * i)
                for i in range(PSMD_SUBFICHEROS)]
    _hash, off, tam = max(entradas, key=lambda e: e[2])   # el de los mensajes
    sub = d[datos + off:datos + off + tam]
    cabecera = struct.unpack_from("<I", sub, 4)[0]
    return (sub,) + struct.unpack_from("<2I", sub, cabecera)


def indice_psmd(ruta):
    """Devuelve (sub-fichero, offset->hash, hash->offset) del fichero de mensajes."""
    sub, cuantas, tabla = farc_mensajes(ruta)
    por_offset, por_hash = {}, {}
    for i in range(cuantas):
        off, h, _flags = struct.unpack_from("<3I", sub, tabla + 12 * i)
        por_offset.setdefault(off, h)
        por_hash.setdefault(h, off)
    return sub, por_offset, por_hash


def hashes_psmd():
    """id de objeto -> hash de su nombre.

    Los nombres van consecutivos en orden de id dentro del fichero de mensajes,
    asi que se recorren desde el ancla. Pero el recorrido **no** se puede repetir
    en cada idioma: los ficheros no son paralelos y se desincronizan. Lo que si es
    igual en todos es el hash de cada entrada, porque se calcula sobre el nombre
    simbolico. Se recorre una sola vez el espanol (verificado contra el juego) y
    se traduce a hashes; si alguna posicion no coincide con el principio de una
    cadena registrada, el recorrido se ha ido y se aborta en vez de dar nombres
    equivocados.
    """
    ruta = os.path.join(PSMD_MSG, "message_sp.bin")
    if not os.path.exists(ruta):
        sys.exit("falta %s (extraelo con tools/romfs.py)" % ruta)
    sub, por_offset, por_hash = indice_psmd(ruta)
    if PSMD_ANCLA not in por_hash:
        sys.exit("no encuentro el ancla %08x en %s" % (PSMD_ANCLA, ruta))

    tabla, off = {}, por_hash[PSMD_ANCLA]
    for id_ in range(PSMD_ANCLA_ID, PSMD_MAX_ID + 1):
        h = por_offset.get(off)
        if h is None:
            sys.exit("el recorrido de nombres se desincroniza en el id %d" % id_)
        tabla[id_] = h
        fin = off
        while sub[fin:fin + 2] != b"\x00\x00":
            fin += 2
        off = fin + 2
    return tabla


def nombres_psmd(sufijo, _hashes=[]):
    ruta = os.path.join(PSMD_MSG, "message_%s.bin" % sufijo)
    if not os.path.exists(ruta):
        sys.exit("falta %s (extraelo con tools/romfs.py)" % ruta)
    if not _hashes:
        _hashes.append(hashes_psmd())
    sub, _por_offset, por_hash = indice_psmd(ruta)
    salida = {}
    for id_, h in _hashes[0].items():
        off = por_hash.get(h)
        if off is None:
            continue
        n = cadenas_desde(sub, off, 1)[0]
        if usable(n):
            salida[str(id_)] = n
    return salida


def brazales_psmd():
    """Ids de los Brazales, que en el guardado ocupan 16 bits mas que el resto."""
    with open(PSMD_INFO, "rb") as f:
        d = f.read()
    total = (len(d) - PSMD_INFO_CABECERA) // PSMD_INFO_PASO
    return [i for i in range(total)
            if struct.unpack_from(
                "<H", d,
                PSMD_INFO_CABECERA + PSMD_INFO_PASO * i + PSMD_INFO_CATEGORIA
            )[0] == PSMD_CAT_BRAZAL]


JUEGOS = {"gti": nombres_gti, "psmd": nombres_psmd}


def main():
    tablas = {j: {c: fn(s) for c, s in IDIOMAS.items()}
              for j, fn in JUEGOS.items()}

    print("// Generado por tools/gen_items.py desde la RomFS de cada juego.")
    print("// ITEM_NAMES[juego][idioma][id] = nombre del objeto.")
    print("const ITEM_NAMES = {")
    for juego in JUEGOS:
        print("  %s: {" % juego)
        for codigo in IDIOMAS:
            print("    %s: %s," % (codigo, json.dumps(tablas[juego][codigo],
                                                      ensure_ascii=False)))
        print("  },")
    print("};")
    print()
    print("// Objetos cuyo registro en el guardado lleva bits de mas, y cuantos.")
    print("// En Supermisterioso son los Brazales (16): guardan los Iristales engarzados.")
    print("// En Portales al Infinito son los Cofres (32), ids 302-337, los de categoria")
    print("// 0x0D en item_data_info.bin: guardan el objeto que llevan dentro.")
    print("const ITEM_EXTRA_BITS = { gti: %s, psmd: %s };"
          % (json.dumps({str(i): 32 for i in range(302, 338)}),
             json.dumps({str(i): 16 for i in brazales_psmd()})))
    return 0


if __name__ == "__main__":
    sys.exit(main())
