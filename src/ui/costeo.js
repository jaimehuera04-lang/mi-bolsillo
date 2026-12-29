/* ============================================================
   src/ui/costeo.js
   Las pantallas del costeo (Fase 10, ESPEC-COSTEO.md §3):
     - Costos y márgenes: cada producto con su semáforo.
     - La ficha de costo de un producto (la pantalla estrella).
     - Insumos: ingredientes, su costo y su historial de precios.
     - Gastos: plantillas de un toque y los que se repiten.
     - Equipo: el papel de cada persona y cómo se le paga.

   Vive aparte de ui/negocio.js por la misma razón que ese vive
   aparte de app.js: este proyecto se lee. Usa la MISMA hoja de
   sección y la MISMA hoja de formulario de la pestaña Negocio
   (UiNegocio las presta), así el botón atrás sigue cerrando una
   sola cosa.

   Las cuentas NO se hacen acá: todo sale de core/costeo.js a través
   de DatosCosteo. Esta capa solo dibuja y lee formularios.

   Los botones de acá usan atributos data-cst-*: el escucha de
   ui/negocio.js no los conoce y no los toca.
   ============================================================ */

const UiCosteo = (() => {
  'use strict';

  const $$$ = id => document.getElementById(id);
  const esc = t => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dinero = m => Dinero.formatear(m);
  const avisar = t => window.App.avisar(t);

  /* ---------------- Lo que está mirando la persona ---------------- */
  const estado = {
    fichaId: null,        // qué producto muestra la ficha
    simulando: false,     // si el simulador de precio está abierto
    borrador: null,       // { productoId, receta }: la receta a medio armar
  };

  /* ---------------- Cómo se escriben los números ---------------- */

  /** 446 → "44,6 %" */
  const pct = porMil => `${(porMil / 10).toLocaleString('es-CL', { maximumFractionDigits: 1 })} %`;

  /** Milipesos por unidad → "$4,5". Solo presentación: el cálculo ya se hizo en enteros. */
  const miliComoPesos = mili => {
    const pesos = mili / 1000;
    const decimales = Math.abs(pesos) >= 100 ? 0 : 2;
    return `$${pesos.toLocaleString('es-CL', { maximumFractionDigits: decimales })}`;
  };

  const cantidadLegible = n => (Number(n) || 0).toLocaleString('es-CL', { maximumFractionDigits: 3 });
  const unidad = u => DatosCosteo.NOMBRE_UNIDAD[u] || u || '';

  /* ---------------- Nombres que ve la persona ---------------- */

  const NOMBRE_CLASE = {
    mpi: 'Materia prima indirecta',
    moi: 'Ayuda en el taller o la cocina',
    cif_otro: 'Gasto del taller o la cocina',
    distribucion: 'Reparto y venta',
    administracion: 'Administración',
    financiero: 'Financiero',
    mod: 'Sueldo de quien hace el producto',
    inventario: 'Mercadería para revender o insumos',
  };
  const EJEMPLO_CLASE = {
    mpi: 'lo que se usa sin medir: hilo, etiquetas, bolsas, sal, aceite',
    moi: 'quien limpia o compra los insumos',
    cif_otro: 'luz, gas o arriendo del taller o la cocina',
    distribucion: 'repartidor, bencina, comisión de las apps, bolsas',
    administracion: 'arriendo del local, contador, patente, internet',
    financiero: 'intereses, comisiones del banco',
    mod: 'ya está en el costo por la receta: no se resta dos veces',
    inventario: 'lo que compras para vender o para hacer tus productos: poleras, telas, ingredientes. Va a bodega, no al gasto del mes',
  };
  const ROLES = [
    { id: 'mod',   nombre: 'Hace el producto',          ejemplo: 'arma los completos, cose, cocina' },
    { id: 'moi',   nombre: 'Ayuda a producir',          ejemplo: 'limpia, compra los insumos' },
    { id: 'venta', nombre: 'Vende o reparte',           ejemplo: 'repartidor, vendedora' },
    { id: 'admin', nombre: 'Administra',                ejemplo: 'caja, cuentas' },
  ];
  const NOMBRE_PAGO = { mensual: 'al mes', por_dia: 'al día', por_unidad: 'por unidad' };

  const opciones = (lista, elegido) => lista
    .map(o => `<option value="${esc(o.id)}" ${o.id === elegido ? 'selected' : ''}>${esc(o.nombre)}</option>`).join('');

  const opcionesClase = (elegida, conInventario) => Object.keys(NOMBRE_CLASE)
    .filter(k => conInventario || k !== 'inventario')
    .map(k => `<option value="${k}" ${k === elegida ? 'selected' : ''}>${esc(NOMBRE_CLASE[k])}</option>`).join('');

  const opcionesDocumento = elegido => Iva.DOCUMENTOS
    .map(d => `<option value="${d}" ${d === elegido ? 'selected' : ''}>${Iva.NOMBRES[d]}</option>`).join('');

  const chipSemaforo = f => `<span class="semaforo semaforo-${f.semaforo}">${pct(f.margenPorMil)}</span>`;

  /* ============================================================
     1. COSTOS Y MÁRGENES
     ============================================================ */

  /** El dato chico bajo el acceso de la pantalla principal. */
  function datoDeCostos() {
    try {
      const fichas = DatosCosteo.fichas();
      const rojos = fichas.filter(f => f.precio > 0 && f.semaforo === 'rojo').length;
      if (rojos) return `${rojos} en rojo`;
      const conReceta = fichas.filter(f => !f.manual).length;
      return conReceta ? `${conReceta} con receta` : 'Arma tus recetas';
    } catch (_) { return ''; }
  }

  function costos(h) {
    const objetivo = (DatosNegocio.ajustes().margenObjetivo) || 60;
    const fichas = DatosCosteo.fichas().filter(f => h.calza(f.nombre));
    const sinInsumos = !DatosCosteo.insumos().length;

    return h.cabecera('Costos y márgenes', `
      <button class="boton" data-form="producto">+ Producto nuevo</button>
      <p class="ayuda" style="margin:10px 0 10px">
        Cuánto te cuesta hacer cada cosa y cuánto te deja, sobre el precio sin IVA.
        Verde: llega a tu ${objetivo} %. Amarillo: entre 30 % y ${objetivo} %. Rojo: menos de 30 %.
      </p>
      ${sinInsumos ? `
        <div class="consejo">
          <strong>${Iconos.ico('balanza')} Parte por tus insumos</strong>
          Anota los ingredientes con lo que pagaste por ellos. Después armas la receta de cada
          producto y la app saca su costo, peso por peso.
          <button class="boton secundario" data-seccion="insumos" style="margin-top:10px">Ir a Insumos</button>
        </div>` : ''}
      ${h.buscador('Buscar un producto…')}`)
      + (fichas.length ? `<ul class="lista">${fichas.map(lineaDeFicha).join('')}</ul>` : h.vacio(
          '📦', 'Todavía no hay productos',
          'Toca «+ Producto nuevo», ponle nombre y precio, y después le armas la receta.'));
  }

  function lineaDeFicha(f) {
    const detalle = f.manual
      ? (f.costoUnitario ? `Costo a mano: ${dinero(f.costoUnitario)} · sin receta` : 'Sin costo ni receta')
      : `Cuesta ${dinero(f.costoUnitario)} · deja ${dinero(f.margen)}`;
    return `
      <li class="movimiento" data-cst-ficha="${esc(f.productoId)}">
        <span class="emoji">${Iconos.ico(f.manual ? 'etiqueta' : 'calculadora')}</span>
        <div class="info">
          <strong>${esc(f.nombre)}</strong>
          <span class="ayuda">${esc(detalle)}</span>
        </div>
        <div class="monto">
          <strong>${dinero(f.precio)}</strong>
          ${f.precio > 0 && (f.costoUnitario > 0 || !f.manual) ? chipSemaforo(f) : ''}
        </div>
      </li>`;
  }

  /* ============================================================
     2. LA FICHA DE COSTO (ESPEC-COSTEO.md §3.1)
     ============================================================ */

  function ficha(h) {
    const p = DatosNegocio.productoPorId(estado.fichaId);
    if (!p) return h.cabecera('Ficha de costo') + h.vacio('📦', 'Ese producto ya no está', '');
    const ctx = DatosCosteo.contexto();
    const f = DatosCosteo.fichaDe(p.id, null, ctx);
    const volver = `<button class="boton fantasma chico" data-cst-ir="costos">← Costos y márgenes</button>`;
    const precio = `
      <div class="ficha-precio">
        <span>Precio ${dinero(f.precio)}</span>
        <span class="ayuda">${ctx.exento ? 'exento de IVA' : `sin IVA: ${dinero(f.neto)}`}</span>
      </div>`;

    if (f.manual) {
      return h.cabecera(p.nombre, volver) + `
        <div class="tarjeta">
          ${precio}
          ${f.costoUnitario > 0
            ? `<p>Este producto no tiene receta. Usa el costo que escribiste a mano:
                 <strong>${dinero(f.costoUnitario)}</strong>.</p>
               ${f.precio > 0 ? `<p>Te deja <strong>${dinero(f.margen)}</strong> por unidad ${chipSemaforo(f)}</p>` : ''}`
            : `<p>Este producto no tiene receta ni costo, así que todavía no se sabe cuánto te deja.
                 Mientras tanto, la ganancia de cada venta se ve más alta de lo que es.</p>`}
          <p class="ayuda">Si lo haces tú (un completo, una torta, una polera estampada), arma su
             receta y la app calcula el costo con lo que de verdad pagas por cada ingrediente.
             Si lo compras hecho para revender (una polera, una bebida), basta con escribir lo que te cuesta.</p>
          <div class="fila-botones">
            <button class="boton secundario" data-producto="${esc(p.id)}">${Iconos.ico('lapiz')} ${f.costoUnitario > 0 ? 'Cambiar precio o costo' : 'Escribir lo que me cuesta'}</button>
            <button class="boton" data-cst-form="receta" data-id="${esc(p.id)}">Armar su receta</button>
          </div>
        </div>`;
    }

    const fila = (nombre, detalle, monto, clase) => `
      <div class="ficha-fila ${clase || ''}">
        <span class="nombre">${nombre}</span>
        <span class="detalle">${detalle || ''}</span>
        <span class="monto">${monto}</span>
      </div>`;

    const lineas = f.lineas.map(l => fila(
      esc(l.nombre),
      l.sinCosto
        ? `${cantidadLegible(l.cantidad)} ${esc(unidad(l.unidad))} · <button class="enlace" data-cst-form="compraInsumo" data-id="${esc(l.insumoId)}">sin precio: anota una compra</button>`
        : `${cantidadLegible(l.cantidad)} ${esc(unidad(l.unidad))} × ${miliComoPesos(l.costoMili)}`,
      dinero(l.pesos), 'sub')).join('');

    const persona = f.modo === 'por_minuto' && p.receta.mod
      ? DatosNegocio.fichaPorId('empleados', p.receta.mod.trabajadorId) : null;
    const detalleMod = !p.receta.mod ? 'no anotada'
      : f.modo === 'por_minuto'
        ? `${cantidadLegible(p.receta.mod.valor)} min${persona ? ` de ${esc(persona.nombre)}` : ''}`
        : 'por unidad';

    const nombreBase = f.cifBase === 'mpd' ? 'según la materia prima' : 'por unidades vendidas';
    const notaCif = ctx.cifHayHistoria
      ? `Estimado con ${ctx.cifMeses === 1 ? 'el mes anterior' : `los ${ctx.cifMeses} meses anteriores`}, repartido ${nombreBase}. Al cerrar el mes se calcula con lo real.`
      : 'Todavía no hay un mes anterior con ventas para estimarlos: van en $0. Se llenan solos cuando anotes gastos de la cocina (gas, luz, mayo) y vendas.';

    const objetivo = f.margenObjetivo;
    const sugerencia = f.margenPorMil >= objetivo * 10
      ? `Llega a tu objetivo de ${objetivo} %.`
      : f.precioSugerido
        ? `Si quieres ${objetivo} % de margen, el precio sería ${dinero(f.precioSugerido)}${ctx.exento ? '' : ' con IVA'}.`
        : '';

    const alt = DatosCosteo.alternativaDe(p.id);
    const textoAlt = alt
      ? `${esc(alt.nombre)} es el ${pct(alt.pesoPorMil)} del costo.`
        + (alt.nuevaCantidad !== null && alt.nuevoMargenPorMil > f.margenPorMil
          ? ` Si bajas a ${cantidadLegible(alt.nuevaCantidad)} ${esc(unidad(alt.unidad))}, el margen sube a ${pct(alt.nuevoMargenPorMil)}.`
          : '')
      : '';

    return h.cabecera(p.nombre, volver) + `
      <div class="tarjeta ficha-costo">
        ${precio}
        ${fila('<strong>Materia prima directa</strong>', '', `<strong>${dinero(f.mpd)}</strong>`)}
        ${lineas}
        ${f.mermaPct ? fila(`Merma ${f.mermaPct} %`, 'lo que se pierde', dinero(f.mermaPesos), 'sub') : ''}
        ${fila('<strong>Mano de obra directa</strong>', detalleMod, `<strong>${dinero(f.mod)}</strong>`)}
        ${fila('<strong>Costos indirectos</strong>', `estimado, ${nombreBase}`, `<strong>${dinero(f.cif)}</strong>`)}
        <p class="ayuda ficha-nota">${esc(notaCif)}</p>
        ${fila('<strong>COSTO UNITARIO</strong>', '', `<strong>${dinero(f.costoUnitario)}</strong>`, 'total')}
        <div class="ficha-margen">
          <span>Te deja <strong class="${f.margen < 0 ? 'rojo' : ''}">${dinero(f.margen)}</strong> por unidad</span>
          ${chipSemaforo(f)}
        </div>
        ${barra(f)}
        ${f.faltanCostos.length ? `<p class="aviso-negocio nivel-medio" style="margin-top:10px"><span class="icono">${Iconos.ico('alerta')}</span>
          <span><strong>Falta el precio de ${esc(f.faltanCostos.join(', '))}</strong>
          Anota una compra y el costo se corrige solo.</span></p>` : ''}
        ${sugerencia ? `<p class="ficha-frase">${esc(sugerencia)}</p>` : ''}
        ${textoAlt ? `<p class="ficha-frase">${textoAlt}</p>` : ''}
      </div>

      <div class="fila-botones">
        <button class="boton secundario" data-cst-form="receta" data-id="${esc(p.id)}">${Iconos.ico('lapiz')} Editar receta</button>
        <button class="boton secundario" data-producto="${esc(p.id)}">${Iconos.ico('etiqueta')} Nombre y precio</button>
        <button class="boton secundario" data-cst-simular>${Iconos.ico('calculadora')} Simular precio</button>
      </div>
      <div id="cstSimulador" class="tarjeta" ${estado.simulando ? '' : 'hidden'}>
        <label for="cstSimPrecio">Si lo vendiera en…</label>
        <input type="range" id="cstSimRango" min="${Math.max(0, Math.round(f.costoUnitario * 0.8))}"
               max="${Math.max(f.precio * 2, f.precioSugerido || 0, 1000)}" step="10" value="${f.precio}">
        <input type="number" id="cstSimPrecio" inputmode="numeric" min="0" step="1" value="${f.precio}">
        <div id="cstSimResultado"></div>
      </div>
      <p class="ayuda" style="margin-top:12px">Antes de impuestos. El impuesto lo ve tu contador.</p>`;
  }

  /** La barra apilada: MPD / MOD / CIF / margen, sobre el precio sin IVA. */
  function barra(f) {
    const base = Math.max(f.neto, f.costoUnitario, 1);
    const partes = [
      { clase: 'mpd', nombre: 'Materia prima', monto: f.mpd },
      { clase: 'mod', nombre: 'Mano de obra', monto: f.mod },
      { clase: 'cif', nombre: 'Indirectos', monto: f.cif },
      { clase: f.margen >= 0 ? 'margen' : 'perdida', nombre: f.margen >= 0 ? 'Te queda' : 'Pierdes', monto: Math.abs(f.margen) },
    ].filter(x => x.monto > 0);
    return `
      <div class="barra-apilada" role="img" aria-label="${esc(partes.map(x => `${x.nombre} ${dinero(x.monto)}`).join(', '))}">
        ${partes.map(x => `<span class="${x.clase}" style="width:${(x.monto * 100 / (f.margen >= 0 ? base : f.costoUnitario + Math.abs(f.margen))).toFixed(2)}%"></span>`).join('')}
      </div>
      <div class="barra-leyenda">
        ${partes.map(x => `<span><i class="${x.clase}"></i>${x.nombre} ${dinero(x.monto)}</span>`).join('')}
      </div>`;
  }

  function simular(precio) {
    const caja = $$$('cstSimResultado');
    const p = DatosNegocio.productoPorId(estado.fichaId);
    if (!caja || !p) return;
    const ctx = DatosCosteo.contexto();
    const f = DatosCosteo.fichaDe(p.id, null, ctx);
    const base = DatosCosteo.baseDeEquilibrio();
    const s = Costeo.simularPrecio(f, precio, base
      ? { exento: ctx.exento, costoVariableUnidad: f.mpd + f.mod + base.variablePorUnidad, costosFijos: base.fijos }
      : { exento: ctx.exento });
    const mes = base ? Fechas.nombreMes(...(([a, m]) => [a, m - 1])(base.periodo.split('-').map(Number))) : '';
    caja.innerHTML = `
      <p>A <strong>${dinero(s.precio)}</strong> te deja <strong class="${s.margen < 0 ? 'rojo' : ''}">${dinero(s.margen)}</strong>
         por unidad <span class="semaforo semaforo-${s.semaforo}">${pct(s.margenPorMil)}</span></p>
      <p class="ayuda">${base
        ? (s.puntoEquilibrio
          ? `Si solo vendieras esto, con los gastos fijos de ${esc(mes)} (${dinero(base.fijos)}) necesitarías vender ${s.puntoEquilibrio.toLocaleString('es-CL')} al mes para no perder.`
          : 'A ese precio no cubre ni lo que cuesta hacerlo: ningún volumen alcanza.')
        : 'Cuando tengas un mes con ventas y gastos anotados, acá vas a ver cuántas necesitas vender para no perder.'}</p>`;
  }

  /* ============================================================
     3. INSUMOS
     ============================================================ */

  function insumos(h) {
    const lista = DatosCosteo.insumos(true).filter(i => h.calza(i.nombre));
    const descontar = !!DatosNegocio.ajustes().descontarInsumos;
    const hayInsumos = DatosCosteo.insumos().length > 0;
    return h.cabecera('Insumos', `
      <button class="boton" data-cst-form="insumo">+ Agregar un insumo</button>
      ${hayInsumos ? `
        <div class="consejo" style="margin-top:10px">
          <strong>${Iconos.ico('calculadora')} ¿Ya están tus ingredientes?</strong>
          Ahora crea lo que vendes (el completo, la torta) y dile qué lleva. Con eso la app
          saca cuánto te cuesta cada uno.
          <button class="boton secundario" data-form="producto" style="margin-top:10px">+ Producto nuevo</button>
        </div>` : ''}
      <p class="ayuda" style="margin:10px 0 0">
        Los ingredientes con que haces lo que vendes. Su costo sale de lo que pagaste en tus
        compras (promedio ponderado), sin IVA si te dieron factura.
      </p>
      ${h.buscador('Buscar un insumo…')}`)
      + (lista.length ? `<ul class="lista">${lista.map(i => {
        const c = DatosCosteo.costoDe(i.id);
        return `
          <li class="movimiento ${i.activo === false ? 'anulado' : ''}" data-cst-insumo="${esc(i.id)}">
            <span class="emoji">${Iconos.ico('balanza')}</span>
            <div class="info">
              <strong>${esc(i.nombre)}${i.activo === false ? ' · inactivo' : ''}</strong>
              <span class="ayuda">${i.clase === 'mpi' ? 'Se reparte entre todo' : 'Va en la receta'}${descontar ? ` · quedan ${cantidadLegible(DatosCosteo.stockDe(i.id))} ${esc(unidad(i.unidad))}` : ''}</span>
            </div>
            <div class="monto">
              ${c.costoMili ? `<strong>${miliComoPesos(c.costoMili)}</strong><span class="ayuda">el ${esc(unidad(i.unidad) === 'u' ? 'unidad' : unidad(i.unidad))}</span>`
                            : '<span class="ayuda">sin compras</span>'}
            </div>
          </li>`;
      }).join('')}</ul>` : h.vacio(
        '⚖️', vista() ? 'No encontramos ese insumo' : 'Todavía no hay insumos',
        'Pan, palta, vienesas, carne, tela, harina: lo que compras para hacer lo que vendes.'));
  }
  const vista = () => { const b = $$$('buscadorNegocio'); return b && b.value; };

  /* ---------------- Formulario del insumo ---------------- */

  function formInsumo({ id, volverA }, { tituloForm }) {
    const i = id ? DatosCosteo.insumoPorId(id) : null;
    const usos = i ? DatosCosteo.usosDeInsumo(i.id) : { compras: 0, recetas: [] };
    const unidadUso = i ? i.unidad : 'unidad';
    return tituloForm(i ? i.nombre : 'Insumo nuevo') + `
      <form id="formCosteo" data-guardar="insumo" data-id="${i ? esc(i.id) : ''}" data-volver-a="${esc(volverA || '')}">
        <label for="cstINombre">¿Cómo se llama?</label>
        <input type="text" id="cstINombre" required autocomplete="off" value="${esc(i ? i.nombre : '')}" placeholder="Polera lisa, tela, palta">

        <label for="cstIUnidad">¿En qué lo mides en la receta?</label>
        <select id="cstIUnidad" ${usos.compras ? 'disabled' : ''}>
          ${opciones([
            { id: 'unidad', nombre: 'Unidades (poleras lisas, botones, pan, huevos)' },
            { id: 'g', nombre: 'Gramos (harina, carne, tela al peso)' },
            { id: 'ml', nombre: 'Mililitros (tinta, pintura, aceite, leche)' },
          ], unidadUso)}
        </select>
        ${usos.compras ? '<p class="ayuda">Ya tiene compras anotadas, así que la unidad queda fija.</p>' : ''}

        <label for="cstIClase">¿Cómo se usa?</label>
        <select id="cstIClase">
          ${opciones([
            { id: 'mpd', nombre: 'Se mide en cada producto (va en la receta)' },
            { id: 'mpi', nombre: 'Se usa sin medir: hilo, etiquetas, sal (se reparte)' },
          ], i ? i.clase : 'mpd')}
        </select>
        <p class="ayuda">Lo que se usa sin medir no va en la receta: su compra se reparte entre todo lo que vendes.
           Si lo compras hecho para revender tal cual, no es un insumo: anótalo como producto con su costo.</p>

        ${i ? fichaDelInsumo(i, usos) : `
          <hr class="separador">
          <h3>¿Cuánto pagaste la última vez? <span class="ayuda">(opcional)</span></h3>
          ${camposDeCompra(unidadUso)}
          <p class="ayuda">Se anota como un gasto del negocio, con su documento, igual que en Gastos.
             Si ya lo anotaste allá, deja esto vacío.</p>`}

        <div class="fila-botones" style="margin-top:18px">
          ${i ? (usos.compras || usos.recetas.length
            ? `<button type="button" class="boton secundario" data-cst-activo="${esc(i.id)}">${i.activo === false ? 'Volver a usarlo' : 'Dejar inactivo'}</button>`
            : `<button type="button" class="boton peligro" data-cst-borrar-insumo="${esc(i.id)}">Borrar</button>`) : ''}
          <button type="submit" class="boton">Guardar</button>
        </div>
      </form>`;
  }

  function fichaDelInsumo(i, usos) {
    const c = DatosCosteo.costoDe(i.id);
    const historial = DatosCosteo.historialDePrecios(i.id);
    return `
      <hr class="separador">
      <div class="negocio-detalle">
        <div><span>Te cuesta hoy</span><strong>${c.costoMili ? `${miliComoPesos(c.costoMili)} el ${esc(unidad(i.unidad))}` : 'sin compras'}</strong></div>
        <div><span>Lo usan</span><strong>${usos.recetas.length ? esc(usos.recetas.map(p => p.nombre).join(', ')) : 'ninguna receta'}</strong></div>
      </div>
      <button type="button" class="boton secundario" data-cst-form="compraInsumo" data-id="${esc(i.id)}" style="margin-top:12px">
        ${Iconos.ico('bandeja')} Anotar una compra
      </button>
      ${historial.length ? `
        <h3 style="margin-top:16px">Lo que has pagado</h3>
        <ul class="lista">${historial.map(x => `
          <li class="movimiento">
            <span class="emoji">${Iconos.ico('recibo')}</span>
            <div class="info"><strong>${Fechas.fechaLegible(x.fecha)}</strong>
              <span class="ayuda">${cantidadLegible(x.cantidad)} ${esc(unidad(i.unidad))} por ${dinero(x.neto)}</span></div>
            <div class="monto"><strong>${miliComoPesos(x.costoMili)}</strong><span class="ayuda">el ${esc(unidad(i.unidad))}</span></div>
          </li>`).join('')}</ul>` : ''}`;
  }

  /** Cantidad, unidad de compra, total y documento. Se usa en dos formularios. */
  function camposDeCompra(unidadUso) {
    return `
      <div class="fila-dos">
        <div>
          <label for="cstCCantidad">Compraste</label>
          <input type="number" id="cstCCantidad" inputmode="decimal" min="0" step="any" placeholder="2">
        </div>
        <div>
          <label for="cstCUnidad">de</label>
          <select id="cstCUnidad">${opciones(DatosCosteo.UNIDADES_COMPRA[unidadUso], DatosCosteo.UNIDADES_COMPRA[unidadUso][0].id)}</select>
        </div>
      </div>
      <div class="fila-dos">
        <div>
          <label for="cstCTotal">Pagaste en total</label>
          <input type="number" id="cstCTotal" inputmode="numeric" min="0" step="1" placeholder="10710">
        </div>
        <div>
          <label for="cstCDoc">Te dieron</label>
          <select id="cstCDoc">${opcionesDocumento('factura')}</select>
        </div>
      </div>
      <p class="ayuda" id="cstCSaleA"></p>`;
  }

  function formCompraInsumo({ id }, { tituloForm }) {
    const i = DatosCosteo.insumoPorId(id);
    if (!i) return tituloForm('Compra') + '<p class="ayuda">Ese insumo ya no está.</p>';
    return tituloForm(`Compra de ${i.nombre}`) + `
      <form id="formCosteo" data-guardar="compraInsumo" data-id="${esc(i.id)}">
        ${camposDeCompra(i.unidad)}
        <div class="fila-dos">
          <div>
            <label for="cstCFecha">Fecha</label>
            <input type="date" id="cstCFecha" value="${Fechas.hoyISO()}">
          </div>
          <div>
            <label for="cstCProveedor">A quién</label>
            <select id="cstCProveedor">
              <option value="">Sin proveedor</option>
              ${DatosNegocio.proveedores().map(x => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join('')}
            </select>
          </div>
        </div>
        <p class="ayuda">Es un gasto del negocio: queda en Gastos con su folio y entra al resumen del IVA.</p>
        <button type="submit" class="boton" style="margin-top:16px">Guardar la compra</button>
      </form>`;
  }

  /** "Te sale a $4,5 el gramo, sin IVA": se recalcula mientras se escribe. */
  function actualizarSaleA() {
    const caja = $$$('cstCSaleA');
    if (!caja) return;
    const form = $$$('formCosteo');
    const ins = form && form.dataset.id ? DatosCosteo.insumoPorId(form.dataset.id) : null;
    const unidadUso = ins ? ins.unidad : ($$$('cstIUnidad') || {}).value;
    const enUso = Costeo.convertir(Number(($$$('cstCCantidad') || {}).value), ($$$('cstCUnidad') || {}).value, unidadUso);
    const total = Math.round(Number(($$$('cstCTotal') || {}).value) || 0);
    if (!enUso || !total) { caja.textContent = ''; return; }
    const exento = !!DatosNegocio.ajustes().exentoIva;
    const neto = Costeo.netoDeCompra({ monto: total, documento: ($$$('cstCDoc') || {}).value }, exento);
    const mili = Math.round(neto * 1000 / enUso);
    caja.textContent = `Te sale a ${miliComoPesos(mili)} el ${unidad(unidadUso) === 'u' ? 'unidad' : unidad(unidadUso)}`
      + (neto !== total ? ' sin IVA (el IVA de la factura lo recuperas).' : '.');
  }

  function leerCompra() {
    const cantidad = Number(($$$('cstCCantidad') || {}).value) || 0;
    const total = Math.round(Number(($$$('cstCTotal') || {}).value) || 0);
    return { cantidad, total, unidadCompra: ($$$('cstCUnidad') || {}).value, documento: ($$$('cstCDoc') || {}).value };
  }

  /* ============================================================
     4. LA RECETA
     ============================================================ */

  function formReceta({ id }, { tituloForm }) {
    const p = DatosNegocio.productoPorId(id);
    if (!p) return tituloForm('Receta') + '<p class="ayuda">Ese producto ya no está.</p>';
    const r = estado.borrador && estado.borrador.productoId === p.id
      ? estado.borrador.receta
      : (p.receta ? JSON.parse(JSON.stringify(p.receta)) : { mpd: [], mod: null, mermaPct: 0 });
    estado.borrador = null;
    const equipo = DatosNegocio.empleados();
    const modo = r.mod ? r.mod.modo : '';

    return tituloForm(`Receta de ${p.nombre}`) + `
      <form id="formCosteo" data-guardar="receta" data-id="${esc(p.id)}">
        <p class="ayuda">Lo que lleva UNA unidad. Lo que se usa sin medir (hilo, sal) no va acá:
           se reparte solo.</p>
        ${DatosCosteo.insumos().some(i => i.clase !== 'mpi') ? '' : `
          <p class="consejo">Todavía no tienes insumos. Toca «+ Insumo nuevo» para crear el primero
             (la tela, la polera lisa, la harina), o guarda así y armas la receta después.</p>`}
        <div id="cstLineas">${(r.mpd || []).map(lineaDeReceta).join('')}</div>
        <div class="fila-botones">
          <button type="button" class="boton secundario" data-cst-linea>+ Ingrediente</button>
          <button type="button" class="boton fantasma" data-cst-insumo-nuevo="${esc(p.id)}">+ Insumo nuevo</button>
        </div>

        <label for="cstMerma">Merma: lo que se pierde (%)</label>
        <input type="number" id="cstMerma" inputmode="numeric" min="0" max="50" step="1" value="${r.mermaPct || 0}">
        <p class="ayuda">Lo que se corta de más en la tela, el pan que se quema. Entre 0 y 50.</p>

        <hr class="separador">
        <h3>Mano de obra directa</h3>
        <label for="cstModModo">¿Cómo le pagas a quien lo hace?</label>
        <select id="cstModModo">
          ${opciones([
            { id: '', nombre: 'No lo anoto (lo hago yo, o va en otro lado)' },
            { id: 'por_unidad', nombre: 'Por cada uno que hace' },
            { id: 'por_minuto', nombre: 'Por su tiempo (tiene sueldo)' },
          ], modo)}
        </select>
        <div id="cstModUnidad" ${modo === 'por_unidad' ? '' : 'hidden'}>
          <label for="cstModValor">Le pagas por cada uno</label>
          <input type="number" id="cstModValor" inputmode="numeric" min="0" step="1" value="${modo === 'por_unidad' ? r.mod.valor : ''}" placeholder="150">
        </div>
        <div id="cstModTiempo" ${modo === 'por_minuto' ? '' : 'hidden'}>
          <div class="fila-dos">
            <div>
              <label for="cstModMinutos">Minutos por unidad</label>
              <input type="number" id="cstModMinutos" inputmode="decimal" min="0" step="any" value="${modo === 'por_minuto' ? r.mod.valor : ''}" placeholder="1,5">
            </div>
            <div>
              <label for="cstModPersona">¿Quién?</label>
              <select id="cstModPersona">
                ${equipo.length ? equipo.map(e => `<option value="${esc(e.id)}" ${r.mod && r.mod.trabajadorId === e.id ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('')
                                : '<option value="">Primero agrégalo en Equipo</option>'}
              </select>
            </div>
          </div>
          <p class="ayuda">Su minuto sale de su sueldo y sus horas, en Equipo.</p>
        </div>

        <div class="tarjeta vista-previa" id="cstVistaPrevia"></div>

        <div class="fila-botones" style="margin-top:14px">
          ${p.receta ? `<button type="button" class="boton peligro" data-cst-quitar-receta="${esc(p.id)}">Quitar la receta</button>` : ''}
          <button type="submit" class="boton">Guardar receta</button>
        </div>
      </form>`;
  }

  function lineaDeReceta(l) {
    const lista = DatosCosteo.insumos().filter(i => i.clase !== 'mpi' || (l && i.id === l.insumoId));
    const elegido = l ? DatosCosteo.insumoPorId(l.insumoId) : lista[0];
    return `
      <div class="linea-editable linea-receta">
        <select class="cst-insumo">
          ${lista.map(i => `<option value="${esc(i.id)}" data-unidad="${esc(i.unidad)}" ${elegido && i.id === elegido.id ? 'selected' : ''}>${esc(i.nombre)}</option>`).join('')}
        </select>
        <input type="number" class="cst-cantidad" inputmode="decimal" min="0" step="any" value="${l ? l.cantidad : ''}" placeholder="1">
        <span class="cst-unidad">${esc(unidad(elegido ? elegido.unidad : ''))}</span>
        <button type="button" class="boton fantasma chico" data-cst-quitar-linea>✕</button>
      </div>`;
  }

  /** La receta tal como está en pantalla, sin guardar. */
  function leerReceta() {
    const mpd = [...document.querySelectorAll('#cstLineas .linea-receta')].map(fila => ({
      insumoId: fila.querySelector('.cst-insumo').value,
      cantidad: Number(fila.querySelector('.cst-cantidad').value) || 0,
    })).filter(l => l.insumoId);
    const modo = ($$$('cstModModo') || {}).value;
    const mod = modo === 'por_unidad'
      ? { modo, valor: Math.round(Number($$$('cstModValor').value) || 0) }
      : modo === 'por_minuto'
        ? { modo, valor: Number($$$('cstModMinutos').value) || 0, trabajadorId: $$$('cstModPersona').value }
        : null;
    return { mpd, mod, mermaPct: Math.round(Number(($$$('cstMerma') || {}).value) || 0) };
  }

  /** El costo y el margen de lo que está en pantalla, al tiro. */
  function vistaPrevia() {
    const caja = $$$('cstVistaPrevia');
    const form = $$$('formCosteo');
    if (!caja || !form) return;
    const r = leerReceta();
    const f = DatosCosteo.fichaDe(form.dataset.id, { ...r, mpd: r.mpd.filter(l => l.cantidad > 0) });
    if (!f) { caja.innerHTML = ''; return; }
    caja.innerHTML = `
      <div class="ficha-fila"><span class="nombre">Materia prima</span><span class="detalle"></span><span class="monto">${dinero(f.mpd)}</span></div>
      <div class="ficha-fila"><span class="nombre">Mano de obra</span><span class="detalle"></span><span class="monto">${dinero(f.mod)}</span></div>
      <div class="ficha-fila"><span class="nombre">Indirectos (estimado)</span><span class="detalle"></span><span class="monto">${dinero(f.cif)}</span></div>
      <div class="ficha-fila total"><span class="nombre"><strong>Costo unitario</strong></span><span class="detalle"></span><span class="monto"><strong>${dinero(f.costoUnitario)}</strong></span></div>
      ${f.precio ? `<div class="ficha-margen"><span>Te deja <strong>${dinero(f.margen)}</strong></span>${chipSemaforo(f)}</div>` : ''}`;
  }

  /* ============================================================
     5. GASTOS: plantillas y los que se repiten
     ============================================================ */

  /** Lo que va arriba en la sección Gastos de la pestaña Negocio. */
  function extraDeGastos(periodo) {
    const por = DatosCosteo.recurrentesPorConfirmar(periodo);
    const sin = DatosCosteo.sinClasificar(periodo);
    return `
      <p class="etiqueta" style="margin:0 0 6px">Anotar un gasto</p>
      <div class="rejilla-plantillas">
        ${DatosCosteo.PLANTILLAS.map(t => `
          <button class="plantilla" data-cst-plantilla="${t.id}">
            ${Iconos.ico(t.icono)}<span>${esc(t.nombre)}</span>
          </button>`).join('')}
        <button class="plantilla" data-cst-plantilla="otro">${Iconos.ico('mas')}<span>Otro</span></button>
      </div>
      ${DatosCosteo.insumos().length ? `<button class="boton secundario" data-seccion="insumos" style="margin-top:8px">${Iconos.ico('balanza')} Compra de insumos</button>` : ''}

      ${por.length ? `
        <div class="tarjeta" style="margin-top:12px">
          <h3>${Iconos.ico('repetir')} Se repiten este mes</h3>
          <p class="ayuda">Confírmalos cuando los pagues. Si cambió el monto, tócalo para corregirlo.</p>
          <ul class="lista">${por.map(x => `
            <li class="movimiento">
              <span class="emoji">${Iconos.ico('calendario')}</span>
              <div class="info" data-cst-cambiar-recurrente="${esc(x.origen.id)}">
                <strong>${esc(x.origen.descripcion || 'Gasto')}</strong>
                <span class="ayuda">${dinero(x.origen.monto)} · el ${Fechas.fechaLegible(x.fecha)} · cambiar</span>
              </div>
              <button class="boton chico" data-cst-confirmar="${esc(x.origen.id)}" data-periodo="${esc(periodo)}">Pagado</button>
              <button class="boton fantasma chico" data-cst-no-repetir="${esc(x.origen.id)}" aria-label="Ya no se repite">✕</button>
            </li>`).join('')}</ul>
        </div>` : ''}

      ${sin.length ? `
        <div class="aviso-negocio nivel-medio" style="margin-top:12px">
          <span class="icono">${Iconos.ico('calculadora')}</span>
          <div>
            <strong>${sin.length} ${sin.length === 1 ? 'gasto' : 'gastos'} sin tipo (${dinero(sin.reduce((t, c) => t + c.monto, 0))})</strong>
            <span>El estado de resultados no sabe dónde ponerlos. Tócalos abajo en la lista para decirle.</span>
          </div>
        </div>` : ''}`;
  }

  /** Bajo cada gasto de la lista: su tipo, o un botón para decírselo. */
  function chipDeGasto(c) {
    const lineas = c.lineas || [];
    if (!c.claseCosto && (lineas.some(l => l.insumoId || l.productoId) || c.categoria === 'mercaderia')) return '';
    return c.claseCosto
      ? `<button type="button" class="chip-clase" data-cst-clasificar="${esc(c.id)}">${esc(NOMBRE_CLASE[c.claseCosto])} · ${c.comportamiento === 'variable' ? 'variable' : 'fijo'}${c.recurrente ? ' · cada mes' : ''}</button>`
      : `<button type="button" class="chip-clase sin" data-cst-clasificar="${esc(c.id)}">¿De qué tipo es?</button>`;
  }

  function formGasto({ plantilla, recurrenteDe, periodo }, { tituloForm }) {
    const origen = recurrenteDe ? DatosNegocio.compraPorId(recurrenteDe) : null;
    const t = origen
      ? { nombre: origen.descripcion, claseCosto: origen.claseCosto, comportamiento: origen.comportamiento, repite: true }
      : DatosCosteo.PLANTILLAS.find(x => x.id === plantilla) || { id: 'otro', nombre: '', claseCosto: null, comportamiento: 'fijo', repite: false };
    const esSueldo = t.id === 'sueldo';
    const equipo = DatosNegocio.empleados();
    const fecha = origen
      ? (DatosCosteo.recurrentesPorConfirmar(periodo).find(x => x.origen.id === origen.id) || {}).fecha || Fechas.hoyISO()
      : Fechas.hoyISO();
    const doc = origen ? origen.documento : (t.id === 'otro' ? 'boleta' : 'sin_documento');

    return tituloForm(origen ? `${t.nombre} de este mes` : (t.nombre || 'Otro gasto')) + `
      <form id="formCosteo" data-guardar="gasto" data-recurrente-de="${esc(origen ? origen.id : '')}" data-periodo="${esc(periodo || '')}">
        ${esSueldo ? `
          <label for="cstGPersona">¿A quién?</label>
          <select id="cstGPersona">
            ${equipo.map(e => `<option value="${esc(e.id)}" data-rol="${esc(e.rolCosto || '')}">${esc(e.nombre)}</option>`).join('')}
            <option value="">Otra persona</option>
          </select>` : ''}
        <label for="cstGDesc">¿Qué fue?</label>
        <input type="text" id="cstGDesc" required autocomplete="off" value="${esc(esSueldo && equipo[0] ? `Sueldo ${equipo[0].nombre}` : t.nombre)}" placeholder="Bolsas de delivery">

        <label for="cstGMonto">Monto</label>
        <input type="number" id="cstGMonto" inputmode="numeric" min="0" step="1" required value="${origen ? origen.monto : ''}" placeholder="200000">

        <details class="mas-opciones" ${t.claseCosto || esSueldo ? '' : 'open'}>
          <summary>Fecha, documento y tipo</summary>
          <div class="fila-dos">
            <div>
              <label for="cstGFecha">Fecha</label>
              <input type="date" id="cstGFecha" value="${esc(fecha)}">
            </div>
            <div>
              <label for="cstGDoc">Te dieron</label>
              <select id="cstGDoc">${opcionesDocumento(doc)}</select>
            </div>
          </div>
          <label for="cstGClase">¿De qué tipo es?</label>
          <select id="cstGClase">
            ${t.claseCosto || esSueldo ? '' : '<option value="">Elige uno…</option>'}
            ${opcionesClase(esSueldo ? claseDeSueldo(equipo[0]) : t.claseCosto, true)}
          </select>
          <p class="ayuda" id="cstGEjemplo">${esc(EJEMPLO_CLASE[esSueldo ? claseDeSueldo(equipo[0]) : t.claseCosto] || '')}</p>
          <label for="cstGComp">¿Cambia con lo que vendes?</label>
          <select id="cstGComp">
            ${opciones([
              { id: 'fijo', nombre: 'No: se paga igual vendas poco o mucho' },
              { id: 'variable', nombre: 'Sí: sube si vendes más' },
            ], t.comportamiento || 'fijo')}
          </select>
        </details>

        ${origen ? '' : `
          <label class="interruptor">
            <input type="checkbox" id="cstGRepite" ${t.repite ? 'checked' : ''}>
            <span>Se repite cada mes</span>
          </label>
          <p class="ayuda">Los que se repiten te aparecen el mes siguiente para confirmarlos con un toque.</p>`}

        <button type="submit" class="boton" style="margin-top:16px">Guardar gasto</button>
      </form>`;
  }

  const claseDeSueldo = persona => (persona && DatosCosteo.CLASE_DEL_ROL[persona.rolCosto]) || 'administracion';

  /** Para un gasto ya anotado: decirle de qué tipo es. */
  function formClasificar({ id }, { tituloForm }) {
    const c = DatosNegocio.compraPorId(id);
    if (!c) return tituloForm('Gasto') + '<p class="ayuda">Ese gasto ya no está.</p>';
    return tituloForm('¿De qué tipo es?') + `
      <form id="formCosteo" data-guardar="clasificar" data-id="${esc(c.id)}">
        <p><strong>${esc(c.descripcion || 'Gasto del negocio')}</strong> · ${dinero(c.monto)} · ${Fechas.fechaLegible(c.fecha)}</p>
        <label for="cstGClase">Tipo</label>
        <select id="cstGClase">
          ${c.claseCosto ? '' : '<option value="">Elige uno…</option>'}
          ${opcionesClase(c.claseCosto, true)}
        </select>
        <p class="ayuda" id="cstGEjemplo">${esc(EJEMPLO_CLASE[c.claseCosto] || '')}</p>
        <label for="cstGComp">¿Cambia con lo que vendes?</label>
        <select id="cstGComp">
          ${opciones([
            { id: 'fijo', nombre: 'No: se paga igual vendas poco o mucho' },
            { id: 'variable', nombre: 'Sí: sube si vendes más' },
          ], c.comportamiento || 'fijo')}
        </select>
        <label class="interruptor">
          <input type="checkbox" id="cstGRepite" ${c.recurrente ? 'checked' : ''}>
          <span>Se repite cada mes</span>
        </label>
        <p class="ayuda">No cambia el monto ni el documento. Queda anotado en la bitácora.</p>
        <button type="submit" class="boton" style="margin-top:16px">Guardar</button>
      </form>`;
  }

  /* ============================================================
     6. EQUIPO
     ============================================================ */

  /** Los campos que el costeo agrega a la ficha de una persona del equipo. */
  function camposDeEquipo(f) {
    const pago = (f && f.pago) || 'mensual';
    return `
      <label for="fRolCosto">En el costo, esta persona…</label>
      <select id="fRolCosto">
        <option value="">Sin decir</option>
        ${ROLES.map(r => `<option value="${r.id}" ${f && f.rolCosto === r.id ? 'selected' : ''}>${esc(r.nombre)} (${esc(r.ejemplo)})</option>`).join('')}
      </select>
      <p class="ayuda">Quien reparte no es parte del costo del producto: es un gasto de reparto.
         Así un completo cuesta lo mismo en el local o por delivery.</p>
      <div class="fila-dos">
        <div>
          <label for="fPago">Se le paga</label>
          <select id="fPago">
            ${opciones([
              { id: 'mensual', nombre: 'Al mes' }, { id: 'por_dia', nombre: 'Por día' },
              { id: 'por_unidad', nombre: 'Por unidad hecha' },
            ], pago)}
          </select>
        </div>
        <div>
          <label for="fSueldo">Monto</label>
          <input type="number" id="fSueldo" inputmode="numeric" min="0" step="1" value="${f ? f.sueldo || '' : ''}">
        </div>
      </div>
      <div class="fila-dos" id="zonaHoras" ${pago === 'por_unidad' ? 'hidden' : ''}>
        <div>
          <label for="fHoras">Horas a la semana</label>
          <input type="number" id="fHoras" inputmode="decimal" min="0" max="168" step="any" value="${f && f.horasSemana ? f.horasSemana : ''}" placeholder="42">
        </div>
        <div>
          <label for="fDias">Días a la semana</label>
          <input type="number" id="fDias" inputmode="numeric" min="0" max="7" step="1" value="${f && f.diasSemana ? f.diasSemana : ''}" placeholder="5">
        </div>
      </div>`;
  }

  function leerCamposDeEquipo() {
    const v = id => ($$$(id) || {}).value;
    return {
      rolCosto: v('fRolCosto') || null,
      pago: v('fPago') || 'mensual',
      horasSemana: Number(v('fHoras')) || 0,
      diasSemana: Number(v('fDias')) || 0,
    };
  }

  /** La línea bajo el nombre en la lista del equipo. */
  function resumenDePersona(f) {
    const rol = ROLES.find(r => r.id === f.rolCosto);
    const partes = [rol ? rol.nombre : (f.rol || 'Sin papel en el costo')];
    if (f.sueldo) partes.push(`${dinero(f.sueldo)} ${NOMBRE_PAGO[f.pago || 'mensual']}`);
    const minuto = Costeo.costoPorMinutoMili({ ...f, monto: f.sueldo });
    if (minuto) partes.push(`${miliComoPesos(minuto)} el minuto`);
    return esc(partes.join(' · '));
  }

  /* ============================================================
     7. EVENTOS
     ============================================================ */

  function conectar() {
    document.addEventListener('click', alTocar);
    document.addEventListener('submit', alEnviar);
    document.addEventListener('input', alEscribir);
    document.addEventListener('change', alCambiar);
  }

  const abrirForm = (tipo, extra) => UiNegocio.abrirFormulario(tipo, extra);

  async function alTocar(e) {
    const t = e.target.closest('[data-cst-ficha],[data-cst-ir],[data-cst-form],[data-cst-insumo],[data-cst-simular],'
      + '[data-cst-linea],[data-cst-quitar-linea],[data-cst-insumo-nuevo],[data-cst-quitar-receta],[data-cst-plantilla],'
      + '[data-cst-confirmar],[data-cst-no-repetir],[data-cst-cambiar-recurrente],[data-cst-activo],[data-cst-borrar-insumo],[data-cst-clasificar]');
    if (!t) return;
    const d = t.dataset;
    try {
      if (d.cstFicha)   { estado.fichaId = d.cstFicha; estado.simulando = false; return UiNegocio.abrirSeccion('ficha'); }
      if (d.cstIr)      return UiNegocio.abrirSeccion(d.cstIr);
      if (d.cstForm)    return abrirForm(d.cstForm, { id: d.id });
      if (d.cstInsumo)  return abrirForm('insumo', { id: d.cstInsumo });
      if (d.cstSimular !== undefined) {
        estado.simulando = !estado.simulando;
        const caja = $$$('cstSimulador');
        if (caja) { caja.hidden = !estado.simulando; if (estado.simulando) simular(Number($$$('cstSimPrecio').value)); }
        return;
      }
      if (d.cstLinea !== undefined) {
        if (!DatosCosteo.insumos().some(i => i.clase !== 'mpi')) return avisar('Primero crea un insumo con “+ Insumo nuevo”.');
        $$$('cstLineas').insertAdjacentHTML('beforeend', lineaDeReceta(null));
        return vistaPrevia();
      }
      if (d.cstQuitarLinea !== undefined) { t.closest('.linea-receta').remove(); return vistaPrevia(); }
      if (d.cstInsumoNuevo) {
        estado.borrador = { productoId: d.cstInsumoNuevo, receta: leerReceta() };
        return abrirForm('insumo', { volverA: d.cstInsumoNuevo });
      }
      if (d.cstQuitarReceta) {
        const seguro = await Dialogos.confirmar({
          titulo: '¿Quitar la receta?',
          texto: 'El producto vuelve a usar el costo que escribiste a mano. Las ventas ya hechas no cambian.',
          aceptar: 'Quitarla', peligro: true,
        });
        if (!seguro) return;
        DatosCosteo.quitarReceta(d.cstQuitarReceta);
        return terminar('Receta quitada.');
      }
      if (d.cstPlantilla) {
        const { anio, mes } = window.App.mesEnPantalla();
        return abrirForm('gasto', { plantilla: d.cstPlantilla, periodo: Fechas.claveMes(anio, mes) });
      }
      if (d.cstCambiarRecurrente) {
        const { anio, mes } = window.App.mesEnPantalla();
        return abrirForm('gasto', { recurrenteDe: d.cstCambiarRecurrente, periodo: Fechas.claveMes(anio, mes) });
      }
      if (d.cstConfirmar) {
        if (!UiSuscripcion.permite()) return UiSuscripcion.abrir();
        DatosCosteo.confirmarRecurrente(d.cstConfirmar, d.periodo);
        avisar('Anotado.');
        return UiNegocio.refrescar();
      }
      if (d.cstNoRepetir) {
        const seguro = await Dialogos.confirmar({
          titulo: '¿Ya no se repite?',
          texto: 'Deja de aparecer cada mes. Lo que ya está anotado no cambia.',
          aceptar: 'Ya no se repite',
        });
        if (!seguro) return;
        DatosCosteo.dejarDeRepetir(d.cstNoRepetir);
        return UiNegocio.refrescar();
      }
      if (d.cstClasificar) return abrirForm('clasificar', { id: d.cstClasificar });
      if (d.cstActivo) {
        const i = DatosCosteo.insumoPorId(d.cstActivo);
        DatosCosteo.editarInsumo(i.id, { activo: i.activo === false });
        return terminar(i.activo ? 'Vuelve a estar en la lista.' : 'Queda inactivo. Su historia se guarda.');
      }
      if (d.cstBorrarInsumo) {
        const seguro = await Dialogos.confirmar({ titulo: '¿Borrar este insumo?', aceptar: 'Borrar', peligro: true });
        if (!seguro) return;
        DatosCosteo.borrarInsumo(d.cstBorrarInsumo);
        return terminar('Borrado.');
      }
    } catch (error) {
      avisar(error.message);
    }
  }

  /** Cierra el formulario y redibuja lo que está abajo. */
  function terminar(mensaje) {
    if (mensaje) avisar(mensaje);
    window.App.cerrarHoja('telonNegocioForm');
    UiNegocio.refrescar();
  }

  function alEscribir(e) {
    const id = e.target.id;
    if (id === 'cstCCantidad' || id === 'cstCTotal') actualizarSaleA();
    if (e.target.closest && e.target.closest('#formCosteo[data-guardar="receta"]')) vistaPrevia();
    if (id === 'cstSimRango' || id === 'cstSimPrecio') {
      const valor = Number(e.target.value) || 0;
      const otro = $$$(id === 'cstSimRango' ? 'cstSimPrecio' : 'cstSimRango');
      if (otro) otro.value = valor;
      simular(valor);
    }
  }

  function alCambiar(e) {
    const id = e.target.id;
    if (id === 'cstCUnidad' || id === 'cstCDoc') actualizarSaleA();
    if (id === 'cstIUnidad') {
      const sel = $$$('cstCUnidad');
      if (sel) sel.innerHTML = opciones(DatosCosteo.UNIDADES_COMPRA[e.target.value], DatosCosteo.UNIDADES_COMPRA[e.target.value][0].id);
      actualizarSaleA();
    }
    if (e.target.classList && e.target.classList.contains('cst-insumo')) {
      const op = e.target.selectedOptions[0];
      const fila = e.target.closest('.linea-receta');
      if (fila && op) fila.querySelector('.cst-unidad').textContent = unidad(op.dataset.unidad);
    }
    if (id === 'cstModModo') {
      $$$('cstModUnidad').hidden = e.target.value !== 'por_unidad';
      $$$('cstModTiempo').hidden = e.target.value !== 'por_minuto';
    }
    if (e.target.closest && e.target.closest('#formCosteo[data-guardar="receta"]')) vistaPrevia();
    if (id === 'cstGClase') {
      const ej = $$$('cstGEjemplo');
      if (ej) ej.textContent = EJEMPLO_CLASE[e.target.value] || '';
    }
    if (id === 'cstGPersona') {
      const op = e.target.selectedOptions[0];
      const persona = DatosNegocio.fichaPorId('empleados', e.target.value);
      $$$('cstGDesc').value = persona ? `Sueldo ${persona.nombre}` : 'Sueldo';
      $$$('cstGClase').value = claseDeSueldo(persona || (op && { rolCosto: op.dataset.rol }));
      $$$('cstGEjemplo').textContent = EJEMPLO_CLASE[$$$('cstGClase').value] || '';
    }
    if (id === 'fPago') {
      const zona = $$$('zonaHoras');
      if (zona) zona.hidden = e.target.value === 'por_unidad';
    }
  }

  async function alEnviar(e) {
    if (e.target.id !== 'formCosteo') return;
    e.preventDefault();
    if (guardando) return;
    guardando = true;
    try { await guardarFormulario(e.target.dataset); } finally { guardando = false; }
  }

  let guardando = false;

  async function guardarFormulario(d) {
    const v = id => ($$$(id) || {}).value;
    try {
      if (d.guardar === 'insumo') {
        const datos = { nombre: v('cstINombre'), unidad: v('cstIUnidad'), clase: v('cstIClase') };
        if (d.id) {
          DatosCosteo.editarInsumo(d.id, datos);
          return terminar('Guardado.');
        }
        const ins = DatosCosteo.agregarInsumo(datos);
        const compra = leerCompra();
        if (compra.cantidad > 0 && compra.total > 0) {
          DatosCosteo.comprarInsumos({ lineas: [{ insumoId: ins.id, ...compra }], documento: compra.documento });
        }
        if (d.volverA) {
          // Vuelve a la receta que estaba a medio armar, con el insumo nuevo ya puesto.
          const borrador = estado.borrador && estado.borrador.productoId === d.volverA
            ? estado.borrador : { productoId: d.volverA, receta: { mpd: [], mod: null, mermaPct: 0 } };
          if (ins.clase !== 'mpi') borrador.receta.mpd.push({ insumoId: ins.id, cantidad: '' });
          estado.borrador = borrador;
          avisar(ins.clase === 'mpi' ? `${ins.nombre} se reparte solo: no va en la receta.` : `${ins.nombre} agregado. Escribe cuánto lleva.`);
          return abrirForm('receta', { id: d.volverA });
        }
        return terminar(`${ins.nombre} agregado.`);
      }
      if (d.guardar === 'compraInsumo') {
        const compra = leerCompra();
        DatosCosteo.comprarInsumos({
          lineas: [{ insumoId: d.id, ...compra }], documento: compra.documento,
          fecha: v('cstCFecha'), proveedorId: v('cstCProveedor') || null,
        });
        return terminar('Compra anotada. El costo ya se actualizó.');
      }
      if (d.guardar === 'receta') {
        const r = leerReceta();
        const p = DatosNegocio.productoPorId(d.id);
        if (p && !p.receta && !r.mpd.some(l => l.cantidad > 0) && !r.mod) {
          estado.fichaId = d.id;
          window.App.cerrarHoja('telonNegocioForm');
          avisar('Quedó sin receta por ahora. La armas cuando quieras.');
          return UiNegocio.abrirSeccion('ficha');
        }
        DatosCosteo.guardarReceta(d.id, r);
        estado.fichaId = d.id;
        window.App.cerrarHoja('telonNegocioForm');
        avisar('Receta guardada.');
        return UiNegocio.abrirSeccion('ficha');
      }
      if (d.guardar === 'gasto') {
        if (d.recurrenteDe) {
          DatosCosteo.confirmarRecurrente(d.recurrenteDe, d.periodo, { monto: Number(v('cstGMonto')), fecha: v('cstGFecha') });
          return terminar('Anotado.');
        }
        DatosCosteo.anotarGasto({
          descripcion: v('cstGDesc'), monto: Number(v('cstGMonto')), fecha: v('cstGFecha'),
          documento: v('cstGDoc'), claseCosto: v('cstGClase'), comportamiento: v('cstGComp'),
          repite: ($$$('cstGRepite') || {}).checked,
        });
        return terminar('Gasto anotado.');
      }
      if (d.guardar === 'clasificar') {
        if (!v('cstGClase')) throw new Error('Elige de qué tipo es.');
        const c = DatosNegocio.compraPorId(d.id);
        const repite = ($$$('cstGRepite') || {}).checked;
        DatosNegocio.cambiarCosteoDeCompra(d.id, {
          claseCosto: v('cstGClase'), comportamiento: v('cstGComp'),
          recurrente: repite ? { cadaMes: true, dia: (c.recurrente && c.recurrente.dia) || Number(String(c.fecha).slice(8, 10)) } : null,
        });
        return terminar('Guardado. Queda en la bitácora.');
      }
    } catch (error) {
      avisar(error.message);
    }
  }

  /** Lo que hay que hacer apenas se pinta un formulario. */
  function despuesDeFormulario(tipo) {
    if (tipo === 'receta') vistaPrevia();
    if (tipo === 'gasto') {
      const monto = $$$('cstGMonto');
      if (monto && !monto.value) setTimeout(() => monto.focus(), 250);
    }
  }

  function despuesDePintar(seccion) {
    if (seccion === 'ficha' && estado.simulando) simular(Number(($$$('cstSimPrecio') || {}).value) || 0);
  }

  return {
    conectar, NOMBRE_CLASE,
    secciones: { costos, ficha, insumos },
    formularios: {
      insumo: formInsumo, compraInsumo: formCompraInsumo, receta: formReceta,
      gasto: formGasto, clasificar: formClasificar,
    },
    despuesDePintar, despuesDeFormulario,
    datoDeCostos, extraDeGastos, chipDeGasto, camposDeEquipo, leerCamposDeEquipo, resumenDePersona,
  };
})();
