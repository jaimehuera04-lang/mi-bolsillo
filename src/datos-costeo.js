/* ============================================================
   src/datos-costeo.js
   La puerta del costeo: insumos, recetas, gastos con su clase y el
   equipo. Lee y anota en el mismo cajón 'negocio' de siempre; las
   cuentas las hace core/costeo.js (puro) y acá solo se le pasa lo
   que necesita.

   Llega con la pestaña Negocio (src/cargador.js), después de
   core/costeo.js y datos-negocio.js.

   Las compras y los gastos se anotan por DatosNegocio.registrarCompra:
   así pasan por el folio, la bitácora, el IVA y el cierre como
   cualquier otro gasto. Ver ARQUITECTURA.md → "El costeo".
   ============================================================ */

const DatosCosteo = (() => {
  'use strict';

  const neg = () => DatosNegocio.todo();
  const guardar = () => Datos.guardar();
  const texto = v => String(v === undefined || v === null ? '' : v).trim();
  const entero = v => Dinero.entero(v);
  const cantidad = v => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
  };
  const hoy = () => Fechas.hoyISO();
  const periodoDeHoy = () => hoy().slice(0, 7);
  const lista = nombre => {
    const n = neg();
    if (!Array.isArray(n[nombre])) n[nombre] = [];
    return n[nombre];
  };

  /* ================================================================
     Insumos
     ================================================================ */

  const insumos = incluirInactivos => lista('insumos')
    .filter(i => incluirInactivos || i.activo !== false)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const insumoPorId = id => lista('insumos').find(i => i.id === id) || null;

  /** Las unidades en que se puede comprar, según la unidad de uso. */
  const UNIDADES_COMPRA = {
    g: [{ id: 'kg', nombre: 'kilos' }, { id: 'g', nombre: 'gramos' }],
    ml: [{ id: 'l', nombre: 'litros' }, { id: 'ml', nombre: 'ml o cc' }],
    unidad: [{ id: 'unidad', nombre: 'unidades' }, { id: 'docena', nombre: 'docenas' }],
  };
  const NOMBRE_UNIDAD = { g: 'g', ml: 'ml', unidad: 'u' };

  function validarInsumo(datos) {
    const nombre = texto(datos.nombre);
    if (!nombre) throw new Error('Ponle un nombre al insumo.');
    if (!Costeo.UNIDADES_USO.includes(datos.unidad)) throw new Error('Elige en qué lo mides en la receta.');
    return { nombre, unidad: datos.unidad, clase: datos.clase === 'mpi' ? 'mpi' : 'mpd' };
  }

  function agregarInsumo(datos) {
    const limpio = validarInsumo(datos);
    if (insumos(true).some(i => i.nombre.toLowerCase() === limpio.nombre.toLowerCase())) {
      throw new Error(`Ya tienes un insumo que se llama ${limpio.nombre}.`);
    }
    const ins = { id: Esquema.nuevoId(), ...limpio, activo: true, creado: hoy() };
    lista('insumos').push(ins);
    guardar();
    return ins;
  }

  function editarInsumo(id, datos) {
    const ins = insumoPorId(id);
    if (!ins) throw new Error('Ese insumo ya no está.');
    const limpio = validarInsumo({ ...ins, ...datos });
    // Cambiar la unidad con compras anotadas cambiaría lo que vale cada
    // compra vieja (2 kg pasarían a ser 2 ml). Se crea otro insumo.
    if (limpio.unidad !== ins.unidad && usosDeInsumo(id).compras > 0) {
      throw new Error('Ya tiene compras anotadas en otra unidad. Si cambió, crea un insumo nuevo.');
    }
    Object.assign(ins, limpio);
    if (datos.activo !== undefined) ins.activo = Boolean(datos.activo);
    guardar();
    return ins;
  }

  function usosDeInsumo(id) {
    const compras = (neg().compras || []).filter(c => (c.lineas || []).some(l => l.insumoId === id)).length;
    const recetas = (neg().productos || [])
      .filter(p => p.receta && (p.receta.mpd || []).some(l => l.insumoId === id));
    return { compras, recetas };
  }

  /** Solo se borra si nunca se usó; si tiene historia, se archiva. */
  function borrarInsumo(id) {
    const u = usosDeInsumo(id);
    if (u.compras || u.recetas.length) {
      throw new Error(u.recetas.length
        ? `Lo usa la receta de ${u.recetas[0].nombre}. Sácalo de ahí primero, o déjalo inactivo.`
        : 'Tiene compras anotadas: el contador las necesita. Déjalo inactivo en vez de borrarlo.');
    }
    const n = neg();
    n.insumos = n.insumos.filter(i => i.id !== id);
    guardar();
  }

  /** Lo que cuesta hoy, en milipesos por unidad de uso. */
  function costoDe(id, hastaISO) {
    const ins = insumoPorId(id);
    return Costeo.costoDeInsumo(neg(), ins, hastaISO || hoy());
  }

  /** El mapa { insumoId: milipesos } que usa la ficha. */
  function costosMili(hastaISO) {
    const mapa = {};
    insumos(true).forEach(i => { mapa[i.id] = costoDe(i.id, hastaISO).costoMili; });
    return mapa;
  }

  /** Lo que hay en bodega, sumando el libro (en unidad de uso). */
  function stockDe(id) {
    return cantidad((neg().stock || [])
      .filter(m => m.insumoId === id)
      .reduce((t, m) => t + cantidad(m.cantidad), 0));
  }

  /** Cada compra con lo que salió la unidad de uso, la más nueva primero. */
  function historialDePrecios(id) {
    const ins = insumoPorId(id);
    if (!ins) return [];
    return Costeo.comprasDeInsumo(neg(), ins, '9999-12-31')
      .map(c => ({ fecha: c.fecha, cantidad: c.cantidad, neto: Math.round(c.valorMili / 1000),
                   costoMili: Math.round(c.valorMili / c.cantidad) }))
      .reverse();
  }

  /**
   * Anota una compra de uno o más insumos. Es un gasto del negocio como
   * cualquier otro: lleva folio, documento, IVA y bitácora.
   * lineas: [{ insumoId, cantidad, unidadCompra, total }]
   */
  function comprarInsumos(datos) {
    const lineas = (datos.lineas || []).filter(l => l.insumoId);
    const nombres = lineas.map(l => (insumoPorId(l.insumoId) || {}).nombre).filter(Boolean);
    const compra = DatosNegocio.registrarCompra({
      descripcion: texto(datos.descripcion) || (nombres.length === 1 ? `Compra de ${nombres[0]}` : 'Compra de insumos'),
      lineasInsumo: lineas,
      fecha: datos.fecha,
      documento: datos.documento,
      ivaFactura: datos.ivaFactura,
      proveedorId: datos.proveedorId || null,
      adjuntos: datos.adjuntos,
    });
    // El precio nuevo cambia lo que cuesta cada receta que lo usa.
    alinearCostos();
    guardar();
    return compra;
  }

  /* ================================================================
     Recetas y ficha de costo
     ================================================================ */

  function limpiarReceta(receta) {
    const r = receta || {};
    const mpd = (r.mpd || [])
      .map(l => ({ insumoId: texto(l.insumoId), cantidad: cantidad(l.cantidad) }))
      .filter(l => l.insumoId && l.cantidad > 0);
    mpd.forEach(l => { if (!insumoPorId(l.insumoId)) throw new Error('Uno de los insumos de la receta ya no está.'); });
    const vistos = new Set();
    mpd.forEach(l => {
      if (vistos.has(l.insumoId)) throw new Error(`${insumoPorId(l.insumoId).nombre} está dos veces en la receta.`);
      vistos.add(l.insumoId);
    });
    let mod = null;
    if (r.mod && r.mod.modo === 'por_minuto') {
      const persona = DatosNegocio.fichaPorId('empleados', r.mod.trabajadorId);
      if (!persona) throw new Error('Elige quién lo hace, para saber cuánto cuesta su minuto.');
      mod = { modo: 'por_minuto', valor: cantidad(r.mod.valor), trabajadorId: persona.id };
    } else if (r.mod && r.mod.modo === 'por_unidad' && entero(r.mod.valor) > 0) {
      mod = { modo: 'por_unidad', valor: entero(r.mod.valor), trabajadorId: r.mod.trabajadorId || null };
    }
    const merma = Math.round(Number(r.mermaPct) || 0);
    if (merma < 0 || merma > 50) throw new Error('La merma va entre 0 % y 50 %.');
    return { mpd, mod, mermaPct: merma };
  }

  function guardarReceta(productoId, receta) {
    const p = DatosNegocio.productoPorId(productoId);
    if (!p) throw new Error('Ese producto ya no está.');
    const limpia = limpiarReceta(receta);
    if (!limpia.mpd.length && !limpia.mod) {
      throw new Error('Agrega al menos un ingrediente o la mano de obra.');
    }
    // Lo que se hace con receta se hace al momento: si es su primera
    // receta y no tiene nada en bodega, deja de contar cuántos quedan
    // (si no, cada venta avisaría que no queda y el stock iría a negativo).
    if (!p.receta && p.controlaStock !== false && DatosNegocio.stockTotalDe(p) <= 0) {
      p.controlaStock = false;
    }
    p.receta = limpia;
    alinearCostos([p]);
    guardar();
    return p;
  }

  /**
   * Lo que se fotografía al vender un producto con receta: lo directo
   * (materia prima + mano de obra), con su desglose. Sin receta, null y
   * la venta usa el costo escrito a mano, como siempre.
   */
  function costoParaVender(productoId) {
    const p = DatosNegocio.productoPorId(productoId);
    if (!p || !p.receta) return null;
    const f = fichaDe(p.id);
    return f ? f.foto : null;
  }

  /**
   * Deja el 'costo' de cada producto con receta igual a lo que dice su
   * receta hoy. Lo leen el inventario, sus planillas y el valor de la
   * bodega, que no saben de recetas. No guarda: lo hace quien llama.
   */
  function alinearCostos(productos) {
    const lista = (productos || DatosNegocio.productos(true)).filter(p => p.receta);
    if (!lista.length) return;
    const ctx = contexto();
    lista.forEach(p => {
      const f = Costeo.fichaDeCosto(p, ctx);
      if (f && f.foto) p.costo = f.foto.costo;
    });
  }

  /** Vuelve al costo manual de siempre. La receta no se guarda aparte. */
  function quitarReceta(productoId) {
    const p = DatosNegocio.productoPorId(productoId);
    if (!p) return;
    delete p.receta;
    guardar();
  }

  /** Todo lo que la ficha necesita para calcular, del mes de hoy. */
  function contexto(periodo) {
    const n = neg();
    const a = n.ajustes || {};
    const cif = Costeo.cifEstimado(n, periodo || periodoDeHoy());
    return {
      insumos: insumos(true),
      costosMili: costosMili(),
      trabajadores: DatosNegocio.empleados(true),
      exento: !!a.exentoIva,
      margenObjetivo: a.margenObjetivo || Costeo.MARGEN_OBJETIVO_POR_DEFECTO,
      cifBase: cif.cifBase,
      cifUnidadMili: cif.cifUnidadMili,
      cifTasaPorMil: cif.cifTasaPorMil,
      cifEstimado: true,
      cifHayHistoria: cif.hayHistoria,
      cifMeses: cif.meses,
    };
  }

  /** La ficha de un producto. Con 'borrador', la de esa receta sin guardar. */
  function fichaDe(productoId, borrador, ctx) {
    const p = DatosNegocio.productoPorId(productoId);
    if (!p) return null;
    const producto = borrador ? { ...p, receta: borrador } : p;
    return Costeo.fichaDeCosto(producto, ctx || contexto());
  }

  /** La ficha de cada producto activo, para la lista de Costos y márgenes. */
  function fichas() {
    const ctx = contexto();
    return DatosNegocio.productos().map(p => Costeo.fichaDeCosto(p, ctx));
  }

  function alternativaDe(productoId) {
    const p = DatosNegocio.productoPorId(productoId);
    if (!p || !p.receta) return null;
    const ctx = contexto();
    return Costeo.alternativaDeFicha(p, Costeo.fichaDeCosto(p, ctx), ctx);
  }

  /**
   * Lo que hace falta para decir "cuántos tendrías que vender": los costos
   * fijos y lo variable de los gastos por unidad, del último mes con
   * ventas (de los 3 anteriores). null si no hay de dónde sacarlo.
   */
  function baseDeEquilibrio(periodo) {
    const n = neg();
    for (let k = 1; k <= 3; k++) {
      const p = Costeo.periodoAnterior(periodo || periodoDeHoy(), k);
      const er = Costeo.estadoDeResultados(n, p);
      if (!er.unidades) continue;
      const cv = Costeo.costeoVariable(er);
      return { periodo: p, fijos: cv.fijos,
               variablePorUnidad: Math.round(er.gastos.variables / er.unidades) };
    }
    return null;
  }

  /* ================================================================
     Gastos: plantillas de un toque y los que se repiten
     ================================================================ */

  const PLANTILLAS = [
    { id: 'arriendo',  nombre: 'Arriendo',  icono: 'casa',       claseCosto: 'administracion', comportamiento: 'fijo',     repite: true },
    { id: 'luz',       nombre: 'Luz',       icono: 'rayo',       claseCosto: 'cif_otro',       comportamiento: 'fijo',     repite: true },
    { id: 'gas',       nombre: 'Gas',       icono: 'fuegos',     claseCosto: 'cif_otro',       comportamiento: 'variable', repite: false },
    { id: 'agua',      nombre: 'Agua',      icono: 'salud',      claseCosto: 'cif_otro',       comportamiento: 'fijo',     repite: true },
    { id: 'bencina',   nombre: 'Bencina',   icono: 'auto',       claseCosto: 'distribucion',   comportamiento: 'variable', repite: false },
    { id: 'sueldo',    nombre: 'Sueldo',    icono: 'personas',   claseCosto: null,             comportamiento: 'fijo',     repite: true },
    { id: 'patente',   nombre: 'Patente',   icono: 'documento',  claseCosto: 'administracion', comportamiento: 'fijo',     repite: false },
    { id: 'contador',  nombre: 'Contador',  icono: 'calculadora', claseCosto: 'administracion', comportamiento: 'fijo',    repite: true },
    { id: 'internet',  nombre: 'Internet',  icono: 'globo',      claseCosto: 'administracion', comportamiento: 'fijo',     repite: true },
    { id: 'comision',  nombre: 'Comisión app delivery', icono: 'celular', claseCosto: 'distribucion', comportamiento: 'variable', repite: false },
  ];

  /** El papel de una persona del equipo → la clase de su sueldo. */
  const CLASE_DEL_ROL = { mod: 'mod', moi: 'moi', venta: 'distribucion', admin: 'administracion' };

  /**
   * Anota un gasto: arriendo, luz, bencina, sueldos. Pasa por
   * registrarCompra, así que es un gasto del negocio como cualquier otro,
   * con folio, documento y bitácora. Si la persona dice que es mercadería
   * (unas poleras para revender), queda como compra de mercadería: va a
   * bodega y no al gasto del mes, igual que en Compras.
   */
  function anotarGasto(datos) {
    const clase = datos.claseCosto;
    if (!DatosNegocio.CLASES_COSTO.includes(clase)) {
      throw new Error('Elige de qué tipo es el gasto.');
    }
    const mercaderia = clase === 'inventario';
    return DatosNegocio.registrarCompra({
      descripcion: datos.descripcion,
      monto: datos.monto,
      fecha: datos.fecha,
      categoria: mercaderia ? 'mercaderia' : 'gasto',
      documento: datos.documento,
      ivaFactura: datos.ivaFactura,
      proveedorId: datos.proveedorId || null,
      claseCosto: clase,
      comportamiento: datos.comportamiento,
      recurrente: datos.repite ? { cadaMes: true, dia: datos.dia || Number(String(datos.fecha || hoy()).slice(8, 10)) } : null,
      recurrenteDe: datos.recurrenteDe || null,
      adjuntos: datos.adjuntos,
    });
  }

  const cadenaDe = c => c.recurrenteDe || c.id;

  /**
   * Los gastos que se repiten y todavía no se anotaron en 'periodo'.
   * No se anotan solos: la app los PROPONE y la persona confirma, igual
   * que el lector de comprobantes (regla 12). Un arriendo que cambió de
   * monto se corrige al confirmar.
   */
  function recurrentesPorConfirmar(periodo) {
    const vigentes = (neg().compras || []).filter(c => c.estado !== 'anulada');
    const ultimas = {};
    vigentes.forEach(c => {
      const k = cadenaDe(c);
      if (!ultimas[k] || c.fecha > ultimas[k].fecha) ultimas[k] = c;
    });
    const anotadas = new Set(vigentes.filter(c => String(c.fecha).slice(0, 7) === periodo).map(cadenaDe));
    return Object.values(ultimas)
      .filter(c => c.recurrente && c.recurrente.cadaMes && String(c.fecha).slice(0, 7) < periodo
                && !anotadas.has(cadenaDe(c)))
      .map(c => {
        const [a, m] = periodo.split('-').map(Number);
        const dia = Math.min(c.recurrente.dia, new Date(a, m, 0).getDate());
        return { origen: c, fecha: `${periodo}-${String(dia).padStart(2, '0')}` };
      })
      .sort((x, y) => (x.fecha < y.fecha ? -1 : 1));
  }

  function confirmarRecurrente(origenId, periodo, cambios) {
    const c = DatosNegocio.compraPorId(origenId);
    if (!c) throw new Error('Ese gasto ya no está.');
    const propuesta = recurrentesPorConfirmar(periodo).find(r => r.origen.id === c.id);
    if (!propuesta) throw new Error('Ese gasto ya está anotado este mes.');
    const x = cambios || {};
    return anotarGasto({
      descripcion: c.descripcion,
      monto: x.monto !== undefined ? x.monto : c.monto,
      fecha: x.fecha || propuesta.fecha,
      documento: c.documento,
      claseCosto: c.claseCosto,
      comportamiento: c.comportamiento,
      proveedorId: c.proveedorId,
      repite: true,
      dia: c.recurrente.dia,
      recurrenteDe: cadenaDe(c),
    });
  }

  /** Deja de proponerlo cada mes. Queda en la bitácora. */
  function dejarDeRepetir(origenId) {
    return DatosNegocio.cambiarCosteoDeCompra(origenId, { recurrente: null });
  }

  /** Los gastos del mes que el motor no sabe dónde poner. */
  function sinClasificar(periodo) {
    return (neg().compras || []).filter(c =>
      c.estado !== 'anulada' && String(c.fecha).slice(0, 7) === periodo
      && !DatosNegocio.CLASES_COSTO.includes(c.claseCosto)
      && !(c.lineas || []).some(l => l.insumoId || l.productoId)
      && c.categoria !== 'mercaderia');
  }

  /* ================================================================
     Equipo
     ================================================================ */

  function equipo() {
    return DatosNegocio.empleados(true).map(e => ({
      ...e,
      costoMinutoMili: Costeo.costoPorMinutoMili({ ...e, monto: e.sueldo }),
    }));
  }

  // Este archivo llega al abrir la pestaña Negocio. Al llegar, cuadra el
  // costo de los productos con receta: las recetas guardadas antes de que
  // existiera este paso, y lo que cambió desde la última vez (un sueldo,
  // una compra anulada), quedan al día en memoria y se guardan con lo
  // próximo que se anote.
  try { alinearCostos(); } catch (_) { /* sin negocio todavía */ }

  return {
    // insumos
    insumos, insumoPorId, agregarInsumo, editarInsumo, borrarInsumo, usosDeInsumo,
    costoDe, costosMili, stockDe, historialDePrecios, comprarInsumos,
    UNIDADES_COMPRA, NOMBRE_UNIDAD,
    // recetas
    guardarReceta, quitarReceta, contexto, fichaDe, fichas, alternativaDe, baseDeEquilibrio,
    costoParaVender, alinearCostos,
    // gastos
    PLANTILLAS, CLASE_DEL_ROL, anotarGasto, recurrentesPorConfirmar, confirmarRecurrente,
    dejarDeRepetir, sinClasificar,
    // equipo
    equipo,
  };
})();
