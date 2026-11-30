/* ============================================================
   src/core/paquete.js
   El paquete del mes para el contador (Fase 11, G3): cómo se llama
   cada archivo adentro y qué dice el LEEME.txt.

   Funciones puras: entra el resumen del mes (core/iva.js) y la lista
   de respaldos, salen nombres y texto. Armar el .zip y leer los
   archivos de IndexedDB es trabajo de ui/reportes.js.

   Los nombres están pensados para el contador, que recibe paquetes de
   muchos clientes: se ordenan solos por fecha y dicen qué son.

     respaldos/2026-11-03 gasto 4 factura 119000.pdf
     respaldos/2026-11-03 venta 12 boleta 5950.jpg
   ============================================================ */

const Paquete = (() => {

  // Lo que Windows, Mac y los teléfonos no aceptan en un nombre.
  const PROHIBIDOS = /[\\/:*?"<>|\u0000-\u001f]/g;

  const limpiar = t => String(t === undefined || t === null ? '' : t)
    .replace(PROHIBIDOS, ' ').replace(/\s+/g, ' ').trim();

  const EXTENSION_DE_TIPO = {
    'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png',
    'image/webp': 'webp', 'image/heic': 'heic', 'image/gif': 'gif',
  };

  /** La extensión del archivo: la de su nombre, o la que dice su tipo. */
  function extensionDe(nombre, tipo) {
    const m = /\.([a-z0-9]{1,5})$/i.exec(String(nombre || ''));
    if (m) return m[1].toLowerCase();
    return EXTENSION_DE_TIPO[tipo] || 'bin';
  }

  const DOC = { boleta: 'boleta', factura: 'factura', sin_documento: 'sin documento', sin_tipo: 'sin tipo' };

  /**
   * Los nombres de todos los respaldos, sin repetidos.
   * @param respaldos [{ fecha, cual: 'venta'|'compra', folio, documento, total, nombre, tipo }]
   * @returns la misma lista con `ruta` ('respaldos/…')
   */
  function nombrar(respaldos) {
    const usados = new Set();
    return (respaldos || []).map(r => {
      const base = limpiar([
        r.fecha,
        r.cual === 'venta' ? 'venta' : 'gasto',
        r.folio,
        DOC[r.documento] || 'sin tipo',
        Math.round(Number(r.total) || 0),
      ].filter(x => x !== undefined && x !== null && x !== '').join(' '));
      const ext = extensionDe(r.nombre, r.tipo);
      let ruta = `respaldos/${base}.${ext}`;
      for (let n = 2; usados.has(ruta.toLowerCase()); n++) ruta = `respaldos/${base} (${n}).${ext}`;
      usados.add(ruta.toLowerCase());
      return { ...r, ruta };
    });
  }

  const pesos = n => '$' + Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');

  /**
   * El LEEME.txt: qué trae el paquete y qué no tiene respaldo. Texto
   * plano, con saltos de Windows para que se lea bien en cualquier lado.
   */
  function leeme({ negocio, mes, excel, resumen, respaldos, huella, numero, pendientes }) {
    const r = resumen;
    const faltan = [
      ...r.detalleCompras.filter(c => !c.respaldos).map(c =>
        `- Gasto ${c.folio} del ${c.fecha} (${DOC[c.documento] || 'sin tipo'}, ${pesos(c.total)})${c.documento === 'factura' ? ' <- factura: da crédito de IVA' : ''}`),
      ...r.detalleVentas.filter(v => !v.respaldos && v.documento === 'factura').map(v =>
        `- Venta ${v.folio} del ${v.fecha} (factura, ${pesos(v.total)})`),
    ];
    const lineas = [
      `${negocio || 'Mi negocio'} · Paquete para el contador · ${mes}`,
      ...(huella ? [
        `Envío N° ${numero || 1}. Huella del contenido (SHA-256):`,
        huella,
        'Si el próximo paquete de este mes trae otra huella, algo cambió: la hoja Bitácora del Excel dice qué.',
      ] : []),
      '',
      'Qué trae:',
      `- ${excel}: el resumen del mes por documento, con el IVA, y el detalle de ventas y compras.`,
      `- respaldos/: ${respaldos} ${respaldos === 1 ? 'archivo' : 'archivos'} (fotos y PDF de boletas y facturas).`,
      '',
      faltan.length ? 'Sin respaldo (no venía el papel):' : 'Todos los gastos y las facturas de venta traen su respaldo.',
      ...faltan,
      // Lo que pidió el contador y sigue abierto (G5).
      ...((pendientes || []).length ? ['', 'Lo que pediste y sigue pendiente:', ...pendientes.map(p => `- ${p}`)] : []),
      '',
      'Hecho con Mi Bolsillo a partir de lo que anotó el negocio. El IVA es una estimación:',
      'el F29 lo calcula el contador. La app no emite documentos ni se conecta al SII.',
    ];
    return lineas.join('\r\n') + '\r\n';
  }

  return { nombrar, leeme, extensionDe, limpiar };
})();
