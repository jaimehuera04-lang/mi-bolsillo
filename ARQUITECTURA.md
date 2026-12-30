# ARQUITECTURA

## Qué se carga al arrancar y qué llega después

La app no tiene compilador: son archivos sueltos que el navegador baja y **lee enteros** antes
de poder dibujar el primer número. Cuando eran diez daba lo mismo. Al llegar a treinta y nueve
eran más de 700 KB de lectura antes de ver el sueldo libre.

Y buena parte de eso casi nadie lo usa el primer minuto: **la pestaña Negocio viene apagada de
fábrica** y, con su catálogo y sus reportes, pesa más que todo el resto junto.

Así que hay dos listas, y `src/cargador.js` es la frontera:

| Dónde | Qué va | Cuántos |
|---|---|---|
| `index.html` | Lo que hace falta para dibujar la primera pantalla. | 35 archivos (con los íconos y la marca, Fase B y D) |
| `Cargador.GRUPOS` | Negocio (con catálogo, reportes y el IVA), Excel, OCR y el recorte de fotos. | 8 archivos |

`Cargador.traer('negocio')` deja el grupo puesto y avisa cuando está listo. Se pide una sola
vez —la cuenta se lleva **por archivo**, no por grupo— y el ayudante (`sw.js`) los tiene
guardados desde la instalación, así que llegan al tiro y también sin internet. Probado con el
servidor apagado: la pestaña Negocio abre con su estilo y todo.

**Tres reglas para no romperlo, y hay una prueba que las revisa:**

1. Lo que pide el cargador **no** puede estar también en `index.html`. Leerlo dos veces no es
   solo lento: `const UiFotos = …` la segunda vez es un error de *ya está declarado* que se
   lleva la pantalla entera.
2. Lo que pide el cargador **sí** tiene que seguir en la lista de `sw.js`, o deja de abrir sin
   internet.
3. Quien use uno de esos módulos lo espera primero (`await Cargador.traer('excel')`) y **nunca**
   da por hecho que la variable global ya existe.

```bash
node herramientas/probar-cargador.js
```

La pestaña Negocio se conecta sola la primera vez que se abre ella o Ajustes (donde está el
botón de encenderla), en `conElNegocio()` de `app.js`. Por eso `UiNegocio.conectar()` ya no va
en `iniciar()`: antes de eso no existe.

## Capas

```
  Interfaz (DOM, eventos, gráficos SVG)
        ↑ recibe resultados ya calculados
  Motor financiero  /src/core   ← funciones puras, sin DOM, sin storage
        ↑ recibe el estado
  Persistencia  /src/storage    ← localStorage + migraciones + respaldo
```

Regla que ordena todo lo demás: **el núcleo no sabe que existe una pantalla, y la pantalla no
sabe hacer cuentas.** Si un cálculo financiero está dentro de una función que también escribe
HTML, está en el lugar equivocado.

Meta de estructura (se llega ahí por fases, no de un salto):

```
/src/core       calculos puros: sueldoLibre, compromisos, simulador, liberacion
/src/storage    esquema, migraciones, respaldo, import/export, nube
/src/ui         pantallas, componentes, gráficos, diálogos propios, planilla Excel
/src/data       categorías, calendario estacional chileno
```

## Reglas técnicas no negociables

1. **La IA nunca calcula.** Flujo: datos → motor → resultados → IA solo redacta.
2. **Los compromisos son entidad de primera clase**, no un tipo de movimiento.
3. **Montos en enteros.** Pesos chilenos enteros, nunca float. Formatear es presentación.
4. **Fechas ISO** `AAAA-MM-DD`, comparadas en la zona horaria local del usuario. Nunca
   `new Date('2026-03-01')` a secas: eso se interpreta en UTC y corre el día.
5. **El núcleo se separa de la interfaz.** Funciones puras, testeables sin navegador.
6. **Almacenamiento versionado** con `schemaVersion` y migraciones explícitas.
7. **Las transferencias no son ingresos ni gastos.** Mueven plata entre cuentas del mismo
   usuario y dejan el patrimonio total igual.
8. **Gasto con tarjeta ≠ pago de tarjeta.** El gasto se contabiliza al comprar; el pago de la
   tarjeta es una transferencia. Contar los dos como gasto duplica el monto.
9. **Sin secretos en el frontend.** Ninguna API key ni token en el cliente ni en el repositorio.
10. **Esto es una app, no una página.** Ver la sección siguiente. Todo lo que delate al
    navegador se considera un error, no un detalle estético.

## El perfil

`ajustes.foto` guarda **solo la ficha** de la foto; el archivo va a IndexedDB como cualquier
adjunto (regla 12). Eso tiene una consecuencia honesta que la pantalla dice en vez de esconder:
la ficha **sí** viaja a la nube y la foto **no**, así que en un teléfono nuevo se ven las
iniciales hasta que la vuelvas a poner. Sin foto, las iniciales sobre el verde de la app: se
distinguen de un vistazo y no dan la sensación de "te falta algo por hacer".

**`Datos.idsDeAdjuntosVivos()` tiene que incluir la foto de perfil**, o el barrido de huérfanos
del arranque la borra y la persona ve sus iniciales al día siguiente sin entender por qué. Es
la tercera vez que este cajón se olvida; si agregas otro sitio donde vivan adjuntos, agrégalo
ahí también.

### `ajustes.perfil` no es una encuesta

```js
perfil: { tieneAuto, hijosEnColegio, casaPropia }
```

Tres preguntas, y cada una **cambia lo que la app hace**: `Datos.sugerenciasDelAnio()` filtra
el calendario chileno para no ofrecerle el permiso de circulación a quien no tiene auto ni la
matrícula a quien no tiene hijos. La matrícula además se multiplica por el número de hijos.

La tentación de pedir edad, ciudad, estado civil y profesión existe siempre. Ninguna de esas
cambia un solo número de esta app, y **pedir datos que no se usan es la forma más barata de
perder la confianza de alguien**. Si alguna vez se agrega un campo acá, tiene que venir con la
respuesta a "¿qué cálculo cambia?".

## Hablar

`src/ui/voz.js` prende el micrófono y `src/core/voz.js` entiende lo que se dijo. La división
importa: **el que entiende no escucha, y se puede probar entero en Node** con
`node herramientas/probar-voz.js`.

### Lo difícil no es el micrófono

Pasar voz a texto lo hace el teléfono. Lo que ninguna app hace es entender **cómo se habla de
plata en Chile**:

| Se dice | Son |
|---|---|
| cinco lucas | 5.000 |
| medio palo | 500.000 |
| doscientos cincuenta mil | 250.000 |
| una gamba | 100 |
| treinta y cinco mil | 35.000 |

Y el mismo monto llega como `50000`, `50 mil`, `cincuenta mil` o `cincuenta lucas` según cómo
lo diga la persona y cómo lo escriba el dictado. Nada de esto necesita un modelo: son reglas
del idioma que se escriben, se leen y se prueban. **Regla 1 intacta.**

Lo segundo que hay que acertar es si **entró o salió**. "Gané" y "gasté" suenan parecido y
significan lo contrario; confundirlos no es un error de detalle, es anotar al revés. Gana el
verbo que se dice **primero**: lo primero que uno dice es lo que está anotando.

### Varias cosas en una frase

"Ayer gasté 5 lucas en comida y 20 mil en bencina" son **dos** movimientos. Se parte por los
"y" y las comas, y solo cuentan los pedazos que traen su propio monto —si no, "compré pan y
leche por 3 lucas" se rompería en dos—. El tipo y la fecha se dicen una vez y **se heredan**,
y la pantalla dice cuáles heredó.

### La privacidad, dicha de frente

El dictado lo hace el teléfono con el servicio de siempre: Google en Android, Apple en iPhone.
**La voz sale del aparato**, y es la única parte de la app donde eso pasa. Por eso se avisa
antes con todas sus letras y se pregunta una vez (queda en `mi-bolsillo:voz`). No se guarda
audio en ninguna parte, y lo que se entiende de la frase se entiende aquí adentro, sin internet.

Quien prefiera no usarlo tiene el mismo resultado escribiendo, o dictando con el micrófono de
su propio teclado en *Pegar texto*: es exactamente el mismo servicio, pero activado por la
persona y no por nosotros.

### Dónde cae lo entendido

No se inventó una tercera pantalla: **un** movimiento llena el formulario igual que cuando sale
de una boleta, y **varios** abren la pantalla de revisar de las cartolas, con sus casillas para
desmarcar. Y como siempre, se muestra de qué parte de la frase salió cada dato. Regla 12.

## Las capas de la pantalla

> No confundir con las **[Capas](#capas)** de más arriba, que son las del código
> (núcleo, almacenamiento, interfaz). Estas son las que se ven.

Todo lo que se pone encima de la pantalla —una hoja que sube, el cajón del menú, una ventana
que pregunta— es una **capa**, y todas obedecen las mismas reglas. Eso es exactamente lo que
se nota cuando *no* pasa.

El sistema vive entero en **`src/ui/capas.js`**. Antes estaba escrito tres veces: un par de
funciones para las hojas, otro par casi igual para el cajón, y `dialogos.js` con su propia
pila aparte. Tres sistemas parecidos son tres sistemas que se desincronizan, y se
desincronizaron: al agregar el menú, el botón "atrás" dejó de cerrarlo bien, y el gesto del
cajón le robaba el arrastre a la hoja que estuviera encima.

### Las tres reglas

1. **Todo lo que se abre encima va a la misma pila.** Hoja, cajón o diálogo, da igual.
2. **El botón "atrás" cierra la de más arriba**, una por vez, y nunca saca de la app mientras
   quede alguna.
3. **Cada capa se cierra con el dedo según su forma**: una hoja se arrastra hacia abajo, un
   cajón hacia su borde. El gesto lo resuelve `capas.js`, que sabe qué hay abierto, y no cada
   capa por su cuenta.

### Las formas

| Forma | Cómo entra | Cómo se cierra con el dedo |
|---|---|---|
| `hoja` | sube desde abajo | se arrastra hacia abajo, y solo si ya muestra su principio |
| `cajon` | entra desde la izquierda | se arrastra hacia su borde; desde el borde se abre |
| `dialogo` | aparece al centro | tocando fuera |

### El orden de arriba abajo

Las alturas están en `estilos.css` como variables `--capa-*`, **con nombre y explicadas una
por una**. Antes eran nueve números sueltos repartidos por el archivo y no había forma de
saber cuál iba sobre cuál sin buscarlos todos. Así fue como una vez las ventanas de confirmar
quedaron por debajo de la bienvenida: invisibles e intocables, con la app esperando para
siempre un toque imposible.

```
encabezado 5 · botón + 41 · hoja 50 · menú 70 · bienvenida 100
          · diálogo 120 · aviso 130 · soltar archivo 140 · arranque 200
```

El menú va **sobre** las hojas porque es navegación, y la navegación manda sobre lo que estés
mirando. El aviso de abajo va sobre los diálogos porque si algo salió mal hay que enterarse.
La pantalla de arranque lleva su número a la vista en `index.html` y no la variable: esos
estilos se aplican antes de que llegue `estilos.css`.

### Enganches

`Capas.avisarmeAlCerrar(id, quehacer)` para lo que tenga que pasar cuando una capa concreta se
cierre, se cierre como se cierre. Hoy hay dos: soltar los respaldos de un formulario de
movimiento abandonado, y devolver el `aria-expanded` del ☰ a "cerrado".

## La cáscara de app

Mes Listo se instala en el teléfono y tiene que comportarse como cualquier otra app de ahí.
Lo que sigue no es decoración: cada punto tapa una filtración concreta del navegador.

| Regla | Qué tapa |
|---|---|
| **Nunca `alert`, `confirm` ni `prompt`.** Se usa `Dialogos` (`/src/ui/dialogos.js`). | Los diálogos del navegador salen rotulados con el dominio: *"jaimehuera04-lang.github.io dice:"*. |
| **El documento no hace scroll.** `html, body { overflow: hidden }` y un único contenedor `#contenido` que sí scrollea, dentro del marco `.app`. | El rebote elástico al llegar al final y el gesto de "deslizar para recargar" de Android. |
| **El botón atrás del teléfono cierra capas.** Cada hoja o diálogo empuja una entrada de historial; `popstate` cierra la de más arriba, después vuelve a Inicio, y recién entonces sale. | Que "atrás" te expulse de la app apenas tienes algo abierto. |
| **No se selecciona el texto de la interfaz** (`user-select: none`, `-webkit-touch-callout: none`), salvo en los campos. | El resaltado azul y el menú de "copiar / compartir" al dejar el dedo apretado. |
| **Hay pantalla de arranque**, con estilos críticos escritos dentro de `index.html`. | El parpadeo blanco de "página cargando" al abrir. |
| **Las hojas se deslizan** al entrar y al salir, y se cierran arrastrándolas hacia abajo. | Ventanas que aparecen y desaparecen de golpe. |
| **Las ventanas de `Dialogos` van en `z-index: 120`**, sobre la bienvenida (100) y los avisos en 130. | Una ventana por debajo de la bienvenida es invisible e intocable: la app queda esperando para siempre un toque imposible. Pasó de verdad. |
| **En el computador la app se dibuja dentro de un marco de teléfono**, no estirada a todo el ancho. | Que en pantalla grande parezca una sección de un sitio web. |
| **El menú vive en un cajón que entra desde la izquierda**, no en una barra de pestañas abajo. Se abre con el ☰ del encabezado o deslizando desde el borde izquierdo. | Seis destinos en una barra de teléfono no caben: los nombres se achican hasta que no se leen. Y la barra le comía 62 px de alto a cada pantalla. |
| **El teclado no tapa los campos**: `interactive-widget=resizes-content` más `scrollIntoView` al enfocar. | Efecto secundario del marco fijo; sin esto el marco fijo sería peor que el scroll de documento. |

Al tocar `index.html`, `estilos.css`, `app.js` o `dialogos.js` hay que subir `VERSION` en `sw.js`,
o el teléfono sigue mostrando la copia guardada anterior.

## Salidas de datos

No hay que confundirlas:

| | Qué es | Para qué | La app la vuelve a leer |
|---|---|---|---|
| **`.json`** (Ajustes → Descargar, sin fotos guardadas) | copia fiel del objeto guardado, con `schemaVersion` | respaldar y restaurar | **sí**, con Restaurar |
| **`.zip` completo** (Ajustes → Descargar, con fotos o archivos) | ese mismo `.json` más cada adjunto (`core/copia.js`) | respaldar, cambiar de teléfono o de dirección | **sí**, con Restaurar |
| **`.xlsx` completo** (Ajustes → Descargar en Excel) | siete hojas con gráficos: portada, movimientos, gastos por categoría, cuentas, metas, topes y resumen mensual | mirar, hacer cuentas aparte, mandársela a alguien | **no**, es de ida |
| **`.xlsx` del mes** (el 📊 del selector de mes) | el cierre de un mes: análisis con su aspecto a mejorar, categorías, movimientos y comparación | revisar cómo cerró el mes | **no**, es de ida |

`/src/ui/excel.js` escribe el `.xlsx` a mano, sin librerías: un `.xlsx` es un ZIP con XML
adentro, así que el archivo arma el ZIP byte a byte (método *store*, sin comprimir) y genera
el XML de cada hoja. Da montos con formato de pesos, fechas de verdad y porcentajes, no texto.
Bajar una librería de cientos de kilobytes para esto habría roto la regla de "sin librerías
ni compilación".

### Los gráficos dentro del .xlsx

Un gráfico son tres archivos que se apuntan entre sí: la hoja apunta a un *dibujo*, el dibujo
dice en qué celdas queda pegado, y adentro va el gráfico, que **no guarda los números sino que
apunta al rango de celdas**. Por eso, si editas la tabla en Excel, el gráfico se actualiza
solo. Hay dos tipos: `dona` (con el porcentaje sobre cada trozo, y el color de cada categoría
tomado de `categorias.js`, para que calce con la app) y `barras`.

El orden de los elementos dentro del XML de una hoja lo exige el formato y no se puede mover:
`dimension`, `sheetViews`, `sheetFormatPr`, `cols`, `sheetData`, `autoFilter`, `mergeCells`,
`drawing`. Si se altera, Excel dice que el archivo está dañado.

### El análisis del mes

Sale del 📊 que está en el selector de mes, junto al mes al que pertenece. Su hoja *Análisis*
trae cómo cerró el mes, la comparación con el anterior, el reparto 50/30/20 y un **aspecto a
mejorar**.

Ese aspecto **no se inventa**: es la primera alerta de `Datos.sugerir()`, el mismo motor
determinístico que alimenta los consejos de Inicio. Si el mes no dejó ninguna alerta, en vez de
decir "todo bien" se elige el grupo del reparto que más se alejó de su ideal y se dice con los
números del motor (`mejorarDesdeElReparto`). Siempre con una salida concreta, como manda
[VOZ.md](VOZ.md). Cuando el mes anterior no tiene nada anotado, la comparación muestra una raya
y no un 0%, que parecería un dato.

## Entradas de datos — respaldos y lectura de archivos

Hasta ahora los movimientos entraban de una sola forma: escribiéndolos. Desde septiembre de
2026 se puede además **adjuntar el papel** y, cuando ese papel tiene texto adentro, **dejar
que llene el formulario**. Son dos cosas distintas y conviene no mezclarlas:

| | Qué hace | Con qué funciona |
|---|---|---|
| **Adjuntar** | guarda la foto o el archivo junto al movimiento para poder mirarlo después | cualquier archivo |
| **Leer** | saca monto, fecha, comercio y categoría, y llena los campos | solo lo que trae texto adentro |

### Qué se puede leer, y qué no

| Archivo | Qué sale |
|---|---|
| `.csv` `.txt` `.html` `.eml` | el texto completo. Es el caso más simple. |
| `.xlsx` | **el formato en que los bancos chilenos dan la cartola**, así que sin esto la función quedaba coja. Un `.xlsx` es un ZIP con XML adentro —lo mismo que `excel.js` arma al exportar—, así que se desarma a mano: el índice del ZIP, `sharedStrings.xml` para el texto y `styles.xml` para saber qué celdas son fechas. Ese último no es opcional: Excel guarda el 2 de agosto como el número `46236`, y sin mirar el formato aplicado la columna Fecha llega ilegible. El `.xls` antiguo **no** es un ZIP y no se lee; la app dice cómo convertirlo. |
| `.pdf` | se descomprimen sus flujos y se sacan las letras. Funciona con los comprobantes de transferencia y las boletas electrónicas. **No** funciona con un PDF que por dentro es un escaneo: ahí no hay letras, hay píxeles, y la app lo dice. |
| `.jpg` `.png` `.heic` | una foto son píxeles. Sin OCR no hay monto que leer, y OCR es Fase 7. Lo que sí sale: la **fecha en que se tomó** (va escrita en el EXIF del archivo, y una captura de pantalla no la trae) y el **código QR** si la boleta trae uno y el teléfono sabe leerlo (`BarcodeDetector`: Android sí, iPhone todavía no). El monto lo escribe la persona — salvo que use *Pegar texto*, más abajo. |

### El OCR ya lo hizo el teléfono

El caso más común no es la foto de una boleta de papel: es **la captura de pantalla de la app
del banco**. Y ahí no hace falta meterle OCR a la app, porque el teléfono ya lo trae: en el
iPhone, Fotos deja seleccionar el texto de cualquier imagen y copiarlo; en Android lo hace
Google Fotos con Lens. El OCR ya corrió, gratis, en el aparato, y bien.

Por eso existe el botón **Pegar texto**: recibe ese resultado y lo manda al mismo lector de
siempre. Es mejor que empaquetar OCR propio por tres razones: el de Apple y el de Google están
entrenados de verdad, no pesan un byte de más, y nada sale del teléfono.

El texto que llega así viene desordenado —el rótulo en una línea y el valor en la siguiente,
la hora del teléfono arriba, la tarjeta enmascarada, el número de comprobante—, así que el
lector tiene que aguantarlo. Hay una prueba con una captura real en `probar-lector.js`.

### Las cuatro puertas de entrada

| Dónde | Qué hace |
|---|---|
| **Adjuntar** en la hoja de anotar | guarda el archivo y, si trae texto, llena el formulario |
| **Leer una cartola** en Movimientos | abre la pantalla de revisión con todas las líneas |
| **El clip** de un movimiento ya anotado | le cuelga un respaldo después. Va siempre visible, apagado cuando no hay nada: es la única forma de fotografiar la boleta de un gasto que anotaste al paso. Acá **no se lee** el archivo: el movimiento ya existe y cambiarle los números por lo que diga un papel sería pasar por encima de algo ya decidido. |
| **Pegar texto** en la hoja de anotar | para las capturas de pantalla: recibe el texto que el propio teléfono sacó de la imagen. Ver abajo. |
| **Arrastrar o pegar** (solo computador) | soltar un archivo sobre la app, o Ctrl+V con un archivo o con texto, hace lo mismo. Si el formulario está cerrado, se abre solo. Pegar estando dentro de un campo no se toca: ahí pegar es pegar texto. |

> **Ojo con el `accept` de los `<input type="file">`.** En el iPhone, una lista larga de
> extensiones —sobre todo `.eml`, `.htm` o `.xls`— hace que Safari muestre **solo Archivos y
> esconda la Fototeca**, o sea que la persona no puede elegir su foto y parece que la app
> estuviera rota. Los selectores donde se espera una foto van **sin `accept`**; el de la cartola
> lleva solo extensiones que iOS reconoce sin dudar. La app mira el archivo y decide sola.

### Las cuatro reglas de esta función

1. **Nada se anota solo.** El lector *propone*; la persona confirma. Un lector que anota por su
   cuenta te ensucia el mes en silencio, que es peor que no tener lector.
2. **Se muestra de dónde salió cada dato.** El panel verde dice *"El monto ← Monto transferido:
   $45.990"*. Es la regla 5 de [VOZ.md](VOZ.md) aplicada a esto.
3. **No hay IA ni internet.** Todo sale de expresiones regulares y del diccionario de
   `/src/data/pistas.js`. Ni una llamada a la red en todo el camino. La regla 1 sigue intacta.
4. **No se inventa lo que no se encontró.** Sin monto, el campo queda vacío, nunca en cero. Y si
   el papel no dice si la plata entró o salió (una foto no dice nada), no se toca el tipo que la
   persona ya había elegido.

### Los archivos y por qué están donde están

```
/src/data/pistas.js      diccionario chileno: JUMBO -> supermercado, "abono" -> entró plata
/src/core/lector.js      texto -> propuesta. Función pura, se prueba en Node
/src/ui/archivos.js      archivo -> texto. Acá viven FileReader, canvas, el PDF y el ZIP del .xlsx
/src/storage/adjuntos.js la bodega de archivos (IndexedDB)
```

`lector.js` no abre archivos y `archivos.js` no decide nada. Esa división es la que permite
correr `node herramientas/probar-lector.js` con comprobantes chilenos de verdad, sin navegador.

### Por qué las fotos van a IndexedDB y no al estado

`localStorage` guarda texto y suele topar en 5 MB. **Una sola foto de celular pesa 3 MB.** Meter
los respaldos ahí dejaría a la app sin espacio para guardar los movimientos, que es lo único
que de verdad no se puede perder. Así que:

- el archivo va a **IndexedDB** (`storage/adjuntos.js`), que es la bodega grande del navegador;
- el estado guarda solo la ficha: `{ id, nombre, tipo, tamano }`;
- las fotos se comprimen a 1600 píxeles de lado antes de guardarse (de 3 MB a ~250 KB).

**Consecuencia honesta, y hay que decirla en pantalla: los respaldos no viajan solos.** No suben a
la nube y no entran en el `.json`; van en la copia completa `.zip` que la persona descarga. Si suben, el nombre del comercio, tu
tarjeta y la hora de cada compra terminan en un servidor, que es exactamente lo que la sección
*Privacidad e IA* dice que no pasa. Cuando un movimiento llega por la nube desde otro aparato,
el clip aparece igual y el visor explica que la foto se quedó allá, en vez de mostrar un hueco.

Los archivos huérfanos —los de un formulario que se cerró sin guardar, o los de un movimiento
borrado en otro teléfono— se barren solos: al cerrar la hoja y, como red, en cada arranque
(`Adjuntos.limpiar()` con los ids que todavía figuran en el estado).

## La nube

`/src/storage/nube.js` habla con Supabase por `fetch` pelado, sin su SDK. Se guarda **el objeto
completo** en una fila por persona (`estados`), igual que el respaldo `.json`: así las
migraciones siguen sirviendo tal cual. Los pasos para encenderla están en
[SUPABASE.md](SUPABASE.md).

Cuatro decisiones que conviene no reabrir:

1. **El teléfono manda para lo inmediato.** Se guarda primero en `localStorage` y la pantalla
   responde; la subida va después, sin bloquear. Sin señal queda pendiente y sube sola.
2. **Nace apagada.** Sin conexión configurada no hay cuenta, ni contraseña, ni nada que
   sincronizar, y la app es exactamente la de antes. La conexión puede venir de dos lados y en
   este orden: lo que la persona pegó en *Ajustes → Conectar tu nube* (guardado en su teléfono),
   o `src/config-nube.js`. Lo primero manda sobre lo segundo. Antes de guardarla, la app la
   prueba de verdad contra Supabase y distingue "la llave no sirve" de "falta crear la tabla".
3. **Ante un choque, no elige sola.** Cada subida va con la condición de que la nube siga como este
   aparato la vio; si otro subió antes, no se escribe y se pregunta. Se guarda una marca del último momento en que los dos
   lados coincidieron. Si al abrir los dos cambiaron desde entonces, la app dice cuánto
   hay anotado en cada lado, con el negocio incluido, y decide la persona.
4. **El service worker no toca lo que no es nuestro.** Solo atiende peticiones del propio
   origen. Cuando atendía todo, respondía las consultas a la nube con una copia guardada, la
   app creía que la nube estaba vacía y le pasaba por encima. Ese bug costó datos en las
   pruebas; la guarda está en `sw.js` y no hay que quitarla.

## Modelo de datos

Objeto raíz único en `localStorage`.

```js
{
  meta: {
    schemaVersion: 2,
    creado: '2026-08-20',
    ultimoRespaldo: '2026-08-24'
  },

  cuentas: [{
    id, nombre,
    tipo,            // 'cuenta_rut' | 'corriente' | 'vista' | 'ahorro' | 'efectivo'
                     // | 'credito' | 'billetera'   (MACH, Tenpo, BE Pay, Mercado Pago)
    saldoInicial,    // entero CLP; en tarjetas de crédito la deuda va negativa
    icono, activa, fechaCreacion
  }],

  movimientos: [{
    id,
    tipo,            // 'ingreso' | 'gasto' | 'transferencia'
    monto,           // entero CLP, siempre positivo
    fecha,           // 'AAAA-MM-DD'
    categoria, subcategoria,
    cuentaOrigen,    // gasto y transferencia
    cuentaDestino,   // ingreso y transferencia
    descripcion, nota, etiquetas: [],
    compromisoId     // si este movimiento pagó una cuota concreta
  }],

  compromisos: [{
    id, nombre,
    tipo,            // 'cuota' | 'fijo' | 'estacional'
    montoCuota,      // entero CLP
    fechaVencimiento,
    cuotaNumero, cuotasTotales,   // 3 de 12
    compraId,        // agrupa las 12 cuotas de una misma compra
    tarjeta,         // 'CMR' | 'Ripley' | ...
    categoria, cuenta,
    estado,          // 'pendiente' | 'pagado'
    interes          // entero CLP total, o 0 si fue sin interés
  }],

  ingresosPrevistos: [{ id, nombre, monto, frecuencia, diaDelMes, activo }],
  estacionales:      [{ id, nombre, mes, montoEstimado, recurrenciaAnual }],
  metas:             [{ id, nombre, montoObjetivo, montoActual, fechaObjetivo, aporteMensual, cuenta }],
  simulaciones:      [{ id, descripcion, monto, cuotas, fecha, resultado }],

  presupuestos: { comida: 130000 },   // secundario, no es el corazón de la app
  ajustes:      { correo, nombre, ingresoEsperado, iaActivada: false }
}
```

### Por qué el saldo no se guarda

Las cuentas guardan `saldoInicial`, no el saldo de hoy. El saldo actual se calcula sumando los
movimientos sobre ese punto de partida (`Calculos.saldoDeCuenta`).

Un saldo guardado se desincroniza apenas se borra o edita un movimiento viejo, y a partir de ahí
la app muestra un número que nadie puede explicar. Uno calculado no puede mentir: si el saldo está
mal, el error está en algún movimiento y se puede ir a buscar.

### Por qué una compra en cuotas se guarda así

Comprar zapatillas a $78.000 en 6 cuotas genera **un movimiento y seis compromisos**, todos con
el mismo `compraId`:

- 1 movimiento de tipo `gasto` con fecha de hoy, categoría ropa, cuenta = la tarjeta.
- 6 compromisos de tipo `cuota`, $13.000 cada uno, con `fechaVencimiento` en meses distintos
  y `cuotaNumero` 1 a 6.

Cuando el usuario paga la cuota 1, ese pago es una **transferencia** desde su cuenta hacia la
tarjeta, y el compromiso pasa a `pagado` con su `compromisoId` apuntando al movimiento. Así
nunca se cuenta dos veces el mismo peso, y el motor puede responder "cuánto debo en marzo"
mirando solo compromisos pendientes.

## El negocio, y la frontera con la plata personal

Desde el **esquema 4** el objeto raíz lleva un cajón `negocio`, con su perfil, sus productos
(cada uno con variantes y fotos), clientes, proveedores, empleados, ventas, compras,
cotizaciones, un libro de existencias y los retiros. Nace con `activo: false`.

**Es contabilidad aparte, y esa es la decisión que ordena todo el módulo.** Una venta no entra
a `movimientos`. Una compra de mercadería tampoco. Ni una ni otra mueven el sueldo libre.

El único puente es el **retiro**:

```js
retiros: [{
  id, fecha, monto, concepto,
  cuentaDestino,     // a qué cuenta TUYA entra
  movimientoId,      // el ingreso personal que este retiro creó
}]
```

`DatosNegocio.registrarRetiro()` crea primero el movimiento personal (tipo `ingreso`,
categoría `negocio`) y recién después anota el retiro, guardándose su `id`. `borrarRetiro()`
se lleva los dos. Sin ese `id`, borrar un retiro dejaría un ingreso huérfano inflando el mes.

**Por qué no se mezclan.** Si la venta contara como ingreso tuyo, tu sueldo libre incluiría la
plata que necesitas para reponer la mercadería. Se ve caja, se gasta, y llega el proveedor.

Dos cosas más que viven en el esquema y conviene no reabrir:

- **El stock no se guarda, se calcula.** `negocio.stock` es un libro de entradas y salidas con
  su motivo; `Negocio.existencias()` lo suma. Un conteo a mano guarda la **diferencia**, no el
  número final, así el stock de hoy siempre se explica hacia atrás.
- **Cada línea de venta queda fotografiada** con el nombre, el precio y el costo del momento.
  Subir un precio hoy no puede cambiar el total de un mes ya cerrado.

Los adjuntos del negocio (fotos de producto, facturas) siguen la regla 12: van a IndexedDB y
el estado guarda solo la ficha. `Datos.idsDeAdjuntosVivos()` **tiene que** incluirlos, o el
barrido de huérfanos del arranque los borra.

El detalle completo está en [NEGOCIO.md](NEGOCIO.md).

## El costeo (Fase 10)

Cuánto cuesta hacer cada producto, cuánto deja, y si el mes dio o no dio. Vive entero en
`src/core/costeo.js` (puro) y se prueba con `node herramientas/probar-costeo.js`, que corre el
caso del carro de completos de [ESPEC-COSTEO.md](ESPEC-COSTEO.md) §6. La IA no calcula nada de
esto, ni sugiere precios (regla 1).

### Milipesos

2 g de sal a $800 el kilo cuestan $1,6. Redondear eso a $2 en cada ingrediente descuadra el costo
de un producto sin que nadie sepa por qué, y usar decimales rompe la regla 3. Por eso **el costo
unitario de insumos y recetas se lleva en milipesos: pesos × 1.000, siempre enteros.** La palta
a $4.500 el kilo son 4.500 milipesos por gramo.

Se pasa a pesos enteros solo en dos momentos:
1. **al mostrar** la ficha de costo: cada parte (MPD, MOD, CIF) se redondea a peso y el costo
   unitario **es la suma de esas partes**, así lo que se ve siempre suma; la merma es "lo que
   falta" entre el MPD redondeado y sus líneas, igual que el IVA en `core/iva.js`;
2. **al fotografiar una venta**: `lineas[].costo` = MPD + MOD en pesos, y `lineas[].costeo` =
   `{ mpd, mod }`. El CIF no se fotografía: se suma al cierre con lo que de verdad se gastó.

Lo que se reparte (el neto de una compra entre sus líneas, el neto de una venta entre sus
productos, el CIF del mes entre lo vendido) usa `Costeo.repartir`, por mayor resto: la suma de
las partes es siempre el total.

### Promedio ponderado (PPP), no FIFO

Cada compra mezcla lo nuevo con lo que había en bodega, en proporción a las cantidades:
`costo = (valor en bodega + valor comprado) ÷ (stock + cantidad comprada)`. Usar un insumo baja
el stock pero no cambia su costo unitario. Si la bodega llega a cero, la compra siguiente parte de
nuevo. FIFO obliga a seguir cada lote y, para un negocio chico, no cambia ninguna decisión.

Con `ajustes.descontarInsumos` apagado la app no sabe cuánto queda en bodega, así que el promedio
usa **solo las compras de los últimos 90 días** (o la última, si no hubo); si no, un precio de
hace un año pesaría para siempre. El costo no se guarda: se calcula del historial, igual que el
stock.

### Al neto (regla 4)

Compras con factura en un negocio afecto: se costean al neto (el IVA es crédito fiscal).
Boleta, sin papel o negocio exento: al total. El margen se mide sobre el precio neto,
`Iva.separar(precio).neto`. La tasa vive solo en `Iva.TASA`.

### Dónde vive cada cosa

- **Insumos:** `negocio.insumos` (esquema 12). Sus compras son líneas `{ insumoId, cantidad,
  unidadCompra, precio }` dentro de `negocio.compras`.
- **Recetas:** `productos[].receta`. Sin receta, el producto sigue con su `costo` manual.
- **Gastos:** son `negocio.compras` con `claseCosto` y `comportamiento`, **no un cajón aparte**
  (la espec proponía `negocio.gastos`). Si fueran otro cajón, el IVA, la bitácora sin borrar
  (regla 19), los papeles, el paquete y el cierre del mes tendrían que existir dos veces. Un gasto
  sin `claseCosto` (todos los de antes) queda *sin clasificar* y el motor lo informa; no adivina.
- **Equipo:** son `negocio.empleados`, con `rolCosto`, `pago`, `sueldo`, `horasSemana` y
  `diasSemana`. El costo por minuto de un sueldo mensual es `sueldo ÷ (horasSemana × 260)`
  (un mes son 52/12 semanas de 60 minutos la hora).

### Estado de resultados y costeo variable

Por función: ventas netas − costo de ventas (MPD + MOD + mercadería + CIF real del mes) = margen
bruto − distribución − administración = resultado operacional − financieros = resultado del mes.
Un gasto de clase `mod` (el sueldo de quien arma) no se resta: ya entró al costo por la receta.

El costeo variable usa los mismos números, así que **da el mismo resultado**: lo directo de lo
vendido es variable, y de los gastos, lo que se marcó (sin marca: la MPI es variable, lo demás
fijo). El punto de equilibrio en unidades es `⌈fijos × unidades ÷ MC total⌉`, con enteros.

### Redondeos que difieren de la espec, y por qué

- **Precio sugerido:** `precio = costo × 119 ÷ (100 − margen)`, redondeado al final. Con el
  completo da $3.466, como la espec, aunque ese precio deja 59,99 % y no 60 % exacto.
- **Margen %:** se calcula con los pesos que se muestran (936 ÷ 2.101 = 44,6 %), no con los
  milipesos (44,5 %): el porcentaje tiene que calzar con lo que la persona ve en pantalla.
- **Punto de equilibrio en pesos:** $1.325.387 netos (la espec traía un número ilustrativo).
- **Conclusión del completo:** 31 completos más, o subir a $2.557 (neto $2.149: 48 pesos más
  por completo × 600 = $28.800 ≥ $28.400).

### Las pantallas (Fase 2)

Tres archivos, en el grupo `negocio` del cargador:

```
src/core/costeo.js     el motor (puro)
src/datos-costeo.js    la puerta: insumos, recetas, plantillas de gasto, recurrentes, equipo
src/ui/costeo.js       Costos y márgenes, la ficha, Insumos y sus cinco formularios
```

`ui/negocio.js` no sabe del costeo: le pregunta a `UiCosteo.secciones` y `UiCosteo.formularios`
cuando no conoce una pantalla, y `UiCosteo` escucha sus propios botones (`data-cst-*`). Así las
cuatro hojas siguen siendo cuatro.

- **Insumos.** Se crea con la primera compra en el mismo formulario. La compra es un gasto más
  en `negocio.compras` (con su documento y su IVA) y, si hay bodega, anota stock con `insumoId`.
  No se puede cambiar la unidad de un insumo con compras, ni borrar uno que se usa: se desactiva.
- **Ficha.** La receta se arma en un formulario con vista previa en vivo, y "+ Insumo nuevo"
  guarda la receta a medio armar y vuelve a ella. El CIF por unidad sale del último mes con
  ventas (`DatosCosteo.contexto`); si no hay, va en $0 y la ficha lo dice.
- **Gastos.** Diez plantillas (arriendo, luz, gas, …) que ya traen su clase y si es fijo o
  variable. Un gasto marcado "se repite cada mes" **no se anota solo** el mes siguiente: aparece
  como propuesta para confirmar con un toque (regla 12). Cambiar cómo se costea un gasto queda
  en la bitácora con la acción `clasificar` (regla 19).
- **Equipo.** La ficha de cada persona suma qué hace en el costo (`rolCosto`), cómo se le paga
  y sus horas; de ahí sale su costo por minuto para las recetas "por su tiempo".

Se prueba con `node herramientas/probar-datos-costeo.js`.

## El sueldo libre

La cifra central del producto. Vive en `src/core/sueldo.js` y se calcula sobre cuatro
cajones del estado que existían vacíos desde el esquema 2:

```js
ingresosPrevistos: [{ id, nombre, monto, frecuencia, diaDelMes, desde, hasta, activo }]

compromisos: [
  // tipo "fijo": una REGLA. No se guardan 200 filas; cambiar el monto
  // del arriendo tiene que ser un solo cambio.
  { tipo: "fijo", frecuencia: "mensual" | "anual", diaDelMes, mesDelAnio, desde, hasta },
  // tipo "cuota": una FILA con fecha y monto propios, porque la primera
  // suele traer el interés y porque una se puede pagar antes.
  { tipo: "cuota", fecha, monto, compraId, numero, de },
]

estacionales: [{ nombre, monto, mes, dia, cadaAnios, anioBase, categoria }]
simulaciones: [{ nombre, monto, cuotas, desde, diaDelMes, interesTotal }]
```

Todas las funciones son puras y **la fecha de hoy entra como argumento**, nunca se lee
adentro: sin eso no se podría probar "cómo se ve marzo desde octubre", que es justo lo que
hace el Modo Marzo.

`sueldoLibreDe()` devuelve **siempre** el desglose además del total. La pantalla lo muestra
entero. El detalle completo está en [SUELDO-LIBRE.md](SUELDO-LIBRE.md).

## OCR — leer el pantallazo del banco

`src/ui/ocr.js` carga **Tesseract** desde un CDN la primera vez que hace falta. Es la única
librería del proyecto y una excepción deliberada a la regla de "sin librerías" (Regla 14).

**Por qué se aceptó.** Leer letras de una imagen no se improvisa. Las tres salidas eran una
librería en el teléfono, un modelo en un servidor, o seguir pegando el texto a mano. La
primera es la única que funciona en iPhone y en Android, gratis, y sin que el pantallazo del
banco salga del aparato.

**Lo que no cambia.** El OCR solo entrega TEXTO; quien lo entiende sigue siendo
`core/lector.js`, determinístico y probado. Nada se anota solo: sale la misma pantalla de
revisar línea por línea que ya usaba una cartola en Excel. Regla 12 intacta.

**El cosido de filas** es la pieza que hace que de un pantallazo salgan ocho movimientos y
no uno. Una cartola en Excel trae un movimiento por línea, pero la app del banco apila la
fecha arriba y la glosa con el monto abajo, y el OCR respeta ese apilado. `coserFilas()` las
vuelve a pegar antes de que el lector las mire. Es una regla de FORMA —cómo una imagen se
convierte en texto— y por eso vive en `ui/ocr.js` y no en `core/lector.js`.

Ojo con un detalle que costó: para saber si una línea ya trae el monto hay que sacarle la
fecha ANTES de mirar, porque el año de `05/09/2026` parece perfectamente un monto.

**El ayudante guarda el lector en una caché propia** (`CACHE_LECTOR` en `sw.js`) que NO se
borra al publicar una versión nueva. Es la única excepción a la guarda de "solo peticiones
de nuestro propio origen", y está acotada a dos dominios que sirven archivos de programa,
nunca datos de nadie. Lo que esa guarda protege —que las consultas a la nube no se respondan
con copias viejas— sigue intacto.

## Motor de compromisos

Debe poder responder todo esto **sin IA**, con funciones puras y desglosables:

- ¿Cuánto de mi ingreso de un mes determinado ya está comprometido?
- ¿Cuál es mi sueldo libre mes a mes en los próximos 12 meses?
- ¿Qué mes de los próximos 12 es el más apretado y por qué?
- Si agrego una compra de $X en N cuotas, ¿cómo cambia cada uno de esos 12 meses?
- ¿En qué fecha termino de pagar todo lo que debo hoy? (fecha de liberación)
- ¿Qué pasa si adelanto cuotas en un mes específico?

Fórmula base:

```
sueldo libre = ingresos previstos del mes
             − cuotas que vencen ese mes
             − compromisos fijos del mes
             − gastos estacionales previstos del mes
             − aporte a metas del mes
```

Todo resultado debe poder desglosarse línea por línea para que el usuario vea de dónde salió
cada peso. Un número sin desglose no cumple la regla 5 de [VOZ.md](VOZ.md).

## Persistencia y migraciones

- Una sola llave en `localStorage`: **`mi-bolsillo`**. La versión vive dentro del objeto, no en el
  nombre de la llave — poner "v1" en el nombre invita a crear otra llave en vez de migrar.
  `mi-bolsillo-v1` es la llave del esquema 1 y solo se lee; `mi-bolsillo:respaldo` guarda la copia
  previa a la última migración.
- Objeto raíz versionado con `meta.schemaVersion`.
- Cada salto de esquema es una función explícita `migrate_1_to_2(estado)`, aplicadas en cadena.
- **Antes de migrar, la app genera automáticamente una copia de seguridad exportable** con el
  esquema anterior intacto. Si la migración falla, se restaura esa copia y no se pierde nada.
- El import de un respaldo pasa por la misma cadena de migraciones que los datos locales.

### Guardar puede fallar, y se dice

`Almacenamiento.guardar()` devuelve `false` si no quedó escrito, y nadie dice "anotado" sin mirarlo.
`UiCuidado` (`ui/cuidado.js`) muestra la franja roja y ofrece la copia. Tres casos:

- **sin espacio** (`espacio`): lo nuevo sigue en pantalla y va en la copia, pero no quedó guardado;
- **datos ilegibles** (`danado`): el texto se aparta en `mi-bolsillo:danado:<fecha>` antes de partir
  de cero. Si ni eso cabe, no se escribe nada;
- **otra ventana guardó antes** (`ventana`): `mi-bolsillo:sello` cambia con cada guardado. Quien ve un
  sello que no es el suyo se pone al día y no escribe encima.

`core/respaldo.js` decide cuándo recordar la copia: a la semana la primera, cada 30 días después, y
"Ahora no" la calla 7 días.

### Anotar de a muchos va en tanda

`localStorage` no sabe cambiar un pedacito: guardar es convertir el estado completo a texto y
escribirlo entero. Con dos años de movimientos son unos 200 KB. Uno no se nota; cuarenta
seguidos —la cartola del banco— dejaban la app dura medio segundo en el computador y varios
en el teléfono.

`Almacenamiento.enTanda(hacer)` junta en **una sola escritura** todos los guardados que ocurran
adentro, y su `finally` escribe igual si algo revienta a la mitad: perder media cartola por un
error en la fila 30 sería peor que el error. La usa `Datos.agregarVarios`. Medido con 640
movimientos anotados: **463 ms → 22 ms**.

**Si agregas otra función que anote muchas cosas de una, envuélvela igual.**

## Privacidad e IA — decisión ya tomada

- **Por defecto todo es local.** La app funciona completa y sin internet, sin enviar un dato a
  ningún servidor. Esto es propuesta de valor, no detalle técnico: el usuario objetivo no le va
  a entregar sus datos bancarios a una app desconocida.
- **La IA es opcional**, con un interruptor visible **apagado de fábrica**.
- **Cuando esté activada, solo salen datos agregados y anonimizados**: montos por categoría,
  totales, saldos, fechas de compromisos. **Nunca** descripciones libres, notas, nombres de
  cuentas ni etiquetas escritas por el usuario.
- **La llamada pasa siempre por un backend propio** (función serverless mínima), nunca directo
  desde el navegador. Ese backend no existe hasta la Fase 6.
- Antes de la primera llamada, la app muestra exactamente qué se envía y pide consentimiento.

Consecuencia: **de la Fase 0 a la Fase 5 no se usa IA en absoluto.** Todo el valor del producto,
incluida la función estrella, se construye con lógica determinística.

**El lector de comprobantes no es una excepción a esto.** Se pidió el 2026-09-01 "que la foto
rellene la tabla sola", y se resolvió sin IA: expresiones regulares más un diccionario chileno
(`/src/data/pistas.js`). Lee lo que tiene letras adentro —PDF, CSV, correos— y de una foto solo
saca la fecha del EXIF, diciéndole a la persona que el monto lo escribe ella. Se evaluaron las
otras dos salidas y se descartaron: mandar la foto a un modelo rompía esta sección entera y
adelantaba la Fase 6; meter Tesseract desde un CDN rompía "sin librerías ni compilación", pesaba
megas y con boletas chilenas acierta a medias. Ver *Entradas de datos*.

## Distribución

PWA servida por GitHub Pages. `sw.js` cachea la app para que abra sin internet; su constante
`VERSION` debe subir en cada release o el celular sigue mostrando la copia vieja.

- **Primero la copia guardada, después la red.** La app abre al tiro aunque la señal no responda. La
  versión nueva se baja por detrás y se ve la **siguiente** vez que se abre.
- **Se instala entera o no se instala.** Si un archivo no llega, sigue la versión anterior completa.
- En `localhost` va primero la red, para ver los cambios al tiro.
- Los `<script>` del arranque llevan `defer`. Con la barrera de seguridad en un `<meta>`, el navegador
  no los pide por adelantado: sin `defer` bajaban de a uno, y con 4G lenta la primera apertura tomaba
  7,7 segundos en vez de 2,4.
