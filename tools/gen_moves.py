#!/usr/bin/env python3
"""Genera web/moves.js con los nombres de los movimientos (ids 1-559).

Salen de los CSV de PokeAPI (github.com/PokeAPI/pokeapi, data/v2/csv), no de la
ROM: Portales al Infinito numera los movimientos igual que la saga principal.

    python3 tools/gen_moves.py ruta/a/move_names.csv > web/moves.js
"""
import csv
import json
import sys

IDIOMAS = {"en": "9", "es": "7"}   # local_language_id de PokeAPI
MAX_ID = 559


def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        filas = list(csv.DictReader(f))
    print("// Generado por tools/gen_moves.py desde los CSV de PokeAPI.")
    print("// MOVE_NAMES[idioma][id] = nombre del movimiento.")
    print("const MOVE_NAMES = {")
    for codigo, lengua in IDIOMAS.items():
        nombres = {r["move_id"]: r["name"] for r in filas
                   if r["local_language_id"] == lengua and int(r["move_id"]) <= MAX_ID}
        print("  %s: %s," % (codigo, json.dumps(nombres, ensure_ascii=False)))
    print("};")


if __name__ == "__main__":
    main()
