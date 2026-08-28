#!/usr/bin/env python3
"""Lector de RomFS de 3DS. ctrtool aborta a mitad con esta ROM, asi que lo
parseamos nosotros: el formato es sencillo y no depende de nada externo.

    python3 tools/romfs.py list  [patron]
    python3 tools/romfs.py get   <ruta> <destino>
"""
import os
import struct
import sys

ROMFS = "rom_and_code/romfs.bin"
BASE = 0x1000  # el nivel 3 del IVFC empieza aqui


class RomFS:
    def __init__(self, path=ROMFS, base=BASE):
        self.f = open(path, "rb")
        self.base = base
        h = self._at(0, 0x28)
        (_, _, _, self.dir_off, _,
         _, _, self.file_off, _, self.data_off) = struct.unpack("<10I", h)

    def _at(self, off, n):
        self.f.seek(self.base + off)
        return self.f.read(n)

    def _dir(self, off):
        d = self._at(self.dir_off + off, 0x18)
        parent, sib, child, first_file, hash_next, name_len = struct.unpack("<6I", d)
        name = self._at(self.dir_off + off + 0x18, name_len).decode("utf-16-le")
        return dict(sib=sib, child=child, file=first_file, name=name)

    def _file(self, off):
        d = self._at(self.file_off + off, 0x20)
        parent, sib, data_off, data_size, hash_next, name_len = struct.unpack("<IIQQII", d)
        name = self._at(self.file_off + off + 0x20, name_len).decode("utf-16-le")
        return dict(sib=sib, off=data_off, size=data_size, name=name)

    def walk(self, dir_off=0, prefix=""):
        """Genera (ruta, offset_de_datos, tamano) para todo el arbol."""
        d = self._dir(dir_off)
        here = prefix + ("/" + d["name"] if d["name"] else "")
        fo = d["file"]
        while fo != 0xFFFFFFFF:
            fe = self._file(fo)
            yield here + "/" + fe["name"], fe["off"], fe["size"]
            fo = fe["sib"]
        co = d["child"]
        while co != 0xFFFFFFFF:
            child = self._dir(co)
            yield from self.walk(co, here)
            co = child["sib"]

    def read(self, data_off, size):
        self.f.seek(self.base + self.data_off + data_off)
        return self.f.read(size)


def main(argv):
    r = RomFS()
    if not argv or argv[0] == "list":
        pat = argv[1].lower() if len(argv) > 1 else None
        n = 0
        for path, off, size in r.walk():
            if pat and pat not in path.lower():
                continue
            print("%10d  %s" % (size, path))
            n += 1
        print("-- %d ficheros" % n, file=sys.stderr)
        return 0
    if argv[0] == "get":
        want = argv[1]
        for path, off, size in r.walk():
            if path == want or path.endswith("/" + want):
                data = r.read(off, size)
                out = argv[2] if len(argv) > 2 else os.path.basename(path)
                with open(out, "wb") as fh:
                    fh.write(data)
                print("%s -> %s (%d bytes)" % (path, out, size))
                return 0
        print("no encontrado: %s" % want, file=sys.stderr)
        return 1
    print(__doc__, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
