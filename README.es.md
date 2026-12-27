# Editor de guardado — Pokémon Mundo Misterioso (3DS)

Edita el dinero, la bolsa y el almacén de una partida de *Portales al Infinito* o
*Mundo Supermisterioso*, y el dinero del banco en *Portales al Infinito*. Funciona
entero en el navegador: nada se sube a ningún servidor.

> **En alfa.** De momento edita dinero y objetos.
> En *Portales al Infinito* edita además la potencia, la precisión y los PP de los
> movimientos (página **Movimientos**) y el nivel, la experiencia, los PS y las estadísticas de los reclutas
> (página **Pokémon**).

Compatible con las versiones **europea y americana**, comprobadas ambas. La
japonesa no está comprobada: si su formato fuera distinto, el editor se negaría a
cargar la partida en vez de estropearla. La interfaz y los nombres de objeto están
en español e inglés.

*[English version](README.md).*

## Uso

1. Abre el editor en
   **[ferdinandoph.github.io/pmd-3ds-save-editor](https://ferdinandoph.github.io/pmd-3ds-save-editor/)**,
   o `web/index.html` si lo tienes en local.
2. Arrastra los ficheros `game_header`, `game_data` y `game_system` de tu
   partida, o un ZIP con ellos dentro.
3. Edita y descarga el ZIP con la partida modificada.

> **Haz una copia de seguridad antes de sustituir nada.** Si el guardado no le
> cuadra al juego, la partida se pierde.

Los guardados están en la SD de la consola, o en el `sdmc` del emulador bajo
`title/00040000/<title id>/data/00000001`.

## Desarrollo

- `web/` — el editor. HTML y JavaScript sin dependencias ni compilación: se
  sirve la carpeta tal cual.
- `docs/` — el formato del guardado de ambos juegos, y cómo se dedujo.
- `tools/` — scripts de Python que regeneran los datos del editor (los nombres
  de objeto de `web/items.js`) a partir de un volcado propio de la ROM.

El repositorio no incluye la ROM ni nada extraído de ella.

## Licencia

GPL-3.0. Proyecto no oficial, sin relación con Nintendo, The Pokémon Company ni
Spike Chunsoft.
