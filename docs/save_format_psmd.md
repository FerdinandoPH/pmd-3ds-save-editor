# Save format of Pokémon Super Mystery Dungeon (3DS, title 00174400)

A companion to `save_format.md`, which documents Gates to Infinity (GTI). Both
games share an engine — the `exheader` of each is called `paradise` — so the
serializer, the checksum and the item record are the same. What changes is the file
wrapper, how fields are split across files, and the list header.

> Some of the `tools/*` scripts cited here are not in the repository: they were
> emulator-driving utilities, and are mentioned only to record how each fact was
> obtained.

Everything here is measured on the save in `psmd/guardado_original/` and, except
where stated, **verified on screen inside the game**.

*[Versión en español](save_format_psmd.es.md).*

## 1. Files

In `.../title/00040000/00174400/data/00000001/`:

| File | On disk | Stream | Contents |
|---|---|---|---|
| `game_header` | 80 B | 120 B | `para2_2015/08/03_00` in UTF-16, plus the summary card |
| `game_data` | 2557 B | 23561 B | the editor does not touch it |
| `game_system` | 33748 B | 92893 B | **money, bag and storage** |
| `dungeon` | 70617 B | — | uncompressed, magic `DG00SCFG`; quicksave, out of scope |

Mind the names: in Gates the big file is `game_data`; here it is `game_system`.
**The split of one game cannot be extrapolated to the other.**

## 2. The wrapper: zlib + P2FT

Each file is a **zlib** stream (`78 9c`) followed by a 16-byte footer: `"P2FT"` and
twelve zeros. The game uses stock zlib at the default level (6), so recompressing at
that level reproduces the original files byte for byte — `tools/psmd_pack.py
comprobar` checks exactly that.

Getting the level right is not required: the game only inflates. The browser's
`CompressionStream('deflate')` compresses slightly better (33,699 B against
33,748 B) and the game accepts it without complaint, as checked on the emulator. The
invariant that does have to hold is that the **decompressed stream** comes out
identical, and that is what `tools/prueba_formato.js` checks.

The save driver is `FUN_0026C740`. The order is visible there: build the stream
(`FUN_00243E88`, a 0x3E800 buffer), serialize, emit the checksum (`FUN_00243E0C`),
compress, and append the 16 footer bytes.

## 3. The stream

Bit-packed, LSB first within each byte, just like Gates.

The primitives are literally the same compiled code; they were located by searching
`psmd/exefs/code.bin` for the bytes of the GTI ones, with exact matches of 60 to 64
bytes:

| Gates | Super Mystery Dungeon | what it is |
|---|---|---|
| `FUN_004725FC` | `FUN_0026D378` | bit **write** primitive |
| `FUN_0047247C` | `FUN_0026D1F4` | bit **read** primitive |
| `FUN_00472400` | `FUN_00243E0C` | **checksum checkpoint** |

## 4. The checksum

Identical to Gates: one byte at the end of the logical stream, accumulator at
`stream+0x1C`. If it doesn't match, the game **deletes the save** and starts a new
one ("New save data has been created").

The write primitive adds **the byte's value** to the accumulator on transfers of 8
bits or more, and single bits only when going bit by bit. The fields this editor
touches go bit by bit, so the checksum is updated by **popcount difference**, just
as in Gates. Checked: changing the money using the byte sum gets it rejected; using
the popcount gets it accepted.

### Position

In `game_system`, **L = 743129**, that is `8·size − 15`. It was measured by
bisection with `tools/psmd_probe.py`: flip a bit in the tail and see whether the game
still accepts the file. A bit past `L+8` is padding and makes no difference; one
inside the checksum breaks it.

| bit flipped | accepted? | conclusion |
|---|---|---|
| 700000 (in the middle of the data) | no | the oracle discriminates |
| 743140 | yes | `L ≤ 743132` |
| 743138 | yes | `L ≤ 743130` |
| 743137 | yes | `L ≤ 743129` |

And since the file is `ceil((L+8)/8) = 92893` bytes, `L ≥ 743129`. Hence
`L = 743129`, phase 1.

That phase is **not** the same in every save. In the American postgame save the
phase rule gives 786313, where there is a 0 and set bits follow; the checksum is at
**786320** (phase 0). In `game_system` everything goes bit by bit, so the checksum is
the popcount of bits `0..L−1`, and that is how the editor locates it: the position of
the final 8-bit window where the byte matches the popcount. If it matches at more
than one, the measured phase decides (it happens in one of the European saves).

Verified in-game with the American save: money 50,000 → 99,999 with the checksum at
786320, accepted and shown as `99,999`; the same at 786313, rejected ("Initialization
is complete": the game wiped the save). Careful when testing: a money value with the
same number of set bits as the old one does not change the checksum, and then any
position passes.

The checksum position of `game_data` and `game_header` is **not measured**: the
editor does not touch those files, so they come out as they went in.

## 5. Contents of `game_system`

All in bits of the decompressed stream.

| bit | what |
|---|---|
| 2869 | **money**, 32 bits |
| 3029 | **storage** count, 32 bits; records from 3061 |
| 17851 | count of a third list, 32 bits; records from 17883 |
| 24412 | **bag** count, 32 bits; records from 24444 |
| 743129 | checksum, 8 bits |

Careful: **of those positions only money and storage are fixed**. The next two hold
for the reference save and nothing else; the following section explains why.

### Only the storage sits at a fixed place

The storage is variable-length and comes **before** the bag, in the same file: each
of its entries pushes everything behind it 72 bits along. Measuring the bag at an
absolute bit only works for saves whose storage holds exactly as many entries as the
one it was measured on; with any other one it reads garbage. This showed up when
comparing against an American save with 216 entries.

What lies between the storage and the bag, in order:

1. **16 lists of 8 items**, chained: exactly 32 bits between the end of one and the
   header of the next. Their width varies, because Bands take 16 bits more.
2. **160 bits** and a **list of 32 items**, the third one in the table above.
3. **4209 bits** up to the bag's header.

So the editor locates the bag on load (`localizarBolsa` in `web/saveformat.js`): it
searches from the end of the storage for the first list whose count is 32 and whose
records carry the item signature, and skips 4209 bits from its end. If it cannot
find it, it refuses to load rather than show garbage.

**The item signature** is what tells a real list apart from bits that merely happen
to read as one: in a genuine record the top two bits of `flags` are set and `a` and
`b` are 255. It holds for all 316 items across the three saves examined, and held
for none of the wrong readings.

### The list header differs from Gates

In Gates every container carries `capacity:32` and `count:32`. Here **only the
count** is present, 32 bits. The capacity does not appear in the save; the editor
uses the observed limits (40 for the bag, 1000 for the storage) and does not let you
go past them.

### The item record

The same 72 bits as in Gates:

| bits | field |
|---|---|
| 0–11 | id (12 bits) |
| 12–43 | flags (32 bits), `0xC0000000` in real records |
| 44–55 | quantity (12 bits) |
| 56–63 | `a`, always 255 |
| 64–71 | `b`, always 255 |

**With one exception**: Bands take **88 bits**, 16 more, where they store the
Looplets set into them. They are told apart by the category in `item_data_info.bin`
(field `+6`, `u16`): category **3** = Band. There are 90 of them, ids 11–100.

This was found by resolving the list with dynamic programming: knowing the count and
where the list ends, try 72 or 88 bits per record until it adds up exactly. The ids
that came out at 88 turned out to be exactly those of category 3, with no overlap
with any 72-bit one.

### The bag includes what the Pokémon are holding

The bag count says 34 and the screen says 34/40, but only 31 records are loose
items: the other three are the Bands worn by the team's Pokémon, and they come at
the head of the list. Removing them from the editor **takes them off the Pokémon**;
the interface warns about it.

### Identifying the lists

- **Bag** (24412): verified on screen. The first records are Joy Band, Special
  Defense Band, Special Attack Band, Tiny Apple, Tiny Apple, Apple, Max Elixir, Max
  Elixir — exactly what the game shows.
- **Storage** (3029): 42 entries **with quantities** (31 Tiny Apples, 38 of another
  item…), which is how a storage behaves and not a bag, where each unit takes its
  own slot. **Not verified on the storage screen**: all that is known is that the
  game accepts the file after changing it. The same reservation that was left with
  the Gates storage.
- **Third list** (17851): 32 entries, all with quantity 1 (Big Doughnut, Golden
  Seed, Flower Cracker…). Unidentified; the editor does not touch it.

## 6. Item names

`message_sp.bin` and friends are **FARC** archives: a header with the sub-file table
at `+0x24` (index offset and size, data offset and size), a SIR0 index with 808
entries of 12 bytes `(hash, offset, size)`, and the data behind it. The names live
in the largest sub-file, which is itself SIR0 with a 12-byte-per-string table:
`(offset, hash, flags)`, sorted by hash.

Item names run consecutively in id order. The anchor is hash `0x05E1C5FD`, the entry
for item id 1 (`Wooden Spike`), which is **the same in every language**, because it
is computed over the symbolic name.

Important: the sequential walk **cannot be repeated per language**. The files are
not parallel and drift apart; doing it that way gave `Heavenly Band` in Spanish and
a different Band in English. `tools/gen_items.py` walks Spanish once, translates
each position into its hash, and resolves the other languages by hash. If any
position of the walk does not land on the start of a registered string, it aborts
rather than generate wrong names.

`item_data_info.bin` has a 12-byte header and 36-byte records: 901 items, ids 0–900.

## 7. Verified in-game

With files produced by the editor itself, on the user's save:

| change | result on screen |
|---|---|
| money 1101 → 19716 (same bytes, different order) | `19,716`, without touching the checksum |
| money → 999999 with a popcount checksum | `999,999` |
| money → 8888 | `8888` |
| change the 4th slot to a Perfect Apple | `Perfect Apple` in the bag |
| add a slot holding a Golden Seed | `35/40` and `Golden Seed` at the end |

## 8. Regions

See section 5.7 of `save_format.md`: the American save reads in full at the same
offsets, with the same format tag and the same item record. The checksum position
does change (section 4). The Japanese one remains unchecked.

## 9. Open

- Look at the storage on the game's screen to confirm that the list at bit 3029 is
  that one and not something else.
- Identify the third list (the 32-item one, now used as the anchor) and the 16
  eight-item ones before it. By position and size they look like the team members'
  lists, but that is unconfirmed.
- The 4209-bit gap between that list and the bag has been measured on two
  independent saves, one European and one American; it is assumed fixed, but what it
  holds — and whether any save changes it — is unknown. If it changed, the editor
  would not find the bag and would refuse to load, which is the safe failure.
- Find where the bag's real capacity is stored, since it grows with upgrades; the
  editor currently uses a fixed 40.
- The Bands' 16 extra bits are the Looplets set into them, but their contents are
  not broken down. When an item is changed into a Band the editor zeroes that field,
  which is what the game does with a freshly obtained Band.
