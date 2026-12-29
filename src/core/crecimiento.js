/* ============================================================
   src/core/crecimiento.js
   El resumen de crecimiento: cómo va el mes frente al anterior,
   qué producto deja más plata y qué conviene mejorar.

   Funciones puras. No saca cuentas nuevas de costos: se apoya en
   el estado de resultados de core/costeo.js y solo compara,
   ordena y elige. No hay IA: cada sugerencia es una regla con un
   número que se puede ir a revisar (regla 1).

   Dos cuidados que explican casi todo lo de abajo:

   1. UN MES A MEDIAS NO SE COMPARA CON UNO ENTERO. El día 10, el
      mes anterior se corta también en el día 10. Y con el mes
      corriendo se comparan las VENTAS, no la ganancia final: el
      arriendo se paga un día puntual, y según si ya se anotó o no,
      la ganancia saltaría sin que el negocio haya cambiado.

   2. UN PRODUCTO SIN COSTO NO "DEJA TODO". Si no se sabe cuánto
      costó, no entra al ranking: se dice que falta el dato.

   Se prueba con `node herramientas/probar-crecimiento.js`.
   ============================================================ */

const Crecimiento = (() => {
  'use strict';

  const MARGEN_CHICO = 300;        // 30 %, el mismo rojo del semáforo de Costos
  const CUANTAS_SUGERENCIAS = 3;   // más que eso no se hace: se mira y se cierra
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
    'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  const nombreMes = periodo => MESES[Number(periodo.slice(5, 7)) - 1];
  const diasDe = periodo => {
    const [a, m] = periodo.split('-').map(Number);
    return new Date(a, m, 0).getDate();
  };
  const pesos = n => {
    const s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${n < 0 ? '-' : ''}$${s}`;
  };
  const cantidad = n => String(Math.round(n * 1000) / 1000).replace('.', ',');

  /* ---------------- La ganancia del mes ---------------- */

  /**
   * De lo vendido a lo ganado, paso a paso. Es LA ganancia de la app:
   * el inicio de Negocio, Estadísticas y las planillas usan esta misma.
   *
   *   vendido − IVA = ventas sin IVA
   *   − lo que costó lo vendido = lo que dejó la venta
   *   − gastos del mes          = ganancia (antes de impuestos)
   *
   * La mercadería comprada NO se resta como gasto: está en la bodega, y
   * su costo entra cuando se vende. Restarla en los dos lados descontaba
   * dos veces lo mismo. Los gastos sin tipo sí se restan: no se sabe
   * de qué son, pero la plata salió.
   */
  function gananciaDelMes(negocio, periodo) {
    const er = Costeo.estadoDeResultados(negocio, periodo);
    const vendido = ((negocio && negocio.ventas) || [])
      .filter(v => Negocio.ventaCuenta(v) && String(v.fecha).slice(0, 7) === periodo)
      .reduce((t, v) => t + Negocio.totalDe(v), 0);
    const costo = er.mpd + er.mod + er.reventa;
    const deja = er.ventasNetas - costo;
    const gastos = er.cif + er.distribucion + er.administracion + er.financiero
                 + er.gastos.sinClasificar.monto;
    return {
      periodo,
      cuantasVentas: er.cuantasVentas,
      vendido,
      iva: vendido - er.ventasNetas,
      ventasNetas: er.ventasNetas,
      costo,
      deja,
      dejaPorMil: Costeo.porMil(deja, er.ventasNetas),
      gastos,
      gastosVariables: er.gastos.variables,
      ganancia: deja - gastos,
      detalleGastos: er.gastos.detalle,
    };
  }

  /** El mismo negocio, sin las ventas ni los gastos de 'periodo' posteriores al día. */
  function hastaElDia(negocio, periodo, dia) {
    const tope = `${periodo}-${String(dia).padStart(2, '0')}`;
    const sirve = x => String(x.fecha).slice(0, 7) !== periodo || x.fecha <= tope;
    return { ...negocio,
      ventas: (negocio.ventas || []).filter(sirve),
      compras: (negocio.compras || []).filter(sirve) };
  }

  /* ---------------- Producto por producto ---------------- */

  /** Lo que dejó cada producto: su venta sin IVA menos lo que costó. */
  function productosDelMes(negocio, periodo) {
    const fichas = {};
    ((negocio && negocio.productos) || []).forEach(p => { fichas[p.id] = p; });

    // El precio cobrado y si alguna línea se vendió sin saber su costo.
    const extra = {};
    ((negocio && negocio.ventas) || [])
      .filter(v => Negocio.ventaCuenta(v) && String(v.fecha).slice(0, 7) === periodo)
      .forEach(v => {
        const lineas = v.lineas || [];
        const cobrado = Costeo.repartir(Negocio.totalDe(v), lineas.map(Negocio.totalDeLinea));
        lineas.forEach((l, i) => {
          const id = l.productoId || `sin-id:${l.nombre || ''}`;
          const x = extra[id] || (extra[id] = { bruto: 0, sinCosto: false, fecha: '', precio: 0, mayor: false });
          x.bruto += cobrado[i];
          const ficha = fichas[l.productoId];
          // Un servicio (sin bodega) puede no tener costo; una cosa que se vende, no.
          if (!(Number(l.costo) > 0) && !(ficha && ficha.controlaStock === false)) x.sinCosto = true;
          if (v.fecha >= x.fecha) {
            x.fecha = v.fecha; x.precio = Math.round(Number(l.precio) || 0); x.mayor = Boolean(l.mayor);
          }
        });
      });

    return Costeo.ventasDelMes(negocio, periodo).productos
      .filter(p => p.unidades > 0)
      .map(p => {
        const x = extra[p.productoId || `sin-id:${p.nombre}`];
        const ficha = p.productoId ? fichas[p.productoId] : null;
        const deja = p.neto - p.costoDirecto;
        return {
          productoId: ficha ? p.productoId : null,
          llave: p.productoId || `sin-id:${p.nombre}`,
          nombre: ficha ? ficha.nombre : p.nombre,
          unidades: p.unidades,
          neto: p.neto, bruto: x.bruto, costo: p.costoDirecto,
          deja,
          dejaUnidad: Math.round(deja / p.unidades),
          margenPorMil: Costeo.porMil(deja, p.neto),
          sinCosto: x.sinCosto,
          ultimoPrecio: x.precio, ultimoMayor: x.mayor,
        };
      })
      .sort((a, b) => b.deja - a.deja);
  }

  /* ---------------- Qué conviene mejorar ---------------- */

  /** Subir un 5 %, a la decena de arriba: un precio que se puede escribir en la pizarra. */
  const subidaChica = precio => Math.max(10, Math.ceil(precio * 5 / 100 / 10) * 10);

  function sugerencias(negocio, d) {
    const { mes, anterior, productos, productosAntes, enCurso } = d;
    const fichaDe = p => (negocio.productos || []).find(x => x.id === p.productoId) || null;
    // Si ya le cambió el precio después de la última venta, no se le repite.
    // Lo vendido por mayor se mira contra el precio por mayor.
    const yaSubio = p => {
      const f = fichaDe(p);
      return Boolean(f && !(f.variantes || []).length && Number(p.ultimoMayor ? f.precioMayor : f.precio) > p.ultimoPrecio);
    };
    const lista = [];
    const usados = new Set();
    const poner = (s, p) => {
      if (p) { if (usados.has(p.llave)) return; usados.add(p.llave); }
      lista.push({ productoId: null, seccion: null, ...s, ...(p ? { productoId: p.productoId } : {}) });
    };

    const conCosto = productos.filter(p => !p.sinCosto);

    // 1. Sin costo no se puede decidir nada de ese producto.
    const faltan = productos.filter(p => p.sinCosto).filter(p => {
      const f = fichaDe(p);
      return f && !(Number(f.costo) > 0) && !(f.variantes || []).some(v => Number(v.costo) > 0);
    }).sort((a, b) => b.neto - a.neto);
    if (faltan.length) {
      const p = faltan[0];
      poner({
        tipo: 'sin_costo', icono: 'calculadora', prioridad: 0, impacto: p.neto,
        titulo: faltan.length === 1 ? `Falta saber cuánto te cuesta ${p.nombre}`
          : `Falta el costo de ${faltan.length} productos`,
        detalle: `${faltan.length === 1 ? 'Vendiste' : `Parte por ${p.nombre}: vendiste`} ${pesos(p.bruto)}, `
          + 'pero sin su costo no se sabe cuánto te dejó. Anótalo y se calcula desde la próxima venta.',
      }, p);
    }

    // 2. Lo que se vendió por menos de lo que cuesta.
    conCosto.filter(p => p.deja < 0 && p.neto > 0 && !yaSubio(p))
      .sort((a, b) => a.deja - b.deja).slice(0, 1).forEach(p => {
        // Con la misma mezcla de boletas y ventas sin documento del mes.
        const desde = Math.ceil(p.bruto * p.costo / (p.neto * p.unidades) / 10) * 10;
        poner({
          tipo: 'bajo_costo', icono: 'alerta', prioridad: 1, impacto: -p.deja,
          titulo: `${p.nombre} se vende por menos de lo que cuesta`,
          detalle: `Este mes el negocio perdió ${pesos(-p.deja)} en esas ventas. `
            + `Desde ${pesos(desde)} cada uno, deja de perder. También sirve conseguirlo más barato.`,
        }, p);
      });

    // 3. El mes no alcanza a cubrir sus gastos.
    const aporte = mes.deja - mes.gastosVariables;
    if (mes.ganancia < 0 && mes.cuantasVentas > 0) {
      const mas = aporte > 0 ? Math.ceil(-mes.ganancia * mes.cuantasVentas / aporte) : null;
      poner({
        tipo: 'cubrir_gastos', icono: 'balanza', prioridad: 2, impacto: -mes.ganancia,
        titulo: enCurso ? `Faltan ${pesos(-mes.ganancia)} para cubrir los gastos anotados`
          : `Faltaron ${pesos(-mes.ganancia)} para cubrir los gastos`,
        detalle: mas !== null
          ? `Con unas ${mas} ${mas === 1 ? 'venta' : 'ventas'} más como las de este mes quedas en cero. `
            + 'Desde ahí, lo que entra es ganancia.'
          : 'Lo que dejan las ventas no alcanza ni para los gastos que suben con ellas. '
            + 'Antes de vender más, conviene revisar precios y costos.',
        seccion: mas === null ? 'costos' : 'gastos',
      });
    }

    // 4. Un producto que se cayó frente al mes anterior.
    const ahoraPorLlave = {};
    productos.forEach(p => { ahoraPorLlave[p.llave] = p; });
    productosAntes.filter(a => !a.sinCosto && a.deja > 0 && a.productoId)
      .map(a => {
        const hoy = ahoraPorLlave[a.llave];
        return { a, unidades: hoy ? hoy.unidades : 0, baja: a.deja - (hoy ? hoy.deja : 0) };
      })
      // Que sea una caída de verdad: un tercio menos, y que se note en el total.
      .filter(x => x.unidades * 3 <= x.a.unidades * 2 && x.a.unidades >= 3
                && x.baja * 20 >= anterior.deja && x.baja > 0)
      .sort((x, y) => y.baja - x.baja).slice(0, 1)
      .forEach(({ a, unidades, baja }) => {
        const f = fichaDe(a);
        if (!f || f.activo === false) return;
        const agotado = f.controlaStock !== false && Negocio.stockTotalDe(negocio, f) <= 0;
        poner({
          tipo: 'cayo', icono: 'baja', prioridad: 3, impacto: baja,
          titulo: `${a.nombre} se está vendiendo menos`,
          detalle: `${unidades ? `${enCurso ? 'Llevas' : 'Vendiste'} ${cantidad(unidades)}` : 'No se ha vendido'}, y `
            + `${d.contra} eran ${cantidad(a.unidades)}. Son ${pesos(baja)} menos para el negocio. `
            + (agotado ? 'En la bodega no te queda: reponerlo es lo primero.'
                       : 'Revisa si cambió el precio, si se ve menos o si alguien lo dejó de pedir.'),
        }, a);
      });

    // 5 y 6 comparan productos entre sí: con menos de tres no dice nada.
    if (conCosto.length >= 3) {
      const totalU = conCosto.reduce((t, p) => t + p.unidades, 0);
      const promedioDeja = Math.round(conCosto.reduce((t, p) => t + p.deja, 0) / totalU);
      const popular = p => p.unidades * conCosto.length * 10 >= totalU * 7;   // 70 % del promedio

      // 5. Se vende mucho y deja poco: ahí un precio chico pesa.
      conCosto.filter(p => popular(p) && p.deja >= 0 && p.margenPorMil < MARGEN_CHICO && !yaSubio(p))
        .map(p => {
          const subida = subidaChica(Math.round(p.bruto / p.unidades));
          return { p, subida, extra: Math.round(subida * p.unidades * p.neto / p.bruto) };
        })
        .sort((x, y) => y.extra - x.extra).slice(0, 1)
        .forEach(({ p, subida, extra }) => poner({
          tipo: 'deja_poco', icono: 'etiqueta', prioridad: 4, impacto: extra,
          titulo: `${p.nombre} se vende harto y deja poco`,
          detalle: `Te quedan ${pesos(p.dejaUnidad)} por cada uno. Con ${pesos(subida)} más de precio y las `
            + `mismas ${cantidad(p.unidades)} unidades, habrían sido unos ${pesos(extra)} más este mes. `
            + 'Si no quieres subirlo, prueba negociar el costo.',
        }, p));

      // 6. Deja harto y se vende poco: vale la pena mostrarlo.
      conCosto.filter(p => !popular(p) && p.dejaUnidad > promedioDeja && p.margenPorMil >= MARGEN_CHICO)
        .sort((a, b) => b.dejaUnidad - a.dejaUnidad).slice(0, 1)
        .forEach(p => poner({
          tipo: 'mostrar_mas', icono: 'estrella', prioridad: 4, impacto: p.dejaUnidad * 5,
          titulo: `${p.nombre} deja harto y se vende poco`,
          detalle: `Cada uno te deja ${pesos(p.dejaUnidad)}, y el promedio de lo que vendes es `
            + `${pesos(promedioDeja)}. ${enCurso ? 'Llevas' : 'Vendiste'} ${cantidad(p.unidades)}. Ofrécelo primero o en combo: `
            + `cinco más serían ${pesos(p.dejaUnidad * 5)}.`,
        }, p));
    }

    // 7. El gasto que más subió. Solo con el mes cerrado: a medias, el
    //    recibo de la luz puede no haber llegado todavía.
    if (!enCurso) {
      const juntar = detalle => detalle.reduce((m, g) => {
        const nombre = String(g.descripcion || '').trim();
        if (!nombre) return m;
        const k = nombre.toLowerCase();
        m[k] = { nombre, monto: (m[k] ? m[k].monto : 0) + g.monto };
        return m;
      }, {});
      const antes = juntar(anterior.detalleGastos);
      Object.entries(juntar(mes.detalleGastos))
        .filter(([k, g]) => antes[k] && g.monto - antes[k].monto >= 5000
                         && g.monto * 10 >= antes[k].monto * 11)
        .map(([k, g]) => ({ ...g, antes: antes[k].monto, sube: g.monto - antes[k].monto }))
        .sort((a, b) => b.sube - a.sube).slice(0, 1)
        .forEach(g => poner({
          tipo: 'gasto_subio', icono: 'recibo', prioridad: 4, impacto: g.sube, seccion: 'gastos',
          titulo: `${g.nombre} subió ${pesos(g.sube)}`,
          detalle: `Pasó de ${pesos(g.antes)} en ${nombreMes(anterior.periodo)} a ${pesos(g.monto)}. `
            + 'Si va a seguir así, tenlo en cuenta en tus precios; si no, mira si se puede cotizar de nuevo.',
        }));
    }

    return lista
      .sort((a, b) => a.prioridad - b.prioridad || b.impacto - a.impacto)
      .slice(0, CUANTAS_SUGERENCIAS);
  }

  /* ---------------- El resumen entero ---------------- */

  /** 'antes' cero no tiene porcentaje: devuelve null y la pantalla no lo muestra. */
  const variacion = (ahora, antes) => ({
    ahora, antes, diferencia: ahora - antes,
    pct: antes > 0 ? Math.round((ahora - antes) * 100 / antes) : null,
  });

  /** El título dice la conclusión, no el dato. */
  function titular(d) {
    const v = d.ventas;
    if (!d.mes.cuantasVentas) return 'Este mes todavía no tiene ventas anotadas';
    if (!d.hayAnterior) return `${d.enCurso ? 'Llevas' : 'Vendiste'} ${pesos(v.ahora)} sin IVA`;
    // Menos de un 3 % de diferencia es ruido, no una tendencia.
    if (Math.abs(v.diferencia) * 100 < v.antes * 3) {
      return `${d.enCurso ? 'Vas parejo:' : 'Vendiste'} casi lo mismo que ${d.contra}`;
    }
    // Más del triple no dice nada como porcentaje; la diferencia en pesos, sí.
    const cuanto = v.pct > 300 ? pesos(v.diferencia) : `${Math.abs(v.pct)} %`;
    return `${d.enCurso ? 'Vas vendiendo' : 'Vendiste'} ${cuanto} ${v.diferencia > 0 ? 'más' : 'menos'} que ${d.contra}`;
  }

  /**
   * @param periodo 'AAAA-MM', el mes que se está mirando
   * @param hoyISO  la fecha de hoy, para saber si ese mes sigue corriendo
   */
  function resumen(negocio, periodo, hoyISO) {
    const n = negocio || {};
    const previo = Costeo.periodoAnterior(periodo, 1);
    const dia = Number(String(hoyISO).slice(8, 10));
    // El último día ya se compara mes entero contra mes entero.
    const enCurso = String(hoyISO).slice(0, 7) === periodo && dia < diasDe(periodo);
    const nAntes = enCurso ? hastaElDia(n, previo, dia) : n;

    const mes = gananciaDelMes(n, periodo);
    const anterior = gananciaDelMes(nAntes, previo);
    const cierreAnterior = enCurso ? gananciaDelMes(n, previo) : anterior;
    const productos = productosDelMes(n, periodo);

    const d = {
      periodo, enCurso, mes, anterior, cierreAnterior,
      nombreAnterior: nombreMes(previo),
      contra: enCurso ? `a esta altura de ${nombreMes(previo)}` : `en ${nombreMes(previo)}`,
      hayAnterior: anterior.cuantasVentas > 0,
      ventas: variacion(mes.ventasNetas, anterior.ventasNetas),
      cuantas: variacion(mes.cuantasVentas, anterior.cuantasVentas),
      deja: variacion(mes.deja, anterior.deja),
      promedio: variacion(
        mes.cuantasVentas ? Math.round(mes.ventasNetas / mes.cuantasVentas) : 0,
        anterior.cuantasVentas ? Math.round(anterior.ventasNetas / anterior.cuantasVentas) : 0),
      productos,
      productosAntes: productosDelMes(nAntes, previo),
    };
    d.ranking = productos.filter(p => !p.sinCosto);
    d.sinCosto = productos.filter(p => p.sinCosto);
    d.titular = titular(d);
    d.sugerencias = mes.cuantasVentas ? sugerencias(n, d) : [];
    return d;
  }

  /** Lo ganado mes a mes, del más viejo al más nuevo, desde el primero con ventas. */
  function historial(negocio, periodo, cuantos) {
    const lista = [];
    for (let k = (cuantos || 6) - 1; k >= 0; k--) {
      lista.push(gananciaDelMes(negocio, Costeo.periodoAnterior(periodo, k)));
    }
    const primero = lista.findIndex(m => m.cuantasVentas > 0);
    return primero < 0 ? [] : lista.slice(primero);
  }

  return { gananciaDelMes, productosDelMes, resumen, historial, nombreMes };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Crecimiento;
