# Formato del guardado de Pokémon Mundo Megamisterioso (3DS, título 00174400)

Complementa a `save_format.es.md`, que documenta Portales al Infinito (GTI). Los dos
juegos comparten motor —el `exheader` de ambos se llama `paradise`—, así que el
serializador, el checksum y el registro de objeto son los mismos. Lo que cambia es
el envoltorio del fichero, el reparto de campos entre ficheros y la cabecera de las
listas.

> Algunos scripts `tools/*` que se citan aquí no están en el repositorio: eran
> utilidades de pilotaje del emulador, y se mencionan sólo para dejar constancia
> de cómo se obtuvo cada dato.

Todo lo de aquí está medido sobre la partida de `psmd/guardado_original/` y, salvo
donde se dice, **verificado en pantalla dentro del juego**.

*[English version](save_format_psmd.md).*

## 1. Ficheros

En `.../title/00040000/00174400/data/00000001/`:

| Fichero | En disco | Stream | Contenido |
|---|---|---|---|
| `game_header` | 80 B | 120 B | `para2_2015/08/03_00` en UTF-16 y la ficha del resumen |
| `game_data` | 2557 B | 23561 B | no lo toca el editor |
| `game_system` | 33748 B | 92893 B | **dinero, bolsa y almacén** |
| `dungeon` | 70617 B | — | sin comprimir, magia `DG00SCFG`; guardado rápido, fuera de alcance |

Ojo con el nombre: en Portales el fichero gordo es `game_data`; aquí es
`game_system`. **No se puede extrapolar el reparto de un juego al otro.**

## 2. El envoltorio: zlib + P2FT

Cada fichero es un flujo **zlib** (`78 9c`) seguido de un pie de 16 bytes:
`"P2FT"` y doce ceros. El juego usa zlib de serie con el nivel por defecto (6), así
que recomprimir con ese nivel reproduce los ficheros originales byte a byte —
`tools/psmd_pack.py comprobar` lo verifica.

No hace falta acertar el nivel: el juego sólo infla. `CompressionStream('deflate')`
del navegador comprime algo más (33 699 B frente a 33 748 B) y el juego lo acepta sin
problema, comprobado en el emulador. La invariante que sí hay que cumplir es que el
**stream descomprimido** salga idéntico, y eso es lo que comprueba
`tools/prueba_formato.js`.

El driver de guardado es `FUN_0026C740`. Ahí se ve el orden: montar el stream
(`FUN_00243E88`, buffer de 0x3E800), serializar, emitir el checksum
(`FUN_00243E0C`), comprimir y pegar los 16 bytes del pie.

## 3. El stream

Bit-packed, LSB primero dentro de cada byte, igual que en Portales.

Las primitivas son literalmente el mismo código compilado; se localizaron buscando
en `psmd/exefs/code.bin` los bytes de las de GTI, con coincidencias exactas de 60 a
64 bytes:

| Portales | Megamisterioso | qué es |
|---|---|---|
| `FUN_004725FC` | `FUN_0026D378` | primitiva de **escritura** de bits |
| `FUN_0047247C` | `FUN_0026D1F4` | primitiva de **lectura** de bits |
| `FUN_00472400` | `FUN_00243E0C` | **punto de control del checksum** |

## 4. El checksum

Idéntico a Portales: un byte al final del stream lógico, acumulador en
`stream+0x1C`. Si no cuadra, el juego **borra la partida** y arranca una nueva
(«Se han creado los nuevos datos de la partida»).

La primitiva de escritura suma al acumulador **el valor del byte** en las
transferencias de 8 bits o más, y sólo bits sueltos cuando va bit a bit. Los campos
que edita este editor van bit a bit, así que el checksum se actualiza por
**diferencia de popcount**, igual que en Portales. Comprobado: cambiar el dinero
usando la suma de bytes lo rechaza; usando el popcount lo acepta.

### Posición

En `game_system`, **L = 743129**, es decir `8·tamaño − 15`. Se midió por bisección
con `tools/psmd_probe.py`: se voltea un bit de la cola y se mira si el juego sigue
aceptando el fichero. Un bit por detrás de `L+8` es relleno y da igual; uno dentro
del checksum lo rompe.

| bit volteado | ¿lo acepta? | conclusión |
|---|---|---|
| 700000 (en medio de los datos) | no | el oráculo distingue |
| 743140 | sí | `L ≤ 743132` |
| 743138 | sí | `L ≤ 743130` |
| 743137 | sí | `L ≤ 743129` |

Y como el fichero mide `ceil((L+8)/8) = 92893` bytes, `L ≥ 743129`. Luego
`L = 743129`, fase 1.

Esa fase **no** es la misma en todas las partidas. En la americana de postgame la
regla de la fase da 786313, donde hay un 0 y detrás quedan bits a uno; el checksum
está en **786320** (fase 0). En `game_system` todo va bit a bit, así que el checksum
es el popcount de los bits `0..L−1`, y así lo localiza el editor: la posición de la
ventana final de 8 bits en la que el byte coincide con el popcount. Si coincide en más
de una, decide la fase medida (pasa en una de las partidas europeas).

Verificado en el juego con la partida americana: dinero 50 000 → 99 999 con el
checksum en 786320, aceptada y mostrando `99,999`; lo mismo en 786313, rechazada
(«Initialization is complete»: el juego borró la partida). Ojo al probar: un dinero
con los mismos bits a uno que el anterior no cambia el checksum, y entonces cualquier
posición pasa.

La posición del checksum de `game_data` y `game_header` **no está medida**: el
editor no toca esos ficheros, así que salen igual que entraron.

## 5. Contenido de `game_system`

Todo en bits del stream descomprimido.

| bit | qué |
|---|---|
| 2869 | **dinero**, 32 bits |
| 3029 | contador del **almacén**, 32 bits; registros desde 3061 |
| 17851 | contador de una tercera lista, 32 bits; registros desde 17883 |
| 24412 | contador de la **bolsa**, 32 bits; registros desde 24444 |
| 743129 | checksum, 8 bits |

Cuidado: **de esas posiciones sólo el dinero y el almacén son fijas**. Las dos
siguientes valen para la partida de referencia y nada más; la sección siguiente
explica por qué.

### Sólo el almacén está en un sitio fijo

El almacén es de longitud variable y va **delante** de la bolsa, en el mismo
fichero: cada entrada suya desplaza 72 bits todo lo que viene detrás. Medir la
bolsa en un bit absoluto sólo funciona con partidas que tengan exactamente tantas
entradas en el almacén como aquella sobre la que se midió, y con cualquier otra se
lee basura. Se vio comparando con un guardado americano de 216 entradas.

Lo que hay entre el almacén y la bolsa, en orden:

1. **16 listas de 8 objetos**, encadenadas: entre el final de una y la cabecera de
   la siguiente hay exactamente 32 bits. Su ancho varía, porque los Brazales
   ocupan 16 bits más.
2. **160 bits** y una **lista de 32 objetos**, la tercera de la tabla de arriba.
3. **4209 bits** hasta la cabecera de la bolsa.

Así que el editor localiza la bolsa al cargar (`localizarBolsa` en
`web/saveformat.js`): busca desde el final del almacén la primera lista cuya
cuenta sea 32 y cuyos registros lleven la firma de objeto, y de su final salta los
4209 bits. Si no la encuentra, se niega a cargar en vez de enseñar basura.

**La firma de objeto** es lo que distingue una lista real de unos bits que se dejan
leer como tal: en un registro de verdad los dos bits altos de `flags` están puestos
y `a` y `b` valen 255. Se cumple en los 316 objetos de los tres guardados
examinados, y no se cumplía en ninguna de las lecturas equivocadas.

### La cabecera de lista es distinta a la de Portales

En Portales cada contenedor lleva `capacidad:32` y `cuenta:32`. Aquí **sólo está la
cuenta**, 32 bits. La capacidad no aparece en el guardado; el editor usa los límites
observados (40 en la bolsa, 1000 en el almacén) y no deja pasar de ahí.

### El registro de objeto

Los mismos 72 bits que en Portales:

| bits | campo |
|---|---|
| 0–11 | id (12 bits) |
| 12–43 | flags (32 bits), `0xC0000000` en los registros reales |
| 44–55 | cantidad (12 bits) |
| 56–63 | `a`, siempre 255 |
| 64–71 | `b`, siempre 255 |

**Con una excepción**: los Brazales ocupan **88 bits**, 16 más, donde guardan los
Iristales engarzados. Se distinguen por la categoría en `item_data_info.bin`
(campo `+6`, `u16`): categoría **3** = Brazal. Son 90 objetos, ids 11–100.

Esto se descubrió resolviendo la lista con programación dinámica: sabiendo el
contador y dónde acaba la lista, se prueba 72 u 88 bits por registro hasta que
cuadra exactamente. Los ids que salieron con 88 resultaron ser exactamente los de
categoría 3, sin solaparse con ninguno de 72.

### La bolsa incluye lo que llevan puestos los Pokémon

El contador de la bolsa dice 34 y la pantalla dice 34/40, pero sólo 31 registros son
objetos sueltos: los otros tres son los Brazales que llevan puestos los Pokémon del
equipo, y van al principio de la lista. Quitarlos desde el editor **se los quita a
ellos**; la interfaz lo avisa.

### Identificación de las listas

- **Bolsa** (24412): verificada en pantalla. Los primeros registros son
  Brazal Felicidad, Brazal Def. Esp., Brazal At. Esp., Manzanita, Manzanita,
  Manzana, Elixir Máximo, Elixir Máximo — exactamente lo que muestra el juego.
- **Almacén** (3029): 42 entradas **con cantidad** (31 Manzanitas, 38 de otro
  objeto…), que es como se comporta un almacén y no una bolsa, donde cada unidad
  ocupa su ranura. **No está verificada en la pantalla del almacén**: sólo se sabe
  que el juego acepta el fichero al cambiarla. Es la misma reserva que quedó con el
  baúl de Portales.
- **Tercera lista** (17851): 32 entradas, todas con cantidad 1 (Rosquilla Grande,
  Chocodulce, Galleta Flor…). Sin identificar; el editor no la toca.

## 6. Nombres de objeto

`message_sp.bin` y compañía son archivos **FARC**: cabecera con la tabla de
sub-ficheros en `+0x24` (offset y tamaño del índice, offset y tamaño de los datos),
índice SIR0 con 808 entradas de 12 bytes `(hash, offset, tamaño)`, y los datos
detrás. Los nombres viven en el sub-fichero más grande, que a su vez es SIR0 con una
tabla de 12 bytes por cadena: `(offset, hash, banderas)`, ordenada por hash.

Los nombres de objeto van consecutivos en orden de id. El ancla es el hash
`0x05E1C5FD`, que es la entrada del objeto id 1 (`Clavo Madera` / `Wooden Spike`) y
es **el mismo en todos los idiomas**, porque se calcula sobre el nombre simbólico.

Importante: el recorrido secuencial **no se puede repetir en cada idioma**. Los
ficheros no son paralelos y se desincronizan; hacerlo así daba `Brazal Celestial` en
español y otro Brazal distinto en inglés. `tools/gen_items.py` recorre una sola vez
el español, traduce cada posición a su hash y resuelve los demás idiomas por hash.
Si alguna posición del recorrido no coincide con el principio de una cadena
registrada, aborta en vez de generar nombres equivocados.

`item_data_info.bin` tiene 12 bytes de cabecera y registros de 36: 901 objetos,
ids 0–900.

## 7. Verificado en el juego

Con ficheros generados por el propio editor, sobre la partida del usuario:

| cambio | resultado en pantalla |
|---|---|
| dinero 1101 → 19716 (mismos bytes, otro orden) | `19 716`, sin tocar el checksum |
| dinero → 999999 con checksum por popcount | `999 999` |
| dinero → 8888 | `8888` |
| cambiar la 4.ª ranura a Manzana Perfecta | `Manzana Perfecta` en la bolsa |
| añadir una ranura con Semilla Oro | `35/40` y `Semilla Oro` al final |

## 8. Regiones

Ver la sección 5.7 de `save_format.es.md`: la partida americana se lee entera con los
mismos desplazamientos, misma etiqueta de formato y mismo registro de objeto. La
posición del checksum sí cambia (sección 4). La japonesa sigue sin comprobar.

## 9. Pendiente

- Ver el almacén en la pantalla del juego para confirmar que la lista del bit 3029
  es esa y no otra cosa.
- Identificar la tercera lista (la de 32 objetos, que ahora sirve de ancla) y las
  16 de 8 que la preceden. Por posición y tamaño parecen las de los miembros del
  equipo, pero no está comprobado.
- El hueco de 4209 bits entre esa lista y la bolsa se ha medido en dos partidas
  independientes, una europea y una americana; se supone fijo, pero no se sabe qué
  guarda ni si alguna partida lo cambia. Si cambiara, el editor no encontraría la
  bolsa y se negaría a cargar, que es el fallo seguro.
- Averiguar dónde se guarda la capacidad real de la bolsa, que sube con las mejoras;
  ahora el editor usa 40 fijo.
- Los 16 bits extra de los Brazales son los Iristales engarzados, pero no está
  descompuesto su contenido. Al cambiar un objeto por un Brazal el editor pone ese
  campo a cero, que es lo que hace el juego con un Brazal recién conseguido.
