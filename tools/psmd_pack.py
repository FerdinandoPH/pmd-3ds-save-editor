#!/usr/bin/env python3
"""Empaquetado de los guardados de Mundo Supermisterioso.

A diferencia de Portales, PSMD guarda los ficheros comprimidos con zlib y con un
pie de 16 bytes: "P2FT" seguido de doce ceros. El juego usa zlib de serie con el
nivel por defecto, asi que reempaquetar reproduce el original byte a byte; eso
sirve de prueba de que la capa no altera nada.

    python3 tools/psmd_pack.py desempaquetar <origen> <destino>
    python3 tools/psmd_pack.py empaquetar    <origen> <destino>
    python3 tools/psmd_pack.py comprobar     <carpeta>
"""
import os
import sys
import zlib

PIE = b"P2FT" + b"\0" * 12
NIVEL = 6  # el que reproduce los ficheros originales exactamente
FICHEROS = ("game_data", "game_header", "game_system")


def desempaquetar(datos):
    """Quita el pie e infla. Devuelve los bytes del flujo de bits."""
    o = zlib.decompressobj()
    salida = o.decompress(datos)
    if o.unused_data[:4] != PIE[:4]:
        raise ValueError("no lleva el pie P2FT: %r" % o.unused_data[:8])
    return salida


def empaquetar(datos):
    return zlib.compress(datos, NIVEL) + PIE


def es_psmd(datos):
    """Reconoce un fichero de PSMD sin llegar a inflarlo."""
    return (len(datos) > 18 and datos[0] == 0x78
            and PIE[:4] in datos[-16:])


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    cmd = sys.argv[1]
    if cmd == "comprobar":
        carpeta = sys.argv[2]
        for n in FICHEROS:
            ruta = os.path.join(carpeta, n)
            if not os.path.exists(ruta):
                print("%-12s no esta" % n)
                continue
            crudo = open(ruta, "rb").read()
            plano = desempaquetar(crudo)
            vuelta = empaquetar(plano)
            print("%-12s %6d -> %6d -> %6d  %s"
                  % (n, len(crudo), len(plano), len(vuelta),
                     "identico" if vuelta == crudo else "DISTINTO"))
        return
    datos = open(sys.argv[2], "rb").read()
    fn = desempaquetar if cmd == "desempaquetar" else empaquetar
    open(sys.argv[3], "wb").write(fn(datos))


if __name__ == "__main__":
    main()
