# Mes Listo
App web / PWA para emprendedores chilenos y su contador, con las finanzas personales del dueño aparte (CLP). HTML, CSS y JS puro, sin build. Publicada en https://jaimehuera04-lang.github.io/mi-bolsillo/

**El nombre:** hasta el 2026-12-24 se llamó Mi Bolsillo, que en Chile es marca registrada de otra
empresa. Lo que ve la persona dice Mes Listo. Las claves internas (`mi-bolsillo` en localStorage,
IndexedDB, la caché y la nube) y la dirección de la app **no se cambian**: ahí están los datos de
quienes ya la usan. La página de presentación vive en [pagina/](pagina/) y se publica aparte, en
https://meslisto.cl/ (ver [pagina/PUBLICAR.md](pagina/PUBLICAR.md)).

**La idea (desde el 2026-11-30):** Mes Listo es **el cuaderno del emprendedor en el que su contador
puede confiar**. Registra todo lo del negocio, con su papel y sin borrar nada, y se lo entrega
ordenado al contador cada mes. Es la herramienta de la asesoría de Jaime Huera para sus clientes.

La plata personal del dueño sigue aparte, con su **sueldo libre** (ingreso previsto − cuotas −
compromisos fijos − estacionales − aportes a metas), porque mezclar la plata del negocio con la
propia es el primer error que el contador tiene que arreglar. Lo personal queda, pero en segundo
plano.

**El filtro:** si una función no ayuda a que el registro del negocio sea **completo, confiable o
fácil de entregar al contador**, o a proteger el sueldo libre del dueño, no entra.

**Cómo llega al contador:** se lo manda el emprendedor (el paquete del mes, por el menú de
compartir del teléfono). El contador no entra a la app ni tiene cuenta: todo vive en el teléfono
del emprendedor hasta que este decide mandarlo. Ver [PRODUCTO.md](PRODUCTO.md).

## Reglas no negociables
1. **La IA nunca calcula.** datos → motor determinístico → resultados → la IA solo redacta. Fases 0 a 5: sin IA.
2. **Los compromisos son entidad de primera clase**, no un tipo de movimiento. Una compra en cuotas
   genera un gasto y N compromisos futuros con fecha propia.
3. **Montos en enteros.** Pesos chilenos enteros, nunca float. Formatear es presentación, jamás cálculo.
4. **Fechas ISO** (`AAAA-MM-DD`), comparadas en la zona horaria local del usuario.
5. **Núcleo separado de la interfaz.** Los cálculos viven en `/src/core`: funciones puras, sin DOM ni storage.
6. **Almacenamiento versionado.** Raíz con `schemaVersion`; cada migración es `migrate_N_to_N+1` y antes
   de correrla la app genera un respaldo exportable.
7. **Las transferencias no son ingresos ni gastos.**
8. **Gasto con tarjeta ≠ pago de tarjeta.** Nunca contabilizar dos veces.
9. **Sin secretos en el frontend.** Ninguna API key ni token en el cliente ni en el repo. La
   llave `anon` de Supabase es la excepción y no rompe la regla: es pública por diseño y sola
   no sirve. Quien protege los datos son las reglas RLS de la tabla. La `service_role` **nunca**
   entra al repositorio. Ver [SUPABASE.md](SUPABASE.md).
10. **Esto es una app, no una página web.** Nada de `alert`/`confirm`/`prompt`, el documento no
    scrollea, y el botón atrás cierra capas antes de salir. Las ocho reglas de la cáscara están
    en [ARQUITECTURA.md](ARQUITECTURA.md#la-cáscara-de-app).
11. **Se escribe con tildes y eñes**, y las preguntas llevan `¿?`. Vale también para los
    comentarios del código. Nunca en nombres del programa (clases CSS, claves, ids). Regla 7 de
    [VOZ.md](VOZ.md).
12. **Los respaldos no salen solos del aparato.** Las fotos y archivos adjuntos viven en IndexedDB
    (`storage/adjuntos.js`); el estado guarda solo la ficha `{ id, nombre, tipo, tamano }`. No
    suben a la nube ni entran en el `.json`: una boleta lleva el local, la tarjeta y la hora.
    **Salen solo cuando la persona lo pide**, en dos casos: el paquete del mes que le manda a su
    contador, por el menú de compartir del teléfono, y la copia completa (`.zip`) que descarga
    para ella misma. En los dos, la pantalla dice qué va adentro antes de que salga.
    Y el lector de comprobantes (`core/lector.js`) **propone y nunca anota solo**, mostrando de
    qué línea sacó cada dato. Ver *Entradas de datos* en [ARQUITECTURA.md](ARQUITECTURA.md).
13. **La plata del negocio no es tu plata.** La pestaña Negocio lleva su propia contabilidad:
    una venta NO es un ingreso tuyo y una compra de mercadería NO es un gasto tuyo. No entran
    a `movimientos` y no mueven el sueldo libre. Lo único que cruza es el **retiro**, que crea
    un ingreso personal de categoría `negocio` y guarda su `movimientoId` para poder deshacer
    los dos juntos. Si se mezclaran, el sueldo libre quedaría inflado con plata que hay que
    devolverle al negocio para reponer. Ver [NEGOCIO.md](NEGOCIO.md).

14. **La app baja UNA librería, y solo una.** El lector de texto (OCR) que convierte el
    pantallazo del banco en movimientos vive en un CDN y se baja la primera vez, con
    permiso de la persona. Es una excepción consciente a "sin librerías": leer letras de una
    imagen no se improvisa. **El OCR solo entrega texto**; quien lo entiende sigue siendo
    `core/lector.js`, que es determinístico. La imagen nunca sale del aparato. Ver
    [OCR en ARQUITECTURA.md](ARQUITECTURA.md).

15. **La voz sale del teléfono, y hay que decirlo.** El dictado lo hace el propio teléfono con
    el servicio de siempre (Google en Android, Apple en iPhone), así que la voz viaja. Es la
    única parte de la app donde eso pasa, se **avisa antes** con todas sus letras y se pregunta
    una vez. No se guarda audio. Lo que llega es texto, y quien lo entiende es `core/voz.js`,
    que son reglas del idioma —"cinco lucas" son 5.000— y no un modelo. Regla 1 intacta.

16. **El aviso lo calcula el teléfono, no el servidor.** Las notificaciones existen porque una
    web no puede despertar un teléfono cerrado sin alguien que las mande. Pero el servidor es
    **tonto a propósito**: recibe el texto ya escrito por `core/avisos.js` y solo reparte. Si
    calculara, el motor del sueldo libre existiría dos veces y las dos copias terminarían
    dando números distintos. Y no se avisa de cualquier cosa: dos por mes apretado, cada uno
    con el número de qué hacer. Ver [AVISOS.md](AVISOS.md).

17. **Los candados no se quitan sin querer.** La app tiene una barrera `Content-Security-Policy`
    en `index.html`: nada de `onclick="..."` ni `<script>` dentro del HTML, y todo dominio nuevo
    se suma a mano. Todo dato que entre a un `innerHTML` va con `esc()`, aunque sea un id. Lo que
    entra de un respaldo o de la nube pasa por `quitarPeligros()`. Antes de publicar:
    `node herramientas/probar-seguridad.js`. Ver [SEGURIDAD.md](SEGURIDAD.md).

18. **En el arranque va solo lo que dibuja la primera pantalla.** La app no tiene compilador:
    el navegador lee enteros todos los archivos antes de mostrar un número. Lo que no hace
    falta al tiro —la pestaña Negocio con su catálogo y sus reportes, la planilla de Excel, el
    lector de pantallazos, el recorte de fotos— lo pide `src/cargador.js` cuando se toca. Un
    archivo está en `index.html` **o** en el cargador, nunca en los dos, y en los dos casos
    tiene que estar en la lista de `sw.js` o deja de abrir sin internet. Quien use uno de esos
    módulos lo espera (`await Cargador.traer('excel')`) y nunca supone que ya está.
    Antes de publicar: `node herramientas/probar-cargador.js`. Ver [ARQUITECTURA.md](ARQUITECTURA.md).

19. **Nada del negocio se borra: se anula con un motivo, y queda en la bitácora.** Una venta, un
    gasto o una corrección deja anotado qué cambió, cuándo y cómo era antes. La bitácora solo
    crece: no se edita ni se vacía. Si un mes ya se le mandó al contador y después se toca algo
    de ese mes, la app lo muestra. Un registro que se puede borrar sin dejar rastro es un
    registro en el que el contador no puede confiar.

20. **La app no emite documentos tributarios ni se conecta al SII.** Anota qué documento se usó
    (boleta, factura o sin documento) y ordena eso para el contador. El IVA que muestra es una
    estimación, y el F29 lo hace el contador. Ver [NEGOCIO.md](NEGOCIO.md).

21. **La suscripción pausa lo nuevo y nunca tranca lo anotado.** El Negocio se paga por mes (PAGOS.md).
    Quien no está al día sigue viendo, corrigiendo y mandándole su mes al contador. "Pagado hasta"
    lo mueve solo un cobro que Mercado Pago confirmó, y ese servidor no recibe nada del negocio.
    El Access Token de Mercado Pago **nunca** entra al repositorio.

## Los demás documentos
- [PRODUCTO.md](PRODUCTO.md) — la idea (emprendedor y contador), el ciclo del mes, lo personal, no-goals, contexto chileno.
- [VOZ.md](VOZ.md) — cómo le habla la app al usuario. Es spec, no sugerencia.
- [ARQUITECTURA.md](ARQUITECTURA.md) — capas, modelo de datos, motor de compromisos, privacidad e IA.
- [ROADMAP.md](ROADMAP.md) — las fases y su criterio verificable de término.
- [LEEME.md](LEEME.md) — cómo correrla, instalarla y publicarla.
- [SUPABASE.md](SUPABASE.md) — cómo encender la nube y cómo funciona la sincronización.
- [SUELDO-LIBRE.md](SUELDO-LIBRE.md) — la cifra central, las cuotas, la fecha de liberación y el Modo Marzo.
- [AVISOS.md](AVISOS.md) — las notificaciones al celular y cómo se instalan.
- [PAGOS.md](PAGOS.md) — la suscripción mensual del Negocio: cómo se enciende y qué pasa si alguien no paga.
- [NEGOCIO.md](NEGOCIO.md) — la pestaña Negocio: la frontera con lo personal y cómo está armada.
- [TRASLADO.md](TRASLADO.md) — cómo pasar la app a app.meslisto.cl sin que nadie pierda datos (apagado).
- [SEGURIDAD.md](SEGURIDAD.md) — qué protege la app, qué no, y lo que falta hacer en Supabase.
- [ESPEC-COSTEO.md](ESPEC-COSTEO.md) — Fase 10, el costeo: costo por producto, margen, resultados y punto de equilibrio. Cómo quedó armado: *El costeo* en ARQUITECTURA.md.

## Protocolo
Antes de codear (máx. 10 líneas): qué cambio, qué archivos, por qué, qué impacto, cómo no rompo nada.
Después: cambios, archivos, qué probé, problemas, próximo paso. Un commit por tarea, una rama por fase. Si tocas archivos cacheados, sube `VERSION` en `sw.js`.
