/* ============================================================
   src/datos-negocio.js
   La puerta de entrada del negocio, igual que datos.js lo es de
   las finanzas personales. Es lo único que la pantalla del
   negocio conoce.

   Acá NO hay cuentas matemáticas (esas están en core/negocio.js)
   ni código de localStorage (ese está en storage/). Este archivo
   valida lo que llega, llama a quien corresponde y guarda.

   LA FRONTERA, que es lo más importante de todo el módulo:
   la plata del negocio NO es tu plata. Una venta no es un ingreso
   tuyo y una compra de mercadería no es un gasto tuyo. Si se
   mezclaran, tu sueldo libre quedaría inflado con plata que en
   realidad hay que devolverle al negocio para reponer, que es el
   error que quiebra almacenes.

   Lo único que cruza la frontera es el RETIRO: el día que te
   pagas a ti mismo. Eso sí entra a tus movimientos como ingreso
   y recién ahí cuenta para tu sueldo libre. Ver registrarRetiro().
   ============================================================ */

const DatosNegocio = (() => {

  /* El objeto negocio vive dentro del estado general, así que se
     guarda, se respalda y se sincroniza con todo lo demás sin
     código aparte. */
  const neg = () => {
    const estado = Datos.obtener();
    // Red de seguridad: si alguien restaura un respaldo viejo a mano,
    // mejor un negocio en blanco que la app reventando.
    if (!estado.negocio) estado.negocio = Esquema.negocioNuevo();
    return estado.negocio;
  };

  const guardar = () => Datos.guardar();
  const texto = v => String(v === undefined || v === null ? '' : v).trim();
  const entero = v => Dinero.entero(v);
  const cantidad = v => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
  };

  /* ---------------- El documento de cada venta y compra ----------------
     La app NO emite boletas ni facturas ni habla con el SII: solo anota
     qué documento se usó, para el resumen que va al contador (ver
     core/iva.js). La misma lista vive allá; está repetida acá porque
     iva.js llega recién al abrir Negocio y esta puerta existe desde el
     arranque. */
  const DOCUMENTOS = ['boleta', 'factura', 'sin_documento'];

  /** El documento pedido si es válido; si no, el habitual del negocio. */
  function documentoDe(pedido) {
    if (DOCUMENTOS.includes(pedido)) return pedido;
    const habitual = neg().ajustes && neg().ajustes.documentoHabitual;
    return DOCUMENTOS.includes(habitual) ? habitual : 'boleta';
  }

  /* ---------------- La bitácora (regla 19) ----------------
     Toda función de esta puerta que crea, cambia o anula algo con
     plata lo anota acá, en el mismo acto. Está en la PUERTA y no en
     la pantalla a propósito: así ninguna pantalla puede olvidarse.
     Las cuentas de la bitácora son de core/bitacora.js.            */

  function anotar(tipo, registroId, accion, { antes, despues, motivo, resumen } = {}) {
    const n = neg();
    n.bitacora = Bitacora.agregar(n.bitacora, Bitacora.entrada({
      id: Esquema.nuevoId(),
      momento: new Date().toISOString(),
      tipo, registroId, accion, antes, despues, motivo, resumen,
    }));
  }

  /** Anular pide un motivo: es lo que va a leer el contador. */
  function motivoDe(motivo) {
    const t = texto(motivo);
    if (!t) throw new Error('Escribe por qué lo anulas. Es lo que va a leer tu contador.');
    return t.slice(0, Bitacora.LARGO_MOTIVO);
  }

  /**
   * El IVA escrito de una factura de compra, o null para que se calcule.
   * Solo una factura lo lleva. Un IVA mayor que el total es un error de
   * tipeo, y se dice en vez de guardarlo.
   */
  function ivaFacturaDe(documento, escrito, monto) {
    if (documento !== 'factura') return null;
    if (escrito === undefined || escrito === null || String(escrito).trim() === '') return null;
    const iva = entero(escrito);
    if (iva < 0) throw new Error('El IVA de la factura no puede ser negativo.');
    if (iva > monto) throw new Error('El IVA no puede ser mayor que el total de la factura. Revisa los dos números.');
    return iva;
  }

  /* ---------------- Encender y apagar ---------------- */

  const estaActivo = () => Boolean(neg().activo);
  const perfil = () => neg().perfil;
  const ajustes = () => neg().ajustes;

  /** Enciende la pestaña Negocio. Sin nombre no hay negocio. */
  function encender({ nombre, rubro }) {
    const limpio = texto(nombre);
    if (!limpio) throw new Error('¿Cómo se llama tu negocio?');
    const n = neg();
    n.activo = true;
    n.perfil.nombre = limpio;
    if (rubro !== undefined) n.perfil.rubro = texto(rubro);
    guardar();
    return n;
  }

  /**
   * Apaga la pestaña. No borra nada: los productos, las ventas y los
   * clientes quedan enteros esperando. Borrar por apagar sería una
   * trampa: el botón dice "apagar", no "perder tres años de ventas".
   */
  function apagar() {
    neg().activo = false;
    guardar();
  }

  function guardarPerfil(datos) {
    const p = neg().perfil;
    ['nombre', 'rubro', 'rut', 'telefono', 'correo', 'direccion', 'mensaje', 'emoji', 'color']
      .forEach(campo => { if (datos[campo] !== undefined) p[campo] = texto(datos[campo]); });
    if (!p.nombre) throw new Error('¿Cómo se llama tu negocio?');
    guardar();
    return p;
  }

  function guardarAjustes(datos) {
    const a = neg().ajustes;
    if (datos.diasCotizacion !== undefined) {
      a.diasCotizacion = Math.max(1, Math.min(365, entero(datos.diasCotizacion) || 15));
    }
    if (datos.avisarStockBajo !== undefined) a.avisarStockBajo = Boolean(datos.avisarStockBajo);
    // El IVA (esquema 8): el documento que viene marcado y si es exento.
    if (datos.documentoHabitual !== undefined && DOCUMENTOS.includes(datos.documentoHabitual)) {
      a.documentoHabitual = datos.documentoHabitual;
    }
    if (datos.exentoIva !== undefined) a.exentoIva = Boolean(datos.exentoIva);
    if (datos.diaF29 !== undefined) a.diaF29 = Number(datos.diaF29) === 12 ? 12 : 20;
    // El costeo (esquema 12).
    if (datos.margenObjetivo !== undefined) {
      const m = entero(datos.margenObjetivo);
      if (m < 1 || m > 95) throw new Error('El margen objetivo va entre 1 % y 95 %.');
      a.margenObjetivo = m;
    }
    if (datos.baseCif !== undefined) a.baseCif = datos.baseCif === 'mpd' ? 'mpd' : 'unidades';
    if (datos.descontarInsumos !== undefined) a.descontarInsumos = Boolean(datos.descontarInsumos);
    if (datos.catalogo) {
      if (datos.catalogo.whatsapp !== undefined) a.catalogo.whatsapp = texto(datos.catalogo.whatsapp);
      if (datos.catalogo.mostrarPrecios !== undefined) a.catalogo.mostrarPrecios = Boolean(datos.catalogo.mostrarPrecios);
      if (datos.catalogo.mostrarStock !== undefined) a.catalogo.mostrarStock = Boolean(datos.catalogo.mostrarStock);
    }
    guardar();
    return a;
  }

  /* ---------------- El folio ----------------
     Un número correlativo por documento. Sube solo cuando el
     documento se crea de verdad, nunca al abrir el formulario:
     si subiera al abrirlo, cada vez que alguien se arrepiente
     quedaría un hueco en la numeración que después nadie sabe
     explicarle al SII.                                          */

  function siguienteFolio(cual) {
    const a = neg().ajustes;
    const llave = { venta: 'folioVenta', cotizacion: 'folioCotizacion', compra: 'folioCompra' }[cual];
    const numero = Math.max(1, entero(a[llave]) || 1);
    a[llave] = numero + 1;
    return numero;
  }

  /* ---------------- Productos ---------------- */

  const productos = (incluirArchivados) =>
    neg().productos.filter(p => incluirArchivados || p.activo !== false);

  const productoPorId = id => neg().productos.find(p => p.id === id) || null;

  /**
   * Un producto nuevo.
   * 'stockInicial' no se guarda como número suelto: se anota como la
   * primera entrada del libro de existencias, para que el stock de
   * hoy siempre se pueda explicar sumando el libro.
   */
  function agregarProducto(datos) {
    const nombre = texto(datos.nombre);
    if (!nombre) throw new Error('Ponle un nombre al producto.');

    const producto = {
      id: Esquema.nuevoId(),
      nombre,
      sku: texto(datos.sku),
      descripcion: texto(datos.descripcion),
      categoria: texto(datos.categoria),
      precio: entero(datos.precio),
      // El precio por mayor es opcional: 0 quiere decir que el producto
      // se vende a un solo precio, como siempre.
      precioMayor: entero(datos.precioMayor),
      // Desde cuántas unidades se cobra por mayor sin que nadie lo
      // elija. 0 = no hay mínimo y el precio por mayor se elige a mano.
      mayorDesde: cantidad(datos.mayorDesde),
      costo: entero(datos.costo),
      unidad: texto(datos.unidad) || 'unidad',
      controlaStock: datos.controlaStock !== false,
      stockMinimo: cantidad(datos.stockMinimo),
      // Solo las fichas de las fotos. El archivo vive en IndexedDB
      // (regla 12): una foto de producto pesa lo mismo que una boleta.
      fotos: Array.isArray(datos.fotos) ? datos.fotos : [],
      variantes: [],
      enCatalogo: datos.enCatalogo !== false,
      activo: true,
      creado: Fechas.hoyISO(),
    };
    neg().productos.push(producto);

    const inicial = cantidad(datos.stockInicial);
    if (producto.controlaStock && inicial > 0) {
      anotarStock(producto.id, null, inicial, 'inicial', null);
    }
    guardar();
    return producto;
  }

  function editarProducto(id, datos) {
    const p = productoPorId(id);
    if (!p) return null;
    if (datos.nombre !== undefined) {
      const nombre = texto(datos.nombre);
      if (!nombre) throw new Error('Ponle un nombre al producto.');
      p.nombre = nombre;
    }
    ['sku', 'descripcion', 'categoria', 'unidad'].forEach(c => {
      if (datos[c] !== undefined) p[c] = texto(datos[c]);
    });
    if (datos.precio !== undefined) p.precio = entero(datos.precio);
    if (datos.precioMayor !== undefined) p.precioMayor = entero(datos.precioMayor);
    if (datos.mayorDesde !== undefined) p.mayorDesde = cantidad(datos.mayorDesde);
    if (datos.costo !== undefined) p.costo = entero(datos.costo);
    if (datos.stockMinimo !== undefined) p.stockMinimo = cantidad(datos.stockMinimo);
    if (datos.controlaStock !== undefined) p.controlaStock = Boolean(datos.controlaStock);
    if (datos.enCatalogo !== undefined) p.enCatalogo = Boolean(datos.enCatalogo);
    if (Array.isArray(datos.fotos)) p.fotos = datos.fotos;
    guardar();
    return p;
  }

  /** Guardar un producto que ya no vendes sin borrar su historia de ventas. */
  function archivarProducto(id) {
    const p = productoPorId(id);
    if (!p) return null;
    p.activo = false;
    guardar();
    return p;
  }

  function reactivarProducto(id) {
    const p = productoPorId(id);
    if (!p) return null;
    p.activo = true;
    guardar();
    return p;
  }

  /** Cuántas ventas lo mencionan. Sirve para avisar antes de borrar. */
  function ventasDeProducto(id) {
    return neg().ventas.filter(v => (v.lineas || []).some(l => l.productoId === id)).length;
  }

  /**
   * Borrar de verdad. Solo se permite si nunca se vendió: si ya se
   * vendió, borrarlo dejaría ventas antiguas apuntando al vacío y los
   * totales de meses cerrados cambiarían solos. En ese caso se archiva.
   */
  function borrarProducto(id) {
    if (ventasDeProducto(id) > 0) {
      throw new Error('Este producto ya tiene ventas. Archívalo en vez de borrarlo, así tus meses anteriores no cambian.');
    }
    const n = neg();
    n.productos = n.productos.filter(p => p.id !== id);
    n.stock = n.stock.filter(m => m.productoId !== id);
    guardar();
  }

  /* ---------------- Variantes ----------------
     Talla, color, sabor. Cada una lleva su propio SKU, precio,
     costo y existencias. Un producto con variantes no lleva stock
     propio: si lo llevara habría dos números para lo mismo y algún
     día no calzarían.                                            */

  function agregarVariante(productoId, { nombre, sku, precio, precioMayor, costo, stockInicial }) {
    const p = productoPorId(productoId);
    if (!p) throw new Error('Ese producto ya no está.');
    const limpio = texto(nombre);
    if (!limpio) throw new Error('Ponle un nombre a la variante. Por ejemplo: talla M, o rojo.');

    const variante = {
      id: Esquema.nuevoId(),
      nombre: limpio,
      sku: texto(sku),
      precio: precio === undefined || precio === '' ? p.precio : entero(precio),
      precioMayor: precioMayor === undefined || precioMayor === '' ? entero(p.precioMayor) : entero(precioMayor),
      costo:  costo  === undefined || costo  === '' ? p.costo  : entero(costo),
    };
    p.variantes.push(variante);

    const inicial = cantidad(stockInicial);
    if (p.controlaStock && inicial > 0) anotarStock(p.id, variante.id, inicial, 'inicial', null);
    guardar();
    return variante;
  }

  function editarVariante(productoId, varianteId, datos) {
    const p = productoPorId(productoId);
    if (!p) return null;
    const v = p.variantes.find(x => x.id === varianteId);
    if (!v) return null;
    if (datos.nombre !== undefined) {
      const limpio = texto(datos.nombre);
      if (!limpio) throw new Error('Ponle un nombre a la variante.');
      v.nombre = limpio;
    }
    if (datos.sku !== undefined) v.sku = texto(datos.sku);
    if (datos.precio !== undefined) v.precio = entero(datos.precio);
    if (datos.precioMayor !== undefined) v.precioMayor = entero(datos.precioMayor);
    if (datos.costo !== undefined) v.costo = entero(datos.costo);
    guardar();
    return v;
  }

  function borrarVariante(productoId, varianteId) {
    const p = productoPorId(productoId);
    if (!p) return;
    const vendida = neg().ventas.some(v =>
      (v.lineas || []).some(l => l.varianteId === varianteId));
    if (vendida) {
      throw new Error('Esa variante ya se vendió. Déjala en cero en vez de borrarla, así tus ventas anteriores siguen cuadrando.');
    }
    p.variantes = p.variantes.filter(x => x.id !== varianteId);
    neg().stock = neg().stock.filter(m => m.varianteId !== varianteId);
    guardar();
  }

  /* ---------------- Existencias ---------------- */

  /** Anota una entrada o salida en el libro. No guarda: guarda quien llama. */
  /** Lo mismo, para un insumo: el mismo libro, con insumoId en vez de productoId. */
  function anotarStockDeInsumo(insumoId, cuanto, motivo, referencia, fecha) {
    neg().stock.push({
      id: Esquema.nuevoId(),
      fecha: fecha || Fechas.hoyISO(),
      insumoId,
      cantidad: cantidad(cuanto),
      motivo: motivo || 'ajuste',
      referencia: referencia || null,
      creado: new Date().toISOString(),
    });
  }

  function anotarStock(productoId, varianteId, cuanto, motivo, referencia, fecha) {
    neg().stock.push({
      id: Esquema.nuevoId(),
      fecha: fecha || Fechas.hoyISO(),
      productoId,
      varianteId: varianteId || null,
      cantidad: cantidad(cuanto),
      motivo: motivo || 'ajuste',
      referencia: referencia || null,
      creado: new Date().toISOString(),
    });
  }

  /** Entrada o salida a mano: reposición, merma, devolución, regalo. */
  function moverStock({ productoId, varianteId, cantidad: cuanto, motivo, fecha }) {
    const p = productoPorId(productoId);
    if (!p) throw new Error('Ese producto ya no está.');
    if (!p.controlaStock) throw new Error('Este producto no lleva existencias. Enciéndele el control de stock si quieres contarlo.');
    const delta = cantidad(cuanto);
    if (delta === 0) throw new Error('Escribe cuántas unidades entraron o salieron.');
    const antes = Negocio.stockDe(neg(), productoId, varianteId || null);
    anotarStock(productoId, varianteId, delta, motivo || 'ajuste', null, fecha);
    anotar('stock', llaveStock(productoId, varianteId), 'ajuste', {
      antes: { existencias: antes }, despues: { existencias: cantidad(antes + delta) },
      motivo: texto(motivo), resumen: { producto: p.nombre },
    });
    guardar();
  }

  /**
   * "Hice el inventario y hay 14". Guarda la DIFERENCIA, no el número
   * final, para no romper la regla de que el stock siempre sale del
   * libro. El motivo queda como 'conteo' y así después se puede ver
   * cuánto se perdió entre conteo y conteo.
   */
  function fijarStock({ productoId, varianteId, hay, fecha }) {
    const p = productoPorId(productoId);
    if (!p) throw new Error('Ese producto ya no está.');
    const actual = Negocio.stockDe(neg(), productoId, varianteId || null);
    const delta = cantidad(hay) - actual;
    if (delta === 0) return 0;
    anotarStock(productoId, varianteId, delta, 'conteo', null, fecha);
    anotar('stock', llaveStock(productoId, varianteId), 'conteo', {
      antes: { existencias: actual }, despues: { existencias: cantidad(hay) },
      resumen: { producto: p.nombre },
    });
    guardar();
    return delta;
  }

  /** El registro de bitácora de una existencia: producto, o producto y variante. */
  const llaveStock = (productoId, varianteId) => varianteId ? `${productoId}::${varianteId}` : String(productoId);

  /* ---------------- Gente: clientes, proveedores y empleados ----------------
     Los tres tienen la misma forma, así que comparten el mismo par de
     funciones. Escribir tres veces lo mismo es tres veces la
     oportunidad de que una quede distinta.                          */

  const CAMPOS_FICHA = ['nombre', 'rut', 'telefono', 'correo', 'direccion', 'nota'];

  /* Lo que el costeo necesita de cada persona del equipo (esquema 12):
     qué papel cumple (quien HACE el producto es mano de obra directa;
     quien reparte es gasto de distribución) y cómo se le paga. 'sueldo'
     es el monto: al mes, al día o por unidad, según 'pago'. */
  const ROLES_COSTO = ['mod', 'moi', 'venta', 'admin'];
  const PAGOS = ['mensual', 'por_dia', 'por_unidad'];
  function datosDeCosto(datos, previo) {
    const r = {};
    if (datos.rolCosto !== undefined) r.rolCosto = ROLES_COSTO.includes(datos.rolCosto) ? datos.rolCosto : null;
    if (datos.pago !== undefined) r.pago = PAGOS.includes(datos.pago) ? datos.pago : 'mensual';
    const horas = v => Math.max(0, Math.min(168, Math.round((Number(v) || 0) * 10) / 10));
    if (datos.horasSemana !== undefined) r.horasSemana = horas(datos.horasSemana);
    if (datos.diasSemana !== undefined) r.diasSemana = Math.max(0, Math.min(7, entero(datos.diasSemana)));
    return r;
  }

  function agregarFicha(lista, datos, comoSeLlama) {
    const nombre = texto(datos.nombre);
    if (!nombre) throw new Error(`Ponle un nombre ${comoSeLlama}.`);
    const ficha = { id: Esquema.nuevoId(), creado: Fechas.hoyISO() };
    CAMPOS_FICHA.forEach(c => { ficha[c] = texto(datos[c]); });
    ficha.nombre = nombre;
    if (lista === 'empleados') {
      ficha.rol = texto(datos.rol);
      ficha.sueldo = entero(datos.sueldo);
      ficha.activo = true;
      Object.assign(ficha, datosDeCosto(datos, {}));
    }
    neg()[lista].push(ficha);
    guardar();
    return ficha;
  }

  function editarFicha(lista, id, datos) {
    const f = neg()[lista].find(x => x.id === id);
    if (!f) return null;
    CAMPOS_FICHA.forEach(c => { if (datos[c] !== undefined) f[c] = texto(datos[c]); });
    if (!f.nombre) throw new Error('El nombre no puede quedar vacío.');
    if (lista === 'empleados') {
      if (datos.rol !== undefined) f.rol = texto(datos.rol);
      if (datos.sueldo !== undefined) f.sueldo = entero(datos.sueldo);
      if (datos.activo !== undefined) f.activo = Boolean(datos.activo);
      Object.assign(f, datosDeCosto(datos, f));
    }
    guardar();
    return f;
  }

  /** Cuántos documentos la mencionan. Sirve para avisar antes de borrar. */
  function usosDeFicha(lista, id) {
    const n = neg();
    if (lista === 'clientes') {
      return n.ventas.filter(v => v.clienteId === id).length +
             n.cotizaciones.filter(c => c.clienteId === id).length;
    }
    if (lista === 'proveedores') return n.compras.filter(c => c.proveedorId === id).length;
    return n.ventas.filter(v => v.empleadoId === id).length;
  }

  /**
   * Borrar una ficha no borra sus documentos: los suelta.
   * Una venta sin cliente sigue siendo una venta y su plata sigue
   * contando. Borrar la venta junto con el cliente cambiaría los
   * totales de meses ya cerrados.
   */
  function borrarFicha(lista, id) {
    const n = neg();
    n[lista] = n[lista].filter(x => x.id !== id);
    const campo = { clientes: 'clienteId', proveedores: 'proveedorId', empleados: 'empleadoId' }[lista];
    ['ventas', 'compras', 'cotizaciones'].forEach(donde => {
      n[donde].forEach(d => { if (d[campo] === id) d[campo] = null; });
    });
    guardar();
  }

  const fichaPorId = (lista, id) => neg()[lista].find(x => x.id === id) || null;
  const nombreDeFicha = (lista, id) => {
    const f = fichaPorId(lista, id);
    return f ? f.nombre : '';
  };

  /* ---------------- Precio al detalle y por mayor ----------------
     Algunos productos se venden a dos precios: al detalle (el de
     siempre) y por mayor. El precio por mayor es opcional; 0 o vacío
     quiere decir que no tiene. Una variante sin el suyo usa el del
     producto. Si el producto dice desde cuántas unidades va el precio
     por mayor (mayorDesde), llevar esa cantidad o más lo aplica solo. */

  /** ¿Esta cantidad ya alcanza para el precio por mayor sin elegirlo? */
  function llegaAMayor(p, v, cuantas) {
    const desde = p ? cantidad(p.mayorDesde) : 0;
    return desde > 0 && precioMayorDe(p, v) > 0 && cantidad(cuantas) >= desde;
  }

  function precioMayorDe(p, v) {
    if (v && entero(v.precioMayor) > 0) return entero(v.precioMayor);
    return p ? entero(p.precioMayor) : 0;
  }

  function precioDe(p, v, mayor) {
    const detalle = entero(v ? v.precio : (p ? p.precio : 0));
    const porMayor = mayor ? precioMayorDe(p, v) : 0;
    return porMayor > 0 ? porMayor : detalle;
  }

  /* ---------------- Ventas ---------------- */

  /**
   * Deja las líneas listas: completa el nombre y el costo desde el
   * producto para que la venta quede FOTOGRAFIADA. Si mañana subes el
   * precio o cambias el nombre, la venta de ayer no puede cambiar
   * sola: eso es lo que hace que un mes cerrado siga cuadrando el
   * año que viene.
   */
  function prepararLineas(lineas) {
    const listas = (lineas || []).map(l => {
      const p = productoPorId(l.productoId);
      const v = p && l.varianteId ? (p.variantes || []).find(x => x.id === l.varianteId) : null;
      const nombre = texto(l.nombre) ||
        (p ? (v ? `${p.nombre} — ${v.nombre}` : p.nombre) : 'Producto');
      // Por mayor solo si el producto tiene ese precio: sin él, la línea
      // se vende al detalle aunque alguien haya pedido mayor. Si nadie
      // dijo nada, decide la cantidad (mayorDesde).
      const mayor = l.mayor === undefined
        ? llegaAMayor(p, v, l.cantidad)
        : Boolean(l.mayor) && precioMayorDe(p, v) > 0;
      const precio = l.precio !== undefined && l.precio !== ''
        ? entero(l.precio) : precioDe(p, v, mayor);
      // Con receta, el costo es el de la receta hoy (materia prima + mano
      // de obra) y se guarda su desglose; los indirectos se suman al cierre.
      const foto = p && !v && p.receta && (l.costo === undefined || l.costo === '')
        && typeof DatosCosteo !== 'undefined' ? DatosCosteo.costoParaVender(p.id) : null;
      const costo = foto ? foto.costo
        : l.costo !== undefined && l.costo !== ''
          ? entero(l.costo) : entero(v ? v.costo : (p ? p.costo : 0));
      const linea = {
        productoId: l.productoId || null,
        varianteId: l.varianteId || null,
        nombre,
        cantidad: cantidad(l.cantidad),
        precio,
        costo,
      };
      // Queda anotado: el contador ve por qué esa venta salió más barata.
      if (mayor) linea.mayor = true;
      if (foto) linea.costeo = { mpd: foto.costeo.mpd, mod: foto.costeo.mod };
      return linea;
    }).filter(l => l.cantidad > 0);

    if (!listas.length) throw new Error('Agrega al menos un producto.');
    return listas;
  }

  /**
   * Registra una venta y descuenta las existencias en el mismo acto.
   *
   * El estado 'fiada' no es un adorno: una venta fiada ya vendió, pero
   * su plata todavía no entró. Los dos números viven separados en el
   * resumen del mes (ver core/negocio.js) justo por eso.
   */
  function registrarVenta(datos) {
    const lineas = prepararLineas(datos.lineas);
    const fecha = datos.fecha || Fechas.hoyISO();
    const estado = ['pagada', 'fiada'].includes(datos.estado) ? datos.estado : 'pagada';

    const borrador = { lineas, descuento: entero(datos.descuento) };
    const total = Negocio.totalDe(borrador);
    // Una venta pagada está pagada completa; una fiada lleva el abono
    // que le hayan dejado, y nunca más que el total.
    const pagado = estado === 'pagada'
      ? total
      : Math.min(total, entero(datos.pagado));

    const venta = {
      id: Esquema.nuevoId(),
      folio: siguienteFolio('venta'),
      fecha,
      clienteId: datos.clienteId || null,
      empleadoId: datos.empleadoId || null,
      lineas,
      descuento: Math.min(entero(datos.descuento), Negocio.sumaDeLineas(lineas)),
      medioPago: texto(datos.medioPago) || (estado === 'fiada' ? 'fiado' : 'efectivo'),
      documento: documentoDe(datos.documento),
      estado,
      pagado,
      nota: texto(datos.nota),
      adjuntos: Array.isArray(datos.adjuntos) ? datos.adjuntos : [],
      creado: new Date().toISOString(),
    };
    neg().ventas.push(venta);
    anotar('venta', venta.id, 'crear', {
      resumen: { folio: venta.folio, total },
    });

    // Y sale de la bodega. Solo lo que lleva existencias: un servicio no.
    lineas.forEach(l => {
      const p = productoPorId(l.productoId);
      if (p && p.controlaStock) {
        anotarStock(l.productoId, l.varianteId, -l.cantidad, 'venta', venta.id, fecha);
      }
    });

    guardar();
    // Los respaldos se guardaron sueltos mientras se llenaba el
    // formulario, sin dueño. Recién ahora sabemos de quién son, y sin
    // eso "borrar la venta" no sabría qué foto borrar.
    if (typeof Adjuntos !== 'undefined') {
      venta.adjuntos.forEach(a => Adjuntos.asignarMovimiento(a.id, venta.id));
    }
    return venta;
  }

  const ventaPorId = id => neg().ventas.find(v => v.id === id) || null;

  /** Un abono de una venta fiada. Cuando se completa, queda pagada. */
  function abonarAVenta(id, monto) {
    const v = ventaPorId(id);
    if (!v) return null;
    if (v.estado === 'anulada') throw new Error('Esa venta está anulada.');
    const abono = entero(monto);
    if (abono <= 0) throw new Error('El abono tiene que ser mayor que cero.');
    const total = Negocio.totalDe(v);
    const antes = { pagado: entero(v.pagado), estado: v.estado };
    v.pagado = Math.min(total, entero(v.pagado) + abono);
    if (v.pagado >= total) v.estado = 'pagada';
    anotar('venta', v.id, 'abonar', {
      ...Bitacora.diferencias(antes, { pagado: v.pagado, estado: v.estado }),
      resumen: { folio: v.folio, abono },
    });
    guardar();
    return v;
  }

  /**
   * Anular no borra: deja la venta a la vista, marcada, y devuelve la
   * mercadería a la bodega. Borrarla dejaría un hueco en los folios y
   * ninguna forma de explicar qué pasó con esa venta que alguien vio.
   * Pide un motivo, que queda en la bitácora (regla 19).
   */
  function anularVenta(id, motivo) {
    const v = ventaPorId(id);
    if (!v) return null;
    if (v.estado === 'anulada') return v;
    const porQue = motivoDe(motivo);
    const antes = { estado: v.estado, pagado: entero(v.pagado) };
    v.estado = 'anulada';
    v.pagado = 0;
    v.anulada = Fechas.hoyISO();
    v.motivoAnulacion = porQue;
    anotar('venta', v.id, 'anular', {
      ...Bitacora.diferencias(antes, { estado: v.estado, pagado: 0 }),
      motivo: porQue,
      resumen: { folio: v.folio, total: Negocio.totalDe(v), documento: v.documento },
    });
    v.lineas.forEach(l => {
      const p = productoPorId(l.productoId);
      if (p && p.controlaStock) {
        anotarStock(l.productoId, l.varianteId, l.cantidad, 'anulacion', v.id);
      }
    });
    guardar();
    return v;
  }

  /* ---------------- Compras y gastos del negocio ---------------- */

  /**
   * Un gasto del negocio. Si trae líneas, además entra a la bodega:
   * es la forma normal de reponer.
   *
   * Ojo: esto NO es un gasto tuyo. No baja tu sueldo libre. Es plata
   * del negocio comprando cosas del negocio.
   */
  /* El costeo (esquema 12). Las clases y el comportamiento de un gasto
     viven también en core/costeo.js; están repetidas acá porque esta
     puerta existe desde el arranque y costeo.js llega con la pestaña. */
  const CLASES_COSTO = ['mpi', 'moi', 'cif_otro', 'distribucion', 'administracion', 'financiero', 'mod', 'inventario'];
  const claseCostoDe = v => (CLASES_COSTO.includes(v) ? v : null);
  const comportamientoDe = v => (v === 'fijo' || v === 'variable' ? v : null);
  const recurrenteDe = r => (r && r.cadaMes
    ? { cadaMes: true, dia: Math.max(1, Math.min(31, entero(r.dia) || 1)) }
    : null);

  /**
   * Las líneas de una compra de insumos: { insumoId, nombre, cantidad,
   * unidadCompra, total }. 'total' es lo que dice la boleta por esa línea
   * (con IVA si lo trae); el neto lo saca core/costeo.js. La cantidad va
   * en la unidad en que se compró (2 kg), y el motor la pasa a la de uso.
   */
  function prepararLineasDeInsumo(lineas) {
    const insumos = neg().insumos || [];
    const listas = (lineas || []).map(l => {
      const ins = insumos.find(i => i.id === l.insumoId);
      if (!ins) throw new Error('Ese insumo ya no está.');
      return {
        insumoId: ins.id,
        nombre: ins.nombre,
        cantidad: cantidad(l.cantidad),
        unidadCompra: texto(l.unidadCompra) || ins.unidad,
        total: entero(l.total),
      };
    }).filter(l => l.cantidad > 0 && l.total > 0);
    if (!listas.length) throw new Error('Escribe cuánto compraste y cuánto pagaste.');
    return listas;
  }

  function registrarCompra(datos) {
    const fecha = datos.fecha || Fechas.hoyISO();
    const deInsumos = Array.isArray(datos.lineasInsumo) && datos.lineasInsumo.length;
    const lineas = deInsumos
      ? prepararLineasDeInsumo(datos.lineasInsumo)
      : Array.isArray(datos.lineas) && datos.lineas.length
        ? prepararLineas(datos.lineas.map(l => ({ ...l, precio: l.precio !== undefined ? l.precio : l.costo })))
        : [];

    // Si hay líneas, el monto sale de ellas; si no, del campo escrito.
    const monto = deInsumos
      ? lineas.reduce((t, l) => t + l.total, 0)
      : lineas.length
        ? lineas.reduce((t, l) => t + Math.round(l.cantidad * l.precio), 0)
        : entero(datos.monto);
    if (monto <= 0) throw new Error('¿Cuánto te costó? Escribe un monto mayor que cero.');

    const documento = documentoDe(datos.documento);
    const ivaFactura = ivaFacturaDe(documento, datos.ivaFactura, monto);

    const compra = {
      id: Esquema.nuevoId(),
      folio: siguienteFolio('compra'),
      fecha,
      proveedorId: datos.proveedorId || null,
      categoria: texto(datos.categoria) || (deInsumos ? 'insumos' : 'mercaderia'),
      descripcion: texto(datos.descripcion),
      lineas,
      monto,
      documento,
      ivaFactura,
      // El costeo (esquema 12). null = sin clasificar: el motor lo informa.
      claseCosto: claseCostoDe(datos.claseCosto),
      comportamiento: comportamientoDe(datos.comportamiento),
      recurrente: recurrenteDe(datos.recurrente),
      recurrenteDe: datos.recurrenteDe ? texto(datos.recurrenteDe) : null,
      medioPago: texto(datos.medioPago) || 'efectivo',
      nota: texto(datos.nota),
      adjuntos: Array.isArray(datos.adjuntos) ? datos.adjuntos : [],
      estado: 'vigente',
      creado: new Date().toISOString(),
    };
    neg().compras.push(compra);
    anotar('compra', compra.id, 'crear', {
      resumen: { folio: compra.folio, total: monto },
    });

    // Los insumos entran a su propio libro de bodega, en la unidad de uso.
    if (deInsumos) {
      lineas.forEach(l => {
        const ins = neg().insumos.find(i => i.id === l.insumoId);
        const enUso = typeof Costeo !== 'undefined'
          ? Costeo.convertir(l.cantidad, l.unidadCompra, ins.unidad) : null;
        if (enUso) anotarStockDeInsumo(l.insumoId, enUso, 'compra', compra.id, fecha);
      });
    }

    if (!deInsumos) lineas.forEach(l => {
      const p = productoPorId(l.productoId);
      if (p && p.controlaStock) {
        anotarStock(l.productoId, l.varianteId, l.cantidad, 'compra', compra.id, fecha);
        // Reponer a otro precio actualiza lo que te cuesta hoy. Las
        // ventas anteriores no se tocan: ya quedaron fotografiadas.
        if (l.precio > 0) {
          if (l.varianteId) {
            const v = (p.variantes || []).find(x => x.id === l.varianteId);
            if (v) v.costo = l.precio;
          } else {
            p.costo = l.precio;
          }
        }
      }
    });

    guardar();
    if (typeof Adjuntos !== 'undefined') {
      compra.adjuntos.forEach(a => Adjuntos.asignarMovimiento(a.id, compra.id));
    }
    return compra;
  }

  const compraPorId = id => neg().compras.find(c => c.id === id) || null;

  /**
   * Un gasto ya NO se borra: se anula con un motivo (regla 19). Queda a
   * la vista, tachado, deja de contar en la caja y en el IVA, y lo que
   * había entrado a la bodega con él vuelve a salir. Su respaldo (la
   * foto de la factura) se queda: también es parte del registro.
   * Anular dos veces no hace nada la segunda.
   */
  function anularCompra(id, motivo) {
    const c = compraPorId(id);
    if (!c) return null;
    if (c.estado === 'anulada') return c;
    const porQue = motivoDe(motivo);
    (c.lineas || []).forEach(l => {
      const p = productoPorId(l.productoId);
      if (p && p.controlaStock) anotarStock(l.productoId, l.varianteId, -l.cantidad, 'anulacion', c.id);
    });
    // Lo que entró de insumos con esta compra vuelve a salir, tal cual entró.
    (neg().stock || [])
      .filter(m => m.insumoId && m.referencia === c.id && m.motivo === 'compra')
      .forEach(m => anotarStockDeInsumo(m.insumoId, -m.cantidad, 'anulacion', c.id));
    const antes = { estado: c.estado || 'vigente' };
    c.estado = 'anulada';
    c.anulada = Fechas.hoyISO();
    c.motivoAnulacion = porQue;
    anotar('compra', c.id, 'anular', {
      ...Bitacora.diferencias(antes, { estado: 'anulada' }),
      motivo: porQue,
      resumen: { folio: c.folio, total: entero(c.monto), documento: c.documento },
    });
    guardar();
    return c;
  }

  /**
   * Cambia cómo se costea un gasto ya anotado: su clase, si es fijo o
   * variable, y si se repite cada mes. No toca la plata ni el documento,
   * pero cambia el estado de resultados, así que queda en la bitácora
   * (regla 19) con lo que era antes.
   */
  function cambiarCosteoDeCompra(id, datos) {
    const c = compraPorId(id);
    if (!c) throw new Error('Ese gasto ya no está.');
    const antes = { claseCosto: c.claseCosto || null, comportamiento: c.comportamiento || null,
                    recurrente: c.recurrente || null };
    const despues = { ...antes };
    if (datos.claseCosto !== undefined) despues.claseCosto = claseCostoDe(datos.claseCosto);
    if (datos.comportamiento !== undefined) despues.comportamiento = comportamientoDe(datos.comportamiento);
    if (datos.recurrente !== undefined) despues.recurrente = recurrenteDe(datos.recurrente);
    if (JSON.stringify(antes) === JSON.stringify(despues)) return c;
    Object.assign(c, despues);
    anotar('compra', c.id, 'clasificar', {
      ...Bitacora.diferencias(antes, despues),
      resumen: { folio: c.folio, total: entero(c.monto) },
    });
    guardar();
    return c;
  }

  /**
   * Le cuelga uno o más respaldos (foto o PDF) a una venta o un gasto ya
   * anotado. Se puede también si está anulado: el papel es parte del
   * registro. Los respaldos no se quitan después (regla 19): si fue el
   * equivocado, se adjunta el correcto y los dos quedan anotados.
   * La bitácora guarda solo el nombre del archivo, no el archivo.
   */
  function adjuntar(cual, id, fichas) {
    const x = cual === 'venta' ? ventaPorId(id) : cual === 'compra' ? compraPorId(id) : null;
    if (!x) throw new Error('Ese registro ya no está.');
    const nuevas = (Array.isArray(fichas) ? fichas : []).filter(f => f && f.id);
    if (!nuevas.length) return x;
    if (!Array.isArray(x.adjuntos)) x.adjuntos = [];
    x.adjuntos.push(...nuevas);
    anotar(cual, x.id, 'adjuntar', {
      resumen: {
        folio: x.folio,
        total: cual === 'venta' ? Negocio.totalDe(x) : entero(x.monto),
        archivos: nuevas.map(f => String(f.nombre || 'archivo').slice(0, 80)),
      },
    });
    cerrarPendientesDe(x.id);   // G5: llegó el papel que pedía el contador
    guardar();
    if (typeof Adjuntos !== 'undefined') nuevas.forEach(f => Adjuntos.asignarMovimiento(f.id, x.id));
    return x;
  }

  /* ---------------- Los pendientes del contador (G5) ----------------
     Lo que pidió el contador, anotado por el emprendedor (el contador no
     entra a la app). Si va amarrado a una venta o gasto, se cierra solo
     cuando ese registro recibe su papel (ver adjuntar). No se borran:
     quedan resueltos, con su fecha.                                   */

  function anotarPendiente({ texto: que, cual, registroId }) {
    const t = texto(que).slice(0, 200);
    if (!t) throw new Error('¿Qué te pidió tu contador? Escríbelo en una línea.');
    let amarre = null;
    if (registroId) {
      if (cual !== 'venta' && cual !== 'compra') throw new Error('Ese pendiente no se entiende.');
      const x = cual === 'venta' ? ventaPorId(registroId) : compraPorId(registroId);
      if (!x) throw new Error('Ese registro ya no está.');
      amarre = { cual, registroId: x.id };
    }
    const n = neg();
    if (!Array.isArray(n.pendientes)) n.pendientes = [];
    const p = {
      id: Esquema.nuevoId(),
      texto: t,
      ...(amarre || {}),
      estado: 'abierto',
      creado: Fechas.hoyISO(),
      resuelto: null,
      comoSeResolvio: null,
    };
    n.pendientes = [...n.pendientes, p];
    guardar();
    return p;
  }

  /** Marca un pendiente como resuelto. `como`: 'a mano' o 'se adjuntó el papel'. */
  function resolverPendiente(id, como) {
    const p = (neg().pendientes || []).find(x => x.id === id);
    if (!p) throw new Error('Ese pendiente ya no está.');
    if (p.estado === 'resuelto') return p;
    p.estado = 'resuelto';
    p.resuelto = Fechas.hoyISO();
    p.comoSeResolvio = como === 'papel' ? 'papel' : 'a mano';
    guardar();
    return p;
  }

  /** Los pendientes abiertos amarrados a ese registro se cierran: llegó el papel. */
  function cerrarPendientesDe(registroId) {
    (neg().pendientes || [])
      .filter(p => p.estado === 'abierto' && p.registroId === registroId)
      .forEach(p => { p.estado = 'resuelto'; p.resuelto = Fechas.hoyISO(); p.comoSeResolvio = 'papel'; });
  }

  /* ---------------- El cierre de mes (G4) ----------------
     Cada vez que se le manda un mes al contador queda un envío con su
     huella (core/cierre.js la calcula; acá solo se guarda). La lista
     solo crece: mandar la corrección de un mes es un envío más.      */

  function registrarEnvio({ periodo, huella, ventas, compras }) {
    if (!/^\d{4}-\d{2}$/.test(String(periodo))) throw new Error('El mes del envío no se entiende.');
    if (!/^[0-9a-f]{64}$/.test(String(huella))) throw new Error('La huella del envío no se entiende.');
    const n = neg();
    if (!Array.isArray(n.envios)) n.envios = [];
    const envio = {
      id: Esquema.nuevoId(),
      periodo: String(periodo),
      momento: new Date().toISOString(),
      huella: String(huella),
      numero: n.envios.filter(e => e.periodo === periodo).length + 1,
      ventas: entero(ventas),
      compras: entero(compras),
    };
    n.envios = [...n.envios, envio];
    guardar();
    return envio;
  }

  /**
   * Corrige el documento de una venta o compra ya anotada. Sirve sobre
   * todo para las de antes del esquema 8, que quedaron "sin tipo
   * anotado". No toca montos, bodega ni caja: solo qué papel se usó.
   * En una compra que deja de ser factura, el IVA escrito se borra.
   */
  function cambiarDocumento(cual, id, documento, ivaEscrito) {
    if (!DOCUMENTOS.includes(documento)) throw new Error('Elige boleta, factura o sin documento.');
    const x = cual === 'venta' ? ventaPorId(id) : cual === 'compra' ? compraPorId(id) : null;
    if (!x) throw new Error('Ese registro ya no está.');
    // El IVA nuevo se calcula ANTES de tocar nada: si es inválido, el
    // registro queda como estaba y la bitácora no anota un cambio a medias.
    const ivaNuevo = cual === 'compra' ? ivaFacturaDe(documento, ivaEscrito, entero(x.monto)) : undefined;
    const antes = cual === 'compra'
      ? { documento: x.documento === undefined ? null : x.documento, ivaFactura: x.ivaFactura === undefined ? null : x.ivaFactura }
      : { documento: x.documento === undefined ? null : x.documento };
    x.documento = documento;
    if (cual === 'compra') x.ivaFactura = ivaNuevo;
    const despues = cual === 'compra' ? { documento, ivaFactura: ivaNuevo } : { documento };
    const dif = Bitacora.diferencias(antes, despues);
    // Elegir el mismo documento que ya tenía no es un cambio: no se anota.
    if (Bitacora.hayCambios(dif)) {
      anotar(cual, x.id, 'documento', {
        ...dif,
        resumen: { folio: x.folio, total: cual === 'venta' ? Negocio.totalDe(x) : entero(x.monto) },
      });
    }
    guardar();
    return x;
  }

  /* ---------------- Cotizaciones ----------------
     Una cotización es una venta que todavía no pasa: no toca la
     bodega ni la caja hasta que el cliente dice que sí.          */

  function guardarCotizacion(datos, id) {
    const lineas = prepararLineas(datos.lineas);
    const fecha = datos.fecha || Fechas.hoyISO();
    const dias = Math.max(1, entero(neg().ajustes.diasCotizacion) || 15);
    const hasta = new Date(Fechas.aFecha(fecha).getTime() + dias * 86400000);

    const base = {
      fecha,
      validaHasta: datos.validaHasta || Fechas.aISO(hasta.getFullYear(), hasta.getMonth(), hasta.getDate()),
      clienteId: datos.clienteId || null,
      lineas,
      descuento: Math.min(entero(datos.descuento), Negocio.sumaDeLineas(lineas)),
      nota: texto(datos.nota),
      estado: ['borrador', 'enviada', 'aceptada', 'rechazada'].includes(datos.estado)
        ? datos.estado : 'borrador',
    };

    if (id) {
      const q = neg().cotizaciones.find(x => x.id === id);
      if (!q) return null;
      Object.assign(q, base);
      guardar();
      return q;
    }

    const cotizacion = {
      id: Esquema.nuevoId(),
      folio: siguienteFolio('cotizacion'),
      ...base,
      creado: new Date().toISOString(),
    };
    neg().cotizaciones.push(cotizacion);
    guardar();
    return cotizacion;
  }

  const cotizacionPorId = id => neg().cotizaciones.find(c => c.id === id) || null;

  function cambiarEstadoCotizacion(id, estado) {
    const q = cotizacionPorId(id);
    if (!q) return null;
    if (!['borrador', 'enviada', 'aceptada', 'rechazada'].includes(estado)) return q;
    q.estado = estado;
    guardar();
    return q;
  }

  /**
   * El cliente dijo que sí. Se convierte en venta de verdad: recién
   * ahí sale de la bodega y entra a la caja.
   */
  function convertirEnVenta(id, extra) {
    const q = cotizacionPorId(id);
    if (!q) throw new Error('Esa cotización ya no está.');
    if (q.ventaId) throw new Error('Esta cotización ya se convirtió en venta.');

    const venta = registrarVenta({
      fecha: (extra && extra.fecha) || Fechas.hoyISO(),
      clienteId: q.clienteId,
      empleadoId: extra && extra.empleadoId,
      lineas: q.lineas,
      descuento: q.descuento,
      medioPago: extra && extra.medioPago,
      documento: extra && extra.documento,
      estado: (extra && extra.estado) || 'pagada',
      pagado: extra && extra.pagado,
      nota: `De la cotización N° ${q.folio}`,
    });
    q.estado = 'aceptada';
    q.ventaId = venta.id;
    guardar();
    return venta;
  }

  function borrarCotizacion(id) {
    const n = neg();
    n.cotizaciones = n.cotizaciones.filter(c => c.id !== id);
    guardar();
  }

  /* ---------------- EL PUENTE: los retiros ----------------

     Acá es donde el negocio toca tus finanzas personales, y es el
     único lugar. Un retiro hace dos cosas a la vez:

       1. sale de la caja del negocio, y
       2. entra a TUS movimientos como un ingreso de categoría
          'negocio', en la cuenta que elijas.

     Recién en ese momento esa plata cuenta para tu sueldo libre,
     que es la verdad: mientras esté en el negocio no es tuya, la
     necesitas para reponer.

     El retiro guarda el id del movimiento personal que creó, para
     poder deshacer los dos juntos. Sin ese id, borrar un retiro
     dejaría un ingreso huérfano inflando tu mes.               */

  function registrarRetiro({ monto, fecha, concepto, cuentaDestino }) {
    const valor = entero(monto);
    if (valor <= 0) throw new Error('¿Cuánto te vas a pagar? Escribe un monto mayor que cero.');
    if (!cuentaDestino) throw new Error('Elige a qué cuenta tuya entra esta plata.');

    const dia = fecha || Fechas.hoyISO();
    const texto_ = texto(concepto) || 'Retiro de mi negocio';

    // Primero el movimiento personal: si algo falla acá, mejor que
    // falle antes de tocar la caja del negocio.
    const mov = Datos.agregarMovimiento({
      tipo: 'ingreso',
      monto: valor,
      categoria: 'negocio',
      fecha: dia,
      cuentaDestino,
      descripcion: texto_,
      nota: perfil().nombre ? `Desde ${perfil().nombre}` : '',
    });

    const retiro = {
      id: Esquema.nuevoId(),
      fecha: dia,
      monto: valor,
      concepto: texto_,
      cuentaDestino,
      movimientoId: mov.id,
      estado: 'vigente',
      creado: new Date().toISOString(),
    };
    neg().retiros.push(retiro);
    anotar('retiro', retiro.id, 'crear', { resumen: { total: valor } });
    guardar();
    return retiro;
  }

  /**
   * Un retiro ya NO se borra: se anula con un motivo (regla 19). El
   * retiro queda a la vista, tachado, y deja de sumar en la caja.
   *
   * El ingreso personal que había creado SÍ se borra: es tu plata, no
   * la del negocio, y la regla 19 habla del negocio. Si quedara, tu
   * sueldo libre contaría una plata que nunca te pasaste (regla 13).
   */
  function anularRetiro(id, motivo) {
    const r = neg().retiros.find(x => x.id === id);
    if (!r) return null;
    if (r.estado === 'anulada') return r;
    const porQue = motivoDe(motivo);
    const antes = { estado: r.estado || 'vigente' };
    if (r.movimientoId) Datos.borrarMovimiento(r.movimientoId);
    r.estado = 'anulada';
    r.anulado = Fechas.hoyISO();
    r.motivoAnulacion = porQue;
    anotar('retiro', r.id, 'anular', {
      ...Bitacora.diferencias(antes, { estado: 'anulada' }),
      motivo: porQue,
      resumen: { total: entero(r.monto) },
    });
    guardar();
    return r;
  }

  /* ---------------- Consultas ----------------
     Todo esto es core/negocio.js con el negocio actual ya puesto,
     para que la pantalla no tenga que ir a buscarlo cada vez.   */

  const resumenDelMes   = (anio, mes)        => Negocio.resumenDelMes(neg(), anio, mes);
  const historialMeses  = (anio, mes, n)     => Negocio.historialDeMeses(neg(), anio, mes, n);
  const alertas         = ()                 => Negocio.alertas(neg(), Fechas.hoyISO());
  const stockDe         = (p, v)             => Negocio.stockDe(neg(), p, v);
  const stockTotalDe    = producto           => Negocio.stockTotalDe(neg(), producto);
  const valorInventario = ()                 => Negocio.valorInventario(neg());
  const bajoMinimo      = ()                 => Negocio.bajoMinimo(neg());
  const masVendidos     = (d, h, n)          => Negocio.masVendidos(neg(), d, h, n);
  const ventasAgrupadas = (campo, d, h)      => Negocio.ventasAgrupadas(neg(), campo, d, h);
  const estadoCotizacion = q                 => Negocio.estadoDeCotizacion(q, Fechas.hoyISO());

  /** Las ventas de un mes, de la más nueva a la más vieja. */
  function ventasDelMes(anio, mes) {
    const clave = Fechas.claveMes(anio, mes);
    return neg().ventas
      .filter(v => String(v.fecha).slice(0, 7) === clave)
      .sort((a, b) => (a.fecha === b.fecha ? (b.folio - a.folio) : (a.fecha < b.fecha ? 1 : -1)));
  }

  function comprasDelMes(anio, mes) {
    const clave = Fechas.claveMes(anio, mes);
    return neg().compras
      .filter(c => String(c.fecha).slice(0, 7) === clave)
      .sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
  }

  /** Las ventas fiadas que siguen sin cobrarse, la más vieja primero. */
  const fiadosPendientes = () => neg().ventas
    .filter(v => Negocio.saldoPendienteDe(v) > 0)
    .sort((a, b) => (a.fecha > b.fecha ? 1 : -1));

  /** Los ids de respaldo que figuran en alguna venta o compra del negocio. */
  function idsDeAdjuntosVivos() {
    const vivos = new Set();
    const n = neg();
    [...n.ventas, ...n.compras].forEach(d => {
      (d.adjuntos || []).forEach(a => { if (a && a.id) vivos.add(a.id); });
    });
    (n.productos || []).forEach(p => {
      (p.fotos || []).forEach(f => { if (f && f.id) vivos.add(f.id); });
    });
    return vivos;
  }

  return {
    // encender
    estaActivo, encender, apagar, perfil, guardarPerfil, ajustes, guardarAjustes,

    // productos y variantes
    productos, productoPorId, agregarProducto, editarProducto,
    precioMayorDe, precioDe, llegaAMayor,
    archivarProducto, reactivarProducto, borrarProducto, ventasDeProducto,
    agregarVariante, editarVariante, borrarVariante,

    // existencias
    moverStock, fijarStock, stockDe, stockTotalDe, valorInventario, bajoMinimo,

    // gente
    clientes:    () => neg().clientes,
    proveedores: () => neg().proveedores,
    empleados:   incluirInactivos => neg().empleados.filter(e => incluirInactivos || e.activo !== false),
    agregarFicha, editarFicha, borrarFicha, usosDeFicha, fichaPorId, nombreDeFicha,

    // ventas
    ventas: () => neg().ventas,
    ventaPorId, registrarVenta, abonarAVenta, anularVenta,
    ventasDelMes, fiadosPendientes,

    // compras
    compras: () => neg().compras,
    compraPorId, registrarCompra, anularCompra, comprasDelMes,
    // el costeo (esquema 12)
    cambiarCosteoDeCompra, CLASES_COSTO,
    // el documento de cada venta y compra (IVA, esquema 8)
    DOCUMENTOS, cambiarDocumento, adjuntar,
    // el cierre de mes (G4): se registra y se lee; no se edita
    registrarEnvio, envios: () => [...(neg().envios || [])],
    // los pendientes del contador (G5)
    anotarPendiente, resolverPendiente, pendientes: () => [...(neg().pendientes || [])],

    // cotizaciones
    cotizaciones: () => neg().cotizaciones,
    cotizacionPorId, guardarCotizacion, cambiarEstadoCotizacion,
    convertirEnVenta, borrarCotizacion, estadoCotizacion,

    // el puente
    retiros: () => neg().retiros,
    registrarRetiro, anularRetiro,
    // la bitácora (regla 19): solo se lee desde afuera
    bitacora: () => [...(neg().bitacora || [])],   // una copia: desde afuera no se toca
    historialDe: id => Bitacora.historialDe(neg().bitacora, id),
    bitacoraDelMes: periodo => Bitacora.delMes(neg().bitacora, periodo),

    // consultas
    resumenDelMes, historialMeses, alertas, masVendidos, ventasAgrupadas,
    totalDe: Negocio.totalDe, gananciaDe: Negocio.gananciaDe,
    saldoPendienteDe: Negocio.saldoPendienteDe,
    sumaDeLineas: Negocio.sumaDeLineas, totalDeLinea: Negocio.totalDeLinea,

    // para el barrido de respaldos huérfanos
    idsDeAdjuntosVivos,

    // el objeto entero, para el catálogo y las planillas
    todo: () => neg(),
  };
})();
