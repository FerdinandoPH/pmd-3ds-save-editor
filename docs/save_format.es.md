# Formato de guardado — Pokémon Mundo Misterioso: Portales al Infinito

Title ID `00040000000BA900` (EU). Nombre en clave interno del proyecto: **paradise**
(las rutas de compilación del binario son `D:\paradise_i_eu\program\...`).

Todas las direcciones son virtuales, con `exefs/code.bin` cargado en Ghidra en la
base `0x00100000` (ARM v6 little endian). `code.bin` viene ya descomprimido.

> Algunos scripts `tools/*` que se citan aquí no están en el repositorio: eran
> utilidades de pilotaje del emulador, y se mencionan sólo para dejar constancia
> de cómo se obtuvo cada dato.

*[English version](save_format.md).*

## 1. Ficheros

En `sdmc/Nintendo 3DS/<id>/<id>/title/00040000/000ba900/data/00000001/`:

| Fichero | Tamaño observado |
|---|---|
| `game_header` | 65 B |
| `game_system` | 3286 B |
| `game_data` | 43836 B (0xAB3C) |

**No hay cifrado.** Entropía de `game_data` = 2.50 con 31419 bytes a cero.

## 2. Tabla de descriptores de guardado

`0x008CCFB8` es un array de punteros a los nombres UTF-16 de los ficheros; los
descriptores viven justo antes, en `0x008CCF88`, con paso `0xC`:

| idx | nombre | serializador (+0) | variante (+4) | flags (+8) |
|---|---|---|---|---|
| 0 | `game_system` | `FUN_0044EFEC` | `FUN_0044F20C` | `0x00010001` |
| 1 | `game_data` | `FUN_0044E720` | `FUN_0044EAA8` | `0x00010102` |
| 2 | `game_header` | `FUN_0044EF54` | `FUN_0044F1C4` | `0x0001FF00` |
| 3 | — | `0` | `FUN_0044EAA4` | `0x00010000` |

El byte en `+8` es la prioridad de escritura (`FUN_0044FB84` ordena por él).
Hay una segunda tabla equivalente en `0x008CCF68` para `dungeon` y
`multi_item_bag` (guardado de dentro de mazmorra).

`FUN_0044FB84` es el escritor: reserva un buffer de `0x20000`, monta el stream con
`FUN_0047296C(obj, 0x20000, buf)`, lo pone en modo escritura con
`FUN_004723C0(obj, 1|2)` y llama al serializador de cada fichero seleccionado por
máscara de bits.

## 3. El stream de bits

El save es un **bitstream, no structs alineados**. El mismo árbol de funciones sirve
para leer y para escribir; el último parámetro es la dirección.

Objeto stream (`FUN_0047296C` lo construye):

| offset | contenido |
|---|---|
| +0x04 | modo: 1 = leer, 2 = escribir |
| +0x08 | bit actual dentro del byte (0-7) |
| +0x0C | bits consumidos en total |
| +0x10 | capacidad del buffer |
| +0x14 | puntero base del buffer |
| +0x18 | puntero de byte actual |
| +0x1C | **acumulador de checksum (8 bits)** |
| +0x1D | 1 si el buffer es prestado (no liberar) |

Primitivas:

| función | significado |
|---|---|
| `FUN_004728B8(s, n, chk)` | lee/escribe un entero de `n` bits |
| `FUN_00472744(s, chk)` | un bit (bool) |
| `FUN_00472044(s, chk)` | 16 bits |
| `FUN_00471760(s, val, n, chk)` | escribe `n` bits de `val` |
| `FUN_004718B0(s, buf, n, chk)` | `n` bits desde/hacia un buffer |
| `FUN_0047247C(s, buf, n, chk)` | primitiva de **lectura** de bits |
| `FUN_004725FC(s, buf, n, chk)` | primitiva de **escritura** de bits |
| `FUN_00472400(s, on, ...)` | **punto de control de checksum** |

**Orden de bits: LSB primero dentro de cada byte, bytes en orden ascendente.**
Verificado contra el fichero real: `game_data` empieza con un campo de 8 bits = 0,
luego uno de 32 bits = 3, luego un array de 4×32 bits = [232, 0, 0, 0], que es
exactamente lo que hace `FUN_004F9F98` en sus primeras líneas.

## 4. El checksum

Es el punto que la comunidad nunca resolvió. Hay **un solo byte de checksum por
fichero**, al final del stream lógico, y no lo emite el serializador del fichero sino
el driver genérico (ver 5.3).

En `FUN_004725FC` (escritura) y `FUN_0047247C` (lectura), cuando el parámetro `chk`
no es cero, cada byte fuente se suma al acumulador de 8 bits en `stream+0x1C`,
enmascarado a los bits realmente transferidos. Ojo: en las transferencias de 8 bits o
más suma **el valor del byte**, y sólo cuando va bit a bit suma un 0 o un 1 — de ahí
que el acumulador coincida con el popcount en `game_header` pero no en los otros dos.

`FUN_00472400` es el punto de control:

```c
if (modo == 1) {                       // LECTURA
    leer 8 bits con chk = 0;           // no se realimenta
    if (acumulador != valor_leido) return 0;   // save rechazado
} else if (modo == 2) {                // ESCRITURA
    escribir 8 bits desde &acumulador, con chk = 0;
}
```

Claves prácticas:

- El acumulador se reinicia al abrir el stream (`FUN_004723C0`) y cubre todo el
  fichero hasta el punto de control.
- El byte de checksum se escribe con `chk = 0`, así que no se cuenta a sí mismo.
- Si no cuadra, el juego **borra los tres ficheros** y sólo ofrece partida nueva.

Consecuencia para el editor: no hace falta reimplementar el serializador. Basta
actualizar el checksum **por diferencia** sobre el valor que ya traía el fichero
(ver 5.3), porque los campos editables se transfieren bit a bit.

## 5. Estructura de `game_data`

`FUN_0044E720` serializa `game_data` como tres subsistemas consecutivos:

1. `FUN_004F9F98(*[0x008F07D8], stream)` — estado principal de la partida (el grande)
2. `FUN_0035F924(*[0x008F076C], stream)` — bloques con separadores de 32 bits
3. `FUN_0022ABC0(*[0x008F06A4], stream)` — 10×16 bits + 4×(32+32) bits

Primeros campos de `FUN_004F9F98`, en orden de bits:

| bits | destino | valor en el save actual |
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
| 300×(1,1,1) | `FUN_00325CB0(param_1+0x1EC4+i*3, …)` | banderas |
| 1 | `param_1[0x892]` | |
| 128×16 | `param_1+0x224A+i*2` | |
| … | continúa | |

`FUN_0035F924` intercala `FUN_004728B8(s, 0x20, 1)` como separador entre
subserializadores (`FUN_00302E2C`, `FUN_00356A94`, `FUN_0034421C`, `FUN_00372B44`,
`FUN_00259878`), y termina con 1 bit + 128 bits de buffer.

## 5.1 Dinero — confirmado

Triple confirmación: el HUD del juego marcaba `Dinero: 232`, la RAM tenía 232 y el
fichero de guardado tiene 232 en la posición que predice el serializador.

| dónde | localización |
|---|---|
| `game_data` | **bit 40 (byte 5), 32 bits little endian** — sale byte-alineado |
| RAM | `*(0x008F07D8) + 0x191C`, es decir `obj[0x647]` |
| código | primer elemento del array de 4×32 bits de `FUN_004F9F98` |

Los tres primeros campos de `game_data` quedan así:

| bits | bytes | ancho | contenido |
|---|---|---|---|
| 0 | 0 | 8 | 0 |
| 8 | 1–4 | 32 | 3 |
| 40 | **5–8** | 32 | **dinero en mano** = 232 |
| 72 | 9–12 | 32 | 0 (no es el dinero del banco: ese está en `game_system`, ver 5.5) |
| 104 | 13–16 | 32 | 0 |
| 136 | 17–20 | 32 | 0 |

Escribir 12345 en la dirección de RAM funciona (relectura correcta), pero el marcador
de dinero de la pantalla superior está cacheado y no se redibuja hasta que el juego
lo modifica por su cuenta; no es señal de fallo.

## 5.2 Objetos — confirmado

`FUN_0029FBE4` recorre **cuatro contenedores** y llama al método virtual `+0x20` de
cada uno; en ejecución los cuatro resuelven a `FUN_005003F4`, que serializa una lista
de longitud variable:

```
capacidad   : 32 bits
n_elementos : 32 bits
n_elementos x registro de 72 bits
```

El registro lo leen `FUN_002481AC` (el id, vía la factoría) y `FUN_004FFB88` (el
resto, común a todas las clases de objeto):

| bits | ancho | campo |
|---|---|---|
| 0 | 12 | **id del objeto** |
| 12 | 32 | flags (al cargar: `obj+8 \|= v & 0x3FFFFFFF`) |
| 44 | 12 | **cantidad** |
| 56 | 8 | con signo → `obj+0x18` |
| 64 | 8 | con signo → `obj+0x1C` |

Todos los registros del guardado de referencia —bolsa y baúl— llevan los mismos
valores en los campos que no interpretamos: `flags = 0xC0000000`, y `0xFF` en los dos
de 8 bits. Una ranura creada con esos campos a cero el juego la enseña como **«Objeto
Misterioso»**, así que el editor usa esa plantilla (`PMD.nuevoItem`) al añadir.

Posiciones en el `game_data` de referencia:

| contenedor | bit | capacidad | elementos | rango de ids |
|---|---|---|---|---|
| 0 | 51641 | 50 | 9 | 39–425 |
| 1 | 52353 | 50 | 9 | 63–431 |
| 2 | 53065 | 200 | 10 | 457–558 |
| 3 | 53849 | 64 | 24 | 42–419 |

Los offsets de bit son de *esta* partida: dependen del número de elementos de los
contenedores anteriores, así que el editor tiene que recorrer el stream, no usar
constantes.

Validado contra la RAM del emulador: **los 52 objetos coinciden en id y cantidad**
con los que tiene el juego cargados. Los flags también, teniendo en cuenta que el
fichero guarda `0xC0000002` y el juego enmascara con `0x3FFFFFFF` al cargar.

### La bolsa

Los cuatro contenedores de arriba **no son la bolsa**. La bolsa es un contenedor
anterior en el stream:

| | |
|---|---|
| offset | **bit 4146** |
| capacidad | 24 |
| contenido de referencia | ids 174, 69, 174 → Llamadasfera, Baya Safre, Semilla Cura, Llamadasfera |

Identificada por huella: la captura del juego muestra Llamadasfera en la primera y
la cuarta posición, y lo decodificado da id 174 repetido en esas mismas posiciones.

Al ser el primer contenedor del stream, el bit 4146 debería ser constante entre
partidas — pendiente de confirmar con un guardado distinto.

### Nombres de objeto

Los nombres salen de `/message_sp/common.bin` de la RomFS (formato **SIR0**): cadenas
UTF-16 consecutivas desde el offset `0x28`, más una tabla de búsqueda por hash de 12
bytes por entrada en `0xA10B4`. Para el editor basta la enumeración secuencial:

> **índice de cadena = id del objeto + 395**

Verificado con seis objetos de dos pantallas distintas del juego: Llamadasfera (174),
Baya Safre (69), Semilla Cura (63), Lazo Energía (14), Elixir Máximo (112) y
Fugaesfera (150). `ctrtool` aborta al extraer esta RomFS, así que `tools/romfs.py`
la parsea por su cuenta.

La misma numeración vale para los cinco idiomas de la ROM (`/message` en inglés y
`/message_fr`, `/message_ge`, `/message_it`, `/message_sp`): la lista de cadenas está
en el mismo orden en todos. Las entradas sin usar traen el relleno `U+C0BE` en vez de
un nombre. `tools/gen_items.py` genera con eso `web/items.js`; ahora mismo emite
español e inglés.

La tabla de datos de objeto es `/item_data_info.bin`, indexada como
`base + id * 0x1C` (según `FUN_002645C8`).

## 5.3 El checksum: uno por fichero, al final del stream

Un barrido del árbol de serialización de `game_data` no encuentra ninguna llamada a
`FUN_00472400`, y el grafo de llamadas completo lo confirma: de las 83 llamadas al
checkpoint que hay en el binario, **ninguna es alcanzable** desde `FUN_0044E720`.

Eso llevó a concluir que `game_data` no llevaba checksum. **Era falso**, y la prueba
empírica lo desmintió: al cargar un `game_data` con el dinero cambiado, el juego lo
rechazó y **borró los tres ficheros**, dejando sólo «Partida nueva».

El checksum no está dentro del serializador sino en el driver genérico de guardado,
`FUN_0044FB84`, que lo emite una sola vez por fichero justo después de serializarlo:

```c
FUN_0047296c(stream, 0x20000, buf);      // stream sobre el buffer del fichero
FUN_004723c0(stream, 1);                 // modo 1 = lectura
(**(code**)(desc + idx*0xC))(stream);    // serializador del fichero
iVar5 = FUN_00472400(stream, 1);         // ← el checkpoint, en 0x0044FCC4
if (iVar5 == 0) { ... return 8; }        // rechazo
```

Por tanto, para cada fichero:

> el byte que hay en el bit **L** (final del stream lógico) es el
> **popcount de los bits 0..L−1, módulo 256**, y no se cuenta a sí mismo.

Verificado con el depurador sobre `game_header`: parando en `0x0044FCC4` y leyendo el
objeto stream sale `bits consumidos = 506` y `acumulador = 101`; en el fichero, el
byte del bit 506 vale 101 y el popcount de los 506 bits anteriores es 101. Cuadra.

Ojo: `L` **no** siempre coincide con el final del fichero. El juego no recorta el
fichero al guardar: si el stream nuevo es más corto que el anterior, detrás del
checksum se quedan los restos del guardado viejo (ver más abajo).

### El acumulador no es un popcount puro

`FUN_004725FC` tiene dos caminos. Cuando quedan 8 bits o más por transferir suma al
acumulador **el valor del byte entero**; sólo cuando va bit a bit suma un 0 o un 1.
En `game_header` todo va bit a bit y por eso el acumulador coincide exactamente con
el popcount. En `game_data` se mezclan ambos, así que **el checksum no se puede
recalcular desde cero sin reimplementar el serializador completo**.

Sí se puede actualizar **por diferencia**, y es exacto: los campos que interesan
(dinero, id y cantidad de objeto) se transfieren bit a bit con `FUN_004728B8`, luego

> checksum nuevo = checksum viejo + (bits a uno añadidos − bits a uno quitados)

Es lo que hace `web/saveformat.js`, y está verificado en el juego.

### Posición del checksum

Medidas por bisección (`tools/find_checksum.py`) sobre el guardado de referencia, y
`game_header` además con el depurador:

| fichero | tamaño | **L** | relleno | L mod 8 |
|---|---|---|---|---|
| `game_header` | 65 B | 506 | 6 bits | 2 |
| `game_system` | 3286 B | **26276** | 12 bits | 4 |
| `game_data` | 43836 B | **350674** | 6 bits | 2 |

Cuidado: **no vale extrapolar `L = tamaño_en_bits − 14`**. Encaja en `game_header` y
`game_data` pero no en `game_system`, y dar por buena esa regla hizo que el juego
rechazara un guardado editado.

La regla que se usó hasta que aparecieron las partidas americanas era: el fichero mide
`ceil((L + 8) / 8)` bytes, lo que deja `L` en una ventana de 8 posiciones, y
`L mod 8` es constante por fichero (fase 2 para `game_data` y `game_header`, 4 para
`game_system`). **Las dos mitades son falsas en general**, y un editor que las sigue
hace que el juego borre la partida:

- **La fase no es constante.** En una partida americana recién empezada `game_data`
  tiene fase 6 y `game_system` fase 0; en una americana de postgame, fase 4 y 2. Algo
  de longitud variable no mide un múltiplo de 8 bits.
- **El fichero puede ser más largo que el stream.** En la partida americana de
  postgame, el stream de `game_data` acaba en el bit 358332 y el fichero sigue ~550
  bits más: el final de un guardado anterior más largo, con la misma estructura (el
  juego no recorta). Son 7 bytes de más para la ventana, así que ninguna de sus
  posiciones sirve: se probaron las 8 en el juego y las rechazó todas.

Lo que hace ahora el editor (`checksumBit` en `web/saveformat.js`):

- **`game_system` y `game_header`: por popcount.** Ahí todo se transfiere bit a bit,
  así que el checksum *es* el popcount de los bits `0..L−1`. En todas las partidas
  vistas coincide en una sola posición de la ventana final. No sirve para buscar más
  atrás: en un fichero largo, uno de cada 256 bits coincide por casualidad.
- **`game_data`: por la forma de su cola.** El stream acaba en tres parejas de 32+32
  bits `(n, 1)` y una `(0, 0)`, y después el checksum. El editor toma la **primera**
  posición con esa forma después del final de la bolsa: lo que haya más allá son
  restos de un guardado anterior, que acababa igual. En la partida de postgame la
  forma aparece dos veces (358332 y 358877) y la buena es la primera.
- Si no encuentra el checksum, el editor se niega a editar: escribirlo en otro sitio
  hace que el juego borre la partida.

Verificado en el juego sobre la partida europea, sobre una americana recién empezada
y sobre la americana de postgame (sección 5.7), con el mensaje de partida dañada como
oráculo.

### Cómo probar un guardado sin tocar un botón

El borrado al rechazar es un oráculo perfecto y totalmente automatizable: copiar el
guardado, mandar **F6** (reiniciar emulación) y mirar si los ficheros siguen ahí. El
juego lee el guardado durante el arranque para decidir si ofrece «Continuar», así que
no hace falta pulsar nada — y así se evita el riesgo de empezar una partida nueva por
accidente. Es lo que hace `tools/find_checksum.py` para localizar `L` por bisección:
volteando el bit X, si X < L+8 cambia el popcount o el propio checksum y el guardado
se rechaza; si X ≥ L+8 está fuera del stream y se acepta.

## 5.4 El baúl está en `game_system`, y ahí la cantidad sí cuenta

El baúl (el cofre del campamento: «Depositar / Sacar») **no está en `game_data`**.
Está en **`game_system`, bit 942**, con el mismo formato de contenedor y el mismo
registro de 72 bits:

| | |
|---|---|
| capacidad | **739** — exactamente el número de ids de objeto, una entrada por tipo |
| contenido de referencia | Lazo Energía ×1, Semilla Cura ×1, Elixir Máximo ×1, Fugaesfera ×1 |

Se localizó buscando los cuatro ids conocidos a paso constante, sin asumir nada de la
cabecera; aparecieron en `game_system` con paso 72.

### La cantidad: sólo la usa el baúl

El campo de 12 bits en el bit 44 del registro **sí es la cantidad**, pero:

- En la **bolsa** vale 0 en todas las ranuras: cada ranura es *un* objeto físico.
- En el **baúl** vale el número de unidades, y es lo que el juego pinta en la lista
  de «Sacar».

Comprobado en el juego: se editó una Semilla Cura de la bolsa poniéndole el campo a 9
y se depositó. El baúl pasó de 1 a **2**, no a 10 — la ranura de la bolsa cuenta como
una unidad y su campo se ignora. El propio juego lo confirma al deshacer el camino:
las entradas del baúl del guardado de referencia llevan cantidad 1, las de la bolsa 0.

Consecuencia para el editor: la cantidad sólo tiene sentido ofrecerla en el baúl.
Para llevar cinco Semillas Cura en la bolsa hacen falta cinco ranuras.

Verificado en el juego: con el editor se pusieron las cuatro entradas del baúl a 7 y
el dinero a 24 680; el juego aceptó el guardado y mostró exactamente eso.

## 5.5 El dinero del banco

Está en **`game_system`, justo detrás de la lista del baúl**: 32 bits en el bit donde
acaba el baúl (`942 + 64 + 72 · entradas`). Así que se mueve con el baúl, y el editor
lo escribe después de reescribir la lista.

Localizado comparando dos guardados seguidos de la misma partida, antes y después de
sacar 9999 del banco en el juego: los 32 bits del bit 10078 pasaron de 52520 a 42521,
y el dinero en mano de 0 a 9999. El baúl tenía 126 entradas:
942 + 64 + 126 · 72 = 10078. Cuadra también en las demás partidas: 153 en la
europea, 60684 en la americana de postgame.

## 5.6 Añadir y quitar ranuras

Cambiar el número de elementos de un contenedor cambia la longitud del stream: hay que
desplazar a nivel de bit todo lo que va detrás de la lista y recolocar el byte de
checksum. El registro normal son 72 bits, así que el stream crece o mengua **9 bytes
por ranura** (13 en un cofre, que lleva 32 bits más: el objeto de dentro).

El checksum se sigue ajustando por diferencia, porque la cola desplazada mantiene su
contenido: basta comparar el popcount de los bits que cubre (`0..L−1`) antes y
después. El fichero nuevo acaba justo tras el checksum, así que los restos de un
guardado anterior, si los había, se pierden; el juego no los lee. Lo implementa
`reconstruir` en `web/saveformat.js`, y vale igual para la bolsa (`game_data`) y para
el baúl (`game_system`).

Comprobado en el emulador:

| prueba | fichero | tamaño | resultado en el juego |
|---|---|---|---|
| bolsa 4 → 7 | `game_data` | 43836 → 43863 | 7/24, objetos correctos |
| bolsa 4 → 2 | `game_data` | 43836 → 43818 | 2/24, dinero 777 |
| bolsa 4 → 5 con ranuras nuevas | `game_data` | 43836 → 43845 | 5/24, dinero 4242 |
| baúl 4 → 6 | `game_system` | 3286 → 3304 | la partida carga sin borrarse |
| baúl 4 → 5 | `game_system` | 3286 → 3295 | la partida carga sin borrarse |

Las dos pruebas del baúl están confirmadas por el criterio de aceptación del juego (si
el fichero no le cuadra, borra la partida), no por la pantalla del almacén.

Nota sobre los ids: hay ids con nombre en la tabla de cadenas que el juego enseña como
«Objeto Misterioso» (probados el 87 y el 88). No es un problema del formato —los ids
confirmados se muestran bien en una ranura recién creada—, sino que la enumeración de
cadenas cubre más objetos de los que este juego usa.

**Resuelto**: los ids sin objeto real no traen nombre, sino una sílaba hangul de
relleno (U+C000–U+DFFF). `tools/gen_items.py` los descarta, así que el desplegable
bajó de 738 entradas a 489 en español y ya no ofrece ninguno que salga como «Objeto
Misterioso». El filtro que había antes comparaba con una constante equivocada y no
llegaba a filtrar nada.

## 5.7 Regiones

Todo lo anterior se midió sobre la versión europea. En la americana el formato es el
mismo, **pero la posición del checksum no**, como explica la sección 5.3. Comprobado
con dos partidas americanas de postgame, una de cada juego, descargadas de Project
Pokemon, y con una americana de Portales recién empezada:

| | europea (referencia) | americana |
|---|---|---|
| etiqueta del `game_header` | `paradise_2012/10/05_00` | la misma |
| Portales: dinero, bolsa, baúl | correctos | correctos (bolsa 26/48, baúl 124) |
| Megamisterioso | correcto | correcto (almacén 216, bolsa vacía) |
| round-trip del stream | idéntico | idéntico |
| fase del checksum (Portales) | 2 / 4 | 6 / 0 (nueva), 4 / 2 (postgame) |

La etiqueta del `game_header` es la misma en las dos regiones y en los dos juegos es
anterior al lanzamiento japonés, así que no marca la compilación regional sino la
versión del formato. Es coherente con lo observado: los desplazamientos y el registro
de objeto valen igual en ambas. Lo de la fase no va por región, sino por el contenido
de cada partida.

Verificado en el juego con la versión americana de Portales (ficheros generados por
el editor y el mensaje de partida dañada como oráculo):

| partida | cambio | resultado |
|---|---|---|
| nueva | dinero; baúl; banco; baúl +1 y banco | aceptada |
| postgame | dinero; baúl −1; bolsa −1 | aceptada |
| postgame | dinero con el checksum en cualquier posición de la ventana final | rechazada, las 8 |

De la versión japonesa no se ha podido comprobar nada: no hay partidas en
circulación. Si su formato cambiara, el editor lo rechazaría al no cuadrarle las
listas, que es el fallo seguro.

## 6. Pendiente

- Identificar los otros cuatro contenedores de `game_data` (5.2), que por sus
  capacidades (50/50/200/64) y contenido parecen tiendas.
- Volcado completo y ordenado del árbol de serializadores a un esquema declarativo.

## 7. Movimientos (Portales al Infinito)

Deducido comparando dos partidas antes y después de una sola mejora de PP en el
dojo (Golpe Aéreo, 29 → 31), no a partir del código.

`game_data` tiene tres tablas seguidas, separadas 33408 bits, cada una con un
registro de 48 bits por id de movimiento (numeración de la saga principal, 1–559;
el registro 0 está a cero):

| bit | ancho | campo |
|---|---|---|
| 0 | 12 | entrenamiento: sube de 16 en 16 con cada mejora (inferido), se conserva |
| 12 | 8 | potencia |
| 20 | 8 | precisión (101 = no falla nunca) |
| 28 | 8 | PP |
| 36 | 12 | entrenamiento: progreso hacia la siguiente mejora (inferido), se conserva |

La primera tabla es la que cambia al entrenar; las otras dos parecen guardar los
valores de base (inferido; son idénticas en todas las partidas vistas). La posición
depende de lo que haya delante, así que se localiza por su forma: las dos de base se
anclan de forma estricta (registro 0 y campos de entrenamiento a cero), y la
primera sólo se comprueba por rangos, porque una tabla entrenada lleva datos en
esos campos y ni siquiera su registro 0 está a cero. El editor cambia potencia,
precisión y PP sin tocar los campos de entrenamiento. El checksum se actualiza por diferencia de bits, como en los
objetos.

Los movimientos de dos turnos tienen potencia 0 y precisión 101 en su registro. La
potencia y la precisión de Excavar están en el registro 564 (cotejado con el
juego); sus PP siguen en el 91. Las de Vuelo, en el 569 (hallado mejorando su precisión y comparando dos partidas). Rayo Solar y Bote aún sin localizar.

## 8. Pokémon reclutados (Portales al Infinito)

Deducido de dos partidas y de las pantallas de estado del juego. La edición está verificada en el juego en la versión USA y se conserva tras una mazmorra.

Todos los reclutas están en `game_system`. Cada registro (594 bits) lleva el valor 11 en 32 bits y detrás el apodo (11 caracteres de 16 bits). Desde el apodo:

| bit | width | field |
|---|---|---|
| −118 | 1 | 1 = en la lista de miembros (los registros con 0 se ocultan) |
| −116 | 1 | 1 = va ahora en el equipo |
| 176 | 7 | level |
| 183 | 10 | HP |
| 193 | 32 | EXP |
| 225, 233, 241, 249 | 8 | Atk, Def, SpA, SpD |

Los miembros del equipo tienen otra ficha; quedan restos de salidas anteriores, así que sólo cuentan las de los miembros actuales. Está en `game_data`, con campos de 32 bits. Desde la EXP (1206–1207 bits antes del apodo en las partidas EUR, 1239 en las USA; se busca entre 1150 y 1300 bits antes del apodo; sólo vale la ficha con el mismo nivel y EXP que `game_system`; si no, el miembro se muestra como no editable). Mientras un miembro va en el equipo el juego lee esta ficha, así que hay que editar los dos ficheros:

| bit | field |
|---|---|
| −160, −128 | HP |
| −32 | level |
| 0 | EXP |
| 192, 224, 256, 288 | Atk, Def, SpA, SpD |
| 352, 384, 416, 448 | Atk, Def, SpA, SpD (2) |
| 160, 320 | = Atk |

### Movimientos conocidos

Sacado de una partida europea antes y después de cambiar un movimiento en el juego, y contrastado con las listas de movimientos del juego.

Cada Pokémon tiene cuatro huecos consecutivos de 21 bits: id (10 bits, la numeración de §7), PP (7 bits), marcas (4 bits; `2` en casi todos, probablemente «activado»). Un hueco vacío va todo a cero.

| fichero | primer hueco |
|---|---|
| `game_system` | apodo + 340; aquí los PP no se mantienen al día |
| `game_data` (equipo) | apodo − 84: justo delante de él, tanto en partidas EUR como USA. Si los cuatro ids no coinciden con los de `game_system`, los movimientos se muestran como no editables |

Al cambiar un movimiento, el juego cambia el id en los dos ficheros y, en `game_data`, pone los PP del movimiento nuevo según la tabla de §7. El editor hace lo mismo y conserva las marcas.
