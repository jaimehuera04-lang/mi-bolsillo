# NEGOCIO — la pestaña de quien además vende algo

Mi Bolsillo es una app de finanzas **personales**. Esta pestaña es otra cosa: un
administrador de negocio chico —inventario, ventas, clientes, catálogo— metido dentro de la
misma app.

Nace **apagada**. Quien solo lleva sus finanzas no ve absolutamente ningún cambio: la pestaña
no existe hasta que se enciende en *Ajustes → ¿Vendes algo?*.

---

## La frontera, que es lo único que no se toca

> **La plata del negocio no es tu plata.**

Una venta no es un ingreso tuyo. Una compra de mercadería no es un gasto tuyo. No entran a
`movimientos`, no aparecen en Inicio y no mueven tu sueldo libre.

Lo único que cruza es el **retiro**: el día que te pagas a ti mismo. Eso crea un ingreso
personal de categoría `negocio` en la cuenta que elijas, y recién ahí esa plata cuenta.

**Por qué.** Si se mezclaran, tu sueldo libre quedaría inflado con plata que en realidad hay
que devolverle al negocio para reponer la mercadería. Es el error que quiebra almacenes: se
ve caja, se gasta, y llega el proveedor.

El retiro guarda el `id` del movimiento personal que creó (`retiro.movimientoId`). Sin ese
id, borrar un retiro dejaría un ingreso huérfano inflando el mes. `borrarRetiro()` se lleva
los dos.

---

## Las quince funciones, y cómo está hecha cada una

Las doce de la lista básica de Treinta, más las tres que allá van marcadas "con IA".

| Función | Dónde vive | Cómo |
|---|---|---|
| Registro de ventas | `datos-negocio.js` → `registrarVenta` | Pantalla *Vender*: se toca el producto, se cobra. Descuenta stock en el mismo acto. |
| Registro de gastos | `registrarCompra` | Con líneas, además repone la bodega y actualiza el costo. |
| Comprobantes | `ui/reportes.js` → `comprobante` | Papelito en pantalla, texto listo para WhatsApp, compartir o guardar. |
| Registro de inventario | `core/negocio.js` → `existencias` | El stock **no se guarda**: se calcula sumando el libro de movimientos. |
| Catálogo virtual | `ui/catalogo.js` | Un `.html` solo, con las fotos adentro, botón de WhatsApp por producto. |
| Cotizaciones ilimitadas | `guardarCotizacion` | No tocan bodega ni caja hasta que se aceptan; ahí se vuelven venta. |
| Creación de clientes | `agregarFicha('clientes')` | |
| Creación de proveedores | `agregarFicha('proveedores')` | |
| Empleados ilimitados | `agregarFicha('empleados')` | Fichas, no cuentas con clave. Ver *lo que falta*. |
| Descargar reportes | `ui/reportes.js` | Cinco planillas `.xlsx` de verdad, con gráficos. |
| Acceso a estadísticas | `ui/reportes.js` | Barras de seis meses, dona de lo más vendido, márgenes. |
| Variantes en productos | `agregarVariante` | Talla, color, sabor: cada una con su precio y su stock. |
| Uso desde el computador | ya estaba | La app corre en el navegador dentro de un marco de teléfono. |
| ✨ Sitio web "con IA" | `ui/catalogo.js` | Una plantilla con tus datos. Un catálogo no necesita un modelo: lo que lo hace útil son tus fotos y tu número. |
| ✨ Mejora de fotos "con IA" | `ui/fotos.js` | Recorte cuadrado, achique a 900 px y estirado del histograma, en canvas. Una foto de 4000×3000 y 279 KB queda de 900×900 y 23 KB. |
| ✨ Lectura de facturas "con IA" | `core/lector.js` | El lector determinístico que ya existía, apuntado al formulario de gastos. |

### Sobre las tres con ✨

Se hicieron **sin IA a propósito**, y no como consuelo. Un modelo necesita un servidor, una
API key y plata todos los meses; además obligaría a que tus facturas y tus fotos salieran del
teléfono. Lo que otras apps cobran como magia, acá son tres cosas concretas que el navegador
sabe hacer solo.

El hueco está listo: `negocio.ajustes.iaActivada` nace en `false` y es donde se enchufaría un
modelo en la Fase 6, para **redactar** descripciones de producto. Nunca para calcular
(Regla 1).

---

## Decisiones que no conviene reabrir

**El stock se calcula, no se guarda.** Cada entrada y cada salida queda anotada en
`negocio.stock` con su motivo. El número de hoy siempre se puede explicar hacia atrás, y no
hay forma de que quede descuadrado por un guardado a medias. Un conteo a mano guarda la
**diferencia**, no el número final.

**Cada venta queda fotografiada.** La línea guarda el nombre, el precio y el costo del
momento. Si mañana subes el precio, el total de un mes cerrado no cambia solo.

**Precio al detalle y por mayor.** El producto (y cada variante) puede tener un
`precioMayor` opcional; 0 quiere decir que se vende a un solo precio, y una variante sin el
suyo usa el del producto. Al vender, arriba se elige *Al detalle* o *Por mayor*, y cada línea
se puede cambiar sola. Si el producto dice desde cuántas unidades va (`mayorDesde`, por
ejemplo 10 poleras), el carro cambia al precio por mayor solo al llegar a esa cantidad y
vuelve al detalle si se bajan; una línea que la persona cambió a mano se queda como la dejó.
La línea por mayor queda con `mayor: true` y su precio fotografiado, así
el contador ve por qué esa venta salió más barata. Si nadie tiene precio por mayor, la pantalla
de vender no muestra nada nuevo.

**Vender sin stock está permitido.** La app avisa, pero no bloquea: en el mesón a veces hay
que vender igual y cuadrar la bodega después. Bloquearlo obliga a mentirle a la app con un
cliente esperando.

**Anular no borra.** La mercadería vuelve, la venta queda marcada. Borrarla dejaría un hueco
en los folios que después nadie sabe explicar.

**Un producto ya vendido se archiva, no se borra.** Borrar un cliente **suelta** sus ventas,
no las borra: una venta sin nombre sigue siendo una venta.

**El folio sube al crear el documento, nunca al abrir el formulario.** Si subiera al abrirlo,
cada arrepentimiento dejaría un hueco en la numeración.

**Vendido y caja son números distintos.** Lo fiado se vendió pero no entró. Confundirlos es
creer que te fue bien un mes que te dejó sin plata para reponer.

---

## Cómo está armado

```
src/core/negocio.js      funciones puras: entra el negocio, sale un número
src/core/iva.js          el IVA del mes y el resumen para el contador (Fase F)
src/core/costeo.js       costo por producto, margen, resultados (Fase 10)
src/core/crecimiento.js  la ganancia del mes, mes contra mes y qué conviene mejorar
src/datos-negocio.js     la puerta: valida, llama y guarda. Acá vive el puente.
src/datos-costeo.js      la puerta del costeo: insumos, recetas, gastos que se repiten
src/ui/negocio.js        las pantallas
src/ui/costeo.js         Costos y márgenes, la ficha de costo e Insumos
src/ui/crecimiento.js    el resumen de crecimiento
src/ui/negocio.css       sus estilos, aparte para poder sacarlos enteros
src/ui/fotos.js          dejar presentable una foto de producto
src/ui/catalogo.js       armar el .html del catálogo
src/ui/reportes.js       estadísticas, planillas y comprobantes
```

`app.js` no sabe nada del negocio salvo cuatro cosas que le presta por `window.App`: abrir y
cerrar hojas, el mensajito, el mes en pantalla y el cambio de pestaña. Cuanto más chica sea
esa ventana, menos posibilidades hay de que un cambio en `app.js` rompa el negocio sin avisar.

**Cuatro hojas y no dieciséis.** La lista, el formulario, vender y el comprobante se rellenan
por dentro según lo que toques. Así el botón "atrás" cierra siempre una sola cosa y cada
texto vive en un solo lugar.

### Probarlo

```bash
node herramientas/probar-negocio.js        # 50 pruebas del motor
node herramientas/probar-datos-negocio.js  # 122 pruebas de la puerta y del puente
node herramientas/probar-iva.js            # 56 pruebas del IVA
node herramientas/probar-bitacora.js       # 27 pruebas de la bitácora
node herramientas/probar-paquete.js        # 15 pruebas de los nombres y el LEEME del paquete
node herramientas/probar-cierre.js         # 17 pruebas de la huella del mes
node herramientas/probar-fechas-sii.js     # 18 pruebas del vencimiento del F29
node herramientas/probar-crecimiento.js    # 33 pruebas del resumen de crecimiento
node herramientas/probar-costeo.js         # 83 pruebas del costeo (el carro de completos)
node herramientas/probar-datos-costeo.js   # 43 pruebas de insumos, recetas y gastos
```

---

## El IVA y el resumen para el contador

Pensado para los clientes de la asesoría de Jaime Huera: negocios de todo tipo, en el
régimen Pro Pyme transparente, que venden con boleta, con factura y también sin documento.

**Lo que la app NO hace, y lo dice en pantalla:** no emite boletas ni facturas, no se conecta
al SII y no calcula el PPM. Solo **anota qué documento se usó** en cada venta y compra, y
ordena eso para que el contador haga el F29 más rápido.

### Cómo se anota

- Al vender: *¿Con qué documento?* — boleta, factura o sin documento. Viene marcado el
  **habitual** del negocio (*Mi negocio → Al vender, viene marcado*), así que sigue siendo
  un toque.
- Al anotar un gasto: *¿Qué documento te dieron?* y, solo con factura, el **IVA que dice la
  factura** (opcional). Vacío, la app saca el 19% que viene dentro del monto.
- *Mi negocio vende exento de IVA*: nada lleva débito ni crédito, y el resumen lo dice.

### Cómo se calcula (`core/iva.js`)

Los montos se anotan **con el IVA adentro**, como se cobran en el mesón:

```
neto = redondear(total × 100 / 119)
iva  = total − neto
```

El IVA es lo que falta para el total, no un segundo redondeo: así **neto + IVA da siempre el
total**, y `probar-iva.js` lo revisa para cada monto de $1 a $200.000. Se calcula documento por
documento y después se suma, igual que el F29.

| | Ventas | Compras |
|---|---|---|
| Boleta | débito | no da crédito |
| Factura | débito | **crédito** (con el IVA escrito si lo hay) |
| Sin documento | aparte, sin IVA calculado | no da crédito |
| Sin tipo anotado | aparte, sin IVA calculado | aparte |

El "a pagar" es débito − crédito y va rotulado **estimación** (regla 5 de VOZ.md). Si el
crédito es mayor, el resumen muestra el remanente que pasa al mes siguiente.

### Decisiones que no conviene reabrir

- **Las ventas y compras de antes quedan "sin tipo anotado"**, no como boleta. La migración
  7 → 8 no inventa un dato que la persona nunca dio. En la tarjeta del resumen hay un selector
  para ponerles su documento, si la persona lo sabe.
- **Sin documento no lleva IVA calculado.** La app informa el total y el contador decide. No
  se juzga a nadie (VOZ.md).
- **Una venta fiada lleva su IVA igual:** el documento ya se emitió aunque la plata no entre.
  Una anulada no suma.
- **Sin IVA calculado, la planilla deja la celda vacía y no en cero.** Un cero diría "no hubo
  IVA"; lo cierto es "no se calculó".
- **El resumen se comparte por el menú del teléfono.** La persona elige a quién; la app no
  manda nada sola. Donde no hay ese menú (un computador), el archivo se baja.
- **Regla 13 intacta:** nada de esto entra a `movimientos` ni mueve el sueldo libre.

## El resumen de crecimiento

*Negocio → la tarjeta bajo el resumen del mes*. Responde tres preguntas: cómo va el mes frente al
anterior, qué producto deja más plata y qué conviene mejorar. Las cuentas están en
`core/crecimiento.js`, sobre el estado de resultados de `core/costeo.js`. Sin IA.

- **Una sola ganancia.** `Crecimiento.gananciaDelMes` es la que usan el inicio, Estadísticas y las
  planillas: ventas sin IVA − lo que costó lo vendido − gastos del mes, antes de impuestos. La
  mercadería comprada no se resta como gasto: se descuenta cuando se vende. Antes se restaba en los
  dos lados y la ganancia salía más baja de lo que era. Los gastos sin tipo sí se restan.
- **Un mes a medias se compara con el anterior hasta el mismo día.** Y se comparan las ventas, no la
  ganancia final: el arriendo se paga un día puntual y movería la cifra sin que nada haya cambiado.
  La ganancia del mes anterior se muestra completa y se dice.
- **Un producto vendido sin costo no entra al ranking:** parecería que deja todo. Se pide el costo.
  Un servicio (sin bodega) sí entra.
- **Máximo tres sugerencias**, en este orden: falta un costo, se vende bajo el costo, no alcanza para
  los gastos, un producto que cayó, y después, por plata, lo que se vende harto y deja poco, lo que
  deja harto y se vende poco, y el gasto que más subió (solo con el mes cerrado). Si ya cambió el
  precio, no se repite.

## La bitácora: nada se borra (regla 19)

Desde la Fase 11 (G2, esquema 9), todo lo que tiene plata en el negocio deja rastro:

| Qué | Antes | Ahora |
|---|---|---|
| Una venta | se anulaba sin motivo | se anula **con motivo** |
| Un gasto | se **borraba** | se anula con motivo, queda tachado y no suma |
| Un pago a ti mismo | se **borraba** | se anula con motivo; su ingreso personal sí se borra (regla 13) |
| Cambiar el documento, abonar, contar la bodega | no dejaba rastro | queda en la bitácora con el antes y el después |

- **Dónde vive:** `negocio.bitacora`, armada por `core/bitacora.js` y escrita SOLO por la puerta
  (`datos-negocio.js`, función `anotar`). Ninguna pantalla escribe en ella.
- **Solo crece.** No hay función para editar ni para sacar entradas, y "borrar" no es una acción
  válida. `Bitacora.soloCrecio(antes, después)` comprueba que nadie la tocó.
- **Dónde se ve:** *Negocio → Bitácora* (lo del mes), y "Lo que quedó anotado" al abrir una venta,
  un gasto o un pago.
- **La migración 8 → 9 la deja vacía.** No se inventan entradas de lo que ya existía.

### Lo que no cubre, dicho de frente

- **Productos, clientes, proveedores y cotizaciones** se siguen pudiendo borrar: son el catálogo y
  los contactos, no registros con plata.
- **"Borrar todos mis datos"** en Ajustes se queda: es el derecho de la persona sobre lo suyo.
- **Restaurar un respaldo viejo** reemplaza todo, bitácora incluida. Notarlo es trabajo de la huella
  del cierre de mes (G4).
- **Cuánto pesa.** Medido con un negocio de 30 ventas y 2 gastos diarios: unas 12.000 entradas y
  **1,9 MB al año**, ya guardando solo lo que no va vacío. `localStorage` topa en unos 5 MB para
  toda la app, así que un negocio así lo llenaría en unos dos años. La salida prevista: al cerrar
  y mandar un mes (G4), su bitácora pasa a IndexedDB y viaja en el paquete del contador.

## El respaldo de cada papel (Fase 11, G3)

- **Adjuntar después.** Cada venta y gasto tiene su clip: apagado si no tiene papel, con el
  número si tiene. Tocarlo adjunta una foto o PDF, guardado **tal cual** (sin recortar: es lo que
  ve el contador). Se puede también en lo anulado. Queda en la bitácora ("Se adjuntó un
  respaldo", solo el nombre del archivo). Un respaldo no se quita después (regla 19).
- **Lo que falta.** `core/iva.js` cuenta lo que no tiene papel; la tarjeta del resumen dice cuántos
  **gastos con factura** van sin respaldo (sin el papel, el crédito de IVA no se puede respaldar).
  No obliga a adjuntar: vender sin el papel en la mano sigue siendo un toque.
- **El paquete.** "Mandárselo a mi contador" manda un `.zip`: el Excel, `respaldos/` con cada
  archivo nombrado para el contador (`2026-11-03 gasto 4 factura 119000.pdf`, armado por
  `core/paquete.js`) y un `LEEME.txt` con lo que trae y lo que va sin papel. Antes de mandar, la
  pantalla dice cuántos archivos van y cuánto pesa (regla 12). El `.zip` lo arma `armarZip` de
  `excel.js`, sin librerías.
- **Un respaldo que se quedó en otro teléfono** (los archivos no viajan por la nube) no está en
  el paquete: cuenta como sin respaldo y el LEEME lo lista.

## El cierre de mes (Fase 11, G4)

- **La huella.** Al mandar el paquete, `core/cierre.js` saca un SHA-256 de todo lo que tiene plata
  en el mes (cada venta, gasto y pago, con su monto, documento, estado y cuántos respaldos tiene),
  armado siempre en el mismo orden. Un peso, un documento, una anulación o un respaldo la cambian;
  el orden de anotación o una nota, no. Va impresa en la hoja Resumen y en el LEEME.
- **El envío queda anotado** (`negocio.envios`, esquema 10): el mes, el momento, la huella y el
  número de envío. Solo crece: la corrección de un mes es el envío 2.
- **Si algo cambia después de mandar**, la tarjeta del resumen lo dice con el detalle de la
  bitácora y el botón pasa a "Mandar la corrección". Si la huella no coincide y la bitácora no
  explica por qué (un respaldo restaurado), también lo dice.
- **La hoja Bitácora** del Excel trae los cambios del mes, en la hora del teléfono.
- **La revisión antes de mandar** no bloquea: la ventana de "lo que va" dice cuántos van sin tipo,
  sin documento o sin papel, y si es una corrección.
- **Lo que no puede hacer:** si se restaura un respaldo viejo, se reemplazan también los envíos. Lo
  nota el contador: la huella de su paquete no va a coincidir con la del próximo.
- **La bitácora no se archiva** (decisión del 2026-11-30): sigue entera y viajando con la nube. Un
  negocio de 30 ventas diarias junta ~1,9 MB al año; si un cliente se acerca al límite, se
  resuelve ahí.

## Pendientes y fechas del SII (Fase 11, G5)

- **Pendientes.** *Negocio → Pendientes*: lo que pidió el contador, anotado por el emprendedor (el
  contador no entra a la app). Puede ir amarrado a un gasto o venta del mes: se cierra solo cuando
  ese registro recibe su papel. Los sueltos se cierran a mano. No se borran: quedan resueltos con
  su fecha. Los abiertos salen en la tarjeta del resumen y en el LEEME del paquete.
- **El F29.** `core/fechas-sii.js`: vence el día 20 (factura electrónica, por internet) o el 12 del
  mes siguiente, según *Mi negocio*; si cae en fin de semana o feriado, pasa al día hábil
  siguiente. El inicio de Negocio dice cuándo vence el próximo y si ese mes ya se mandó. En marzo y
  abril recuerda la renta, sin inventar el día (lo dice el contador).
- **Los feriados** viven en `src/data/feriados.js` (2026 y 2027). **Hay que revisarla cada año.**
  Si falta uno, la app calcularía el vencimiento un día antes, nunca uno después.
- **Al celular:** un recordatorio tres días antes del vencimiento, solo si ese mes no se ha mandado
  al contador y solo con los avisos encendidos. Ver [AVISOS.md](AVISOS.md).

### La planilla

*Negocio → Reportes → Resumen para mi contador*. Tres hojas: **Resumen** (por documento, con
cantidad, neto, IVA y total, más débito, crédito, el estimado y las ventas netas que sirven
de base del PPM), **Ventas** y **Compras** (una fila por documento).

---

## Lo que falta

- **Empleados con acceso propio.** Hoy son fichas: sirven para saber quién vendió, no para
  que cada uno entre con su clave. Eso necesita la nube encendida y reglas RLS por negocio.
- **Varios negocios en la misma app.** El esquema guarda uno.
- **OCR de una foto de factura.** Del papel escaneado se saca el texto; de una **foto** solo
  la fecha del EXIF y el QR donde el teléfono sepa leerlo. Es la misma deuda que tiene
  Movimientos, y la salida es la misma: el OCR del propio teléfono, con *Pegar texto*.
- **Emitir documentos tributarios.** La app anota qué documento se usó y arma el resumen para
  el contador (ver *El IVA y el resumen para el contador*), pero no emite boletas ni facturas
  ni se conecta al SII. Los comprobantes siguen diciendo que no son documento tributario.
- **El PPM.** Su tasa depende de cada contribuyente; el resumen deja las ventas netas del mes.
- **Notas de crédito y débito, boletas y facturas exentas por documento.** Hoy un negocio es
  exento entero o no lo es.
