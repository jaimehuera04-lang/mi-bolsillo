/* ============================================================
   src/ui/crecimiento.js
   El resumen de crecimiento de la pestaña Negocio: cómo va el mes
   frente al anterior, qué producto deja más y qué conviene
   mejorar.

   Acá no se calcula nada: todo sale de core/crecimiento.js. Los
   botones usan data-producto y data-seccion, que ya atiende el
   escucha de ui/negocio.js.
   ============================================================ */

const UiCrecimiento = (() => {
  'use strict';

  const esc = t => String(t === undefined || t === null ? '' : t).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dinero = m => Dinero.formatear(m);
  const verCantidad = n => (Number(n) || 0).toLocaleString('es-CL', { maximumFractionDigits: 3 });
  const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1);

  /** La ganancia de un mes, la misma para toda la pestaña. mes va de 0 a 11. */
  const ganancia = (anio, mes) =>
    Crecimiento.gananciaDelMes(DatosNegocio.todo(), Fechas.claveMes(anio, mes));

  function resumenEnPantalla() {
    const { anio, mes } = window.App.mesEnPantalla();
    return Crecimiento.resumen(DatosNegocio.todo(), Fechas.claveMes(anio, mes), Fechas.hoyISO());
  }

  /* ---------------- La tarjeta del inicio de Negocio ---------------- */

  function tarjeta() {
    // Sin ninguna venta todavía no hay nada que contar.
    if (!DatosNegocio.ventas().length) return '';
    const d = resumenEnPantalla();
    const mejor = d.ranking[0];
    return `
      <button class="tarjeta tarjeta-crecimiento" data-seccion="crecimiento">
        <span class="icono">${Iconos.ico('tendencia')}</span>
        <span class="texto">
          <strong>${esc(d.titular)}</strong>
          <span>${mejor && mejor.deja > 0 ? `Lo que más deja: ${esc(mejor.nombre)}. ` : ''}Ver cómo crece tu negocio</span>
        </span>
      </button>`;
  }

  /* ---------------- La pantalla ---------------- */

  function cambio(v, enPlata) {
    if (!v.antes || !v.diferencia) return '';
    const sube = v.diferencia > 0;
    const cuanto = enPlata ? dinero(Math.abs(v.diferencia)) : verCantidad(Math.abs(v.diferencia));
    return `<span class="cambio ${sube ? 'verde' : 'rojo'}">${sube ? '+' : '−'}${cuanto}</span>`;
  }

  const filaComparada = (nombre, v, enPlata, conAnterior) => `
    <div class="fila-comparada">
      <span class="nombre">${nombre}</span>
      <span class="ahora"><strong>${enPlata ? dinero(v.ahora) : verCantidad(v.ahora)}</strong>
        ${conAnterior ? cambio(v, enPlata) : ''}</span>
      ${conAnterior ? `<span class="antes">${enPlata ? dinero(v.antes) : verCantidad(v.antes)}</span>` : ''}
    </div>`;

  function comparacion(d) {
    return `
      <div class="tarjeta">
        <h3>${esc(d.titular)}</h3>
        <p class="ayuda">${d.hayAnterior
          ? `Sin IVA. A la derecha, lo que llevabas ${esc(d.contra)}.`.replace('llevabas en', 'hubo en')
          : `Sin IVA. ${esc(mayuscula(d.nombreAnterior))} no tiene ventas anotadas${d.enCurso ? ' a esta altura' : ''}, así que
             todavía no hay con qué comparar.`}</p>
        ${filaComparada('Vendiste', d.ventas, true, d.hayAnterior)}
        ${filaComparada('Ventas hechas', d.cuantas, false, d.hayAnterior)}
        ${filaComparada('Venta promedio', d.promedio, true, d.hayAnterior)}
        ${filaComparada('Dejó lo vendido', d.deja, true, d.hayAnterior)}
        ${lineaGanancia(d)}
      </div>`;
  }

  function lineaGanancia(d) {
    const g = d.mes.ganancia;
    const c = d.cierreAnterior;
    const gastos = d.mes.gastos ? `Descontando ${dinero(d.mes.gastos)} de gastos anotados, ` : 'Sin gastos anotados todavía, ';
    const va = g < 0
      ? `${d.enCurso ? 'faltan' : 'faltaron'} ${dinero(-g)} para cubrir el mes`
      : `${d.enCurso ? 'vas ganando' : 'ganaste'} ${dinero(g)}`;
    const antes = !c.cuantasVentas ? '' : ` ${mayuscula(d.nombreAnterior)}${d.enCurso ? ' completo' : ''} cerró en ${dinero(c.ganancia)}.`;
    return `<p class="ayuda negocio-explicacion">${gastos}<strong>${va}</strong>.${esc(antes)}
      Es antes de impuestos.</p>`;
  }

  function ranking(d) {
    if (!d.productos.length) return '';
    const lista = d.ranking.slice(0, 5);
    const maximo = lista.length ? Math.max(...lista.map(p => p.deja), 1) : 1;
    return `
      <div class="tarjeta">
        <h3>${lista.length && lista[0].deja > 0 ? `${esc(lista[0].nombre)} es lo que más te deja` : 'Lo que te deja cada producto'}</h3>
        <p class="ayuda">Lo vendido sin IVA menos lo que te costó. Todavía sin los gastos del mes.</p>
        ${lista.map(p => `
          <div class="linea-progreso">
            <div class="encabezado">
              <span class="nombre">${esc(p.nombre)}</span>
              <span class="cifras"><strong class="${p.deja < 0 ? 'rojo' : ''}">${dinero(p.deja)}</strong></span>
            </div>
            <div class="barra"><span style="width:${Math.max(0, Math.round(p.deja * 100 / maximo))}%;
                 background:var(--verde)"></span></div>
            <p class="ayuda detalle-producto">${verCantidad(p.unidades)} ${p.unidades === 1 ? 'vendido' : 'vendidos'} ·
               ${dinero(p.dejaUnidad)} cada uno · ${Math.round(p.margenPorMil / 10)} % de margen</p>
          </div>`).join('')}
        ${d.sinCosto.length ? `<p class="ayuda">No ${d.sinCosto.length === 1 ? 'aparece' : 'aparecen'}
          ${esc(d.sinCosto.slice(0, 3).map(p => p.nombre).join(', '))}${d.sinCosto.length > 3 ? ` y ${d.sinCosto.length - 3} más` : ''}:
          hay ventas anotadas sin su costo. Por eso "dejó lo vendido" puede verse más alto de lo que es.</p>` : ''}
      </div>`;
  }

  function mejoras(d) {
    if (!d.sugerencias.length) return '';
    return `
      <div class="tarjeta">
        <h3>Qué conviene mejorar</h3>
        ${d.sugerencias.map(s => `
          <div class="sugerencia">
            <span class="icono">${Iconos.ico(s.icono)}</span>
            <div>
              <strong>${esc(s.titulo)}</strong>
              <p>${esc(s.detalle)}</p>
              ${s.productoId ? `<button class="boton fantasma chico" data-producto="${esc(s.productoId)}">Ver el producto</button>`
                : s.seccion ? `<button class="boton fantasma chico" data-seccion="${esc(s.seccion)}">${s.seccion === 'costos' ? 'Ver costos y márgenes' : 'Ver los gastos'}</button>` : ''}
            </div>
          </div>`).join('')}
        <p class="ayuda">Son estimaciones con lo que anotaste este mes. Tú conoces a tus clientes: decide con eso también.</p>
      </div>`;
  }

  function mesAMes(d) {
    const lista = Crecimiento.historial(DatosNegocio.todo(), d.periodo, 6);
    if (lista.length < 2) return '';
    const maximo = Math.max(...lista.map(m => Math.abs(m.ganancia)), 1);
    return `
      <div class="tarjeta">
        <h3>Lo que ganaste cada mes</h3>
        ${lista.map(m => `
          <div class="linea-progreso">
            <div class="encabezado">
              <span class="nombre">${mayuscula(Crecimiento.nombreMes(m.periodo))}${d.enCurso && m.periodo === d.periodo ? ', hasta hoy' : ''}</span>
              <span class="cifras">${dinero(m.ganancia)}</span>
            </div>
            <div class="barra"><span style="width:${Math.round(Math.abs(m.ganancia) * 100 / maximo)}%;
                 background:var(${m.ganancia < 0 ? '--rojo' : '--verde'})"></span></div>
          </div>`).join('')}
        <p class="ayuda">Después de costos y gastos, antes de impuestos.</p>
      </div>`;
  }

  function pantalla(cabecera) {
    const { anio, mes } = window.App.mesEnPantalla();
    const d = resumenEnPantalla();
    const arriba = cabecera(`Cómo crece tu negocio en ${Fechas.nombreMes(anio, mes)}`);
    if (!d.mes.cuantasVentas) {
      return arriba + `
        <div class="tarjeta">
          <h3>${esc(d.titular)}</h3>
          <p class="ayuda">Con la primera venta de ${esc(Crecimiento.nombreMes(d.periodo))} acá vas a ver cómo va frente a
            ${esc(d.nombreAnterior)}, qué producto te deja más y qué conviene mejorar.</p>
        </div>` + mesAMes(d);
    }
    return arriba + comparacion(d) + mejoras(d) + ranking(d) + mesAMes(d);
  }

  return { ganancia, tarjeta, pantalla };
})();
