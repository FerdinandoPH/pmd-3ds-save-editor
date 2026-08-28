#!/usr/bin/env python3
"""Lector/escritor del bitstream de guardado de PMD Portales al Infinito.

Orden de bits: LSB primero dentro de cada byte, bytes ascendentes. Es lo que
implementan FUN_0047247C (lectura) y FUN_004725FC (escritura) del juego.

El checksum es la suma de 8 bits de todos los bits transferidos con el flag
activo, o sea el popcount del stream modulo 256, y se emite en cada punto de
control (`FUN_00472400`) sin contarse a si mismo.
"""


class BitReader:
    def __init__(self, data, bitpos=0):
        self.data = data
        self.pos = bitpos
        self.checksum = 0

    def bit(self, chk=True):
        byte = self.data[self.pos >> 3]
        b = (byte >> (self.pos & 7)) & 1
        self.pos += 1
        if chk:
            self.checksum = (self.checksum + b) & 0xFF
        return b

    def read(self, nbits, chk=True):
        v = 0
        for i in range(nbits):
            v |= self.bit(chk) << i
        return v

    def skip(self, nbits):
        self.pos += nbits

    def checkpoint(self):
        """Equivale a FUN_00472400 en modo lectura: valida y sigue."""
        stored = self.read(8, chk=False)
        return stored == self.checksum, stored, self.checksum


class BitWriter:
    def __init__(self, nbytes):
        self.data = bytearray(nbytes)
        self.pos = 0
        self.checksum = 0

    def bit(self, b, chk=True):
        if b:
            self.data[self.pos >> 3] |= 1 << (self.pos & 7)
        else:
            self.data[self.pos >> 3] &= ~(1 << (self.pos & 7)) & 0xFF
        self.pos += 1
        if chk:
            self.checksum = (self.checksum + (b & 1)) & 0xFF

    def write(self, value, nbits, chk=True):
        for i in range(nbits):
            self.bit((value >> i) & 1, chk)

    def checkpoint(self):
        self.write(self.checksum, 8, chk=False)


def peek(data, bitpos, nbits):
    """Lee un entero sin tocar checksum ni estado."""
    v = 0
    for i in range(nbits):
        p = bitpos + i
        v |= ((data[p >> 3] >> (p & 7)) & 1) << i
    return v


def find_u32_pair(data, first, second, start=0, end=None):
    """Busca dos enteros de 32 bits consecutivos en cualquier offset de bit.

    Es la forma practica de localizar los contenedores de objetos, que se
    serializan como capacidad(32) + numero_de_elementos(32).
    """
    end = (len(data) * 8 - 64) if end is None else end
    hits = []
    for p in range(start, end):
        if peek(data, p, 32) == first and peek(data, p + 32, 32) == second:
            hits.append(p)
    return hits
