# PRODUCTO — qué es Mi Bolsillo y qué no

## La idea central (desde el 2026-11-30)

Entre un emprendedor chico y su contador casi siempre pasa lo mismo: a fin de mes llega una
bolsa de boletas sueltas, un pantallazo del banco y un "creo que vendí como dos palos". El
contador arma el F29 con lo que puede, pregunta por WhatsApp lo que falta, y ninguno de los dos
termina de confiar en los números del otro.

**Mi Bolsillo es el cuaderno del emprendedor en el que su contador puede confiar.**

- **Completo:** cada venta y cada gasto del negocio queda anotado, con el documento que se usó
  (boleta, factura o sin documento) y su papel (la foto o el PDF).
- **Confiable:** nada se borra sin dejar rastro. Lo que se corrige o se anula queda en una
  bitácora, con cuándo y cómo era antes. Si un mes ya se mandó y después cambió, se nota.
- **Fácil de entregar:** a fin de mes la app arma el paquete para el contador (el resumen con
  el IVA, el detalle y los respaldos) y el emprendedor lo manda con un toque.

Es la herramienta que la asesoría contable de Jaime Huera les da a sus clientes. Por eso lleva
su marca, y por eso el botón de asesoría está a mano sin perseguir a nadie.

## Para quién

Para los clientes de la asesoría: **negocios de todo tipo** (comercio, comida, servicios), en el
régimen **Pro Pyme transparente**, que venden con boleta, con factura y a veces sin documento.
Gente que sabe vender, no llevar libros, y que no quiere aprender contabilidad para tener las
cuentas en orden.

## El ciclo del mes

Todo el producto se ordena alrededor de un ciclo que se repite cada mes:

1. **Anotar** — vender y comprar desde el teléfono, eligiendo el documento y colgándole el
   papel. Un toque, porque se hace en el mesón con un cliente esperando.
2. **Revisar** — antes de cerrar, la app dice qué falta: ventas sin documento, gastos sin
   respaldo, registros "sin tipo anotado". Con números, sin retos.
3. **Mandar** — el paquete del mes sale por el menú de compartir del teléfono (WhatsApp,
   correo). Queda marcado "enviado el día X" con una huella de su contenido.
4. **Responder** — lo que el contador pida ("me falta la factura del 12") queda como pendiente
   hasta que se resuelve. Y las fechas del SII del mes, a la vista.

## Cómo llega la información al contador

**Se la manda el emprendedor.** El contador no entra a la app ni tiene cuenta en ella.

Se eligió así a propósito: la información del negocio vive en el teléfono del emprendedor hasta
que él decide mandarla, no hay un servidor más que cuidar, y Jaime no queda custodiando datos
de terceros. El precio es que el contador no puede escribir directo en la app: los pendientes
que pide los anota el emprendedor.

Si algún día el contador tiene que ver a sus clientes en línea, eso es otro producto (cuentas,
permisos por cliente, datos de terceros en un servidor y lo que exige la ley de datos
personales) y se decide aparte.

## Lo personal: el sueldo libre, en segundo plano

La parte personal de la app se queda. El dueño de un negocio chico casi nunca sabe cuánto de la
plata que tiene en la mano es suya y cuánto es del negocio, y mezclar las dos es el primer error
que el contador tiene que arreglar.

Por eso sigue existiendo el **sueldo libre**: lo que le queda al dueño este mes después de lo
que ya prometió (cuotas, arriendo, isapre, el CAE, marzo). Y la frontera entre las dos platas
sigue siendo una sola: el **retiro**, el día que el dueño se paga a sí mismo. Ver
[SUELDO-LIBRE.md](SUELDO-LIBRE.md) y la regla 13 de [CLAUDE.md](CLAUDE.md).

Sus tres funciones se mantienen: *¿Y si lo pago en cuotas?*, el *Modo Marzo* y la *fecha de
liberación*. Ya no son el centro de la app, pero no se sacan.

## El criterio para aceptar cualquier funcionalidad

> ¿Ayuda a que el registro del negocio sea **completo, confiable o fácil de entregar al
> contador**? ¿O protege el **sueldo libre** del dueño?

Si no hace ninguna de las dos cosas, no se agrega, aunque otras apps la tengan.

### Lo que esto cambió

Hasta el 2026-11-30 el criterio era solo el sueldo libre, y la pestaña Negocio era una excepción
que nacía apagada. Ahora es al revés: **el negocio es el centro**, y lo personal es lo que hay que
justificar. Las decisiones viejas que siguen valiendo: la plata del negocio no es tu plata
(regla 13), la IA nunca calcula (regla 1) y nada sale del teléfono sin que la persona lo mande.

## Qué NO va a ser (no-goals)

Si alguna vez se pide algo de esta lista, hay que recordar que se descartó a propósito:

- **No emite boletas ni facturas, ni se conecta al SII.** Anota qué documento se usó. Para emitir
  existen el SII y los proveedores autorizados (regla 20).
- **No reemplaza al contador.** El IVA que muestra es una estimación y el F29 lo hace el contador.
  Tampoco calcula el PPM ni la renta.
- **No hay acceso en línea para el contador** (ver arriba).
- **No hay conexión a bancos** ni scraping de cartolas.
- **No hay multimoneda.** Solo CLP.
- **No hay recomendaciones personalizadas de inversión.** Educación sí, asesoría financiera no.
- **No hay gamificación pesada** ni funciones sociales.
- **No hay pantallas llenas de gráficos.** Mobile first, tarjetas, jerarquía visual clara.

## El contexto chileno que la app debe modelar

**El negocio.** Boleta, factura y venta sin documento conviven en el mismo mesón. El IVA es 19% y
se cobra adentro del precio. El F29 se declara cada mes. Una factura de compra da crédito; una
boleta de compra, no. Muchos negocios chicos fían, y una venta fiada ya se vendió aunque la plata
no haya entrado.

**Lo personal.** Compras en cuotas (3, 6, 12 o más, con o sin interés, en CMR, Ripley, Cencosud,
La Polar y tarjetas bancarias): una compra en cuotas no es un gasto de hoy, es un gasto de hoy más
N compromisos futuros. Compromisos fijos: dividendo o arriendo, isapre o Fonasa, CAE, seguros,
internet, celular.

**Gastos estacionales chilenos.**

| Cuándo | Qué llega |
|---|---|
| Marzo | Matrículas, útiles, uniformes |
| Marzo / agosto | Permiso de circulación |
| Abril | La declaración de renta |
| Abril, junio, septiembre, noviembre | Contribuciones |
| Septiembre | Fiestas patrias |
| Diciembre | Regalos y fin de año |

**Vocabulario.** Luca, palo, quina, plata, gamba, bencina, super, feria, fiado, Cuenta RUT,
cuenta vista, BE Pay, MACH, Tenpo, Mercado Pago, CMR, transferencia. "Gasté 8 lucas" son $8.000.
"Lo saqué en 12 cuotas" genera 12 compromisos.

## Cómo le habla al usuario

Está en [VOZ.md](VOZ.md) y es spec obligatoria, no una guía de estilo opcional. Con el enfoque
nuevo vale el doble: un emprendedor que siente que la app lo reta por vender sin boleta deja de
anotar, y un registro incompleto no le sirve a nadie. La app describe lo que falta con números
y ofrece cómo completarlo; nunca juzga.
