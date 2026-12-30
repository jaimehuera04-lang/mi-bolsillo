/* ============================================================
   src/core/costeo.js
   Cuánto cuesta hacer lo que vendes, cuánto te queda, y si el mes
   dio o no dio. Contabilidad de costos explicada en simple
   (ver ESPEC-COSTEO.md y ARQUITECTURA.md → "El costeo").

   Funciones puras: entra el negocio, sale un número o una tabla.
   Sin DOM, sin localStorage, sin "hoy" escondido. La IA no toca
   nada de esto (regla 1): ni costos ni precios sugeridos.

   ── Los MILIPESOS ──────────────────────────────────────────────
   2 g de sal a $800 el kilo cuestan $1,6. Con pesos enteros eso
   se vuelve $2 y, repetido en cada ingrediente, el costo de un
   completo queda inflado o achicado sin que nadie sepa por qué.
   Por eso el costo unitario de los insumos y de las recetas se
   lleva en MILIPESOS: pesos × 1.000, SIEMPRE enteros. La palta a
   $4.500 el kilo son 4.500 milipesos por gramo.

   Se pasa a pesos enteros en dos momentos y solo en esos dos:
     1. al mostrarlo (la ficha de costo), y
     2. al fotografiar una venta (lineas[].costo).
   Nunca float para plata: un milipeso tampoco tiene decimales.

   ── Lo que NO hace ─────────────────────────────────────────────
   No calcula impuesto a la renta ni PPM: el resultado es "antes de
   impuestos" y eso lo dice la pantalla.

   Depende de core/negocio.js (Negocio) y core/iva.js (Iva). La
   tasa del IVA vive solo en Iva.TASA.
   ============================================================ */

const Costeo = (() => {

  const entero = v => Math.round(Number(v) || 0);

  /** Cantidades con hasta tres decimales, como en core/negocio.js. */
  const cantidadDe = v => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
  };

  /** Milipesos → pesos enteros. Redondea igual para arriba y para abajo de cero. */
  const aPesos = mili => {
    const m = entero(mili);
    return m < 0 ? -Math.round(-m / 1000) : Math.round(m / 1000);
  };

  /** Divide y redondea hacia arriba, con enteros positivos. */
  const techo = (a, b) => Math.ceil(a / b);

  /**
   * Reparte un total entero en partes enteras proporcionales a unos
   * pesos, sin perder ni inventar un peso: lo que sobra del redondeo
   * va a las partes con el mayor resto (método del mayor resto).
   * La suma de lo repartido es SIEMPRE el total.
   */
  function repartir(total, pesos) {
    const t = entero(total);
    const p = (pesos || []).map(x => Math.max(0, Number(x) || 0));
    const suma = p.reduce((a, b) => a + b, 0);
    if (!p.length) return [];
    if (suma <= 0) return p.map((_, i) => (i === 0 ? t : 0));
    const exactos = p.map(x => (t * x) / suma);
    const partes = exactos.map(x => Math.floor(x));
    let falta = t - partes.reduce((a, b) => a + b, 0);
    const orden = exactos
      .map((x, i) => ({ i, resto: x - Math.floor(x) }))
      .sort((a, b) => b.resto - a.resto || a.i - b.i);
    for (let k = 0; falta > 0; k = (k + 1) % orden.length, falta--) partes[orden[k].i]++;
    return partes;
  }

  /* ================================================================
     1. Unidades
     La receta se escribe en la unidad de USO (g, ml, unidad) y la
     compra en la que venga (kg, L, docena). Se convierte al anotar
     la compra, no al costear.
     ================================================================ */

  const UNIDADES_USO = ['g', 'ml', 'unidad'];

  const FACTORES = {
    g:      { g: 1, kg: 1000 },
    ml:     { ml: 1, cc: 1, l: 1000 },
    unidad: { unidad: 1, docena: 12 },
  };

  const normalizarUnidad = u => {
    const x = String(u || '').trim().toLowerCase();
    if (x === 'u' || x === 'un' || x === 'unidades') return 'unidad';
    if (x === 'lt' || x === 'litro' || x === 'litros') return 'l';
    if (x === 'kilo' || x === 'kilos') return 'kg';
    if (x === 'gr' || x === 'gramos') return 'g';
    return x;
  };

  /**
   * Cuánto es 'cantidad' de 'desde' en la unidad de uso 'hacia'.
   * 2 kg → 2000 g. Devuelve null si no se puede (kilos a litros).
   */
  function convertir(cantidad, desde, hacia) {
    const tabla = FACTORES[normalizarUnidad(hacia)];
    const factor = tabla && tabla[normalizarUnidad(desde)];
    if (!factor) return null;
    return cantidadDe(cantidadDe(cantidad) * factor);
  }

  /* ================================================================
     2. Lo que de verdad te costó una compra (regla 4)
     Con factura y negocio afecto, el IVA es crédito fiscal y no
     costo: se costea al NETO. Con boleta o sin papel, ese IVA no
     se recupera: se costea al total.
     ================================================================ */

  function netoDeCompra(compra, exento) {
    const total = entero(compra && compra.monto);
    if (total <= 0) return 0;
    if (!exento && compra.documento === 'factura') return total - Iva.ivaDeCompra(compra);
    return total;
  }

  /** El neto de cada línea de una compra, repartido para que sume exacto. */
  function netosDeLineas(compra, exento) {
    const lineas = (compra && compra.lineas) || [];
    // Una línea de insumo trae su 'total' (lo que dice la boleta); una de
    // producto, cantidad × precio.
    const totales = lineas.map(l => (l.total !== undefined
      ? entero(l.total) : Math.round(cantidadDe(l.cantidad) * entero(l.precio))));
    return repartir(netoDeCompra(compra, exento), totales);
  }

  /** El precio de venta sin IVA, que es sobre lo que se mide el margen. */
  function netoDePrecio(precio, exento) {
    return exento ? entero(precio) : Iva.separar(precio).neto;
  }

  /**
   * El precio con IVA más bajo cuyo neto llega a 'neto'.
   * Es el inverso de netoDePrecio, sin decimales de por medio.
   */
  function precioParaNeto(neto, exento) {
    const n = entero(neto);
    if (exento || n <= 0) return Math.max(0, n);
    let p = Math.max(1, Math.floor(n * (100 + Iva.TASA) / 100) - 2);
    while (Iva.separar(p).neto < n) p++;
    while (p > 1 && Iva.separar(p - 1).neto >= n) p--;
    return p;
  }

  /* ================================================================
     3. El costo de un insumo: promedio ponderado (PPP)
     Cada compra mezcla lo nuevo con lo que ya había en bodega, en
     proporción a las cantidades. Usar algo no cambia el costo
     unitario, solo baja el stock. No se usa FIFO: obliga a seguir
     cada lote, y para un carro de completos no cambia la decisión.
     ================================================================ */

  /**
   * eventos: [{ tipo: 'compra', cantidad, valorMili } | { tipo: 'uso', cantidad }]
   * en orden. 'cantidad' en unidad de uso; un uso puede venir con
   * signo negativo o positivo, siempre resta.
   * Si la bodega llega a cero, la próxima compra parte de nuevo.
   */
  function ppp(eventos) {
    let stock = 0;
    let valorMili = 0;
    let costoMili = 0;
    for (const e of eventos || []) {
      const q = Math.abs(cantidadDe(e.cantidad));
      if (q <= 0) continue;
      if (e.tipo === 'compra') {
        stock = cantidadDe(stock + q);
        valorMili += entero(e.valorMili);
        costoMili = Math.round(valorMili / stock);
      } else {
        const sale = Math.min(q, stock);
        stock = cantidadDe(stock - sale);
        valorMili = stock > 0 ? Math.max(0, valorMili - Math.round(sale * costoMili)) : 0;
      }
    }
    return { stock, valorMili, costoMili };
  }

  // Sin descontar de bodega, la app no sabe cuánto queda. Para que un
  // precio viejo no pese para siempre, se promedian solo las compras de
  // los últimos 90 días (o la última, si no hubo ninguna en ese tiempo).
  const VENTANA_SIN_BODEGA = 90;

  const restarDias = (iso, dias) => {
    const [a, m, d] = String(iso).split('-').map(Number);
    const f = new Date(Date.UTC(a, m - 1, d - dias));
    return f.toISOString().slice(0, 10);
  };

  /** Las compras de un insumo, ya en unidad de uso y valor neto en milipesos. */
  function comprasDeInsumo(negocio, insumo, hastaISO) {
    const n = negocio || {};
    const exento = !!(n.ajustes && n.ajustes.exentoIva);
    const lista = [];
    for (const c of n.compras || []) {
      if (c.estado === 'anulada' || !c.fecha || c.fecha > hastaISO) continue;
      const lineas = c.lineas || [];
      if (!lineas.some(l => l.insumoId === insumo.id)) continue;
      const netos = netosDeLineas(c, exento);
      lineas.forEach((l, i) => {
        if (l.insumoId !== insumo.id) return;
        const cantidad = convertir(l.cantidad, l.unidadCompra || insumo.unidad, insumo.unidad);
        if (!cantidad) return;
        lista.push({ tipo: 'compra', fecha: c.fecha, cantidad, valorMili: netos[i] * 1000 });
      });
    }
    return lista;
  }

  /**
   * El costo de hoy de un insumo, en milipesos por unidad de uso.
   * Con ajustes.descontarInsumos encendido, sigue la bodega de verdad.
   */
  function costoDeInsumo(negocio, insumo, hastaISO) {
    if (!insumo) return { costoMili: 0, stock: 0, compras: 0 };
    const n = negocio || {};
    const descontar = !!(n.ajustes && n.ajustes.descontarInsumos);
    let compras = comprasDeInsumo(n, insumo, hastaISO);
    let eventos;
    if (descontar) {
      const usos = (n.stock || [])
        // Las entradas por compra (y su anulación) ya vienen de las compras.
        .filter(m => m.insumoId === insumo.id && m.fecha && m.fecha <= hastaISO
                  && m.motivo !== 'compra' && m.motivo !== 'anulacion')
        .map(m => ({ tipo: cantidadDe(m.cantidad) > 0 ? 'ajuste' : 'uso', fecha: m.fecha, cantidad: m.cantidad }))
        // Un ajuste positivo (encontraste más de lo que creías) entra al costo de hoy.
        .map(e => e.tipo === 'ajuste' ? { ...e, tipo: 'compra', valorMili: null } : e);
      // Las compras van antes que los usos del mismo día.
      eventos = compras.concat(usos).sort((a, b) =>
        a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.tipo === 'compra' ? -1 : 1) - (b.tipo === 'compra' ? -1 : 1));
      // El ajuste positivo se valora al costo que había justo antes.
      let previo = 0;
      const conValor = [];
      for (const e of eventos) {
        if (e.tipo === 'compra' && e.valorMili === null) {
          conValor.push({ ...e, valorMili: Math.round(Math.abs(cantidadDe(e.cantidad)) * previo) });
        } else conValor.push(e);
        previo = ppp(conValor).costoMili;
      }
      eventos = conValor;
    } else {
      const desde = restarDias(hastaISO, VENTANA_SIN_BODEGA);
      const recientes = compras.filter(c => c.fecha > desde);
      eventos = recientes.length ? recientes : compras.slice(-1);
      compras = eventos;
    }
    const r = ppp(eventos);
    return { costoMili: r.costoMili, stock: descontar ? r.stock : null, compras: compras.length };
  }

  /* ================================================================
     4. Mano de obra directa
     El sueldo mensual se vuelve costo por minuto: sueldo ÷ minutos
     trabajados en el mes. Un mes tiene 52/12 semanas, así que los
     minutos del mes son horasSemana × 60 × 52 / 12 = horasSemana × 260.
     ================================================================ */

  function costoPorMinutoMili(trabajador) {
    const t = trabajador || {};
    const monto = entero(t.monto !== undefined ? t.monto : t.sueldo);
    const horasSemana = Number(t.horasSemana) || 0;
    if (monto <= 0) return 0;
    if (t.pago === 'por_dia') {
      const dias = Number(t.diasSemana) || 0;
      if (horasSemana <= 0 || dias <= 0) return 0;
      // minutos de un día = horasSemana / díasSemana × 60
      return Math.round(monto * 1000 * dias / (horasSemana * 60));
    }
    if (t.pago === 'por_unidad') return 0;   // ese no cobra por tiempo
    if (horasSemana <= 0) return 0;
    return Math.round(monto * 1000 / (horasSemana * 260));
  }

  /** Lo que cuesta la mano de obra directa de UNA unidad, en milipesos. */
  function costoMod(receta, trabajadores) {
    const mod = receta && receta.mod;
    if (!mod) return 0;
    const t = (trabajadores || []).find(x => x.id === mod.trabajadorId) || null;
    if (mod.modo === 'por_minuto') {
      return Math.round(cantidadDe(mod.valor) * costoPorMinutoMili(t));
    }
    // por_unidad: lo que se le paga por cada una. Si la receta no lo dice
    // y el trabajador cobra por unidad, se usa lo de su ficha.
    const valor = mod.valor !== undefined && mod.valor !== null && mod.valor !== ''
      ? mod.valor
      : (t && t.pago === 'por_unidad' ? (t.monto !== undefined ? t.monto : t.sueldo) : 0);
    return entero(valor) * 1000;
  }

  /* ================================================================
     5. La ficha de costo de un producto
     ================================================================ */

  const MARGEN_OBJETIVO_POR_DEFECTO = 60;

  /** Margen en décimas de por ciento (445 = 44,5 %), con enteros. */
  const porMil = (parte, total) => (total ? Math.round(parte * 1000 / total) : 0);

  /**
   * Verde si llega al objetivo; amarillo entre el objetivo y 30 %;
   * rojo bajo 30 % o negativo.
   */
  function semaforo(margenPorMil, objetivoPct) {
    const objetivo = (Number(objetivoPct) || MARGEN_OBJETIVO_POR_DEFECTO) * 10;
    if (margenPorMil >= objetivo) return 'verde';
    if (margenPorMil >= 300) return 'amarillo';
    return 'rojo';
  }

  /**
   * El precio con IVA que deja el margen objetivo:
   *   neto = costo ÷ (1 − margen)   y   precio = neto × 1,19
   * En una sola cuenta con enteros, redondeando al final:
   *   precio = costo × 119 / (100 − margen)
   * Puede dejar el margen una décima por debajo del objetivo por el
   * redondeo del IVA (con el completo: 59,99 %); se muestra como 60 %.
   */
  function precioSugerido(costoUnitarioPesos, margenPct, exento) {
    const m = Number(margenPct) || MARGEN_OBJETIVO_POR_DEFECTO;
    if (m >= 100) return null;
    const factor = exento ? 100 : 100 + Iva.TASA;
    return Math.round(entero(costoUnitarioPesos) * factor / (100 - m));
  }

  /**
   * Todo el costo de UNA unidad de un producto, línea por línea.
   *
   * contexto: { insumos, trabajadores, exento, margenObjetivo,
   *             cifUnidadMili | cifTasaPorMil, cifBase, cifEstimado, hasta,
   *             costosMili: { insumoId: milipesos } (opcional, para no recalcular) }
   *
   * Los pesos que muestra suman exacto: cada parte se redondea a peso
   * y el total ES la suma de las partes. La merma es "lo que falta"
   * entre el MPD redondeado y la suma de sus líneas.
   *
   * Un producto sin receta sigue con su costo de siempre (regla 6):
   * la ficha dice manual: true y no inventa partes.
   */
  function fichaDeCosto(producto, contexto) {
    const c = contexto || {};
    const exento = !!c.exento;
    const objetivo = Number(c.margenObjetivo) || MARGEN_OBJETIVO_POR_DEFECTO;
    const precio = entero(producto && producto.precio);
    const neto = netoDePrecio(precio, exento);
    const receta = producto && producto.receta;

    const cerrar = (costoUnitario, extra) => {
      const margen = neto - costoUnitario;
      const margenPorMil = porMil(margen, neto);
      return {
        productoId: producto && producto.id,
        nombre: producto && producto.nombre,
        precio, neto,
        ...extra,
        costoUnitario,
        margen,
        margenPorMil,
        semaforo: semaforo(margenPorMil, objetivo),
        margenObjetivo: objetivo,
        precioSugerido: precioSugerido(costoUnitario, objetivo, exento),
      };
    };

    if (!receta || !Array.isArray(receta.mpd)) {
      return cerrar(entero(producto && producto.costo), { manual: true });
    }

    const insumos = c.insumos || [];
    const lineas = receta.mpd.map(r => {
      const ins = insumos.find(i => i.id === r.insumoId) || null;
      const costoMili = c.costosMili && c.costosMili[r.insumoId] !== undefined
        ? entero(c.costosMili[r.insumoId])
        : (ins && ins.costoMili !== undefined ? entero(ins.costoMili) : 0);
      const cantidad = cantidadDe(r.cantidad);
      const totalMili = Math.round(cantidad * costoMili);
      return {
        insumoId: r.insumoId,
        nombre: ins ? ins.nombre : '(insumo borrado)',
        unidad: ins ? ins.unidad : '',
        cantidad, costoMili, totalMili,
        pesos: aPesos(totalMili),
        sinCosto: costoMili === 0,
      };
    });
    const sumaLineasMili = lineas.reduce((t, l) => t + l.totalMili, 0);
    const mermaPct = Math.min(50, Math.max(0, entero(receta.mermaPct)));
    const mermaMili = Math.round(sumaLineasMili * mermaPct / 100);
    const mpdMili = sumaLineasMili + mermaMili;
    const mpd = aPesos(mpdMili);
    const mermaPesos = mpd - lineas.reduce((t, l) => t + l.pesos, 0);

    const modMili = costoMod(receta, c.trabajadores);
    const mod = aPesos(modMili);

    let cifMili = 0;
    if (c.cifBase === 'mpd' && c.cifTasaPorMil !== undefined) {
      cifMili = Math.round(mpdMili * entero(c.cifTasaPorMil) / 1000);
    } else {
      cifMili = entero(c.cifUnidadMili);
    }
    const cif = aPesos(cifMili);

    return cerrar(mpd + mod + cif, {
      manual: false,
      lineas,
      mermaPct, mermaPesos,
      mpdMili, mpd,
      modMili, mod, modo: receta.mod ? receta.mod.modo : null,
      cifMili, cif,
      cifEstimado: c.cifEstimado !== false,
      cifBase: c.cifBase === 'mpd' ? 'mpd' : 'unidades',
      // Lo que se fotografía al vender: lo directo. El CIF real se
      // suma al cierre del mes, con lo que de verdad se gastó.
      foto: { costo: mpd + mod, costeo: { mpd, mod } },
      faltanCostos: lineas.filter(l => l.sinCosto).map(l => l.nombre),
    });
  }

  /**
   * La alternativa que acompaña a la ficha (VOZ.md, regla 2): el insumo
   * que más pesa en el costo y qué pasa con el margen si se usa un poco
   * menos. Solo propone bajar lo que se mide en g o ml, en pasos de 10
   * (60 g → 50 g); una vienesa no se usa "un poco menos".
   * Devuelve null si no hay nada que proponer.
   */
  function alternativaDeFicha(producto, ficha, contexto) {
    if (!ficha || ficha.manual || !ficha.lineas || !ficha.lineas.length || ficha.costoUnitario <= 0) return null;
    const mayor = ficha.lineas.slice().sort((a, b) => b.totalMili - a.totalMili)[0];
    const pesoPorMil = porMil(mayor.pesos, ficha.costoUnitario);
    const r = { insumoId: mayor.insumoId, nombre: mayor.nombre, pesoPorMil, cantidad: mayor.cantidad,
                unidad: mayor.unidad, nuevaCantidad: null, nuevoMargenPorMil: null };
    if ((mayor.unidad === 'g' || mayor.unidad === 'ml') && mayor.cantidad > 10) {
      const nueva = Math.ceil(mayor.cantidad / 10) * 10 - 10;
      const receta = {
        ...producto.receta,
        mpd: producto.receta.mpd.map(l => (l.insumoId === mayor.insumoId ? { ...l, cantidad: nueva } : l)),
      };
      const otra = fichaDeCosto({ ...producto, receta }, contexto);
      r.nuevaCantidad = nueva;
      r.nuevoMargenPorMil = otra.margenPorMil;
    }
    return r;
  }

  /** Mover el precio y ver qué pasa, sin guardar nada. */
  function simularPrecio(ficha, nuevoPrecio, contexto) {
    const c = contexto || {};
    const precio = entero(nuevoPrecio);
    const neto = netoDePrecio(precio, !!c.exento);
    const margen = neto - ficha.costoUnitario;
    const margenPorMil = porMil(margen, neto);
    const r = {
      precio, neto, margen, margenPorMil,
      semaforo: semaforo(margenPorMil, ficha.margenObjetivo),
      puntoEquilibrio: null,
    };
    // Si se pasa el costo variable de la unidad y los fijos del mes,
    // dice también cuántas tendrías que vender.
    if (c.costoVariableUnidad !== undefined && c.costosFijos !== undefined) {
      const mc = neto - entero(c.costoVariableUnidad);
      r.margenContribucion = mc;
      r.puntoEquilibrio = mc > 0 ? techo(entero(c.costosFijos), mc) : null;
    }
    return r;
  }

  /* ================================================================
     6. Los gastos del mes, clasificados
     Los gastos viven en negocio.compras, junto a la mercadería, para
     que el IVA, la bitácora, los respaldos y el cierre sigan siendo
     uno solo. Lo que los distingue es 'claseCosto':
       mpi · moi · cif_otro          → costos indirectos (CIF)
       distribucion · administracion → gastos del período
       financiero                    → bajo el resultado operacional
       mod                           → el pago a quien hace el producto:
                                       ya está en el costo por la receta,
                                       así que NO se resta otra vez
       inventario                    → mercadería o insumos (van a bodega)
     y 'comportamiento': 'fijo' | 'variable'.
     ================================================================ */

  const CLASES = ['mpi', 'moi', 'cif_otro', 'distribucion', 'administracion', 'financiero', 'mod', 'inventario'];
  const CLASES_CIF = ['mpi', 'moi', 'cif_otro'];

  // Si no se marcó: la materia prima indirecta sube con lo que vendes;
  // lo demás se paga igual vendas 10 o 1.000.
  const comportamientoDe = (clase, marcado) =>
    marcado === 'fijo' || marcado === 'variable' ? marcado : (clase === 'mpi' ? 'variable' : 'fijo');

  const delMes = (fecha, periodo) => typeof fecha === 'string' && fecha.slice(0, 7) === periodo;

  function gastosDelMes(negocio, periodo) {
    const n = negocio || {};
    const exento = !!(n.ajustes && n.ajustes.exentoIva);
    const insumos = n.insumos || [];
    const r = {
      mpi: 0, moi: 0, cif_otro: 0, distribucion: 0, administracion: 0, financiero: 0,
      mod: 0, inventario: 0,
      cif: 0, fijos: 0, variables: 0, cifFijo: 0, cifVariable: 0,
      sinClasificar: { cantidad: 0, monto: 0 },
      detalle: [],
    };
    const sumar = (clase, monto, comportamiento, c) => {
      r[clase] += monto;
      if (clase === 'inventario' || clase === 'mod') return;
      const comp = comportamientoDe(clase, comportamiento);
      r[comp === 'fijo' ? 'fijos' : 'variables'] += monto;
      if (CLASES_CIF.includes(clase)) r[comp === 'fijo' ? 'cifFijo' : 'cifVariable'] += monto;
      r.detalle.push({ id: c.id, fecha: c.fecha, clase, comportamiento: comp, monto, descripcion: c.descripcion || '' });
    };

    for (const c of n.compras || []) {
      if (c.estado === 'anulada' || !delMes(c.fecha, periodo)) continue;
      const neto = netoDeCompra(c, exento);
      const lineas = c.lineas || [];
      if (CLASES.includes(c.claseCosto)) {
        sumar(c.claseCosto, neto, c.comportamiento, c);
      } else if (lineas.some(l => l.insumoId)) {
        // Compra de insumos: los de materia prima indirecta son CIF del
        // mes; los directos van a bodega y entran al costo por la receta.
        const netos = netosDeLineas(c, exento);
        lineas.forEach((l, i) => {
          const ins = insumos.find(x => x.id === l.insumoId);
          if (ins && ins.clase === 'mpi') sumar('mpi', netos[i], c.comportamiento, c);
          else sumar('inventario', netos[i], null, c);
        });
      } else if (c.categoria === 'mercaderia' || lineas.some(l => l.productoId)) {
        sumar('inventario', neto, null, c);
      } else {
        // De antes del costeo, o sin marcar. No se adivina qué era:
        // se informa para que la persona lo clasifique.
        r.sinClasificar.cantidad++;
        r.sinClasificar.monto += neto;
      }
    }
    r.cif = r.mpi + r.moi + r.cif_otro;
    return r;
  }

  /* ================================================================
     7. Las ventas del mes, producto por producto
     ================================================================ */

  function ventasDelMes(negocio, periodo) {
    const n = negocio || {};
    const exento = !!(n.ajustes && n.ajustes.exentoIva);
    const porProducto = {};
    let ventasNetas = 0, cuantas = 0;

    for (const v of n.ventas || []) {
      if (!Negocio.ventaCuenta(v) || !delMes(v.fecha, periodo)) continue;
      cuantas++;
      const total = Negocio.totalDe(v);
      // Igual que core/iva.js: solo boleta y factura llevan IVA adentro.
      // Sin papel, la app no adivina y toma el total.
      const lleva = !exento && (v.documento === 'boleta' || v.documento === 'factura');
      const neto = lleva ? Iva.separar(total).neto : total;
      ventasNetas += neto;
      const lineas = v.lineas || [];
      const netos = repartir(neto, lineas.map(l => Negocio.totalDeLinea(l)));
      lineas.forEach((l, i) => {
        const id = l.productoId || `sin-id:${l.nombre || ''}`;
        if (!porProducto[id]) {
          porProducto[id] = { productoId: l.productoId || null, nombre: l.nombre || '', unidades: 0,
                              neto: 0, costoDirecto: 0, mpd: 0, mod: 0, reventa: 0, cif: 0 };
        }
        const p = porProducto[id];
        const cantidad = cantidadDe(l.cantidad);
        const costo = Negocio.costoDeLinea(l);
        p.unidades = cantidadDe(p.unidades + cantidad);
        p.neto += netos[i];
        p.costoDirecto += costo;
        if (l.costeo) {
          const mpd = Math.round(cantidad * entero(l.costeo.mpd));
          p.mpd += mpd;
          p.mod += costo - mpd;
        } else {
          p.reventa += costo;     // costo manual: lo que te costó comprarlo
        }
      });
    }
    return { cuantas, ventasNetas, productos: Object.values(porProducto) };
  }

  /* ================================================================
     8. Estado de resultados del mes (por función)
       Ventas netas
     − Costo de ventas (MPD + MOD + CIF de lo vendido)
     = MARGEN BRUTO
     − Distribución − Administración
     = RESULTADO OPERACIONAL (antes de impuestos)
     − Gastos financieros
     = RESULTADO DEL MES
     ================================================================ */

  function estadoDeResultados(negocio, periodo) {
    const n = negocio || {};
    const base = (n.ajustes && n.ajustes.baseCif) === 'mpd' ? 'mpd' : 'unidades';
    const v = ventasDelMes(n, periodo);
    const g = gastosDelMes(n, periodo);

    // El CIF real del mes se reparte entre lo vendido.
    const pesos = v.productos.map(p => (base === 'mpd' ? p.mpd : p.unidades));
    repartir(g.cif, pesos).forEach((cif, i) => { v.productos[i].cif = cif; });

    const unidades = cantidadDe(v.productos.reduce((t, p) => t + p.unidades, 0));
    const costoDirecto = v.productos.reduce((t, p) => t + p.costoDirecto, 0);
    const mpd = v.productos.reduce((t, p) => t + p.mpd, 0);
    const mod = v.productos.reduce((t, p) => t + p.mod, 0);
    const reventa = v.productos.reduce((t, p) => t + p.reventa, 0);
    const costoVentas = costoDirecto + g.cif;
    const margenBruto = v.ventasNetas - costoVentas;
    const resultadoOperacional = margenBruto - g.distribucion - g.administracion;

    v.productos.forEach(p => {
      p.costo = p.costoDirecto + p.cif;
      p.margen = p.neto - p.costo;
    });

    return {
      periodo,
      base,
      cuantasVentas: v.cuantas,
      unidades,
      ventasNetas: v.ventasNetas,
      mpd, mod, reventa, cif: g.cif,
      costoVentas,
      margenBruto,
      margenBrutoPorMil: porMil(margenBruto, v.ventasNetas),
      distribucion: g.distribucion,
      administracion: g.administracion,
      resultadoOperacional,
      financiero: g.financiero,
      resultado: resultadoOperacional - g.financiero,
      gastos: g,
      productos: v.productos,
      // Para la dona "¿en qué se me va la plata?"
      enQueSeVa: [
        { clave: 'mpd', monto: mpd },
        { clave: 'reventa', monto: reventa },
        { clave: 'mod', monto: mod },
        { clave: 'cif', monto: g.cif },
        { clave: 'distribucion', monto: g.distribucion },
        { clave: 'administracion', monto: g.administracion },
        { clave: 'financiero', monto: g.financiero },
      ].filter(x => x.monto > 0),
    };
  }

  /** 'AAAA-MM' corrido k meses hacia atrás. */
  function periodoAnterior(periodo, k) {
    const [a, m] = periodo.split('-').map(Number);
    const total = a * 12 + (m - 1) - (k === undefined ? 1 : k);   // 0 es el mismo mes
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
  }

  /** Los últimos 'cuantos' meses, del más viejo al más nuevo, terminando en 'periodo'. */
  function historialDeResultados(negocio, periodo, cuantos) {
    const lista = [];
    for (let k = (cuantos || 6) - 1; k >= 0; k--) lista.push(estadoDeResultados(negocio, periodoAnterior(periodo, k)));
    return lista;
  }

  /**
   * El CIF estimado para la ficha durante el mes: el promedio de los
   * últimos 3 meses ANTERIORES a 'periodo' que tengan ventas. Sin
   * historia, $0, y hayHistoria: false para que la pantalla lo diga.
   */
  function cifEstimado(negocio, periodo) {
    const base = (negocio && negocio.ajustes && negocio.ajustes.baseCif) === 'mpd' ? 'mpd' : 'unidades';
    let cif = 0, unidades = 0, mpd = 0, meses = 0;
    for (let k = 1; k <= 3; k++) {
      const er = estadoDeResultados(negocio, periodoAnterior(periodo, k));
      if (!er.unidades) continue;
      meses++; cif += er.cif; unidades += er.unidades; mpd += er.mpd;
    }
    if (!meses) return { hayHistoria: false, meses: 0, cifBase: base, cifUnidadMili: 0, cifTasaPorMil: 0 };
    return {
      hayHistoria: true, meses, cifBase: base,
      cifUnidadMili: unidades ? Math.round(cif * 1000 / unidades) : 0,
      cifTasaPorMil: mpd ? Math.round(cif * 1000 / mpd) : 0,
    };
  }

  /* ================================================================
     9. Costeo variable: para decidir
     MC = ventas netas − costos variables. Todo lo directo de lo
     vendido (MPD, MOD, mercadería) es variable; de los gastos, lo
     que se marcó variable. Los financieros cuentan como fijos: hay
     que cubrirlos igual para no perder.
     ================================================================ */

  function costeoVariable(er) {
    const g = er.gastos;
    const directo = er.mpd + er.mod + er.reventa;
    const variables = directo + g.variables;
    const fijos = g.fijos;
    const mcTotal = er.ventasNetas - variables;
    const u = er.unidades;
    const pe = mcTotal > 0 && u > 0 ? techo(fijos * u, mcTotal) : null;
    return {
      ventasNetas: er.ventasNetas,
      variables, fijos, mcTotal,
      mcPorMil: porMil(mcTotal, er.ventasNetas),
      mcUnidad: u ? Math.round(mcTotal / u) : 0,
      resultado: mcTotal - fijos,
      unidades: u,
      // null = con lo que deja cada venta, ningún volumen alcanza.
      puntoEquilibrioUnidades: pe,
      puntoEquilibrioPesos: mcTotal > 0 ? techo(fijos * er.ventasNetas, mcTotal) : null,
      faltan: pe === null ? null : Math.max(0, Math.ceil(pe - u)),
    };
  }

  /* ================================================================
     10. Ingeniería de menú (popularidad × margen)
     Corte de popularidad: 70 % del promedio de unidades por producto.
     Corte de margen: el margen unitario promedio ponderado.
     ================================================================ */

  const CUADRANTES = {
    estrella:     'Se venden mucho y dejan mucho. Cuídalas y no les toques el precio.',
    caballo:      'Se venden mucho y dejan poco. Revisa la receta o súbeles un poco el precio.',
    rompecabezas: 'Dejan mucho y se venden poco. Empújalos: en combo o mostrándolos primero.',
    perro:        'Se venden poco y dejan poco. Evalúa sacarlos.',
  };

  function ingenieriaDeMenu(er, productosActivos) {
    const lista = er.productos.map(p => ({
      productoId: p.productoId, nombre: p.nombre, unidades: p.unidades,
      margenTotal: p.margen,
      margenUnidad: p.unidades ? Math.round(p.margen / p.unidades) : 0,
    }));
    // Los que están a la venta y no se vendieron también cuentan: son perros.
    (productosActivos || []).forEach(p => {
      if (p.activo === false || lista.some(x => x.productoId === p.id)) return;
      lista.push({ productoId: p.id, nombre: p.nombre, unidades: 0, margenTotal: 0, margenUnidad: 0 });
    });
    if (!lista.length) return { corteUnidades: 0, corteMargen: 0, productos: [] };
    const totalU = lista.reduce((t, p) => t + p.unidades, 0);
    const totalM = lista.reduce((t, p) => t + p.margenTotal, 0);
    const corteUnidades = cantidadDe(totalU * 0.7 / lista.length);
    const corteMargen = totalU ? Math.round(totalM / totalU) : 0;
    lista.forEach(p => {
      const popular = p.unidades >= corteUnidades && p.unidades > 0;
      const rentable = p.margenUnidad >= corteMargen && p.unidades > 0;
      p.cuadrante = popular ? (rentable ? 'estrella' : 'caballo') : (rentable ? 'rompecabezas' : 'perro');
      p.queHacer = CUADRANTES[p.cuadrante];
    });
    return { corteUnidades, corteMargen, productos: lista };
  }

  /** Ranking por margen total aportado (no por unidades). */
  const rankingPorMargen = er => er.productos.slice().sort((a, b) => b.margen - a.margen);

  /* ================================================================
     11. Insumos que más subieron (3 meses)
     ================================================================ */

  function insumosQueMasSubieron(negocio, hoyISO, cuantos) {
    const n = negocio || {};
    const antes = restarDias(hoyISO, 90);
    const er = estadoDeResultados(n, String(hoyISO).slice(0, 7));
    const vendidas = {};
    er.productos.forEach(p => { vendidas[p.productoId] = p.unidades; });
    return (n.insumos || [])
      .map(ins => {
        const ahora = costoDeInsumo(n, ins, hoyISO).costoMili;
        const previo = costoDeInsumo(n, ins, antes).costoMili;
        // Cuánto más te costó este mes lo que vendiste, por la subida.
        let impactoMili = 0;
        (n.productos || []).forEach(p => {
          const r = p.receta;
          if (!r || !Array.isArray(r.mpd) || !vendidas[p.id]) return;
          r.mpd.filter(l => l.insumoId === ins.id).forEach(l => {
            impactoMili += Math.round(cantidadDe(l.cantidad) * (ahora - previo) *
                                      (100 + entero(r.mermaPct)) / 100 * vendidas[p.id]);
          });
        });
        return {
          insumoId: ins.id, nombre: ins.nombre, ahoraMili: ahora, antesMili: previo,
          variacionPorMil: previo ? porMil(ahora - previo, previo) : null,
          impactoMargen: -aPesos(impactoMili),
        };
      })
      .filter(x => x.variacionPorMil !== null && x.variacionPorMil > 0)
      .sort((a, b) => b.variacionPorMil - a.variacionPorMil)
      .slice(0, cuantos || 5);
  }

  /* ================================================================
     12. La conclusión del mes, en palabras (VOZ.md)
     Plantillas fijas con números del motor. Consecuencias, no retos,
     y siempre una salida.
     ================================================================ */

  const pesos = n => {
    const v = entero(n);
    const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${v < 0 ? '-' : ''}$${s}`;
  };

  // Para nombrar el gasto más grande de cada grupo. Son las plantillas
  // de un toque de la pantalla Gastos; lo demás cae al nombre del grupo.
  const NOMBRES_GASTO = {
    repartidor: 'el reparto', reparto: 'el reparto', bencina: 'la bencina',
    'comisión app delivery': 'la comisión de las apps', arriendo: 'el arriendo',
    contador: 'el contador', patente: 'la patente', internet: 'el internet',
    luz: 'la luz', agua: 'el agua', gas: 'el gas', sueldo: 'los sueldos',
  };
  const NOMBRE_GRUPO = { distribucion: 'el reparto', administracion: 'la administración' };

  function nombreDelGrupo(er, clase) {
    const mayor = er.gastos.detalle
      .filter(d => d.clase === clase)
      .sort((a, b) => b.monto - a.monto)[0];
    const llave = mayor ? String(mayor.descripcion).trim().toLowerCase() : '';
    return NOMBRES_GASTO[llave] || NOMBRE_GRUPO[clase];
  }

  // "Completo italiano" → "completos"; "Hamburguesa" → "hamburguesas".
  // Solo la primera palabra: alcanza para la frase y no inventa plurales raros.
  function plural(nombre) {
    const p = String(nombre || '').trim().split(/\s+/)[0].toLowerCase();
    if (!p) return { palabra: 'unidades', articulo: 'las' };
    const palabra = /s$/.test(p) ? p : /z$/.test(p) ? p.slice(0, -1) + 'ces'
      : /[aeiouáéó]$/.test(p) ? p + 's' : p + 'es';
    return { palabra, articulo: /as$/.test(palabra) ? 'las' : 'los' };
  }

  function conclusionDelMes(er, cv, contexto) {
    const c = contexto || {};
    const exento = !!c.exento;
    const vendidos = er.productos.filter(p => p.unidades > 0);
    const unico = vendidos.length === 1 ? vendidos[0] : null;
    const pl = unico ? plural(unico.nombre) : { palabra: 'unidades', articulo: 'lo que' };
    const deQue = unico ? `${pl.articulo} ${pl.palabra}` : 'lo que vendes';

    if (!er.cuantasVentas) return 'Este mes no hay ventas anotadas todavía.';

    if (er.resultadoOperacional >= 0) {
      return `Este mes ganaste ${pesos(er.resultadoOperacional)}, antes de impuestos. El impuesto lo ve tu contador.`;
    }

    const perdida = -er.resultadoOperacional;
    const frases = [`Este mes perdiste ${pesos(perdida)}.`];
    if (er.margenBruto > 0) {
      const faltaPara = [];
      if (er.distribucion > 0) faltaPara.push(nombreDelGrupo(er, 'distribucion'));
      if (er.administracion > 0) faltaPara.push(nombreDelGrupo(er, 'administracion'));
      frases.push(`El margen de ${deQue} cubre la cocina, pero no alcanza para ${faltaPara.join(' y ') || 'los gastos fijos'}.`);
    } else {
      frases.push(`Lo que cobras por ${deQue} no alcanza ni para lo que cuesta hacerlo.`);
    }

    // Las dos salidas, calculadas.
    const salidas = [];
    if (cv.faltan !== null && cv.faltan > 0) {
      salidas.push(`Con ${cv.faltan} ${unico ? pl.palabra : 'unidades'} más al mes`);
    }
    if (er.unidades > 0) {
      const extraNeto = techo(perdida, er.unidades);
      if (unico) {
        const netoActual = Math.round(unico.neto / unico.unidades);
        salidas.push(`subiendo el precio a ${pesos(precioParaNeto(netoActual + extraNeto, exento))}`);
      } else if (er.ventasNetas > 0) {
        const pct = Math.ceil(perdida * 100 / er.ventasNetas);
        salidas.push(`subiendo los precios un ${pct} %`);
      }
    }
    if (salidas.length) frases.push(`${salidas.join(', o ')}, quedas en cero.`);
    return frases.join(' ');
  }

  return {
    // utilidades
    aPesos, repartir, porMil, periodoAnterior,
    // unidades e IVA
    UNIDADES_USO, convertir, normalizarUnidad,
    netoDeCompra, netosDeLineas, netoDePrecio, precioParaNeto,
    // insumos
    ppp, comprasDeInsumo, costoDeInsumo, VENTANA_SIN_BODEGA,
    // mano de obra
    costoPorMinutoMili, costoMod,
    // ficha
    MARGEN_OBJETIVO_POR_DEFECTO, semaforo, precioSugerido, fichaDeCosto, simularPrecio,
    alternativaDeFicha,
    // el mes
    CLASES, CLASES_CIF, comportamientoDe, gastosDelMes, ventasDelMes,
    estadoDeResultados, historialDeResultados, cifEstimado, costeoVariable,
    CUADRANTES, ingenieriaDeMenu, rankingPorMargen, insumosQueMasSubieron,
    conclusionDelMes, plural,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Costeo;
