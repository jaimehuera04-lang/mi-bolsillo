/* ============================================================
   src/storage/esquema.js
   La forma exacta que tienen los datos guardados.

   Si cambias algo aquí, sube VERSION_ESQUEMA y escribe la
   migración correspondiente en migraciones.js. Nunca cambies
   la forma sin migración: los datos viejos de la gente que ya
   tiene la app instalada entran mutilados y en silencio.
   ============================================================ */

const Esquema = (() => {

  const VERSION_ESQUEMA = 12;

  // La llave ya no lleva el número de versión: la versión vive DENTRO
  // del objeto. Poner "v1" en el nombre invita a crear otra llave en
  // vez de migrar, que es justo lo que no queremos.
  const LLAVE        = 'mi-bolsillo';
  const LLAVE_VIEJA  = 'mi-bolsillo-v1';          // esquema 1, el de antes
  const LLAVE_RESPALDO = 'mi-bolsillo:respaldo';  // copia previa a migrar

  function nuevoId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  /* ---------- Lo que ve alguien que recién instala ---------- */
  function estadoNuevo() {
    return {
      meta: {
        schemaVersion: VERSION_ESQUEMA,
        creado: Fechas.hoyISO(),
        ultimoRespaldo: '',
        // Cuándo se guardó por última vez en este dispositivo. Lo usa la
        // nube para saber si acá hay algo más nuevo que allá.
        actualizado: '',
      },

      /* cuentas: donde vive la plata.
         saldoInicial es el saldo del día que creaste la cuenta.
         El saldo de hoy NO se guarda, se calcula (ver calculos.js). */
      cuentas: [],

      /* movimientos: tipo 'ingreso' | 'gasto' | 'transferencia'.
         monto siempre positivo y entero. El signo lo da el tipo.

         Desde el esquema 3 cada movimiento lleva 'adjuntos': la lista
         de fichas { id, nombre, tipo, tamano } de sus respaldos. Ojo:
         acá va SOLO la ficha. El archivo mismo vive en IndexedDB
         (ver storage/adjuntos.js), porque una foto no cabe en
         localStorage y no queremos mandarla a la nube.              */
      movimientos: [],

      /* compromisos: plata que ya prometiste y todavía no sale.
         Es la entidad de primera clase de esta app (Regla 2) y lo que
         alimenta el sueldo libre. Hay de dos formas, y no se mezclan:

           tipo 'fijo'  → una REGLA. { frecuencia: 'mensual' | 'anual',
                          diaDelMes, mesDelAnio, desde, hasta }
                          "el dividendo, todos los 5, hasta 2038". No se
                          guardan 200 filas: cambiar el monto del
                          arriendo obligaría a editar 200 cosas.

           tipo 'cuota' → una FILA. { fecha, monto, compraId, numero, de }
                          "cuota 3 de 12, el 5 de noviembre, $39.990".
                          Cada una con fecha y monto propios, porque la
                          primera suele traer el interés, y porque una se
                          puede pagar antes sin tocar las demás.

         Las dos llevan: { id, nombre, monto, categoria, cuenta,
                           estado: 'pendiente' | 'pagado', movimientoId,
                           activo, creado }.
         Ver src/core/sueldo.js.                                     */
      compromisos: [],

      /* ingresosPrevistos: lo que ESPERAS que entre, no lo que entró.
         { id, nombre, monto, frecuencia: 'mensual' | 'unico',
           diaDelMes, fecha, desde, hasta, activo }
         Sin esto el sueldo libre no tiene contra qué restar.        */
      ingresosPrevistos: [],

      /* estacionales: marzo, el permiso de circulación, las
         contribuciones, septiembre, diciembre.
         { id, nombre, monto, mes (0-11), dia, cadaAnios, anioBase,
           categoria, activo }
         Van aparte de los fijos porque no son deudas que firmaste:
         son gastos que sabes que vienen, y el valor está en avisarte
         con meses de anticipación. Ver Modo Marzo.                  */
      estacionales: [],

      /* simulaciones: las compras en cuotas que estuviste pensando.
         Se guardan para poder volver a mirarlas sin recalcular.     */
      simulaciones: [],

      metas: [],

      // Secundario a propósito: el corazón de la app son los
      // compromisos futuros, no los topes de gasto.
      presupuestos: {},

      /* negocio: el mundo de quien además vende algo. Nace apagado
         (activo: false) y hasta que no se encienda en Ajustes, la
         pestaña Negocio ni siquiera aparece. Ver negocioNuevo(). */
      negocio: negocioNuevo(),

      ajustes: {
        correo: '',
        registrado: false,
        nombre: '',

        /* A qué se dedica, en sus palabras (esquema 7).

           Esto NO cambia ningún número, y por eso está acá arriba con
           el nombre y no abajo en "Tu situación", donde cada respuesta
           sí mueve una cuenta. Mezclarlas habría convertido esa tarjeta
           en un formulario más, que es justo lo que no es.

           Se queda en el teléfono como todo lo demás. */
        dedicoA: '',

        ingresoEsperado: 0,
        tutorialVisto: false,
        iaActivada: false,        // apagada de fábrica, se enciende en la Fase 6

        /* La foto de perfil: acá va SOLO la ficha
           { id, nombre, tipo, tamano }. El archivo vive en IndexedDB,
           como todos los adjuntos (regla 12). Consecuencia honesta:
           la ficha sí viaja a la nube y la foto no, así que en otro
           aparato se ven las iniciales hasta que la vuelvas a poner.
           La pantalla lo dice; fingir que está sería peor. */
        foto: null,

        /* Quién eres, para que la app deje de adivinar.
           Esto NO es decoración: de acá salen los gastos de marzo que
           te toca a TI. Sin auto no tiene sentido ofrecerte el permiso
           de circulación, y sin hijos en el colegio, la matrícula. */
        perfil: perfilNuevo(),
      },
    };
  }

  /**
   * Lo que la app necesita saber de la persona para no ofrecerle
   * gastos que no le corresponden.
   *
   * Son tres preguntas y nada más. La tentación de pedir edad,
   * ciudad, estado civil y profesión existe siempre; ninguna de esas
   * cambia un solo número de esta app, y pedir datos que no se usan
   * es la forma más barata de perder la confianza de alguien.
   */
  function perfilNuevo() {
    return {
      tieneAuto: false,
      hijosEnColegio: 0,
      casaPropia: false,
    };
  }

  /* ------------------------------------------------------------
     El cajón del negocio (esquema 4).

     Ojo con la frontera, que es la decisión de diseño más
     importante de todo este bloque: la plata del negocio NO se
     mezcla con la plata personal. Las ventas de aquí no son
     ingresos tuyos y las compras de aquí no son gastos tuyos.
     Lo único que cruza es el RETIRO: el día que te pagas a ti
     mismo, eso sí entra a tus movimientos como ingreso y recién
     ahí alimenta tu sueldo libre. Ver 'retiros' más abajo.
     ------------------------------------------------------------ */
  function negocioNuevo() {
    return {
      activo: false,

      /* La cara del negocio. Sale en el catálogo, en las
         cotizaciones y en los comprobantes. */
      perfil: {
        nombre: '',
        rubro: '',
        rut: '',
        telefono: '',
        correo: '',
        direccion: '',
        mensaje: '',            // la frase que sale bajo el nombre en el catálogo
        emoji: '🏪',
        color: '#10a072',
      },

      /* productos: lo que vendes.
         precio y costo en pesos enteros, como todo acá.
         precioMayor es opcional (0 = un solo precio): el de venta por mayor.
         controlaStock apagado sirve para servicios (un corte de pelo
         no tiene existencias). Las 'variantes' son talla, color o
         sabor: cada una lleva su propio SKU, precio y stock, y cuando
         un producto tiene variantes el stock del padre no se usa. */
      productos: [],

      clientes: [],
      proveedores: [],

      /* empleados: quién atiende. Cada venta puede quedar a nombre de
         uno, y de ahí sale el ranking de quién vende más. Por ahora
         son fichas, no cuentas con clave: para que cada uno entre con
         su propio acceso hace falta la nube encendida. */
      empleados: [],

      /* ventas y compras: el registro del negocio.
         lineas: [{ productoId, varianteId, nombre, cantidad, precio, costo }]
         estado: 'pagada' | 'fiada' | 'anulada'. */
      ventas: [],
      compras: [],

      /* cotizaciones: la misma forma de una venta, pero sin tocar el
         stock ni la caja hasta que se acepta. */
      cotizaciones: [],

      /* stock: el libro de existencias. Cada entrada y cada salida
         queda anotada con su motivo, así el número de hoy siempre se
         puede explicar hacia atrás. El stock NO se guarda como un
         número suelto que alguien edita: se calcula sumando este
         libro (ver core/negocio.js). */
      stock: [],

      /* retiros: el puente con tus finanzas personales. Cada retiro
         guarda el id del movimiento que creó en tus movimientos, para
         poder deshacer los dos juntos y no dejar un ingreso huérfano. */
      retiros: [],

      /* bitacora (esquema 9): todo lo que se anotó, anuló o corrigió
         en el negocio, con lo que cambió. SOLO CRECE: no se edita ni
         se vacía (regla 19 de CLAUDE.md). Ver core/bitacora.js. */
      bitacora: [],

      /* envios (esquema 10): cada vez que se le mandó un mes al
         contador, con su huella. Solo crece, como la bitácora.
         Ver core/cierre.js. */
      envios: [],

      /* pendientes (esquema 11): lo que pidió el contador ("me falta la
         factura del 12"). Lo anota el emprendedor. Si va amarrado a un
         gasto o venta, se cierra solo al adjuntarle su papel. No se
         borran: quedan resueltos. */
      pendientes: [],

      /* insumos (esquema 12): los ingredientes con que se hace lo que
         vendes. { id, nombre, unidad: 'g' | 'ml' | 'unidad',
         clase: 'mpd' | 'mpi', activo }. El costo NO se guarda: sale del
         historial de compras por promedio ponderado (core/costeo.js),
         igual que el stock sale del libro.

         Lo demás del costeo se cuelga de lo que ya existía, para no
         tener dos registros de lo mismo:
         - productos[].receta = { mpd: [{ insumoId, cantidad }],
             mod: { modo: 'por_unidad' | 'por_minuto', valor, trabajadorId },
             mermaPct }. Sin receta, el producto usa su 'costo' de siempre.
         - compras[] son también los gastos: claseCosto ('mpi' | 'moi' |
             'cif_otro' | 'distribucion' | 'administracion' | 'financiero' |
             'mod' | 'inventario'), comportamiento ('fijo' | 'variable') y
             recurrente. Las líneas de insumo: { insumoId, cantidad,
             unidadCompra, precio }. Así el IVA, la bitácora, los papeles
             y el cierre siguen siendo uno solo.
         - empleados[] son el equipo: rolCosto ('mod' | 'moi' | 'venta' |
             'admin'), pago ('mensual' | 'por_dia' | 'por_unidad'),
             sueldo (el monto), horasSemana, diasSemana. */
      insumos: [],

      ajustes: {
        folioVenta: 1,
        folioCotizacion: 1,
        folioCompra: 1,
        diasCotizacion: 15,      // cuánto vale una cotización antes de vencer
        // El IVA (esquema 8). El documento que viene marcado al vender y
        // comprar, y si el negocio vende exento. La app NO emite boletas
        // ni facturas: solo anota qué documento se usó. Ver core/iva.js.
        documentoHabitual: 'boleta',
        exentoIva: false,
        // El día del mes siguiente en que vence el F29 (G5): 20 para quien
        // emite factura electrónica y declara por internet; 12 si no.
        diaF29: 20,
        // El costeo (esquema 12). Ver core/costeo.js y ESPEC-COSTEO.md.
        margenObjetivo: 60,          // %, para el semáforo y el precio sugerido
        baseCif: 'unidades',         // cómo se reparten los indirectos: 'unidades' | 'mpd'
        descontarInsumos: false,     // cada venta descuenta de bodega lo de su receta
        avisarStockBajo: true,
        catalogo: {
          whatsapp: '',
          mostrarPrecios: true,
          mostrarStock: false,
        },
        // El hueco de la Fase 6. Mientras esté apagado, todo lo que
        // dice "con IA" en otras apps acá lo hace el propio teléfono
        // sin mandar nada afuera. Ver NEGOCIO.md.
        iaActivada: false,
      },
    };
  }

  /** Cuenta por defecto para quien recién parte o viene del esquema 1. */
  function cuentaPorDefecto() {
    return {
      id: nuevoId(),
      nombre: 'Mi cuenta',
      tipo: 'cuenta_rut',
      saldoInicial: 0,
      icono: '🏧',
      activa: true,
      fechaCreacion: Fechas.hoyISO(),
    };
  }

  return { VERSION_ESQUEMA, LLAVE, LLAVE_VIEJA, LLAVE_RESPALDO,
           nuevoId, estadoNuevo, cuentaPorDefecto, negocioNuevo, perfilNuevo };
})();
