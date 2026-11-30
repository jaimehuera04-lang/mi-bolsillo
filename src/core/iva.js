/* ============================================================
   src/core/iva.js
   El IVA del negocio, para el resumen que va al contador (F29).

   Funciones puras: entra el negocio, sale un número o una tabla.
   Sin DOM, sin localStorage, sin "hoy" escondido: el mes entra
   como argumento ('AAAA-MM').

   Lo que esto NO es:
   - No emite boletas ni facturas, ni se conecta al SII. Solo
     ordena lo que la persona ya anotó, para que su contador haga
     el F29 más rápido.
   - No calcula el PPM: su tasa depende de cada contribuyente y la
     pone el contador. El resumen le deja las ventas netas del mes.
   - El "a pagar" es una ESTIMACIÓN (regla 5 de VOZ.md): el número
     de verdad sale del F29 que hace el contador.

   Cómo se anotan los montos: con el IVA ADENTRO, como se cobran
   en el mesón. De un total se saca el neto y el IVA así:

       neto = redondear(total × 100 / 119)
       iva  = total − neto

   El IVA es "lo que falta", no un segundo redondeo: así neto + IVA
   da SIEMPRE el total, sin un peso de más ni de menos. Y se calcula
   documento por documento y después se suma, igual que en el F29.

   Depende de core/negocio.js (Negocio.totalDe) para el total de
   una venta: el total se calcula en un solo lugar de la app.
   ============================================================ */

const Iva = (() => {
  const TASA = 19;   // por ciento, entero

  // Los tipos de documento que se pueden anotar. null (o cualquier
  // otra cosa) es "sin tipo anotado": las ventas y compras de antes
  // de que existiera esta función. No se inventa qué eran.
  const DOCUMENTOS = ['boleta', 'factura', 'sin_documento'];
  const NOMBRES = {
    boleta: 'Boleta',
    factura: 'Factura',
    sin_documento: 'Sin documento',
    sin_tipo: 'Sin tipo anotado',
  };

  const entero = v => Math.round(Number(v) || 0);

  /** El tipo de documento normalizado: uno de DOCUMENTOS o 'sin_tipo'. */
  const tipoDe = documento => DOCUMENTOS.includes(documento) ? documento : 'sin_tipo';

  /**
   * Separa un total con IVA incluido en neto e IVA, en pesos enteros.
   * neto + iva === total siempre.
   */
  function separar(total) {
    const t = entero(total);
    if (t <= 0) return { neto: 0, iva: 0 };
    const neto = Math.round(t * 100 / (100 + TASA));
    return { neto, iva: t - neto };
  }

  /**
   * El IVA de una compra con factura. Si la persona escribió el IVA
   * que dice la factura (a veces difiere en un peso por cómo redondeó
   * el proveedor), manda ese; si no, se calcula. Nunca más que el total.
   */
  function ivaDeCompra(compra) {
    const total = entero(compra && compra.monto);
    if (total <= 0) return 0;
    const escrito = compra.ivaFactura;
    if (escrito !== null && escrito !== undefined && escrito !== '') {
      return Math.min(total, Math.max(0, entero(escrito)));
    }
    return separar(total).iva;
  }

  const delMes = (fecha, periodo) => typeof fecha === 'string' && fecha.slice(0, 7) === periodo;

  const fila = () => ({ cantidad: 0, total: 0, neto: 0, iva: 0 });

  /**
   * Todo lo que el contador necesita del mes, ya sumado y con el
   * detalle documento por documento.
   *
   * @param negocio  el cajón 'negocio' del estado
   * @param periodo  'AAAA-MM'
   */
  function resumenDelMes(negocio, periodo) {
    const n = negocio || {};
    const exento = !!(n.ajustes && n.ajustes.exentoIva);

    const ventas = { boleta: fila(), factura: fila(), sin_documento: fila(), sin_tipo: fila() };
    const compras = { boleta: fila(), factura: fila(), sin_documento: fila(), sin_tipo: fila() };
    const detalleVentas = [];
    const detalleCompras = [];
    let anuladas = 0;
    let comprasAnuladas = 0;

    for (const v of n.ventas || []) {
      if (!delMes(v.fecha, periodo)) continue;
      if (v.estado === 'anulada') { anuladas++; continue; }
      const tipo = tipoDe(v.documento);
      const total = Negocio.totalDe(v);
      // Solo boleta y factura llevan IVA. Sin documento o sin tipo, la
      // app NO adivina: informa el total y el contador decide.
      const lleva = !exento && (tipo === 'boleta' || tipo === 'factura');
      const { neto, iva } = lleva ? separar(total) : { neto: 0, iva: 0 };
      const f = ventas[tipo];
      f.cantidad++; f.total += total; f.neto += neto; f.iva += iva;
      detalleVentas.push({
        id: v.id, folio: v.folio, fecha: v.fecha, documento: tipo,
        total, neto, iva, estado: v.estado,
        respaldos: Array.isArray(v.adjuntos) ? v.adjuntos.length : 0,
      });
    }

    for (const c of n.compras || []) {
      if (!delMes(c.fecha, periodo)) continue;
      // Un gasto anulado (regla 19) no da crédito: se cuenta aparte.
      if (c.estado === 'anulada') { comprasAnuladas++; continue; }
      const tipo = tipoDe(c.documento);
      const total = entero(c.monto);
      // Solo la factura de compra da crédito. Una boleta de compra no.
      const credito = !exento && tipo === 'factura';
      const iva = credito ? ivaDeCompra(c) : 0;
      const neto = credito ? total - iva : 0;
      const f = compras[tipo];
      f.cantidad++; f.total += total; f.neto += neto; f.iva += iva;
      detalleCompras.push({
        id: c.id, folio: c.folio, fecha: c.fecha, documento: tipo,
        categoria: c.categoria, descripcion: c.descripcion || '',
        total, neto, iva, ivaEscrito: credito && c.ivaFactura !== null && c.ivaFactura !== undefined,
        respaldos: Array.isArray(c.adjuntos) ? c.adjuntos.length : 0,
      });
    }

    const debito = ventas.boleta.iva + ventas.factura.iva;
    const credito = compras.factura.iva;
    const diferencia = debito - credito;

    const porFecha = (a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : (a.folio || 0) - (b.folio || 0);
    detalleVentas.sort(porFecha);
    detalleCompras.sort(porFecha);

    return {
      periodo,
      exento,
      ventas, compras, anuladas, comprasAnuladas,
      debito,
      credito,
      // Lo que se estima pagar de IVA, o el crédito que sobra y pasa al
      // mes siguiente (remanente). Nunca los dos a la vez.
      aPagar: Math.max(0, diferencia),
      remanente: Math.max(0, -diferencia),
      // La base que el contador usa para el PPM. Si el negocio es exento,
      // lo que vendió con documento, completo.
      ventasNetas: exento
        ? ventas.boleta.total + ventas.factura.total
        : ventas.boleta.neto + ventas.factura.neto,
      detalleVentas,
      detalleCompras,
      // Lo que conviene revisar antes de mandar: el resumen lo dice
      // con números, no con retos.
      sinDocumento: ventas.sin_documento.cantidad,
      sinTipo: ventas.sin_tipo.cantidad + compras.sin_tipo.cantidad,
      // Lo que no tiene su papel (G3). Las facturas de compra van aparte:
      // sin el papel, el crédito de IVA no se puede respaldar ante el SII.
      sinRespaldo: {
        comprasConFactura: detalleCompras.filter(c => c.documento === 'factura' && !c.respaldos).length,
        compras: detalleCompras.filter(c => !c.respaldos).length,
        ventas: detalleVentas.filter(v => !v.respaldos).length,
      },
    };
  }

  return { TASA, DOCUMENTOS, NOMBRES, tipoDe, separar, ivaDeCompra, resumenDelMes };
})();
