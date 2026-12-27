# Save editor — Pokémon Mystery Dungeon (3DS)

Edit the money, the bag and the storage of a *Gates to Infinity* or *Super Mystery
Dungeon* save, and the bank money in *Gates to Infinity*. It runs entirely in the browser: nothing is uploaded anywhere.

> **Alpha.** It edits money and items, and in *Gates to Infinity* also move power,
> accuracy and PP (on the **Moves** page) and the level, experience, HP and stats of recruited
> Pokémon (on the **Pokémon** page).

Works with the **European and American** versions, both verified. The Japanese one
is untested: if its format turned out to be different, the editor would refuse to
load the save rather than damage it. The interface and the item names come in
English and Spanish.

*[Versión en español](README.es.md).*

## Use

1. Open the editor at
   **[ferdinandoph.github.io/pmd-3ds-save-editor](https://ferdinandoph.github.io/pmd-3ds-save-editor/)**,
   or `web/index.html` if you have it locally.
2. Drop in the `game_header`, `game_data` and `game_system` files from your save,
   or a ZIP holding them.
3. Edit, and download the ZIP with the modified save.

> **Back up your save before replacing anything.** If the game doesn't accept the
> save, the adventure is lost.

Saves live on the console's SD card, or in the emulator's `sdmc` under
`title/00040000/<title id>/data/00000001`.

## Development

- `web/` — the editor. HTML and JavaScript with no dependencies and no build
  step: the folder is served as it is.
- `docs/` — the save format of both games, and how it was worked out.
- `tools/` — Python scripts that regenerate the editor's data (the item names in
  `web/items.js`) from your own ROM dump.

The repository holds neither the ROM nor anything extracted from it.

## License

GPL-3.0. Unofficial project, not affiliated with Nintendo, The Pokémon Company or
Spike Chunsoft.
