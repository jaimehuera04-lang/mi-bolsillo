# ESPEC-COSTEO.md — Mes Listo pasa a ser app de negocios

> Para Claude Code. Va en la raíz del repo, junto a `CLAUDE.md`, `PLAN-REDISENO.md` y `NEGOCIO.md`.
> Rama: `fase-10-costeo`. Un commit por tarea, una fase a la vez, con mi OK entre fases.

---

## 0. El cambio de rumbo

Hasta ahora: app de finanzas **personales** con una pestaña Negocio que nace apagada.
Desde ahora: app para **negocios chicos que son clientes de la asesoría de Jaime Huera**.
Lo personal no se borra (hay gente que ya la usa), pero pasa a segundo plano.

Caso guía para todas las decisiones: **un carro de completos y hamburguesas con reparto.**
Vende completo italiano, hamburguesa, papas fritas y bebidas. Compra pan, palta, tomate,
vienesas, carne, mayo, mostaza, sal, aceite y gas. Una persona arma los completos, otra
reparte en moto con bencina. Paga arriendo del local, luz, internet, patente y contador.

Lo que el dueño tiene que poder saber, sin ser contador:
1. **¿Cuánto me cuesta hacer un completo?** (y cada producto)
2. **¿Cuánto me queda por cada uno que vendo?** (margen)
3. **¿Gané o perdí este mes, y en qué se me fue?** (estado de resultados)
4. **¿Qué productos me convienen y cuáles no?** (productos estrella)
5. **¿Cuántos tengo que vender para no perder?** (punto de equilibrio)

---

## 1. Reglas (se suman a las de CLAUDE.md; si chocan, manda CLAUDE.md y me avisas)

1. **La IA nunca calcula.** Todo el costeo es determinístico, en `/src/core/costeo.js`, funciones
   puras con pruebas en `herramientas/probar-costeo.js`.
2. **La frontera del negocio sigue igual.** Venta ≠ ingreso personal. Solo el retiro cruza.
3. **Montos en enteros, también en el costeo.** El problema: 2 g de sal a $800/kg = $1,6. Solución:
   el motor trabaja en **milipesos** (pesos × 1.000, enteros) para costos unitarios de insumos y
   recetas, y redondea a pesos enteros **solo** al mostrar o al fotografiar una venta. Documentarlo
   en `ARQUITECTURA.md`. Nunca `float` para plata.
4. **Margen sobre el neto.** Si el negocio está afecto a IVA, el precio de venta con boleta incluye
   IVA: el margen se calcula sobre `neto = round(precio × 100 / 119)`. Las compras con factura se
   costean al neto (el IVA es crédito fiscal, no costo); las compras sin factura o con boleta se
   costean al bruto. Reusar `src/core/iva.js`, no duplicar la tasa.
5. **Cada venta fotografía su costo.** Ya pasa con `lineas[].costo`; ahora ese costo sale de la
   receta al momento de vender. Si mañana sube la palta, los márgenes de meses cerrados no cambian.
6. **Datos viejos intactos.** Todo cambio de esquema va con `migrate_N_to_N+1` y respaldo previo.
   Un producto sin receta sigue usando su `costo` manual de siempre.

---

## 2. El modelo de costos (contabilidad de costos, explicada en simple)

### 2.1 Las piezas

| Pieza | Qué es | Ejemplo del carro | Cómo entra al costo |
|---|---|---|---|
| **MPD** — Materia prima directa | Ingrediente que se puede medir por unidad | Pan, palta, tomate, vienesa, carne | Receta: cantidad × costo unitario |
| **MPI** — Materia prima indirecta | Insumo que se usa pero cuesta medir por unidad | Mayo, mostaza, sal, aceite, servilletas | CIF: se prorratea |
| **MOD** — Mano de obra directa | Quien hace el producto | Quien arma los completos | Por unidad (ver 2.3) |
| **MOI** — Mano de obra indirecta de producción | Apoya la producción sin hacer el producto | Quien limpia o compra insumos | CIF: se prorratea |
| **CIF** — Costos indirectos de fabricación | MPI + MOI + otros de producción | Gas de la plancha, luz de cocina, arriendo de la cocina | Se prorratea |
| **Gastos de venta / distribución** | Llevar el producto al cliente | **Repartidor, bencina, comisión de apps, bolsas de delivery** | Gasto del período (no al costo del producto) |
| **Gastos de administración** | Hacer funcionar el negocio | Contador, patente, internet, software, banco | Gasto del período |

> **Ojo con el repartidor.** En la lista original se pensó como "mano de obra indirecta". En costos
> no lo es: no participa en *hacer* el completo, sino en *entregarlo*. Va a **gastos de distribución**,
> igual que su bencina. Así el costo del completo es el mismo si se vende en el local o por delivery,
> y el delivery se ve como lo que es: un gasto que hay que cubrir. Si después se quiere saber el
> margen solo del delivery, se agrega como canal de venta (Fase 5), no metiéndolo al costo.

Además, cada costo y gasto se marca **fijo o variable**:
- **Variable:** sube con lo que vendes (pan, palta, bencina, comisión de app).
- **Fijo:** se paga igual vendas 10 o 1.000 (arriendo, patente, sueldo fijo, contador).

Esa marca es lo que permite el **margen de contribución** y el **punto de equilibrio**.

"Directo/indirecto" responde *¿se puede asignar a un producto?*; "fijo/variable" responde
*¿cambia con el volumen?*. Son dos preguntas distintas y la app guarda las dos.

### 2.2 Insumos (ficha de cada ingrediente)

```js
insumo = {
  id, nombre,                    // "Palta Hass"
  unidad: 'g' | 'ml' | 'unidad', // unidad de uso en la receta
  clase: 'mpd' | 'mpi',
  // Costo actual, calculado del historial de compras: promedio ponderado (PPP).
  // costoMili = milipesos por unidad de uso. Ej: palta a $4.500/kg -> 4.500.000 / 1.000 g = 4.500 milipesos/g
}
```

- Al registrar una compra con líneas de insumo (`cantidad comprada`, `unidad de compra`, `monto`),
  el sistema convierte a la unidad de uso (kg→g, L→ml, docena→unidad) y actualiza el **costo
  promedio ponderado**. Método PPP explicado en `ARQUITECTURA.md`; no usar FIFO.
- Los insumos tienen stock calculado con el mismo libro que ya usa `negocio.stock`.
- Cada venta descuenta de bodega los insumos de la receta (opcional por negocio: `ajustes.descontarInsumos`).

### 2.3 Receta o ficha de costo del producto

```js
producto.receta = {
  mpd: [{ insumoId, cantidad }],            // pan 1 u, vienesa 1 u, palta 60 g, tomate 40 g
  mod: { modo: 'por_unidad' | 'por_minuto', valor },
       // por_unidad: $ que se le paga por completo armado (ej. $150)
       // por_minuto: minutos por unidad × costo por minuto del trabajador
  mermaPct: 0                                // % de pérdida (palta que se pone negra), entero 0-50
}
```

Y en el negocio:
```js
negocio.trabajadores = [{ id, nombre, rol: 'mod' | 'moi' | 'venta' | 'admin',
                          pago: 'mensual' | 'por_dia' | 'por_unidad', monto }]
```
El costo por minuto de un trabajador con sueldo mensual = sueldo ÷ minutos trabajados en el mes
(el negocio declara horas por semana). Si `pago: 'por_unidad'`, va directo a la receta.

### 2.4 Costos y gastos del mes

```js
negocio.gastos = [{
  id, fecha, monto, descripcion,
  categoria: 'mpi' | 'moi' | 'cif_otro' | 'distribucion' | 'administracion' | 'financiero',
  comportamiento: 'fijo' | 'variable',
  documento: 'factura' | 'boleta' | 'sin_documento',   // para el neto (regla 4) y el IVA
  recurrente: null | { cadaMes: true, dia }            // arriendo, patente, sueldos: se repiten solos
}]
```

Las compras de mercadería que ya existen siguen siendo compras; esto es para lo que **no** es
mercadería: el gas, la bencina, el arriendo, la patente.

### 2.5 Prorrateo de los CIF

El CIF del mes (MPI + MOI + otros CIF) se reparte entre los productos vendidos.
- **Base por defecto: unidades vendidas.** Simple y entendible para el dueño.
- **Base opcional: costo de MPD** (un producto con más ingredientes absorbe más mayo y aceite).
- La base se elige en Ajustes del negocio y se muestra en el reporte ("Repartido por unidades vendidas").
- Se calcula **al cierre del mes** sobre lo real. Durante el mes, la ficha del producto muestra un
  **CIF estimado** con el promedio de los últimos 3 meses (o $0 si no hay historia, y lo dice).

### 2.6 Las fórmulas (todas en `/src/core/costeo.js`)

```
Costo MPD unidad      = Σ (cantidad × costoMili del insumo) × (1 + merma%)
Costo MOD unidad      = según receta.mod
CIF unidad (estimado) = CIF promedio 3 meses ÷ unidades promedio 3 meses   (o base MPD)
Costo unitario        = MPD + MOD + CIF

Precio neto           = precio con IVA × 100 / 119   (si afecto); si no, el precio
Margen unitario       = Precio neto − Costo unitario
Margen %              = Margen unitario ÷ Precio neto
Precio sugerido       = Costo unitario ÷ (1 − margen objetivo %)   (margen objetivo por negocio, def. 60%)

Estado de resultados del mes (por función):
  Ventas netas
− Costo de ventas (MPD + MOD + CIF de lo vendido)
= MARGEN BRUTO
− Gastos de distribución
− Gastos de administración
= RESULTADO OPERACIONAL (utilidad antes de impuestos)
− Gastos financieros
= RESULTADO DEL MES

Costeo variable (para decidir):
  Margen de contribución unitario = Precio neto − Costos variables unitarios
  Punto de equilibrio (unidades)  = Costos fijos del mes ÷ Margen de contribución promedio ponderado
  Punto de equilibrio ($)         = Costos fijos ÷ (MC total ÷ Ventas netas)
```

No se calcula impuesto a la renta ni PPM: la app lo dice en pantalla ("Antes de impuestos.
El impuesto lo ve tu contador.").

---

## 3. Pantallas

La pestaña Negocio pasa a ser **la app**. Nueva navegación (menú lateral):

1. **Hoy** — vendido hoy, margen de hoy, botón grande **Vender**.
2. **Vender** — la pantalla de caja que ya existe, ahora con el costo de receta fotografiado.
3. **Productos** — lista con precio, costo unitario y margen % con semáforo (verde ≥ objetivo,
   amarillo entre objetivo y 30%, rojo < 30% o negativo). Al tocar uno: su **ficha de costo**.
4. **Insumos** — ingredientes, costo actual, stock, historial de precio.
5. **Gastos** — lo del 2.4, con plantillas de un toque: Arriendo, Luz, Gas, Agua, Bencina,
   Sueldo, Patente, Contador, Internet, Comisión app delivery.
6. **Equipo** — trabajadores y su rol.
7. **Reportes** — sección 4.
8. **Mis finanzas** — todo lo personal de antes (sueldo libre, metas, etc.), intacto.
9. **Ajustes**.

### 3.1 Ficha de costo de un producto (la pantalla estrella)

Ejemplo de cómo debe verse:

```
COMPLETO ITALIANO                         Precio $2.500  (neto $2.101)

Materia prima directa                                       $   805
  Pan de completo        1 u     × $180                       $180
  Vienesa                1 u     × $260                       $260
  Palta                 60 g     × $4,5/g                     $270
  Tomate                40 g     × $1,8/g                      $72
  Merma 3%                                                     $23
Mano de obra directa (1,5 min de Pedro)                     $   150
Costos indirectos (estimado, por unidades)                  $   210
─────────────────────────────────────────────────────────────────────
COSTO UNITARIO                                              $ 1.165
MARGEN                                     $936 por completo  ·  45%
                                           [Semáforo amarillo]
Si quieres 60% de margen, el precio sería $3.466 con IVA.
```

- Barra horizontal apilada: MPD / MOD / CIF / margen, sobre el precio neto.
- Texto según `VOZ.md`: consecuencias, nunca retos, y siempre una alternativa
  ("La palta es el 24% del costo. Si bajas a 50 g, el margen sube a 47%.").
- Botón **"Simular precio"**: mover el precio y ver margen y punto de equilibrio al tiro.

### 3.2 Anotar rápido
Lo más importante es que el dueño **anote**. Si cuesta, no lo hace.
- Vender: 2 toques (producto → cobrar).
- Gasto: plantilla → monto → guardar (3 toques). Los recurrentes se anotan solos y solo se confirman.
- Compra de insumos: puede leer la factura con el lector que ya existe (`core/lector.js`).

---

## 4. Reportes y gráficos

Gráficos con canvas propio (como `ui/graficos.js`), **sin librerías nuevas**. Colores del
`PLAN-REDISENO.md`. Cada gráfico lleva título que dice la conclusión, no solo el dato
("Tu margen bruto bajó 4 puntos: subió la palta", no "Margen bruto mensual").

1. **Estado de resultados del mes** — cascada (waterfall): Ventas → −Costo de ventas → Margen bruto →
   −Distribución → −Administración → Resultado. Con comparación al mes anterior.
2. **Margen bruto y resultado, 6 o 12 meses** — líneas: ventas netas, margen bruto, resultado operacional.
   Y margen bruto % como segunda lectura.
3. **Productos estrella** — matriz de ingeniería de menú (popularidad × margen unitario):
   - ⭐ **Estrellas**: se venden mucho y dejan mucho → cuidarlas, no tocarles el precio.
   - 🐴 **Caballos de batalla**: se venden mucho, dejan poco → revisar receta o subir un poco el precio.
   - 🧩 **Rompecabezas**: dejan mucho, se venden poco → empujarlos (combo, mostrarlos primero).
   - 🐶 **Perros**: poco y poco → evaluar sacarlos.
   Corte: popularidad = 70% del promedio de unidades por producto (regla clásica de ingeniería de
   menú); margen = margen unitario promedio ponderado. Mostrar como gráfico de dispersión con los 4
   cuadrantes y, debajo, la lista con qué hacer con cada uno. (Los íconos van como SVG del set, no emojis.)
4. **Ranking de productos** — barras: margen total aportado en el mes (no solo unidades vendidas).
5. **¿En qué se me va la plata?** — dona del costo total del mes: MPD, MOD, CIF, distribución, administración.
6. **Punto de equilibrio** — "Este mes necesitas vender 742 completos (o $1.560.000) para no perder.
   Llevas 520: te faltan 222." Con barra de avance.
7. **Insumos que más subieron** — top 5 por variación de costo en 3 meses y cuánto le pegó al margen.

Exportar: la planilla `.xlsx` del mes suma hojas *Estado de resultados*, *Costo por producto* e
*Ingeniería de menú*, para que Jaime la reciba junto al resumen de IVA que ya existe.

---

## 5. Fases

Cada fase cierra con su criterio. No se empieza la siguiente sin mi OK.

### Fase 1 — Motor de costeo (sin pantallas)
`src/core/costeo.js` + `herramientas/probar-costeo.js`. Insumos, PPP, conversión de unidades,
receta, MOD, prorrateo de CIF, estado de resultados, margen de contribución, punto de equilibrio,
ingeniería de menú. Migración de esquema con respaldo.
**Terminada cuando:** el caso del carro (sección 6) da exactamente los números esperados en las
pruebas, y `probar-migracion.js` muestra datos antiguos intactos.

### Fase 2 — Insumos, recetas y gastos
Pantallas Insumos, ficha de costo (3.1), Gastos con plantillas y recurrentes, Equipo.
**Terminada cuando:** puedo armar la ficha del completo italiano en menos de 3 minutos y el costo
calza con la Fase 1.

### Fase 3 — Vender con costo real
La venta fotografía el costo de receta; descuento opcional de insumos de bodega. Cierre de mes que
calcula el CIF real y lo asigna.
**Terminada cuando:** vendo 10 completos, subo el precio de la palta y el margen de esas 10 ventas no cambia.

### Fase 4 — Reportes y gráficos
Los 7 de la sección 4 + hojas nuevas del Excel.
**Terminada cuando:** con 3 meses de datos de prueba, cada gráfico coincide con un cálculo a mano en planilla.

### Fase 5 — La app se vuelve de negocios
Onboarding nuevo ("¿Qué vendes?" → plantillas por rubro: comida, ropa, servicios, almacén), la
pestaña Negocio pasa a ser el inicio, lo personal se mueve a *Mis finanzas*. Canal de venta
(local / delivery / app) para ver margen por canal. Actualizar `CLAUDE.md`, `PRODUCTO.md`,
`NEGOCIO.md` y `ROADMAP.md` con la nueva idea central.
**Terminada cuando:** alguien nuevo instala la app, elige "Comida", y en 10 minutos tiene 3 productos
con costo y su primera venta, sin ver nada de finanzas personales si no lo busca.

---

## 6. Caso de prueba obligatorio (el carro de completos)

Datos para `probar-costeo.js` y para cargar como demo:

**Insumos (compras con factura, negocio afecto a IVA; montos netos):**
| Insumo | Compra | Costo de uso |
|---|---|---|
| Pan completo (MPD) | 50 u por $9.000 | $180/u |
| Vienesa (MPD) | 20 u por $5.200 | $260/u |
| Palta (MPD) | 2 kg por $9.000 | $4,5/g |
| Tomate (MPD) | 5 kg por $9.000 | $1,8/g |
| Mayo, mostaza, sal (MPI) | mes: $45.000 | CIF |

**Producto:** Completo italiano, precio $2.500 con IVA, receta: 1 pan, 1 vienesa, 60 g palta,
40 g tomate, merma 3%, MOD $150 por unidad.

**Mes:** 600 completos vendidos (único producto). CIF: MPI $45.000 + gas $30.000 + luz de cocina
$15.000 + MOI $36.000 = $126.000 → $210 por unidad.
Distribución: repartidor $250.000 + bencina $60.000. Administración: arriendo $200.000 + contador
$50.000 + patente e internet $30.000. Gastos financieros: $0.

**Resultados esperados (verificar en las pruebas; si algún redondeo difiere en $1, documentar por qué):**
- Precio neto: $2.101 · Costo MPD con merma: $805 · Costo unitario: $1.165 · Margen: $936 (44,6%)
- Ventas netas: $1.260.600 (cada venta es una boleta de 1 unidad) · Costo de ventas: $699.000 · **Margen bruto: $561.600**
- Gastos distribución + administración: $590.000 → **Resultado operacional: −$28.400**
- Conclusión que la app debe mostrar (estructura; los números de las alternativas los calcula el motor):
  "Este mes perdiste $28.400. El margen de los completos cubre la cocina, pero no alcanza para el
  reparto y el arriendo. Con [N] completos más al mes, o subiendo el precio a $[P], quedas en cero."
  Para eso, marca como variables: pan, vienesa, palta, tomate, MOD, MPI, gas y bencina; el resto, fijo.

---

## 7. Lo que NO se hace

- No emite boletas ni facturas, no se conecta al SII, no calcula impuesto a la renta ni PPM.
- No hay acceso remoto del contador todavía (eso es otra fase, con permisos y la ley de datos).
- No se agregan librerías de gráficos ni de nada.
- No se usa IA para calcular costos ni para sugerir precios.

## 8. Decisiones que me tienes que preguntar (no las inventes)

1. Margen objetivo por defecto (propuesta 60% para comida).
2. ¿El nombre "Mi Bolsillo" se mantiene ahora que es app de negocios? **Resuelto el 2026-12-24: pasa a llamarse Mes Listo.**
3. Plantillas por rubro además de comida: ¿cuáles priorizo según mis clientes?
