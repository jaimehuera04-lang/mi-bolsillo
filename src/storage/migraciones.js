/* ============================================================
   src/storage/migraciones.js
   Como pasan los datos de un esquema al siguiente sin perder nada.

   Reglas de la casa:
     - Cada salto es una función explícita migrate_N_a_N+1.
     - Se aplican en cadena: del 1 al 2, del 2 al 3, etc.
     - NUNCA se borra información. Si un campo cambia de nombre,
       se copia al nuevo; si algo sobra, se deja quieto.
     - Antes de correr la cadena, quien llama tiene que haber
       guardado un respaldo (de eso se encarga almacenamiento.js).
   ============================================================ */

const Migraciones = (() => {

  /* ------------------------------------------------------------
     Esquema 1 -> 2  (agosto 2026)

     Que cambia:
       - Aparecen las CUENTAS. Todo movimiento viejo queda apuntando
         a una cuenta única llamada "Mi cuenta", así ningún peso
         queda huérfano.
       - Los movimientos ganan cuentaOrigen / cuentaDestino,
         descripción, etiquetas, subcategoría y compromisoId.
       - Las metas renombran objetivo -> montoObjetivo y
         ahorrado -> montoActual.
       - Se abren los cajones vacíos de compromisos, ingresos
         previstos, estacionales y simulaciones (Fase 2).
       - El ingreso esperado de ajustes se convierte en el primer
         ingreso previsto, para que el sueldo libre tenga con que
         calcular desde el día uno.
       - Se va la moneda: Mi Bolsillo es solo CLP.
     ------------------------------------------------------------ */
  function migrate_1_a_2(viejo) {
    const nuevo = Esquema.estadoNuevo();
    const cuenta = Esquema.cuentaPorDefecto();
    nuevo.cuentas = [cuenta];

    // --- Movimientos: se conservan tal cual y se les asigna la cuenta ---
    nuevo.movimientos = (viejo.movimientos || []).map(m => ({
      id: m.id || Esquema.nuevoId(),
      tipo: m.tipo === 'ingreso' ? 'ingreso' : 'gasto',   // en el esquema 1 no había transferencias
      monto: Dinero.entero(m.monto),
      fecha: m.fecha,
      categoria: m.categoria,
      subcategoria: null,
      cuentaOrigen:  m.tipo === 'ingreso' ? null : cuenta.id,
      cuentaDestino: m.tipo === 'ingreso' ? cuenta.id : null,
      descripcion: '',
      nota: m.nota || '',
      etiquetas: [],
      compromisoId: null,
      creado: m.creado || new Date().toISOString(),
    }));

    // --- Metas: mismos números, nombres nuevos ---
    nuevo.metas = (viejo.metas || []).map(m => ({
      id: m.id || Esquema.nuevoId(),
      nombre: m.nombre,
      montoObjetivo: Dinero.entero(m.objetivo ?? m.montoObjetivo),
      montoActual:   Dinero.entero(m.ahorrado ?? m.montoActual),
      fechaObjetivo: m.fechaLimite || m.fechaObjetivo || '',
      aporteMensual: 0,
      cuenta: cuenta.id,
      emoji: m.emoji || '🎯',
      creada: m.creada || Fechas.hoyISO(),
    }));

    // --- Topes y ajustes: pasan igual ---
    nuevo.presupuestos = { ...(viejo.presupuestos || {}) };
    const a = viejo.ajustes || {};
    nuevo.ajustes = {
      ...nuevo.ajustes,
      correo: a.correo || '',
      registrado: Boolean(a.registrado),
      nombre: a.nombre || '',
      ingresoEsperado: Dinero.entero(a.ingresoEsperado),
      tutorialVisto: Boolean(a.tutorialVisto),
    };

    // --- El ingreso esperado se vuelve el primer ingreso previsto ---
    if (nuevo.ajustes.ingresoEsperado > 0) {
      nuevo.ingresosPrevistos = [{
        id: Esquema.nuevoId(),
        nombre: 'Sueldo',
        monto: nuevo.ajustes.ingresoEsperado,
        frecuencia: 'mensual',
        diaDelMes: 1,
        activo: true,
      }];
    }

    nuevo.meta.creado = (viejo.meta && viejo.meta.creado) || Fechas.hoyISO();
    nuevo.meta.schemaVersion = 2;
    return nuevo;
  }

  /* ------------------------------------------------------------
     Esquema 2 -> 3  (septiembre 2026)

     Que cambia:
       - Cada movimiento gana 'adjuntos': la lista de respaldos
         (la foto de la boleta, el PDF del comprobante).

     Es el salto más chico que hemos hecho, y aun así lleva
     migración propia: un movimiento viejo sin la llave 'adjuntos'
     obligaría a preguntar "¿y si no existe?" en cada línea de la
     pantalla. Mejor que todos tengan la lista, aunque venga vacía.

     Ojo con lo que NO se toca: los archivos mismos viven en
     IndexedDB, no en el estado. Acá no hay nada que mover, solo la
     lista de fichas, que para los movimientos viejos está vacía
     porque cuando se anotaron no existían los respaldos.
     ------------------------------------------------------------ */
  function migrate_2_a_3(viejo) {
    const nuevo = { ...viejo };
    nuevo.movimientos = (viejo.movimientos || []).map(m => ({
      ...m,
      adjuntos: Array.isArray(m.adjuntos) ? m.adjuntos : [],
    }));
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 3 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     Esquema 3 -> 4  (septiembre 2026)

     Que cambia:
       - Aparece el cajón 'negocio' completo, con su perfil, sus
         productos, clientes, proveedores, empleados, ventas,
         compras, cotizaciones, libro de stock y retiros.

     Nace APAGADO (negocio.activo = false). Quien solo lleva sus
     finanzas personales no ve absolutamente ningún cambio: la
     pestaña Negocio no aparece hasta que la enciende en Ajustes.

     Lo que NO se toca, y es a propósito: ni un movimiento, ni una
     cuenta, ni una meta. La plata del negocio es un mundo aparte
     del sueldo libre; lo único que los une es el retiro, y ese lo
     crea la persona cuando se paga a sí misma.

     Se copia campo por campo en vez de hacer { ...nuevo, ...viejo }
     para que un negocio a medio llenar de una versión anterior no
     entre sin las llaves que se agregaron después.
     ------------------------------------------------------------ */
  function migrate_3_a_4(viejo) {
    const nuevo = { ...viejo };
    const base = Esquema.negocioNuevo();
    const previo = viejo.negocio || {};

    nuevo.negocio = {
      ...base,
      ...previo,
      perfil:  { ...base.perfil,  ...(previo.perfil  || {}) },
      ajustes: {
        ...base.ajustes,
        ...(previo.ajustes || {}),
        catalogo: { ...base.ajustes.catalogo, ...((previo.ajustes || {}).catalogo || {}) },
      },
    };
    // Las listas: si venían de otra parte se respetan, si no, vacías.
    ['productos', 'clientes', 'proveedores', 'empleados',
     'ventas', 'compras', 'cotizaciones', 'stock', 'retiros'].forEach(lista => {
      nuevo.negocio[lista] = Array.isArray(previo[lista]) ? previo[lista] : [];
    });

    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 4 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     Esquema 4 -> 5  (septiembre 2026)

     Que cambia: nada de forma. Los cajones 'compromisos',
     'ingresosPrevistos', 'estacionales' y 'simulaciones' existían
     desde el esquema 2, vacíos, esperando la Fase 2.

     Lo que sí arregla es un agujero real: quien entró a la app en
     el esquema 2 o 3 y escribió su ingreso esperado en Ajustes NO
     tiene ningún ingreso previsto. Esa persona abriría la pantalla
     del sueldo libre y vería cero contra lo que restar, o sea la
     app rota justo en su función principal. Solo la migración 1->2
     creaba ese primer ingreso, y ya nadie pasa por ahí.

     Se crea únicamente si la lista está vacía: a quien ya tenga
     ingresos previstos no se le toca nada.
     ------------------------------------------------------------ */
  function migrate_4_a_5(viejo) {
    const nuevo = { ...viejo };

    ['compromisos', 'ingresosPrevistos', 'estacionales', 'simulaciones'].forEach(lista => {
      nuevo[lista] = Array.isArray(viejo[lista]) ? viejo[lista] : [];
    });

    const esperado = Dinero.entero((viejo.ajustes || {}).ingresoEsperado);
    if (!nuevo.ingresosPrevistos.length && esperado > 0) {
      nuevo.ingresosPrevistos = [{
        id: Esquema.nuevoId(),
        nombre: 'Sueldo',
        monto: esperado,
        frecuencia: 'mensual',
        diaDelMes: 30,
        activo: true,
      }];
    }

    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 5 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     Esquema 5 -> 6  (septiembre 2026)

     Que cambia:
       - ajustes gana "foto": la ficha de la foto de perfil. El
         archivo mismo va a IndexedDB, como todo adjunto (regla 12).
       - ajustes gana "perfil": tres cosas sobre la persona que la
         app usa para no ofrecerle gastos que no le corresponden.
         Sin auto no tiene sentido el permiso de circulación.

     Nace en blanco y sin foto. Quien no la ponga ve sus iniciales,
     que es lo que hacen todas las apps y funciona.
     ------------------------------------------------------------ */
  function migrate_5_a_6(viejo) {
    const nuevo = { ...viejo };
    const a = viejo.ajustes || {};
    nuevo.ajustes = {
      ...a,
      foto: a.foto || null,
      perfil: { ...Esquema.perfilNuevo(), ...(a.perfil || {}) },
    };
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 6 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     Esquema 6 -> 7  (septiembre 2026)

     Que cambia:
       - ajustes gana "dedicoA": a qué se dedica la persona, en sus
         palabras. Sale bajo su nombre en el menú.

     Es texto libre y no cambia ningún cálculo. Va en ajustes, junto
     al nombre, y NO en "perfil": ese cajón es el de las respuestas
     que sí mueven números, y meterle algo decorativo habría borrado
     esa diferencia para quien lea el código después.

     Nace vacío. Quien no lo llene ve su correo, como hasta ahora.
     ------------------------------------------------------------ */
  function migrate_6_a_7(viejo) {
    const nuevo = { ...viejo };
    const a = viejo.ajustes || {};
    nuevo.ajustes = { ...a, dedicoA: a.dedicoA || '' };
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 7 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     7 → 8: el IVA del negocio (Fase F).

     - Cada venta y cada compra gana "documento": boleta, factura o
       sin documento. Las que ya existían quedan en null, que el
       resumen llama "sin tipo anotado". NO se les pone "boleta" ni
       "sin documento" por defecto: sería inventar un dato que la
       persona nunca dio, y el contador lo leería como cierto.
     - Cada compra gana "ivaFactura": null (que la app lo calcule) o
       el IVA que dice la factura, si la persona lo escribe.
     - Los ajustes del negocio ganan documentoHabitual ('boleta') y
       exentoIva (false).

     Ningún monto se toca. El respaldo previo lo deja almacenamiento.js
     antes de correr la cadena, como en toda migración.
     ------------------------------------------------------------ */
  function migrate_7_a_8(viejo) {
    const nuevo = { ...viejo };
    const n = viejo.negocio;
    if (n && typeof n === 'object') {
      const conDocumento = x => ({ ...x, documento: x.documento !== undefined ? x.documento : null });
      nuevo.negocio = {
        ...n,
        ventas: Array.isArray(n.ventas) ? n.ventas.map(conDocumento) : [],
        compras: Array.isArray(n.compras)
          ? n.compras.map(c => ({
              ...conDocumento(c),
              ivaFactura: c.ivaFactura !== undefined ? c.ivaFactura : null,
            }))
          : [],
        ajustes: {
          ...(n.ajustes || {}),
          documentoHabitual: (n.ajustes && n.ajustes.documentoHabitual) || 'boleta',
          exentoIva: !!(n.ajustes && n.ajustes.exentoIva),
        },
      };
    }
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 8 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     8 → 9: la bitácora del negocio (Fase 11, G2).

     - El negocio gana "bitacora": [] (o conserva la que traiga).
     - Cada gasto y cada retiro gana "estado": 'vigente'. Desde el
       esquema 9 no se borran: se anulan, y el estado lo dice.

     La bitácora nace VACÍA. No se le inventan entradas "se anotó"
     a lo que ya existía: no sabemos cuándo se anotó cada cosa ni si
     se corrigió, y una entrada inventada sería justo lo contrario de
     un registro confiable. La historia empieza hoy.

     Ningún monto se toca. El respaldo previo lo deja almacenamiento.js.
     ------------------------------------------------------------ */
  function migrate_8_a_9(viejo) {
    const nuevo = { ...viejo };
    const n = viejo.negocio;
    if (n && typeof n === 'object') {
      const vigente = x => ({ ...x, estado: x.estado || 'vigente' });
      nuevo.negocio = {
        ...n,
        compras: Array.isArray(n.compras) ? n.compras.map(vigente) : [],
        retiros: Array.isArray(n.retiros) ? n.retiros.map(vigente) : [],
        bitacora: Array.isArray(n.bitacora) ? n.bitacora : [],
      };
    }
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 9 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     9 → 10: el cierre de mes (Fase 11, G4).
     El negocio gana "envios": [] (o conserva los que traiga). Nace
     vacío: ningún mes se dio por mandado antes de existir el registro.
     ------------------------------------------------------------ */
  function migrate_9_a_10(viejo) {
    const nuevo = { ...viejo };
    const n = viejo.negocio;
    if (n && typeof n === 'object') {
      nuevo.negocio = { ...n, envios: Array.isArray(n.envios) ? n.envios : [] };
    }
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 10 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     10 → 11: pendientes y fechas del SII (Fase 11, G5).
     El negocio gana "pendientes": [] y ajustes.diaF29 (20).
     ------------------------------------------------------------ */
  function migrate_10_a_11(viejo) {
    const nuevo = { ...viejo };
    const n = viejo.negocio;
    if (n && typeof n === 'object') {
      const a = n.ajustes || {};
      nuevo.negocio = {
        ...n,
        pendientes: Array.isArray(n.pendientes) ? n.pendientes : [],
        ajustes: { ...a, diaF29: a.diaF29 === 12 ? 12 : 20 },
      };
    }
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 11 };
    return nuevo;
  }

  /* ------------------------------------------------------------
     11 → 12: el costeo (Fase 10).
     El negocio gana "insumos": [] y tres ajustes: margenObjetivo (60),
     baseCif ('unidades') y descontarInsumos (apagado).
     NADA más se toca: un producto sin receta sigue con su costo
     manual, un gasto viejo sin claseCosto queda "sin clasificar" (el
     motor lo informa, no adivina qué era) y las ventas cerradas
     conservan el costo que ya tenían fotografiado.
     ------------------------------------------------------------ */
  function migrate_11_a_12(viejo) {
    const nuevo = { ...viejo };
    const n = viejo.negocio;
    if (n && typeof n === 'object') {
      const a = n.ajustes || {};
      const margen = Number(a.margenObjetivo);
      nuevo.negocio = {
        ...n,
        insumos: Array.isArray(n.insumos) ? n.insumos : [],
        ajustes: {
          ...a,
          margenObjetivo: Number.isInteger(margen) && margen > 0 && margen < 100 ? margen : 60,
          baseCif: a.baseCif === 'mpd' ? 'mpd' : 'unidades',
          descontarInsumos: a.descontarInsumos === true,
        },
      };
    }
    nuevo.meta = { ...(viejo.meta || {}), schemaVersion: 12 };
    return nuevo;
  }

  /* La cadena. Para agregar el esquema 13, se suma una línea aquí. */
  const CADENA = {
    1: migrate_1_a_2,
    2: migrate_2_a_3,
    3: migrate_3_a_4,
    4: migrate_4_a_5,
    5: migrate_5_a_6,
    6: migrate_6_a_7,
    7: migrate_7_a_8,
    8: migrate_8_a_9,
    9: migrate_9_a_10,
    10: migrate_10_a_11,
    11: migrate_11_a_12,
  };

  /** Que versión tiene este objeto. El esquema 1 usaba 'versión' suelto. */
  function versionDe(estado) {
    if (estado && estado.meta && Number(estado.meta.schemaVersion)) {
      return Number(estado.meta.schemaVersion);
    }
    return Number((estado && estado.version) || 1);
  }

  /**
   * Lleva cualquier estado hasta la versión actual.
   * Devuelve { estado, desde, hasta, migro } para que quien llama
   * sepa si hubo cambios y pueda avisarle al usuario.
   */
  function aplicar(estado) {
    let actual = estado;
    const desde = versionDe(actual);
    let v = desde;

    while (v < Esquema.VERSION_ESQUEMA) {
      const paso = CADENA[v];
      if (!paso) {
        throw new Error(`No sé cómo pasar del esquema ${v} al ${v + 1}.`);
      }
      actual = paso(actual);
      v++;
    }

    // Un archivo de una versión MÁS nueva que esta app: no se toca.
    if (desde > Esquema.VERSION_ESQUEMA) {
      throw new Error(
        'Ese respaldo viene de una versión más nueva de Mi Bolsillo. Actualiza la app antes de restaurarlo.'
      );
    }

    return { estado: actual, desde, hasta: v, migro: desde !== v };
  }

  return { aplicar, versionDe, migrate_1_a_2, migrate_2_a_3, migrate_3_a_4, migrate_4_a_5, migrate_5_a_6, migrate_6_a_7, migrate_7_a_8, migrate_8_a_9, migrate_9_a_10, migrate_10_a_11, migrate_11_a_12 };
})();
