# 💚 Mes Listo

App para controlar **ingresos, gastos y metas de ahorro**, con dashboard de gráficos y
una sección que te enseña técnicas de ahorro explicadas en simple.

Está pensada para usarse desde el celular y **se puede instalar como una app real**
(ícono en la pantalla de inicio, funciona sin internet).

## 🌐 App publicada

**https://jaimehuera04-lang.github.io/mi-bolsillo/**

Ese link es el que abres desde el celular para instalarla. Ver más abajo
"Cómo instalarla en el celular".

### Cómo subir cambios

Cada vez que edites algo y quieras verlo en el celular:

```bash
cd mi-bolsillo
git add -A
git commit -m "lo que cambiaste"
git push
```

En un par de minutos el link se actualiza solo.

⚠️ **Importante:** si cambiaste archivos, sube antes el número de versión en `sw.js`
(`const VERSION = 'mi-bolsillo-v1'` → `'v2'`). Si no, el celular sigue mostrando la
copia vieja que tenía guardada.

---

## 🚀 Cómo abrirla

### Opción A — desde VS Code (la más cómoda para ir editando)

1. Abre la carpeta `mi-bolsillo` en Visual Studio Code.
2. Instala la extensión **Live Server** (busca "Live Server", de Ritwick Dey).
3. Click derecho sobre `index.html` → **Open with Live Server**.
4. Se abre solo en el navegador. Cada vez que guardas un archivo, la página se recarga.

### Opción B — con Node (sin instalar nada extra)

```bash
node mi-bolsillo/herramientas/servidor.js
```

Luego abre `http://localhost:5173`.

Solo lo ve tu computador. Para probar desde el celular en el mismo wifi, arráncalo con
`ABIERTO=1 node mi-bolsillo/herramientas/servidor.js` y ciérralo al terminar: mientras corre así,
cualquiera en esa red puede abrir la app.

### Opción C — doble click a `index.html`

Funciona para mirarla, pero **no** se puede instalar como app ni funciona sin internet
(los navegadores solo activan eso si la página viene de un servidor, aunque sea local).

---

## 📱 Cómo instalarla en el celular

**Ojo: esta app NO está en la App Store ni en Play Store, así que no hay nada que
"descargar".** Se instala desde el navegador, y queda igual que cualquier otra app.

### 🍎 iPhone / iPad

Tiene que ser con **Safari**. Desde Chrome de iPhone no aparece la opción.

1. Abre **Safari** y entra a `https://jaimehuera04-lang.github.io/mi-bolsillo/`
2. Toca el botón **Compartir** (el cuadrito con la flecha hacia arriba, abajo al centro)
3. Desliza hacia abajo en esa lista y toca **"Agregar a inicio"**
4. Toca **Agregar** arriba a la derecha

Listo: aparece el ícono verde en tu pantalla de inicio.

### 🤖 Android

1. Abre el link en **Chrome**
2. Menú ⋮ → **Instalar aplicación**

También aparece solo un aviso verde de "Instalar" dentro de la app.

En ambos casos queda con su ícono, se abre en pantalla completa (sin la barra del
navegador) y funciona sin internet.

---

## 🗂️ Qué hace cada archivo

```
mi-bolsillo/
├── index.html          Toda la estructura visual (las pantallas)
├── manifest.json       Datos de la app: nombre, ícono, colores
├── sw.js               Hace que funcione sin internet
├── src/
│   ├── datos.js        La puerta de entrada: lo único que la pantalla conoce
│   ├── datos-negocio.js  La puerta del negocio, y el puente con tu plata personal
│   ├── data/           Listas fijas: categorías, tipos de cuenta, técnicas de ahorro
│   │   ├── pistas.js       Diccionario chileno: JUMBO → supermercado, "abono" → entró plata
│   │   └── estacionales.js El calendario de lo que aprieta en Chile: marzo, el 18, diciembre
│   ├── core/           El motor. Funciones puras: calculan y no tocan nada más
│   │   ├── fechas.js       Días y meses en ISO, sin líos de zona horaria
│   │   ├── dinero.js       Pesos chilenos enteros y cómo se muestran
│   │   ├── calculos.js     Totales, categorías, saldos de cuentas, patrimonio
│   │   ├── lector.js       Saca el monto, la fecha y el comercio del texto de un papel
│   │   ├── sueldo.js       El sueldo libre, las cuotas, la fecha de liberación y marzo
│   │   ├── voz.js          Entiende una frase hablada: "gasté cinco lucas en comida"
│   │   ├── avisos.js       Decide qué notificación mandar y qué día
│   │   ├── negocio.js      Existencias, totales de venta, margen y caja del negocio
│   │   └── sugerencias.js  Mira tus números y decide qué vale la pena decir
│   ├── storage/        Guardar y leer en el dispositivo
│   │   ├── esquema.js      La forma exacta de los datos guardados
│   │   ├── migraciones.js  Cómo pasan de un esquema al siguiente sin perder nada
│   │   ├── adjuntos.js     La bodega de fotos y archivos (IndexedDB)
│   │   ├── avisos.js       Pide permiso y deja los avisos escritos en tu nube
│   │   └── almacenamiento.js  localStorage, respaldos, importar y exportar
│   └── ui/             La pantalla
│       ├── estilos.css     Colores, tamaños, diseño
│       ├── archivos.js     Abre el archivo que elegiste y lo convierte en texto
│       ├── graficos.js     Dona, barras y línea (SVG a mano, sin librerías)
│       ├── capas.js       Todo lo que se abre encima: hojas, menú, ventanas y el botón atrás
│       ├── sueldo.js       La pantalla del sueldo libre y el simulador de cuotas
│       ├── sueldo.css      Sus estilos
│       ├── ocr.js          Lee el texto de un pantallazo del banco
│       ├── voz.js          El micrófono y la pantalla de lo que entendió
│       ├── voz.css         Sus estilos
│       ├── negocio.js      Las pantallas de la pestaña Negocio
│       ├── negocio.css     Sus estilos, aparte para poder sacarlos enteros
│       ├── fotos.js        Deja presentable la foto de un producto, en el teléfono
│       ├── catalogo.js     Arma tu catálogo como una página web de un solo archivo
│       ├── reportes.js     Estadísticas, planillas de Excel y comprobantes de venta
│       └── app.js          Escucha los toques y decide qué se muestra
├── iconos/             Los íconos de la app
└── herramientas/
    ├── servidor.js            Servidor local para probar
    ├── probar-migracion.js    Revisa que una migración no pierda ni un peso
    ├── probar-lector.js       Le pasa comprobantes chilenos al lector y revisa qué entendió
    ├── probar-sueldo.js       El sueldo libre, las cuotas, la liberación y el Modo Marzo
    ├── probar-compromisos.js  Los compromisos guardando de verdad, con el puente a los movimientos
    ├── probar-ocr.js          El cosido de filas de un pantallazo del banco
    ├── probar-voz.js          Frases habladas en chileno: lucas, palos, "gané" vs "gasté"
    ├── probar-avisos.js       Qué notificación se manda y cuándo
    ├── probar-envio-aviso.js  Cifra un aviso y lo abre haciendo de teléfono
    ├── generar-llaves-aviso.js  Las dos llaves de las notificaciones (una sola vez)
    ├── probar-negocio.js      Las cuentas del negocio: stock, márgenes, caja y alertas
    ├── probar-datos-negocio.js  El negocio guardando de verdad, y el puente con lo personal
    ├── probar-iva.js          El IVA del negocio: neto + IVA = total peso a peso, y el resumen del contador
    ├── probar-bitacora.js     La bitácora del negocio: solo crece y guarda el antes y el después
    ├── probar-paquete.js      Los nombres de archivo y el LEEME del paquete para el contador
    ├── probar-cierre.js       La huella del mes: cambia cuando cambia la plata, y solo entonces
    ├── probar-fechas-sii.js   Cuándo vence el F29: fines de semana y feriados
    ├── probar-seguridad.js    Que los candados sigan puestos. Córrelo antes de publicar
    ├── probar-cargador.js     Que el reparto entre el arranque y lo que llega después cuadre
    ├── probar-capas.js        Que las hojas vivan dentro de .app y no tapen las ventanas de confirmar
    └── generar-iconos.js      El ícono VIEJO (corazón verde). No correr: pisa los del zorro
```

La regla que ordena todo: **el motor no sabe que existe una pantalla, y la pantalla no sabe hacer
cuentas.** Los detalles están en [ARQUITECTURA.md](ARQUITECTURA.md).

**Si quieres tocar algo, empieza por aquí:**

| Quiero cambiar... | Abre este archivo | Busca |
|---|---|---|
| Los colores | `src/ui/estilos.css` | el bloque `:root` de arriba |
| Tu foto y tu perfil | la app misma | *Ajustes → Mi perfil* |
| Las categorías (agregar/quitar) | `src/data/categorias.js` | `GASTO` |
| Los tipos de cuenta | `src/data/categorias.js` | `TIPOS_CUENTA` |
| Los textos de las técnicas | `src/data/tecnicas.js` | `TECNICAS` |
| Los consejos automáticos | `src/core/sugerencias.js` | `function sugerir` |
| Los pasos del tutorial | `src/ui/app.js` | `const PASOS` |
| Que reconozca un comercio nuevo | `src/data/pistas.js` | `COMERCIOS` |
| Qué palabras significan "entró plata" | `src/data/pistas.js` | `ENTRA` |

⚠️ Si agregas un archivo nuevo dentro de `src/`, acuérdate de sumarlo **en dos lugares**: la lista de
`<script>` al final de `index.html` y la lista `ARCHIVOS` de `sw.js`. Si no, funciona en el computador
pero no en el celular sin internet.

---

## 🔑 El registro

La primera vez que se abre la app aparece una pantalla que pide **solo el correo
electrónico**. Al entrar, ya no vuelve a aparecer ni se muestran las instrucciones.

**Importante: esto no es una cuenta de verdad.** No hay servidor ni contraseña. El
correo se guarda en el mismo teléfono, junto al resto de los datos, y sirve para:

- saludarte por tu nombre (lo saca de la primera parte del correo)
- identificar de quién es una copia de seguridad

Lo que **no** hace: no sincroniza entre dispositivos, no recupera tus datos si cambias
de celular, y no envía nada a internet.

Se puede cambiar después en **Ajustes → Tu correo**. Si borras todos los datos, la
pantalla de registro vuelve a aparecer.

Si más adelante quieres un registro real (con contraseña, respaldo en la nube y poder
entrar desde varios dispositivos), eso necesita un servidor — se puede hacer, pero es
otro proyecto encima de este.

## 💾 Dónde se guardan los datos

En el **almacenamiento del propio navegador o celular** (`localStorage`). Eso significa:

- ✅ Nadie más ve tus datos. No hay servidor, ni cuenta, ni clave.
- ✅ Funciona sin internet.
- ⚠️ Si borras los datos del navegador o cambias de teléfono, **se pierden**.

Por eso está el botón **Ajustes → Descargar copia**: guarda un archivo `.json` que
después puedes restaurar con **Restaurar**. La app te lo recuerda una vez al mes.

**Las fotos y archivos que adjuntas son la excepción.** No caben en `localStorage` (una sola
foto pesa más que todos tus movimientos juntos), así que viven en otra bodega del navegador
llamada IndexedDB. Consecuencia que conviene tener clara:

- ⚠️ **no suben a la nube**. Van en la copia de *Ajustes → Descargar*, que en ese caso es un `.zip`;
- ⚠️ **se quedan en el aparato donde las sacaste**. Si anotas el gasto en el celular y después
  abres la app en el computador, el movimiento aparece y la foto no. La app te lo dice.
- ✅ a cambio, la boleta con el nombre del local, tu tarjeta y la hora **no sale de tu teléfono**.

---

## 🔧 Después de cambiar archivos

El `sw.js` guarda una copia de la app en el celular. Si haces cambios y no los ves:

1. Abre `sw.js`.
2. Sube el número: `const VERSION = 'mi-bolsillo-v1';` → `'mi-bolsillo-v2'`.
3. Recarga.

En el celular, la versión nueva se ve la **segunda** vez que abres la app: la primera la baja.
Mientras desarrollas en el computador, con `Ctrl + Shift + R` basta.

---

## 📦 Convertirla en APK (para más adelante)

Hoy ya se instala como app. Si además quieres un archivo `.apk` o subirla a Play Store,
el camino más corto sobre lo que ya está hecho es **Capacitor**:

```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init "Mes Listo" com.mibolsillo.app --web-dir=.
npx cap add android
npx cap open android
```

Eso abre Android Studio con el proyecto listo para generar el APK. No hay que reescribir
nada del código: Capacitor envuelve estos mismos archivos.

Otra alternativa, todavía más simple, es [PWABuilder](https://www.pwabuilder.com):
le pegas el link de tu app publicada y te genera el paquete de Play Store.

---

## ✅ Lo que ya funciona

- Registro con correo la primera vez (y sin instrucciones después)
- Anotar ingresos y gastos con 15 categorías, nota y fecha
- **Adjuntar la foto o el archivo** que respalda cada movimiento, y verlo después con el 📎.
  El clip está en todos: sirve también para colgarle la boleta a algo que anotaste ayer
- **Llenar el formulario leyendo el comprobante**: de un PDF, un Excel, un CSV o un correo del
  banco salen el monto, la fecha, el comercio y la categoría, y la app te muestra de qué línea
  sacó cada uno
- **Anotar desde una captura de pantalla**: en Fotos le copias el texto a la captura (el iPhone
  y Android ya saben leer imágenes) y tocas *Pegar texto*. Se llena todo
- **Leer una cartola completa** (`.xlsx` o `.csv`, como la baja el banco) y revisar línea por
  línea antes de anotar, con lo repetido ya marcado
- En el computador, **arrastrar el archivo encima de la app o pegarlo con Ctrl+V**
- Cuentas múltiples: Cuenta RUT, corriente, vista, ahorro, efectivo, billetera digital y tarjeta de crédito
- Mover plata entre tus cuentas sin que cuente como gasto ni como ingreso
- Patrimonio: lo que tienes menos lo que debes, con el detalle por cuenta
- Navegar entre meses
- Dashboard: saldo, tasa de ahorro, dona por categoría, barras mes a mes, línea del saldo diario
- Regla 50/30/20 comparada con tu reparto real
- Topes por categoría (método de los sobres) con alerta al pasarse
- Metas de ahorro con progreso y cuánto guardar al mes para llegar a tiempo
- 12 técnicas de ahorro explicadas + calculadora de interés compuesto
- Consejos automáticos según tus números reales
- Tutorial de bienvenida
- Copia de seguridad y restauración
- Modo oscuro automático
- Funciona sin internet
