# Save format — Pokémon Mystery Dungeon: Gates to Infinity

Title ID `00040000000BA900` (EU). Internal project codename: **paradise** (the
binary's build paths are `D:\paradise_i_eu\program\...`).

All addresses are virtual, with `exefs/code.bin` loaded into Ghidra at base
`0x00100000` (ARM v6 little endian). `code.bin` ships already decompressed.

> Some of the `tools/*` scripts cited here are not in the repository: they were
> emulator-driving utilities, and are mentioned only to record how each fact was
> obtained.

*[Versión en español](save_format.es.md).*

## 1. Files

In `sdmc/Nintendo 3DS/<id>/<id>/title/00040000/000ba900/data/00000001/`:

| File | Observed size |
|---|---|
| `game_header` | 65 B |
| `game_system` | 3286 B |
| `game_data` | 43836 B (0xAB3C) |

**No encryption.** Entropy of `game_data` = 2.50, with 31419 zero bytes.

## 2. Save descriptor table

`0x008CCFB8` is an array of pointers to the files' UTF-16 names; the descriptors
live just before it, at `0x008CCF88`, with stride `0xC`:

| idx | name | serializer (+0) | variant (+4) | flags (+8) |
|---|---|---|---|---|
| 0 | `game_system` | `FUN_0044EFEC` | `FUN_0044F20C` | `0x00010001` |
| 1 | `game_data` | `FUN_0044E720` | `FUN_0044EAA8` | `0x00010102` |
| 2 | `game_header` | `FUN_0044EF54` | `FUN_0044F1C4` | `0x0001FF00` |
| 3 | — | `0` | `FUN_0044EAA4` | `0x00010000` |

The byte at `+8` is the write priority (`FUN_0044FB84` sorts by it). There is a
second, equivalent table at `0x008CCF68` for `dungeon` and `multi_item_bag` (the
in-dungeon save).

`FUN_0044FB84` is the writer: it allocates a `0x20000` buffer, builds the stream
with `FUN_0047296C(obj, 0x20000, buf)`, switches it to write mode with
`FUN_004723C0(obj, 1|2)` and calls the serializer of each file selected by a
bitmask.

## 3. The bitstream

The save is a **bitstream, not aligned structs**. The same tree of functions both
reads and writes; the last parameter is the direction.

Stream object (built by `FUN_0047296C`):

| offset | contents |
|---|---|
| +0x04 | mode: 1 = read, 2 = write |
| +0x08 | current bit within the byte (0-7) |
| +0x0C | total bits consumed |
| +0x10 | buffer capacity |
| +0x14 | buffer base pointer |
| +0x18 | current byte pointer |
| +0x1C | **checksum accumulator (8 bits)** |
| +0x1D | 1 if the buffer is borrowed (do not free) |

Primitives:

| function | meaning |
|---|---|
| `FUN_004728B8(s, n, chk)` | reads/writes an `n`-bit integer |
| `FUN_00472744(s, chk)` | one bit (bool) |
| `FUN_00472044(s, chk)` | 16 bits |
| `FUN_00471760(s, val, n, chk)` | writes `n` bits of `val` |
| `FUN_004718B0(s, buf, n, chk)` | `n` bits to/from a buffer |
| `FUN_0047247C(s, buf, n, chk)` | bit **read** primitive |
| `FUN_004725FC(s, buf, n, chk)` | bit **write** primitive |
| `FUN_00472400(s, on, ...)` | **checksum checkpoint** |

**Bit order: LSB first within each byte, bytes ascending.** Verified against the
real file: `game_data` starts with an 8-bit field = 0, then a 32-bit one = 3, then
an array of 4×32 bits = [232, 0, 0, 0], which is exactly what `FUN_004F9F98` does
in its first few lines.

## 4. The checksum

This is the part the community never cracked. There is **a single checksum byte per
file**, at the end of the logical stream, and it is not emitted by the file's
serializer but by the generic driver (see 5.3).

In `FUN_004725FC` (write) and `FUN_0047247C` (read), when the `chk` parameter is
non-zero each source byte is added to the 8-bit accumulator at `stream+0x1C`,
masked to the bits actually transferred. Note: on transfers of 8 bits or more it
adds **the byte's value**, and only when going bit by bit does it add a 0 or a 1 —
which is why the accumulator matches the popcount in `game_header` but not in the
other two files.

`FUN_00472400` is the checkpoint:

```c
if (mode == 1) {                       // READ
    read 8 bits with chk = 0;          // not fed back
    if (accumulator != value_read) return 0;   // save rejected
} else if (mode == 2) {                // WRITE
    write 8 bits from &accumulator, with chk = 0;
}
```

Practical points:

- The accumulator is reset when the stream is opened (`FUN_004723C0`) and covers
  the whole file up to the checkpoint.
- The checksum byte is written with `chk = 0`, so it does not count itself.
- If it doesn't match, the game **deletes all three files** and only offers a new
  game.

Consequence for the editor: the serializer need not be reimplemented. It is enough
to update the checksum **by difference** from the value the file already carried
(see 5.3), because the editable fields are transferred bit by bit.

## 5. Structure of `game_data`

`FUN_0044E720` serializes `game_data` as three consecutive subsystems:

1. `FUN_004F9F98(*[0x008F07D8], stream)` — main game state (the big one)
2. `FUN_0035F924(*[0x008F076C], stream)` — blocks with 32-bit separators
3. `FUN_0022ABC0(*[0x008F06A4], stream)` — 10×16 bits + 4×(32+32) bits

First fields of `FUN_004F9F98`, in bit order:

| bits | destination | value in the current save |
|---|---|---|
| 8 | `+DAT_004FA65C` | 0 |
| 32 | `+DAT_004FA660` | 3 |
| 4×32 | `param_1[0x647..0x64A]` | 232, 0, 0, 0 |
| 32 | `+DAT_004FA664` (byte) | |
| 32 | `+DAT_004FA668` (& 0xFF) | |
| 1 | `+DAT_004FA66C` | |
| … | `FUN_002D8CC4(param_1+0x64F, s)` | |
| 32 | `param_1[0x8D3]` | |
| 32 | `param_1[0x670]` | |
| 1 | `+DAT_004FA670` | |
| 1 | `+DAT_004FA674` | |
| 32 | `param_1[0x7B0]` | |
| 300×(1,1,1) | `FUN_00325CB0(param_1+0x1EC4+i*3, …)` | flags |
| 1 | `param_1[0x892]` | |
| 128×16 | `param_1+0x224A+i*2` | |
| … | continues | |

`FUN_0035F924` interleaves `FUN_004728B8(s, 0x20, 1)` as a separator between
sub-serializers (`FUN_00302E2C`, `FUN_00356A94`, `FUN_0034421C`, `FUN_00372B44`,
`FUN_00259878`), and ends with 1 bit plus 128 bits of buffer.

## 5.1 Money — confirmed

Confirmed three ways: the game's HUD read `Money: 232`, RAM held 232, and the save
file has 232 exactly where the serializer predicts.

| where | location |
|---|---|
| `game_data` | **bit 40 (byte 5), 32 bits little endian** — lands byte-aligned |
| RAM | `*(0x008F07D8) + 0x191C`, that is `obj[0x647]` |
| code | first element of the 4×32-bit array in `FUN_004F9F98` |

The first fields of `game_data` are therefore:

| bit | bytes | width | contents |
|---|---|---|---|
| 0 | 0 | 8 | 0 |
| 8 | 1–4 | 32 | 3 |
| 40 | **5–8** | 32 | **money carried** = 232 |
| 72 | 9–12 | 32 | 0 (not the bank money: that is in `game_system`, see 5.5) |
| 104 | 13–16 | 32 | 0 |
| 136 | 17–20 | 32 | 0 |

Writing 12345 at the RAM address works (it reads back correctly), but the money
counter on the top screen is cached and is not redrawn until the game changes it
itself; that is not a sign of failure.

## 5.2 Items — confirmed

`FUN_0029FBE4` walks **four containers** and calls virtual method `+0x20` on each;
at run time all four resolve to `FUN_005003F4`, which serializes a variable-length
list:

```
capacity  : 32 bits
n_items   : 32 bits
n_items x 72-bit record
```

The record is read by `FUN_002481AC` (the id, through the factory) and
`FUN_004FFB88` (the rest, shared by every item class):

| bit | width | field |
|---|---|---|
| 0 | 12 | **item id** |
| 12 | 32 | flags (on load: `obj+8 \|= v & 0x3FFFFFFF`) |
| 44 | 12 | **quantity** |
| 56 | 8 | signed → `obj+0x18` |
| 64 | 8 | signed → `obj+0x1C` |

Every record in the reference save — bag and storage alike — carries the same
values in the fields we do not interpret: `flags = 0xC0000000`, and `0xFF` in both
8-bit ones. A slot created with those fields zeroed is shown by the game as
**"Mystery Item"**, so the editor uses that template (`PMD.nuevoItem`) when adding.

Positions in the reference `game_data`:

| container | bit | capacity | items | id range |
|---|---|---|---|---|
| 0 | 51641 | 50 | 9 | 39–425 |
| 1 | 52353 | 50 | 9 | 63–431 |
| 2 | 53065 | 200 | 10 | 457–558 |
| 3 | 53849 | 64 | 24 | 42–419 |

Those bit offsets belong to *this* save: they depend on how many items the earlier
containers hold, so the editor has to walk the stream rather than use constants.

Validated against emulator RAM: **all 52 items match in id and quantity** with what
the game has loaded. So do the flags, allowing for the file storing `0xC0000002`
and the game masking with `0x3FFFFFFF` on load.

### The bag

The four containers above **are not the bag**. The bag is an earlier container in
the stream:

| | |
|---|---|
| offset | **bit 4146** |
| capacity | 24 |
| reference contents | ids 174, 69, 174 → Rollcall Orb, Oran Berry, Heal Seed, Escape Orb |

Identified by fingerprint: the in-game screenshot shows a Rollcall Orb in the first
and fourth positions, and the decoded data gives id 174 repeated in exactly those
positions.

Being the first container in the stream, bit 4146 should be constant across saves —
pending confirmation with a different save.

### Item names

The names come from `/message_sp/common.bin` in the RomFS (**SIR0** format):
consecutive UTF-16 strings from offset `0x28`, plus a 12-byte-per-entry hash lookup
table at `0xA10B4`. Sequential enumeration is enough for the editor:

> string index = item id + 395

Verified with six items from two different game screens: Rollcall Orb (174), Oran
Berry (69), Heal Seed (63), Power Band (14), Max Elixir (112) and Escape Orb (150).
`ctrtool` aborts when extracting this RomFS, so `tools/romfs.py` parses it itself.

The same numbering holds for the ROM's five languages (`/message` in English, plus
`/message_fr`, `/message_ge`, `/message_it`, `/message_sp`): the string list is in
the same order in all of them. Unused entries carry `U+C0BE` padding instead of a
name. `tools/gen_items.py` builds `web/items.js` from that; right now it emits
English and Spanish.

The item data table is `/item_data_info.bin`, indexed as `base + id * 0x1C`
(per `FUN_002645C8`).

## 5.3 The checksum: one per file, at the end of the stream

Sweeping the `game_data` serialization tree finds no call to `FUN_00472400`, and
the full call graph confirms it: of the 83 checkpoint calls in the binary, **none is
reachable** from `FUN_0044E720`.

That led to the conclusion that `game_data` had no checksum. **It was wrong**, and
the empirical test disproved it: loading a `game_data` with modified money made the
game reject it and **delete all three files**, leaving only "New game".

The checksum is not inside the serializer but in the generic save driver,
`FUN_0044FB84`, which emits it once per file right after serializing it:

```c
FUN_0047296c(stream, 0x20000, buf);      // stream over the file's buffer
FUN_004723c0(stream, 1);                 // mode 1 = read
(**(code**)(desc + idx*0xC))(stream);    // the file's serializer
iVar5 = FUN_00472400(stream, 1);         // ← the checkpoint, at 0x0044FCC4
if (iVar5 == 0) { ... return 8; }        // rejection
```

So, for every file:

> the byte at bit **L** (the end of the logical stream) is the **popcount of bits
> 0..L−1, modulo 256**, and it does not count itself.

Verified with the debugger on `game_header`: breaking at `0x0044FCC4` and reading
the stream object gives `bits consumed = 506` and `accumulator = 101`; in the file,
the byte at bit 506 is 101 and the popcount of the preceding 506 bits is 101. It
matches.

Careful: `L` does **not** always coincide with the end of the file. The game does
not truncate the file when it saves: if the new stream is shorter than the previous
one, the remains of the old save stay behind the checksum (see below).

### The accumulator is not a pure popcount

`FUN_004725FC` has two paths. When 8 or more bits remain to be transferred it adds
**the whole byte's value** to the accumulator; only when going bit by bit does it
add a 0 or a 1. In `game_header` everything goes bit by bit, which is why the
accumulator matches the popcount exactly. In `game_data` the two paths mix, so **the
checksum cannot be recomputed from scratch without reimplementing the whole
serializer**.

It can be updated **by difference**, and exactly so: the fields that matter (money,
item id and quantity) are transferred bit by bit through `FUN_004728B8`, hence

> new checksum = old checksum + (set bits added − set bits removed)

That is what `web/saveformat.js` does, and it is verified in-game.

### Position of the checksum

Measured by bisection (`tools/find_checksum.py`) on the reference save, and
`game_header` also with the debugger:

| file | size | **L** | padding | L mod 8 |
|---|---|---|---|---|
| `game_header` | 65 B | 506 | 6 bits | 2 |
| `game_system` | 3286 B | **26276** | 12 bits | 4 |
| `game_data` | 43836 B | **350674** | 6 bits | 2 |

Careful: **extrapolating `L = size_in_bits − 14` does not work**. It fits
`game_header` and `game_data` but not `game_system`, and taking that rule for
granted made the game reject an edited save.

The rule used until the American saves showed up was: the file is
`ceil((L + 8) / 8)` bytes long, which leaves `L` in a window of 8 positions, and
`L mod 8` is constant per file (phase 2 for `game_data` and `game_header`, 4 for
`game_system`). **Both halves are false in general**, and an editor following them
gets the save deleted:

- **The phase is not constant.** In a fresh American save `game_data` has phase 6 and
  `game_system` phase 0; in a postgame American save, phase 4 and 2. Something of
  variable length is not a multiple of 8 bits.
- **The file may be longer than the stream.** In the American postgame save the
  `game_data` stream ends at bit 358332 and the file goes on for another ~550 bits:
  the end of an older, longer save, with the same structure (the game does not
  truncate). That is 7 bytes too many for the window, so no position in it works:
  all 8 were tried in-game and all were rejected.

What the editor does now (`checksumBit` in `web/saveformat.js`):

- **`game_system` and `game_header`: by popcount.** There everything is transferred
  bit by bit, so the checksum *is* the popcount of bits `0..L−1`. In every save seen
  it matches at exactly one position of the final window. It cannot be used to
  search further back: in a long file one bit in 256 matches by chance.
- **`game_data`: by the shape of its tail.** The stream ends with three pairs of
  32+32 bits `(n, 1)` and one `(0, 0)`, followed by the checksum. The editor takes the
  **first** position with that shape after the end of the bag: whatever lies past it
  are the remains of an older save, which ended the same way. In the postgame save
  the shape shows up twice (358332 and 358877) and the first one is the right one.
- If the checksum is not found, the editor refuses to edit: writing it in the wrong
  place makes the game delete the save.

Verified in-game on the European save, on a fresh American one and on the American
postgame one (section 5.7), with the "corrupted save" message as the oracle.

### Testing a save without pressing a button

Deletion on rejection is a perfect oracle and fully automatable: copy the save,
send **F6** (restart emulation) and check whether the files are still there. The
game reads the save during boot to decide whether to offer "Continue", so nothing
has to be pressed — which also avoids the risk of accidentally starting a new game.
That is how `tools/find_checksum.py` locates `L` by bisection: flipping bit X, if
X < L+8 either the popcount or the checksum itself changes and the save is
rejected; if X ≥ L+8 it lies outside the stream and the save is accepted.

## 5.4 The storage lives in `game_system`, and there the quantity does count

The storage (the camp chest: "Deposit / Withdraw") is **not in `game_data`**. It is
in **`game_system`, bit 942**, with the same container format and the same 72-bit
record:

| | |
|---|---|
| capacity | **739** — exactly the number of item ids, one entry per type |
| reference contents | Power Band ×1, Heal Seed ×1, Max Elixir ×1, Escape Orb ×1 |

It was located by searching for the four known ids at a constant stride, assuming
nothing about the header; they turned up in `game_system` with stride 72.

### The quantity: only the storage uses it

The 12-bit field at bit 44 of the record **is** the quantity, but:

- In the **bag** it is 0 in every slot: each slot is *one* physical item.
- In the **storage** it is the number of units, and it is what the game draws in
  the "Withdraw" list.

Checked in-game: a Heal Seed in the bag was edited to carry 9 in that field and then
deposited. The storage went from 1 to **2**, not to 10 — the bag slot counts as one
unit and its field is ignored. The game confirms it the other way round too: the
storage entries of the reference save carry quantity 1, the bag ones 0.

Consequence for the editor: offering a quantity only makes sense for the storage.
Carrying five Heal Seeds in the bag takes five slots.

Verified in-game: the editor set all four storage entries to 7 and the money to
24,680; the game accepted the save and showed exactly that.

## 5.5 Bank money

It lives in **`game_system`, right after the storage list**: 32 bits at the bit
where the storage ends (`942 + 64 + 72 · entries`). It therefore moves with the
storage, and the editor writes it after rewriting the list.

Found by comparing two consecutive saves of the same game, before and after
withdrawing 9999 from the bank in-game: the 32 bits at bit 10078 went from 52520 to
42521, and the money carried from 0 to 9999. The storage had 126 entries:
942 + 64 + 126 · 72 = 10078. It holds in the other saves too: 153 in the European
one, 60684 in the American postgame one.

## 5.6 Adding and removing slots

Changing a container's item count changes the stream's length: everything after the
list has to be shifted at bit level and the checksum byte relocated. The ordinary
record is 72 bits, so the stream grows or shrinks by **9 bytes per slot** (13 for a
treasure box, which carries 32 extra bits: the item inside).

The checksum is still adjusted by difference, because the shifted tail keeps its
contents: it is enough to compare the popcount of the bits it covers (`0..L−1`)
before and after. The new file ends right after the checksum, so the remains of an
older save, if there were any, are dropped; the game does not read them.
`reconstruir` in `web/saveformat.js` implements it, and it works the same for the
bag (`game_data`) and the storage (`game_system`).

Checked on the emulator:

| test | file | size | in-game result |
|---|---|---|---|
| bag 4 → 7 | `game_data` | 43836 → 43863 | 7/24, items correct |
| bag 4 → 2 | `game_data` | 43836 → 43818 | 2/24, money 777 |
| bag 4 → 5 with new slots | `game_data` | 43836 → 43845 | 5/24, money 4242 |
| storage 4 → 6 | `game_system` | 3286 → 3304 | the save loads without being deleted |
| storage 4 → 5 | `game_system` | 3286 → 3295 | the save loads without being deleted |

The two storage tests are confirmed by the game's acceptance criterion (if the file
doesn't add up, it deletes the save), not by the storage screen.

A note on ids: some ids that have a name in the string table are shown by the game
as "Mystery Item" (87 and 88 were tested). This is not a format problem — confirmed
ids display correctly in a freshly created slot — but rather that the string
enumeration covers more items than this game uses.

**Solved**: ids with no real item carry no name but a filler Hangul syllable
(U+C000–U+DFFF). `tools/gen_items.py` discards them, so the dropdown went from 738
entries to 489 in Spanish and no longer offers any that shows up as "Mystery Item".
The filter that was there before compared against the wrong constant and filtered
nothing.

## 5.7 Regions

All of the above was measured on the European version. The format is the same in
the American one, **but the checksum position is not**, as section 5.3 explains.
Checked with two American postgame saves, one per game, downloaded from Project
Pokemon, and with a fresh American save of Gates:

| | European (reference) | American |
|---|---|---|
| `game_header` tag | `paradise_2012/10/05_00` | the same |
| Gates: money, bag, storage | correct | correct (bag 26/48, storage 124) |
| Super Mystery Dungeon | correct | correct (storage 216, empty bag) |
| stream round-trip | identical | identical |
| checksum phase (Gates) | 2 / 4 | 6 / 0 (fresh), 4 / 2 (postgame) |

The `game_header` tag is the same in both regions and, in both games, predates the
Japanese release, so it marks the format version rather than the regional build.
That is consistent with what was observed: the offsets and the item record hold in
both. The phase difference is not about the region but about each save's contents.

Verified in-game with the American version of Gates (files produced by the editor,
the game's "corrupted save" message as the oracle):

| save | change | result |
|---|---|---|
| fresh | money; storage; bank; storage +1 and bank | accepted |
| postgame | money; storage −1; bag −1 | accepted |
| postgame | money with the checksum anywhere in the final window | rejected, all 8 |

Nothing could be checked about the Japanese version: no saves are in circulation.
If its format differed, the editor would reject it because the item lists would not
add up, which is the safe failure.

## 6. Open

- Identify the other four `game_data` containers (5.2), which by their capacities
  (50/50/200/64) and contents look like shops.
- A complete, ordered dump of the serializer tree into a declarative schema.

## 7. Moves (Gates to Infinity)

Worked out by diffing two saves around a single dojo PP boost (Aerial Ace,
29 → 31), not from the code.

`game_data` holds three consecutive tables, 33408 bits apart, each with one 48-bit
record per move id (main-series numbering, 1–559; record 0 is zero):

| bit | width | field |
|---|---|---|
| 0 | 12 | training: grows by 16 per boost (inferred), preserved |
| 12 | 8 | power |
| 20 | 8 | accuracy (101 = never misses) |
| 28 | 8 | PP |
| 36 | 12 | training: progress toward the next boost (inferred), preserved |

The first table is the one training changes; the other two appear to hold base
values (inferred; they are identical in every save seen). The offset depends on
what precedes it, so it is located by shape: the two base tables are anchored
strictly (record 0 and both training fields all zero), and the first is only
checked by ranges, because a trained table has its training fields set and even
record 0 is not zero. The editor changes power, accuracy and PP without touching
the training fields. The checksum updates by bit difference, as for items.

Two-turn moves show power 0 and accuracy 101 in their own record. Dig's power and
accuracy are in record 564 (matched against in-game values); its PP stays in
record 91. Fly's are in record 569 (found by boosting its accuracy and diffing two saves). Solar Beam and Bounce are not mapped yet.

## 8. Recruited Pokémon (Gates to Infinity)

Worked out from two saves and the in-game status screens. Editing is verified in-game on the USA version and survives a dungeon run.

All recruits are in `game_system`. Each record (594 bits) has the value 11 in 32 bits followed by the nickname (11 16-bit characters). From the nickname:

| bit | width | field |
|---|---|---|
| −118 | 1 | 1 = in the Members list (records with 0 are hidden) |
| −116 | 1 | 1 = currently in the team |
| 176 | 7 | level |
| 183 | 10 | HP |
| 193 | 32 | EXP |
| 225, 233, 241, 249 | 8 | Atk, Def, SpA, SpD |

Team members have a second record; stale ones from earlier runs stay behind, so only records of current members count. It is in `game_data`, with 32-bit fields. From EXP (1206–1207 bits before the nickname in EUR saves, 1239 in USA ones; searched in 1150–1300 bits before the nickname; a record is accepted only if its level and EXP equal the `game_system` ones; otherwise the member is shown as not editable). While a member is in the team the game reads this record, so edits must go to both files:

| bit | field |
|---|---|
| −160, −128 | HP |
| −32 | level |
| 0 | EXP |
| 192, 224, 256, 288 | Atk, Def, SpA, SpD |
| 352, 384, 416, 448 | Atk, Def, SpA, SpD (2) |
| 160, 320 | = Atk |

### Known moves

Worked out from one European save before and after replacing one move in-game, and matched against the in-game move lists.

Each Pokémon has four consecutive 21-bit slots: id (10 bits, same numbering as §7), PP (7 bits), flags (4 bits; `2` on nearly every move, probably "enabled"). An empty slot is all zeros.

| file | first slot |
|---|---|
| `game_system` | nickname + 340; the PP field is not kept up to date |
| `game_data` (team members) | nickname − 84: right before it, in both EUR and USA saves. If the four ids differ from the `game_system` ones, the moves are shown as not editable |

Replacing a move in-game changes the id in both files and, in `game_data`, sets PP to the new move's PP from the table of §7. The editor does the same and keeps the flags.
