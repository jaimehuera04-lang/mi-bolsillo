/* ============================================================
   src/ui/reportes.js
   Las tres formas en que el negocio te devuelve lo que anotaste:

     1. ESTADÍSTICAS — la pantalla con los gráficos.
     2. REPORTES — las planillas de Excel que te puedes bajar.
     3. COMPROBANTES — el papelito de cada venta, para mandarlo
        por WhatsApp o guardarlo.

   Ninguna de las tres calcula nada por su cuenta: todos los
   números salen de core/negocio.js. Acá solo se dibujan.
   ============================================================ */

const UiReportes = (() => {
  'use strict';

  const $$$ = id => document.getElementById(id);
  const esc = t => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dinero = m => Dinero.formatear(m);
  const verCantidad = n => {
    const v = Number(n) || 0;
    return Number.isInteger(v) ? String(v) : String(v).replace('.', ',');
  };

  /* ============================================================
     1. ESTADÍSTICAS
     ============================================================ */

  function pantallaEstadisticas(cabecera) {
    const { anio, mes } = window.App.mesEnPantalla();
    const r = DatosNegocio.resumenDelMes(anio, mes);
    const g = UiCrecimiento.ganancia(anio, mes);
    const desde = Fechas.aISO(anio, mes, 1);
    const hasta = Fechas.aISO(anio, mes, Fechas.diasDelMes(anio, mes));
    const top = DatosNegocio.masVendidos(desde, hasta, 6);
    const equipo = DatosNegocio.ventasAgrupadas('empleadoId', desde, hasta);
    const medios = DatosNegocio.ventasAgrupadas('medioPago', desde, hasta);

    return cabecera(`Estadísticas de ${Fechas.nombreMes(anio, mes)}`) + `
      <div class="tarjeta">
        <h3>Cómo vienen los últimos seis meses</h3>
        <p class="ayuda">Sin IVA. Verde: lo que vendiste. Rojo: lo que costó, con los gastos del mes.</p>
        <div class="grafico" id="graficoNegocioMeses"></div>
      </div>

      <div class="tarjeta">
        <h3>Lo que más se vende</h3>
        <div class="grafico" id="graficoNegocioTop"></div>
        ${top.length ? `<ul class="lista">${top.map((t, i) => `
          <li class="movimiento">
            <span class="emoji">${i < 3 ? Iconos.ico('medalla', ['oro', 'plata', 'bronce'][i]) : i + 1}</span>
            <div class="info">
              <strong>${esc(t.nombre)}</strong>
              <span class="ayuda">${verCantidad(t.unidades)} vendidos</span>
            </div>
            <div class="monto"><strong>${dinero(t.vendido)}</strong></div>
          </li>`).join('')}</ul>` : ''}
      </div>

      <div class="tarjeta">
        <h3>Los números del mes</h3>
        <div class="negocio-detalle">
          <div><span>Ventas</span><strong>${r.cuantasVentas}</strong></div>
          <div><span>Venta promedio</span><strong>${dinero(r.ticketPromedio)}</strong></div>
          <div><span>Vendiste</span><strong>${dinero(r.vendido)}</strong></div>
          <div><span>IVA de esas ventas</span><strong>${dinero(g.iva)}</strong></div>
          <div><span>Te costó reponer</span><strong>${dinero(g.costo)}</strong></div>
          <div><span>Dejó la venta</span><strong class="${g.deja < 0 ? 'rojo' : 'verde'}">${dinero(g.deja)}</strong></div>
          <div><span>Gastos del mes</span><strong class="rojo">${dinero(g.gastos)}</strong></div>
          <div><span>Ganaste</span><strong class="${g.ganancia < 0 ? 'rojo' : 'verde'}">${dinero(g.ganancia)}</strong></div>
        </div>
        ${explicarMargen(g)}
        <p class="ayuda">Los gastos del mes van sin la mercadería: esa se descuenta cuando la vendes.
           Es antes de impuestos; el impuesto lo ve tu contador.</p>
      </div>

      ${medios.length ? `
        <div class="tarjeta">
          <h3>Cómo te pagan</h3>
          ${medios.map(m => barraSimple(NOMBRE_MEDIO[m.llave] || m.llave || 'Sin anotar',
                                        m.vendido, medios[0].vendido)).join('')}
        </div>` : ''}

      ${equipo.length > 1 || (equipo[0] && equipo[0].llave) ? `
        <div class="tarjeta">
          <h3>Quién vende</h3>
          ${equipo.map(e => barraSimple(
            e.llave ? DatosNegocio.nombreDeFicha('empleados', e.llave) || 'Alguien que ya no está' : 'Tú',
            e.vendido, equipo[0].vendido)).join('')}
        </div>` : ''}

      <div class="tarjeta">
        <h3>Tu bodega</h3>
        <div class="negocio-detalle">
          <div><span>Vale (a lo que te costó)</span><strong>${dinero(DatosNegocio.valorInventario())}</strong></div>
          <div><span>Productos por reponer</span><strong>${DatosNegocio.bajoMinimo().length}</strong></div>
        </div>
        <p class="ayuda">
          Esa plata está en la bodega, no en la caja. Es lo que tienes guardado en forma de mercadería.
        </p>
      </div>`;
  }

  const NOMBRE_MEDIO = {
    efectivo: '💵 Efectivo', debito: '💳 Débito', credito: '💳 Crédito',
    transferencia: '📲 Transferencia', fiado: '🕓 Fiado',
  };

  function explicarMargen(g) {
    if (!g.ventasNetas) {
      return '<p class="ayuda">Cuando vendas algo este mes, acá vas a ver cuánto ganaste de verdad.</p>';
    }
    const margen = Math.round(g.dejaPorMil / 10);
    if (g.ganancia < 0) {
      return `<div class="consejo" style="margin-top:12px"><strong>${Iconos.ico('alerta')} Este mes el negocio perdió plata</strong>
        Vendiste ${dinero(g.ventasNetas)} sin IVA, y entre reponer y los gastos se fueron
        ${dinero(g.costo + g.gastos)}. Mira si hay un gasto que se pueda mover de mes
        o un precio que lleve mucho tiempo sin subir.</div>`;
    }
    if (margen < 20) {
      return `<div class="consejo" style="margin-top:12px"><strong>Tu margen es ${margen}%</strong>
        De cada ${dinero(1000)} que vendes sin IVA, te quedan ${dinero(margen * 10)}.
        Es apretado: cualquier gasto nuevo se te come la ganancia.</div>`;
    }
    return `<div class="consejo" style="margin-top:12px"><strong>Tu margen es ${margen}%</strong>
      De cada ${dinero(1000)} que vendes sin IVA, te quedan ${dinero(margen * 10)} antes de los gastos.</div>`;
  }

  const barraSimple = (nombre, valor, maximo) => `
    <div class="linea-progreso">
      <div class="encabezado">
        <span class="nombre">${esc(nombre)}</span>
        <span class="cifras">${dinero(valor)}</span>
      </div>
      <div class="barra"><span style="width:${maximo ? Math.round(valor / maximo * 100) : 0}%;
           background:var(--verde)"></span></div>
    </div>`;

  /**
   * Los gráficos se dibujan DESPUÉS de meter el HTML, porque
   * Graficos.* necesita el elemento ya puesto en la página para
   * poder medirlo. Por eso no van dentro del texto de arriba.
   */
  function dibujarGraficos() {
    const { anio, mes } = window.App.mesEnPantalla();

    const caja = $$$('graficoNegocioMeses');
    if (caja) {
      // Graficos.barras habla de ingresos y gastos; para el negocio,
      // "ingresos" es lo que vendiste y "gastos" lo que te costó todo.
      // Graficos.barras pide 'etiqueta', 'ingresos' y 'gastos'. Para el
      // negocio, lo verde es lo que vendiste y lo rojo es todo lo que te
      // costó: reponer lo vendido más los gastos del mes, sin IVA y sin
      // contar la mercadería que sigue en la bodega. Sin la etiqueta, debajo de cada
      // par de barras salía la palabra "undefined".
      const meses = DatosNegocio.historialMeses(anio, mes, 6).map(m => ({
        etiqueta: Fechas.NOMBRES_MES[m.mes].slice(0, 3),
        g: UiCrecimiento.ganancia(m.anio, m.mes),
      })).map(({ etiqueta, g }) => ({
        etiqueta,
        ingresos: g.ventasNetas,
        gastos: g.costo + g.gastos,
      }));
      Graficos.barras(caja, meses, { nombreVerde: 'Vendiste', nombreRojo: 'Te costó' });
    }

    const dona = $$$('graficoNegocioTop');
    if (dona) {
      const desde = Fechas.aISO(anio, mes, 1);
      const hasta = Fechas.aISO(anio, mes, Fechas.diasDelMes(anio, mes));
      const top = DatosNegocio.masVendidos(desde, hasta, 6);
      const colores = ['#10a072', '#3b7dd8', '#e8a33d', '#7c5cd6', '#e2564d', '#38a3c9'];
      Graficos.dona(dona, top.map((t, i) => ({
        nombre: t.nombre, monto: t.vendido, color: colores[i % colores.length],
      // El rótulo NO dice "Vendiste": este total es la suma de las líneas,
      // antes de los descuentos, así que puede no cuadrar con el "vendiste"
      // del mes. Dos cifras distintas con el mismo nombre confunden más de
      // lo que informan.
      })), { rotulo: 'En productos', mensajeVacio: 'Todavía no hay ventas este mes' });
    }
  }

  /* ============================================================
     2. REPORTES EN EXCEL
     ============================================================ */

  function pantallaReportes(cabecera) {
    const { anio, mes } = window.App.mesEnPantalla();
    return cabecera('Reportes') + `
      <p class="ayuda">
        Planillas de Excel de verdad, con sus columnas, sus formatos de peso y sus gráficos.
        Se arman en tu teléfono: no pasan por ningún servidor.
      </p>

      ${tarjetaContador(anio, mes)}

      <div class="tarjeta">
        <h3>${Iconos.ico('planilla')} El mes completo</h3>
        <p class="ayuda">${Fechas.nombreMes(anio, mes)}: ventas una por una, gastos, resumen y
           qué se vendió más, con gráficos.</p>
        <button class="boton" data-reporte="mes">Bajar el reporte del mes</button>
      </div>

      <div class="tarjeta">
        <h3>${Iconos.ico('caja')} Inventario</h3>
        <p class="ayuda">Todo lo que tienes, con su stock, lo que vale y qué hay que reponer.</p>
        <button class="boton secundario" data-reporte="inventario">Bajar el inventario</button>
      </div>

      <div class="tarjeta">
        <h3>${Iconos.ico('recibo')} Lo que te deben</h3>
        <p class="ayuda">Las ventas fiadas sin cobrar, con nombre, fecha y cuánto falta.</p>
        <button class="boton secundario" data-reporte="fiados">Bajar las cuentas por cobrar</button>
      </div>

      <div class="tarjeta">
        <h3>${Iconos.ico('calendario')} El año</h3>
        <p class="ayuda">Los doce meses, uno por fila: vendido, costo, gastos, ganancia y caja.</p>
        <button class="boton secundario" data-reporte="anual">Bajar el año</button>
      </div>

      <div class="tarjeta">
        <h3>${Iconos.ico('personas')} Clientes y proveedores</h3>
        <p class="ayuda">Tus listas de contactos, para tenerlas fuera de la app también.</p>
        <button class="boton secundario" data-reporte="gente">Bajar los contactos</button>
      </div>`;
  }

  /* ============================================================
     EL RESUMEN PARA MI CONTADOR (Fase F)

     Lo que el contador necesita para el F29 del mes: ventas y compras
     ordenadas por documento, con su IVA. Las cuentas son de
     core/iva.js; acá solo se muestran y se arman en planilla.

     Lo que la app NO hace, y la tarjeta lo dice: no emite boletas ni
     facturas, no se conecta al SII y no calcula el PPM. El "a pagar"
     es una estimación (regla 5 de VOZ.md).
     ============================================================ */

  const periodoDe = (anio, mes) => Fechas.claveMes(anio, mes);

  function tarjetaContador(anio, mes) {
    const r = Iva.resumenDelMes(DatosNegocio.todo(), periodoDe(anio, mes));
    const nombreMes = Fechas.nombreMes(anio, mes);
    const hayAlgo = r.detalleVentas.length || r.detalleCompras.length;

    // Lo que conviene revisar antes de mandarlo. Con números, sin retos.
    const sinTipo = [
      ...r.detalleVentas.filter(v => v.documento === 'sin_tipo').map(v => ({ cual: 'venta', ...v })),
      ...r.detalleCompras.filter(c => c.documento === 'sin_tipo').map(c => ({ cual: 'compra', ...c })),
    ];

    return `
      <div class="tarjeta tarjeta-contador">
        <h3>${Iconos.ico('documento')} Resumen para mi contador</h3>
        <p class="ayuda">${esc(nombreMes)}: tus ventas y compras ordenadas por documento, con el
           IVA que trae cada una. Para que tu contador haga el F29 más rápido.</p>

        ${!hayAlgo ? `<p class="ayuda"><strong>No hay ventas ni gastos anotados en ${esc(nombreMes)}.</strong></p>` : r.exento ? `
          <div class="negocio-detalle">
            <div><span>Vendido con documento</span><strong>${dinero(r.ventasNetas)}</strong></div>
          </div>
          <p class="ayuda">Tu negocio está marcado como exento de IVA, así que no hay débito ni crédito.</p>` : `
          <div class="negocio-detalle">
            <div><span>IVA de tus ventas (débito)</span><strong>${dinero(r.debito)}</strong></div>
            <div><span>IVA de tus compras con factura (crédito)</span><strong>${dinero(r.credito)}</strong></div>
            ${r.remanente > 0
              ? `<div><span>Crédito que pasa al mes siguiente</span><strong>${dinero(r.remanente)}</strong></div>`
              : `<div><span>Estimado a pagar de IVA</span><strong>${dinero(r.aPagar)}</strong></div>`}
          </div>`}

        ${r.sinRespaldo.comprasConFactura ? `
          <div class="aviso-respaldo">
            <p class="ayuda"><strong>${r.sinRespaldo.comprasConFactura}
              ${r.sinRespaldo.comprasConFactura === 1 ? 'gasto con factura no tiene' : 'gastos con factura no tienen'} su respaldo.</strong>
              Sin el papel, tu contador no puede respaldar ese crédito de IVA. Toca el clip del gasto
              para adjuntar la foto o el PDF.</p>
            <button class="boton secundario chico" data-seccion="gastos">${Iconos.ico('clip')} Ver los gastos</button>
          </div>` : (hayAlgo && !r.sinRespaldo.compras ? `
          <p class="ayuda">${Iconos.ico('check', 'verde')} Todos los gastos del mes tienen su respaldo.</p>` : '')}

        ${r.sinDocumento ? `
          <p class="ayuda">${r.sinDocumento} ${r.sinDocumento === 1 ? 'venta fue' : 'ventas fueron'} sin documento:
             van en una línea aparte, sin IVA calculado, y tu contador decide cómo tratarlas.</p>` : ''}

        ${sinTipo.length ? `
          <div class="contador-sin-tipo">
            <p class="ayuda"><strong>${sinTipo.length} ${sinTipo.length === 1 ? 'registro no tiene' : 'registros no tienen'} tipo de documento anotado.</strong>
               Son de antes de que la app preguntara. Si sabes cuál fue, elígelo acá; si no,
               tu contador los verá aparte.</p>
            ${sinTipo.map(x => `
              <div class="fila-sin-tipo">
                <span>${x.cual === 'venta' ? `Venta N° ${esc(x.folio)}` : esc(x.descripcion || 'Gasto')}
                  · ${esc(Fechas.fechaLegible(x.fecha))} · ${dinero(x.total)}</span>
                <select data-corregir-documento="${x.cual}" data-id="${esc(x.id)}" aria-label="Documento">
                  <option value="">Elegir…</option>
                  ${Iva.DOCUMENTOS.map(d => `<option value="${d}">${Iva.NOMBRES[d]}</option>`).join('')}
                </select>
              </div>`).join('')}
          </div>` : ''}

        <p class="ayuda">Es una estimación: el número final lo calcula tu contador en el F29.
           La app no emite boletas ni facturas, no se conecta al SII y no calcula el PPM.</p>
        ${lineaPendientesYFecha(periodoDe(anio, mes))}

        ${estadoDelEnvio(periodoDe(anio, mes))}

        <button class="boton" data-reporte="contador" ${hayAlgo ? '' : 'disabled'}>
          ${Iconos.ico('compartir')} ${Cierre.ultimoEnvio(DatosNegocio.envios(), periodoDe(anio, mes))
            ? 'Mandar la corrección' : 'Mandárselo a mi contador'}
        </button>
      </div>`;
  }

  /* Los pendientes abiertos y el vencimiento del F29 de ese mes (G5). */
  function lineaPendientesYFecha(periodo) {
    const abiertos = DatosNegocio.pendientes().filter(p => p.estado === 'abierto');
    const vence = FechasSii.vencimientoF29(periodo, DatosNegocio.ajustes().diaF29, Feriados.LISTA);
    return `
      <p class="ayuda">${Iconos.ico('calendario')} El F29 de este mes vence el ${esc(UiNegocio.fechaConDia(vence))}.</p>
      ${abiertos.length ? `
        <p class="ayuda">${Iconos.ico('portapapeles')} <strong>Tu contador te pidió ${abiertos.length} ${abiertos.length === 1 ? 'cosa que sigue' : 'cosas que siguen'} pendiente${abiertos.length === 1 ? '' : 's'}.</strong>
          <button class="boton fantasma chico" data-seccion="pendientes">Ver</button></p>` : ''}`;
  }

  /* ---------------- El cierre de mes (G4) ---------------- */

  const DOS_ = n => String(n).padStart(2, '0');
  function cuandoFue(momento) {
    const d = new Date(momento);
    if (Number.isNaN(d.getTime())) return '';
    // fechaLegible dice "Hoy" o "Ayer" para lo reciente: ahí no va "el".
    const dia = Fechas.fechaLegible(Fechas.aISO(d.getFullYear(), d.getMonth(), d.getDate()));
    const cuando = /^(hoy|ayer)$/i.test(dia) ? dia.toLowerCase() : `el ${dia}`;
    return `${cuando} a las ${DOS_(d.getHours())}:${DOS_(d.getMinutes())}`;
  }

  /**
   * "Enviado el 3 dic a las 10:20", y si después cambió algo de ese
   * mes, qué cambió (de la bitácora). Además, en segundo plano, se
   * recalcula la huella: si no coincide y la bitácora no explica por
   * qué (por ejemplo, se restauró un respaldo), también se dice.
   */
  function estadoDelEnvio(periodo) {
    const envio = Cierre.ultimoEnvio(DatosNegocio.envios(), periodo);
    if (!envio) return '';
    const cambios = Cierre.cambiosDesde(DatosNegocio.todo(), envio);
    setTimeout(() => verificarHuella(envio, cambios.length), 0);
    const titulo = e => {
      const r = e.resumen || {};
      const que = { venta: 'Venta', compra: 'Gasto', retiro: 'Pago a mí', stock: 'Bodega' }[e.tipo] || '';
      return `${que}${r.folio ? ` N° ${r.folio}` : ''}: ${(Bitacora.ACCIONES[e.accion] || '').toLowerCase()}`
           + (e.motivo ? ` (${e.motivo})` : '');
    };
    return `
      <div class="estado-envio ${cambios.length ? 'cambio' : ''}">
        <p class="ayuda"><strong>${Iconos.ico(cambios.length ? 'alerta' : 'check', cambios.length ? 'amarillo' : 'verde')}
          ${envio.numero > 1 ? `Envío N° ${envio.numero} mandado` : 'Enviado'} ${esc(cuandoFue(envio.momento))}.</strong>
          Huella ${esc(Cierre.huellaCorta(envio.huella))}.</p>
        ${cambios.length ? `
          <p class="ayuda"><strong>Cambió después de enviado: ${cambios.length} ${cambios.length === 1 ? 'cambio' : 'cambios'}.</strong>
            Tu contador tiene la versión anterior. Mándale la corrección: va con la huella nueva y
            con la hoja Bitácora, que dice qué cambió.</p>
          <ul class="cambios-envio">${cambios.map(e => `<li>${esc(titulo(e))}</li>`).join('')}</ul>` : ''}
        <p class="ayuda" id="huellaVerificada"></p>
      </div>`;
  }

  async function verificarHuella(envio, cambiosAnotados) {
    const caja = document.getElementById('huellaVerificada');
    if (!caja || !window.crypto || !crypto.subtle) return;
    const ahora = await Cierre.huellaDe(Cierre.contenidoDelMes(DatosNegocio.todo(), envio.periodo), crypto.subtle);
    if (ahora !== envio.huella && !cambiosAnotados) {
      const marco = caja.closest('.estado-envio');
      if (marco) marco.classList.add('cambio');
      caja.textContent = 'Los números de este mes ya no son los que se mandaron, y la bitácora no dice por qué '
        + '(pasa al restaurar un respaldo). Mándale la corrección a tu contador.';
    }
  }

  /** La planilla del resumen: tres hojas (Resumen, Ventas, Compras). */
  function hojasContador(anio, mes, envio) {
    const r = Iva.resumenDelMes(DatosNegocio.todo(), periodoDe(anio, mes));
    const p = DatosNegocio.perfil();
    const nombreMes = Fechas.nombreMes(anio, mes);
    const N = Iva.NOMBRES;
    // Una fila de la tabla. Sin IVA calculado, neto e IVA van vacíos y no
    // en cero: un cero diría "no hubo IVA", y lo cierto es "no se calculó".
    const fila = (concepto, f, conIva) => [concepto, [f.cantidad, 'numero'],
      conIva ? f.neto : '', conIva ? f.iva : '', f.total];
    const lleva = !r.exento;

    const filas = [
      [[p.nombre || 'Mi negocio', 'titulo'], '', '', '', ''],
      [[`Resumen para el contador · ${nombreMes}`, 'subtitulo'], '', '', '', ''],
      [p.rut ? `RUT ${p.rut}` : '', '', '', '', ''],
      // La huella del contenido (G4): si el próximo paquete de este mes
      // trae otra, algo cambió, y la hoja Bitácora dice qué.
      ...(envio ? [[`Envío N° ${envio.numero} · huella ${envio.huella}`, '', '', '', '']] : []),
      ['', '', '', '', ''],
      [['Ventas', 'destacado'], ['Cantidad', 'destacado'], ['Neto', 'destacado'], ['IVA', 'destacado'], ['Total', 'destacado']],
      fila(`Con ${N.boleta.toLowerCase()}`, r.ventas.boleta, lleva),
      fila(`Con ${N.factura.toLowerCase()}`, r.ventas.factura, lleva),
      fila(N.sin_documento, r.ventas.sin_documento, false),
      fila(N.sin_tipo, r.ventas.sin_tipo, false),
      ['', '', '', '', ''],
      [['Compras y gastos', 'destacado'], ['Cantidad', 'destacado'], ['Neto', 'destacado'], ['IVA', 'destacado'], ['Total', 'destacado']],
      fila('Con factura (dan crédito)', r.compras.factura, lleva),
      fila('Con boleta (no dan crédito)', r.compras.boleta, false),
      fila(N.sin_documento, r.compras.sin_documento, false),
      fila(N.sin_tipo, r.compras.sin_tipo, false),
      ['', '', '', '', ''],
      ...(r.exento ? [
        [['Negocio exento de IVA: no hay débito ni crédito.', 'parrafo'], '', '', '', ''],
        ['Vendido con documento', '', '', '', r.ventasNetas],
      ] : [
        ['IVA débito (ventas con boleta y factura)', '', '', '', r.debito],
        ['IVA crédito (compras con factura)', '', '', '', r.credito],
        r.remanente > 0
          ? [['Remanente de crédito (estimado)', 'destacado'], '', '', '', [r.remanente, 'pesosGrande']]
          : [['IVA a pagar (estimado)', 'destacado'], '', '', '', [r.aPagar, 'pesosGrande']],
        ['Ventas netas del mes (base del PPM)', '', '', '', r.ventasNetas],
      ]),
      ['', '', '', '', ''],
      [['Hecho con Mi Bolsillo a partir de lo que anotó el negocio. Es una estimación: '
        + 'el F29 lo calcula el contador. La app no emite documentos, no se conecta al SII '
        + 'y no calcula el PPM. Las ventas sin documento y sin tipo anotado van aparte y sin IVA calculado.', 'parrafo'],
        '', '', '', ''],
    ];

    const resumen = {
      nombre: 'Resumen',
      columnas: [
        { titulo: '', ancho: 42 },
        { titulo: '', ancho: 11, tipo: 'numero' },
        { titulo: '', ...COL.pesos() },
        { titulo: '', ...COL.pesos() },
        { titulo: '', ...COL.pesos(16) },
      ],
      sinEncabezado: true, sinFiltro: true, sinCuadricula: true,
      filas,
      // El párrafo final ocupa las cinco columnas.
      combinar: [`A${filas.length}:E${filas.length}`, 'A1:E1', 'A2:E2', ...(envio ? ['A4:E4'] : [])],
      altoDeFila: { [filas.length - 1]: 64 },   // cuenta desde 0
    };

    const hojaVentas = {
      nombre: 'Ventas',
      columnas: [
        { titulo: 'N°', ancho: 7, tipo: 'numero' },
        COL.fecha,
        { titulo: 'Documento', ancho: 18 },
        { titulo: 'Neto', ...COL.pesos() },
        { titulo: 'IVA', ...COL.pesos() },
        { titulo: 'Total', ...COL.pesos() },
        { titulo: 'Estado', ancho: 10 },
      ],
      filas: r.detalleVentas.map(v => [
        v.folio, v.fecha, N[v.documento],
        v.iva || v.neto ? v.neto : '', v.iva || v.neto ? v.iva : '', v.total, v.estado,
      ]),
    };

    const hojaCompras = {
      nombre: 'Compras',
      columnas: [
        COL.fecha,
        { titulo: 'Qué fue', ancho: 30 },
        { titulo: 'Documento', ancho: 18 },
        { titulo: 'Neto', ...COL.pesos() },
        { titulo: 'IVA', ...COL.pesos() },
        { titulo: 'Total', ...COL.pesos() },
        { titulo: 'IVA', ancho: 18 },
      ],
      filas: r.detalleCompras.map(c => [
        c.fecha, c.descripcion || 'Gasto del negocio', N[c.documento],
        c.iva ? c.neto : '', c.iva ? c.iva : '', c.total,
        c.documento !== 'factura' ? '' : c.ivaEscrito ? 'El de la factura' : 'Calculado (19%)',
      ]),
    };

    // La bitácora de lo del mes (G4): lo que se anotó, anuló o corrigió,
    // para que el contador vea también las correcciones.
    const ids = Cierre.idsDelMes(DatosNegocio.todo(), periodoDe(anio, mes));
    const textoDe = obj => Object.keys(obj || {}).map(k => `${k}: ${obj[k] === null ? '—' : obj[k]}`).join(', ');
    const hojaBitacora = {
      nombre: 'Bitacora',
      columnas: [
        { titulo: 'Momento', ancho: 20 },
        { titulo: 'Qué', ancho: 14 },
        { titulo: 'Registro', ancho: 16 },
        { titulo: 'Qué pasó', ancho: 24 },
        { titulo: 'Antes', ancho: 26 },
        { titulo: 'Después', ancho: 26 },
        { titulo: 'Motivo', ancho: 30 },
      ],
      filas: DatosNegocio.bitacora().map(Bitacora.leer)
        .filter(e => ids.has(e.registroId))
        .sort((a, b) => (a.momento < b.momento ? -1 : 1))
        .map(e => [
          // En la hora del teléfono, no en UTC: es la que vio la persona.
          (d => Number.isNaN(d.getTime()) ? e.momento
            : `${Fechas.aISO(d.getFullYear(), d.getMonth(), d.getDate())} ${DOS_(d.getHours())}:${DOS_(d.getMinutes())}`)(new Date(e.momento)),
          { venta: 'Venta', compra: 'Gasto', retiro: 'Pago a mí', stock: 'Bodega' }[e.tipo] || e.tipo,
          e.resumen && e.resumen.folio ? `N° ${e.resumen.folio}` : '',
          Bitacora.ACCIONES[e.accion] || e.accion,
          textoDe(e.antes), textoDe(e.despues), e.motivo || '',
        ]),
    };

    return [resumen, hojaVentas, hojaCompras, hojaBitacora];
  }

  /** Corregir el documento de una venta o compra "sin tipo", desde la tarjeta. */
  document.addEventListener('change', e => {
    const s = e.target.closest('[data-corregir-documento]');
    if (!s || !s.value) return;
    try {
      DatosNegocio.cambiarDocumento(s.dataset.corregirDocumento, s.dataset.id, s.value);
      window.App.avisar('Documento anotado.');
      // Se redibuja la pantalla de reportes para que el resumen cuadre.
      if (typeof UiNegocio !== 'undefined') UiNegocio.refrescar();
    } catch (err) {
      window.App.avisar(err.message);
    }
  });

  const COL = {
    fecha:   { titulo: 'Fecha',    ancho: 12, tipo: 'fecha' },
    pesos:   ancho => ({ ancho: ancho || 14, tipo: 'pesos' }),
  };

  function bajarReporte(cual) {
    const { anio, mes } = window.App.mesEnPantalla();
    const p = DatosNegocio.perfil();
    // "Almacén Doña Rosa" → "almacen-dona-rosa". Primero se le sacan las
    // tildes a las letras: sin eso la "é" se volvía guion ("almac-n").
    const marca = String(p.nombre || 'negocio').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'negocio';
    const armadores = {
      mes:        () => [hojasDelMes(anio, mes), `${marca}-${Fechas.claveMes(anio, mes)}.xlsx`],
      inventario: () => [[hojaInventario()], `${marca}-inventario.xlsx`],
      fiados:     () => [[hojaFiados()], `${marca}-por-cobrar.xlsx`],
      anual:      () => [[hojaAnual(anio)], `${marca}-${anio}.xlsx`],
      gente:      () => [hojasDeGente(), `${marca}-contactos.xlsx`],
    };
    if (cual === 'contador') return bajarParaElContador(anio, mes, marca);
    const [hojas, nombre] = armadores[cual]();
    // El del contador se COMPARTE: la persona elige a quién (WhatsApp,
    // correo…). Los demás se bajan, como siempre.
    entregar(hojas, nombre, cual === 'contador'
      ? { compartir: true, titulo: `Resumen para el contador · ${Fechas.nombreMes(anio, mes)}`, periodo: Fechas.claveMes(anio, mes) }
      : {});
  }

  const TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  /**
   * El .zip del mes: el Excel, cada respaldo con un nombre que el
   * contador entiende (core/paquete.js) y un LEEME.txt. Los archivos
   * salen de IndexedDB; uno que ya no esté (se quedó en otro teléfono)
   * se cuenta como sin respaldo, no revienta el paquete.
   */
  /**
   * El paquete del contador (G3 y G4). La huella se calcula PRIMERO,
   * para que la misma vaya impresa en el Excel, en el LEEME y en el
   * registro del envío.
   */
  async function bajarParaElContador(anio, mes, marca) {
    const periodo = periodoDe(anio, mes);
    const n = DatosNegocio.todo();
    let huella;
    try {
      huella = await Cierre.huellaDe(Cierre.contenidoDelMes(n, periodo), crypto.subtle);
    } catch (e) {
      return window.App.avisar('Este navegador no deja calcular la huella del mes.');
    }
    const anterior = Cierre.ultimoEnvio(DatosNegocio.envios(), periodo);
    const envio = {
      periodo, huella,
      numero: anterior ? anterior.numero + 1 : 1,
      ventas: n.ventas.filter(v => (v.fecha || '').slice(0, 7) === periodo).length,
      compras: n.compras.filter(c => (c.fecha || '').slice(0, 7) === periodo).length,
    };
    const nombre = `${marca}-contador-${periodo}${envio.numero > 1 ? `-envio-${envio.numero}` : ''}.xlsx`;
    entregar(hojasContador(anio, mes, envio), nombre, {
      compartir: true, periodo, envio,
      titulo: `Resumen para el contador · ${Fechas.nombreMes(anio, mes)}`,
    });
  }

  async function armarPaquete(blobExcel, nombreExcel, periodo, envio) {
    const n = DatosNegocio.todo();
    const r = Iva.resumenDelMes(n, periodo);
    const delMes = x => typeof x.fecha === 'string' && x.fecha.slice(0, 7) === periodo;
    const fichas = [
      ...n.ventas.filter(delMes).flatMap(v => (v.adjuntos || []).map(a => ({
        ...a, fecha: v.fecha, cual: 'venta', folio: v.folio,
        documento: Iva.tipoDe(v.documento), total: DatosNegocio.totalDe(v) }))),
      ...n.compras.filter(delMes).flatMap(c => (c.adjuntos || []).map(a => ({
        ...a, fecha: c.fecha, cual: 'compra', folio: c.folio,
        documento: Iva.tipoDe(c.documento), total: c.monto }))),
    ];
    const archivos = [{ nombre: nombreExcel, datos: new Uint8Array(await blobExcel.arrayBuffer()) }];
    let puestos = 0;
    for (const f of Paquete.nombrar(fichas)) {
      const registro = await Adjuntos.obtener(f.id);
      if (!registro || !registro.blob) continue;
      archivos.push({ nombre: f.ruta, datos: new Uint8Array(await registro.blob.arrayBuffer()) });
      puestos++;
    }
    const mes = Fechas.nombreMes(Number(periodo.slice(0, 4)), Number(periodo.slice(5, 7)) - 1);
    archivos.push({ nombre: 'LEEME.txt', datos: new TextEncoder().encode(Paquete.leeme({
      negocio: DatosNegocio.perfil().nombre, mes, excel: nombreExcel, resumen: r, respaldos: puestos,
      huella: envio && envio.huella, numero: envio && envio.numero,
      pendientes: DatosNegocio.pendientes().filter(p => p.estado === 'abierto').map(p => p.texto),
    })) });
    return {
      blob: new Blob([Excel.armarZip(archivos)], { type: 'application/zip' }),
      nombre: nombreExcel.replace(/\.xlsx$/, '.zip'),
      respaldos: puestos,
      sinRespaldo: r.sinRespaldo.compras,
      sinTipo: r.sinTipo,
      sinDocumento: r.sinDocumento,
    };
  }

  /**
   * Abre el menú de compartir con el paquete. TIENE que llamarse dentro
   * del toque (ver alAceptar en dialogos.js). Devuelve una promesa con
   * 'mandado', 'cancelado' (cerró el menú sin elegir), 'bajado' (no hay
   * menú de compartir, como en un computador: se bajó en el mismo toque)
   * o 'fallo' (el teléfono no dejó compartirlo).
   */
  function mandarAhora(archivo, paquete, titulo) {
    if (navigator.canShare && navigator.share && navigator.canShare({ files: [archivo] })) {
      try {
        return navigator.share({ files: [archivo], title: titulo })
          .then(() => 'mandado', e => (e && e.name === 'AbortError' ? 'cancelado' : 'fallo'));
      } catch (e) {
        return Promise.resolve('fallo');
      }
    }
    if (navigator.share) return Promise.resolve('fallo');   // hay menú, pero no acepta este archivo
    descargar(paquete.blob, paquete.nombre);
    return Promise.resolve('bajado');
  }

  /** El mes queda marcado como enviado, con su huella (G4). */
  function anotarEnvio(envio) {
    if (!envio) return;
    try {
      DatosNegocio.registrarEnvio(envio);
      if (typeof UiNegocio !== 'undefined') UiNegocio.refrescar();
    } catch (e) {
      window.App.avisar(e.message);
    }
  }

  async function entregar(hojas, nombre, { compartir = false, titulo = '', periodo = '', envio = null } = {}) {
    let blob;
    try {
      // El armador de planillas llega cuando se pide una. Ver cargador.js.
      await Cargador.traer('excel');
      blob = Excel.crear(hojas);
    } catch (e) {
      window.App.avisar('No se pudo armar la planilla.');
      return;
    }

    if (compartir) {
      // El paquete del mes (G3): el Excel, los respaldos y un LEEME, en un
      // .zip. Se arma ANTES de preguntar: así el toque de "Mandar" llega
      // directo al menú de compartir (Safari exige que salga de un toque).
      let paquete;
      try {
        paquete = await armarPaquete(blob, nombre, periodo, envio);
      } catch (e) {
        window.App.avisar('No se pudo armar el paquete.');
        return;
      }
      const mb = paquete.blob.size / (1024 * 1024);
      const archivo = new File([paquete.blob], paquete.nombre, { type: 'application/zip' });
      let intento = null;
      // Regla 12: los respaldos salen solo si la persona lo decide, y
      // sabiendo qué va adentro.
      const seguro = await Dialogos.confirmar({
        titulo: 'Lo que va en el paquete',
        texto: `El resumen en Excel y ${paquete.respaldos} ${paquete.respaldos === 1 ? 'respaldo' : 'respaldos'} `
             + `(fotos y PDF de boletas y facturas). Pesa ${mb < 0.1 ? 'menos de 0,1' : mb.toFixed(1).replace('.', ',')} MB.`
             + (paquete.sinRespaldo ? `\n\n${paquete.sinRespaldo} ${paquete.sinRespaldo === 1 ? 'gasto va' : 'gastos van'} sin su papel; el LEEME del paquete los lista.` : '')
             + (paquete.sinTipo ? `

${paquete.sinTipo} ${paquete.sinTipo === 1 ? 'registro va' : 'registros van'} sin tipo de documento anotado.` : '')
             + (paquete.sinDocumento ? `

${paquete.sinDocumento} ${paquete.sinDocumento === 1 ? 'venta fue' : 'ventas fueron'} sin documento: van aparte, sin IVA calculado.` : '')
             + (envio && envio.numero > 1 ? `

Este es el envío N° ${envio.numero} de este mes: la corrección del anterior.` : '')
             + (mb > 20 ? '\n\nEs un paquete grande: por WhatsApp llega igual, pero por correo puede que no.' : '')
             + '\n\nLas fotos salen de tu teléfono solo con este envío.',
        aceptar: 'Mandar', cancelar: 'Todavía no',
        // El menú de compartir se pide DENTRO del toque de "Mandar". En el
        // iPhone, si se pide un instante después (al cerrar la ventana),
        // Safari lo rechaza en silencio y el archivo quedaba "bajado" a
        // escondidas, visible recién al salir de la app.
        alAceptar: () => { intento = mandarAhora(archivo, paquete, titulo); },
      });
      if (!seguro || !intento) return;
      const resultado = await intento;
      if (resultado === 'mandado' || resultado === 'bajado') {
        anotarEnvio(envio);
        if (resultado === 'bajado') window.App.avisar('Paquete bajado. Mándaselo a tu contador por WhatsApp o por correo.');
        return;
      }
      if (resultado === 'cancelado') return;
      // El teléfono no dejó compartirlo. Se ofrece guardarlo con OTRO toque
      // (bajar un archivo también tiene que salir de un toque en el iPhone).
      const guardar = await Dialogos.confirmar({
        titulo: 'No se pudo abrir el menú de compartir',
        texto: 'Tu teléfono no dejó compartir el paquete desde acá. Puedes guardarlo y '
             + 'mandárselo a tu contador desde WhatsApp o desde Archivos.',
        aceptar: 'Guardar el paquete', cancelar: 'Ahora no',
        alAceptar: () => descargar(paquete.blob, paquete.nombre),
      });
      if (guardar) anotarEnvio(envio);
      return;
    }

    descargar(blob, nombre);
    window.App.avisar('Planilla lista.');
  }

  function descargar(blob, nombre) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ---------------- Las hojas ---------------- */

  function hojasDelMes(anio, mes) {
    const r = DatosNegocio.resumenDelMes(anio, mes);
    const g = UiCrecimiento.ganancia(anio, mes);
    const ventas = DatosNegocio.ventasDelMes(anio, mes);
    const compras = DatosNegocio.comprasDelMes(anio, mes);
    const desde = Fechas.aISO(anio, mes, 1);
    const hasta = Fechas.aISO(anio, mes, Fechas.diasDelMes(anio, mes));
    const top = DatosNegocio.masVendidos(desde, hasta, 15);

    const resumen = {
      nombre: 'Resumen',
      columnas: [{ titulo: '', ancho: 34 }, { titulo: '', ancho: 18, tipo: 'pesos' }],
      sinEncabezado: true, sinFiltro: true, sinCuadricula: true,
      filas: [
        [[DatosNegocio.perfil().nombre || 'Mi negocio', 'titulo'], ''],
        [[Fechas.nombreMes(anio, mes), 'subtitulo'], ''],
        ['', ''],
        ['Ventas del mes', [r.cuantasVentas, 'numero']],
        ['Vendiste', r.vendido],
        ['IVA de esas ventas', g.iva],
        ['Te costó reponer lo vendido', g.costo],
        ['Dejó la venta', g.deja],
        ['Gastos del mes, sin la mercadería', g.gastos],
        [['Ganaste, antes de impuestos', 'destacado'], [g.ganancia, 'pesosGrande']],
        ['', ''],
        ['Entró a la caja', r.cobrado],
        ['Salió en compras y gastos', r.gastado],
        ['Te deben todavía', r.porCobrar],
        ['Te pasaste a tu bolsillo', r.retirado],
        [['Queda en caja', 'destacado'], [r.caja, 'pesosGrande']],
        ['', ''],
        ['Venta promedio', r.ticketPromedio],
        ['Lo que vale la bodega', DatosNegocio.valorInventario()],
        ['', ''],
        [['La plata del negocio no es tu plata: solo lo que aparece en '
          + '"te pasaste a tu bolsillo" entró a tus finanzas personales.', 'parrafo'], ''],
      ],
    };

    const hojaVentas = {
      nombre: 'Ventas',
      columnas: [
        { titulo: 'N°', ancho: 7, tipo: 'numero' },
        COL.fecha,
        { titulo: 'Cliente', ancho: 22 },
        { titulo: 'Atendió', ancho: 16 },
        { titulo: 'Productos', ancho: 34 },
        { titulo: 'Total', ...COL.pesos() },
        { titulo: 'Pagado', ...COL.pesos() },
        { titulo: 'Debe', ...COL.pesos() },
        { titulo: 'Cómo pagó', ancho: 16 },
        { titulo: 'Estado', ancho: 12 },
      ],
      filas: ventas.map(v => [
        v.folio, v.fecha,
        DatosNegocio.nombreDeFicha('clientes', v.clienteId) || 'Cliente de paso',
        DatosNegocio.nombreDeFicha('empleados', v.empleadoId) || '',
        v.lineas.map(l => `${verCantidad(l.cantidad)}× ${l.nombre}`).join(', '),
        DatosNegocio.totalDe(v), v.pagado, DatosNegocio.saldoPendienteDe(v),
        NOMBRE_MEDIO[v.medioPago] || v.medioPago || '',
        v.estado,
      ]),
    };

    const hojaGastos = {
      nombre: 'Gastos',
      columnas: [
        COL.fecha,
        { titulo: 'Qué fue', ancho: 32 },
        { titulo: 'Proveedor', ancho: 22 },
        { titulo: 'Tipo', ancho: 16 },
        { titulo: 'Monto', ...COL.pesos() },
      ],
      filas: compras.map(c => [
        c.fecha, c.descripcion || 'Gasto del negocio',
        DatosNegocio.nombreDeFicha('proveedores', c.proveedorId) || '',
        c.categoria || '', c.monto,
      ]),
    };

    const hojaTop = {
      nombre: 'Lo mas vendido',
      columnas: [
        { titulo: 'Producto', ancho: 32 },
        { titulo: 'Unidades', ancho: 12, tipo: 'numero' },
        { titulo: 'Vendido', ...COL.pesos() },
      ],
      filas: top.map(t => [t.nombre, t.unidades, t.vendido]),
      graficos: top.length ? [{
        tipo: 'dona',
        titulo: 'Lo que más se vende',
        categorias: `A2:A${top.length + 1}`,
        valores: `C2:C${top.length + 1}`,
        cacheCategorias: top.map(t => t.nombre),
        cacheValores: top.map(t => t.vendido),
        colores: ['#10a072', '#3b7dd8', '#e8a33d', '#7c5cd6', '#e2564d', '#38a3c9',
                  '#c455a5', '#43b5a0', '#ef7f4e', '#5b6b7c'],
        ancla: { columna: 4, fila: 1 }, ancho: 10, alto: 14,
      }] : [],
    };

    return [resumen, hojaVentas, hojaGastos, hojaTop];
  }

  function hojaInventario() {
    const productos = DatosNegocio.productos(true);
    const filas = [];
    productos.forEach(p => {
      if (p.variantes && p.variantes.length) {
        p.variantes.forEach(v => filas.push([
          p.nombre, v.nombre, v.sku || p.sku || '', p.categoria || '',
          DatosNegocio.stockDe(p.id, v.id), p.stockMinimo,
          v.precio, DatosNegocio.precioMayorDe(p, v) || '', v.costo,
          Math.round(DatosNegocio.stockDe(p.id, v.id) * v.costo),
          p.activo === false ? 'archivado' : 'activo',
        ]));
      } else {
        const hay = DatosNegocio.stockTotalDe(p);
        filas.push([
          p.nombre, '', p.sku || '', p.categoria || '',
          p.controlaStock === false ? '' : hay, p.stockMinimo,
          p.precio, DatosNegocio.precioMayorDe(p, null) || '', p.costo,
          p.controlaStock === false ? 0 : Math.round(hay * p.costo),
          p.activo === false ? 'archivado' : (p.controlaStock === false ? 'servicio' : 'activo'),
        ]);
      }
    });

    return {
      nombre: 'Inventario',
      columnas: [
        { titulo: 'Producto', ancho: 28 },
        { titulo: 'Variante', ancho: 14 },
        { titulo: 'Código', ancho: 14 },
        { titulo: 'Categoría', ancho: 16 },
        { titulo: 'Quedan', ancho: 10, tipo: 'numero' },
        { titulo: 'Avisar en', ancho: 10, tipo: 'numero' },
        { titulo: 'Precio', ...COL.pesos(12) },
        { titulo: 'Por mayor', ...COL.pesos(12) },
        { titulo: 'Costo', ...COL.pesos(12) },
        { titulo: 'Vale', ...COL.pesos() },
        { titulo: 'Estado', ancho: 12 },
      ],
      filas,
    };
  }

  function hojaFiados() {
    const fiados = DatosNegocio.fiadosPendientes();
    return {
      nombre: 'Por cobrar',
      columnas: [
        { titulo: 'N°', ancho: 7, tipo: 'numero' },
        COL.fecha,
        { titulo: 'Cliente', ancho: 24 },
        { titulo: 'Teléfono', ancho: 18 },
        { titulo: 'Total', ...COL.pesos() },
        { titulo: 'Abonado', ...COL.pesos() },
        { titulo: 'Debe', ...COL.pesos() },
        { titulo: 'Días', ancho: 8, tipo: 'numero' },
      ],
      filas: fiados.map(v => {
        const c = DatosNegocio.fichaPorId('clientes', v.clienteId);
        const dias = Math.round((Fechas.aFecha(Fechas.hoyISO()) - Fechas.aFecha(v.fecha)) / 86400000);
        return [
          v.folio, v.fecha, c ? c.nombre : 'Cliente de paso', c ? c.telefono : '',
          DatosNegocio.totalDe(v), v.pagado, DatosNegocio.saldoPendienteDe(v), dias,
        ];
      }),
    };
  }

  function hojaAnual(anio) {
    const meses = [];
    for (let m = 0; m < 12; m++) {
      meses.push({ mes: m, caja: DatosNegocio.resumenDelMes(anio, m).caja, ...UiCrecimiento.ganancia(anio, m) });
    }
    return {
      nombre: String(anio),
      columnas: [
        { titulo: 'Mes', ancho: 14 },
        { titulo: 'Ventas', ancho: 9, tipo: 'numero' },
        { titulo: 'Vendido', ...COL.pesos() },
        { titulo: 'Sin IVA', ...COL.pesos() },
        { titulo: 'Costo', ...COL.pesos() },
        { titulo: 'Gastos', ...COL.pesos() },
        { titulo: 'Ganancia', ...COL.pesos() },
        { titulo: 'Caja', ...COL.pesos() },
      ],
      filas: meses.map(m => [
        Fechas.NOMBRES_MES[m.mes], m.cuantasVentas, m.vendido,
        m.ventasNetas, m.costo, m.gastos, m.ganancia, m.caja,
      ]),
      graficos: [{
        tipo: 'barras',
        titulo: `El año ${anio}`,
        categorias: 'A2:A13',
        series: [
          { ref: 'C2:C13', nombreRef: 'C1', nombre: 'Vendido', color: '#10a072',
            cache: meses.map(m => m.vendido) },
          { ref: 'G2:G13', nombreRef: 'G1', nombre: 'Ganancia', color: '#3b7dd8',
            cache: meses.map(m => m.ganancia) },
        ],
        cacheCategorias: meses.map(m => Fechas.NOMBRES_MES[m.mes]),
        ancla: { columna: 9, fila: 1 }, ancho: 12, alto: 15,
      }],
    };
  }

  function hojasDeGente() {
    const ficha = (lista, nombre, extra) => ({
      nombre,
      columnas: [
        { titulo: 'Nombre', ancho: 26 },
        { titulo: 'Teléfono', ancho: 18 },
        { titulo: 'RUT', ancho: 14 },
        { titulo: 'Correo', ancho: 26 },
        { titulo: 'Dirección', ancho: 30 },
        ...(extra || []),
      ],
      filas: (lista === 'empleados' ? DatosNegocio.empleados(true) : DatosNegocio[lista]())
        .map(f => [
          f.nombre, f.telefono, f.rut, f.correo, f.direccion,
          ...(lista === 'empleados' ? [f.rol || '', f.sueldo || 0] : []),
          ...(lista === 'clientes' ? [DatosNegocio.usosDeFicha('clientes', f.id)] : []),
        ]),
    });

    return [
      ficha('clientes', 'Clientes', [{ titulo: 'Compras', ancho: 10, tipo: 'numero' }]),
      ficha('proveedores', 'Proveedores'),
      ficha('empleados', 'Equipo', [
        { titulo: 'Rol', ancho: 18 },
        { titulo: 'Sueldo', ...COL.pesos() },
      ]),
    ];
  }

  /* ============================================================
     3. EL COMPROBANTE
     ============================================================ */

  let ventaEnPantalla = null;

  function comprobante(venta) {
    ventaEnPantalla = venta;
    const caja = $$$('negocioComprobante');
    if (!caja) return;
    caja.innerHTML = dibujarComprobante(venta);
    window.App.abrirHoja('telonNegocioComprobante');
  }

  function dibujarComprobante(v) {
    const p = DatosNegocio.perfil();
    const cliente = DatosNegocio.fichaPorId('clientes', v.clienteId);
    const bruto = DatosNegocio.sumaDeLineas(v.lineas);
    const total = DatosNegocio.totalDe(v);
    const debe = DatosNegocio.saldoPendienteDe(v);

    return `
      <div class="tarjeta-titulo">
        <h2>Comprobante</h2>
        <button class="boton fantasma chico" data-cerrar-negocio="telonNegocioComprobante">Cerrar</button>
      </div>

      <div class="comprobante">
        <div class="comprobante-cabecera">
          <span class="emoji">${esc(p.emoji || '🏪')}</span>
          <strong>${esc(p.nombre || 'Mi negocio')}</strong>
          ${p.rut ? `<span>RUT ${esc(p.rut)}</span>` : ''}
          ${p.direccion ? `<span>${esc(p.direccion)}</span>` : ''}
          ${p.telefono ? `<span>${esc(p.telefono)}</span>` : ''}
        </div>

        <div class="comprobante-datos">
          <span>Comprobante N° ${v.folio}</span>
          <span>${Fechas.fechaLegible(v.fecha)}</span>
          ${cliente ? `<span>Para: ${esc(cliente.nombre)}</span>` : ''}
        </div>

        <table class="comprobante-tabla">
          ${v.lineas.map(l => `
            <tr>
              <td>${verCantidad(l.cantidad)}×</td>
              <td>${esc(l.nombre)}</td>
              <td class="derecha">${dinero(DatosNegocio.totalDeLinea(l))}</td>
            </tr>`).join('')}
          ${v.descuento > 0 ? `
            <tr class="suave"><td></td><td>Suma</td><td class="derecha">${dinero(bruto)}</td></tr>
            <tr class="suave"><td></td><td>Descuento</td><td class="derecha">−${dinero(v.descuento)}</td></tr>` : ''}
          <tr class="total"><td></td><td>Total</td><td class="derecha">${dinero(total)}</td></tr>
          ${debe > 0 ? `
            <tr class="suave"><td></td><td>Abonado</td><td class="derecha">${dinero(v.pagado)}</td></tr>
            <tr class="pendiente"><td></td><td>Queda debiendo</td><td class="derecha">${dinero(debe)}</td></tr>` : ''}
        </table>

        <p class="comprobante-pie">
          ${debe > 0 ? 'Documento no válido como boleta. ' : '¡Gracias por tu compra! '}
          ${esc(p.mensaje || '')}
        </p>
      </div>

      <div class="fila-botones" style="margin-top:16px">
        <button class="boton secundario" data-comprobante="copiar">${Iconos.ico('portapapeles')} Copiar para WhatsApp</button>
        <button class="boton secundario" data-comprobante="compartir">${Iconos.ico('compartir')} Compartir</button>
      </div>
      <button class="boton fantasma" data-comprobante="guardar" style="margin-top:8px">
        ${Iconos.ico('guardar')} Guardar como archivo
      </button>`;
  }

  /** El mismo comprobante, pero en texto plano para pegar en WhatsApp. */
  function comoTexto(v) {
    const p = DatosNegocio.perfil();
    const cliente = DatosNegocio.fichaPorId('clientes', v.clienteId);
    const debe = DatosNegocio.saldoPendienteDe(v);
    const lineas = [
      `*${p.nombre || 'Mi negocio'}*`,
      `Comprobante N° ${v.folio} — ${v.fecha}`,
      cliente ? `Para: ${cliente.nombre}` : '',
      '',
      ...v.lineas.map(l => `${verCantidad(l.cantidad)}× ${l.nombre}   ${dinero(DatosNegocio.totalDeLinea(l))}`),
      '',
      v.descuento > 0 ? `Descuento: −${dinero(v.descuento)}` : '',
      `*Total: ${dinero(DatosNegocio.totalDe(v))}*`,
      debe > 0 ? `Abonado: ${dinero(v.pagado)}` : '',
      debe > 0 ? `*Queda debiendo: ${dinero(debe)}*` : '',
      '',
      p.telefono || '',
      p.mensaje || '',
    ];
    return lineas.filter(l => l !== '').join('\n');
  }

  async function accionComprobante(cual) {
    const v = ventaEnPantalla;
    if (!v) return;
    const texto = comoTexto(v);

    if (cual === 'copiar') {
      try {
        await navigator.clipboard.writeText(texto);
        window.App.avisar('Copiado. Pégalo en WhatsApp.');
      } catch (e) {
        window.App.avisar('Este navegador no nos deja copiar. Toma una captura.');
      }
      return;
    }

    if (cual === 'compartir') {
      if (navigator.share) {
        try {
          await navigator.share({ title: `Comprobante N° ${v.folio}`, text: texto });
        } catch (e) { /* si cancela, no pasa nada */ }
      } else {
        window.App.avisar('Este aparato no tiene el botón de compartir. Usa "Copiar".');
      }
      return;
    }

    if (cual === 'guardar') {
      const blob = new Blob([texto], { type: 'text/plain;charset=utf-8' });
      descargar(blob, `comprobante-${v.folio}.txt`);
      window.App.avisar('Guardado.');
    }
  }

  /* ---------------- Eventos propios ---------------- */

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-reporte], [data-comprobante]');
    if (!t) return;
    if (t.dataset.reporte) return bajarReporte(t.dataset.reporte);
    if (t.dataset.comprobante) return accionComprobante(t.dataset.comprobante);
  });

  return {
    pantallaEstadisticas, dibujarGraficos, pantallaReportes,
    comprobante, comoTexto, bajarReporte,
  };
})();
