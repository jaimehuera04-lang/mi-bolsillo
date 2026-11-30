/* ============================================================
   src/core/cierre.js
   El cierre de mes (Fase 11, G4): la huella de lo que se mandó y
   qué cambió después.

   La HUELLA es un SHA-256 de todo lo que tiene plata en el mes:
   cada venta, gasto y pago a ti mismo, con su monto, su documento,
   su estado y cuántos respaldos tiene. Si cambia un solo peso o un
   documento, la huella cambia. Va impresa en el paquete del
   contador, así él puede comparar la del mes que recibió con la del
   próximo envío.

   Para que la misma información dé SIEMPRE la misma huella, el
   contenido se arma con los registros ordenados por id y cada uno
   con sus campos en un orden fijo. No importa el orden en que se
   anotaron ni el orden de las llaves en el objeto guardado.

   Funciones puras. La única que no es síncrona es huellaDe(), que
   recibe el SubtleCrypto de quien llama (el navegador o Node, que
   tienen el mismo): así se prueba en Node y da lo mismo que en el
   teléfono.

   Depende de core/negocio.js (Negocio.totalDe).
   ============================================================ */

const Cierre = (() => {

  const entero = v => Math.round(Number(v) || 0);
  const delMes = (fecha, periodo) => typeof fecha === 'string' && fecha.slice(0, 7) === periodo;
  const porId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const cuantos = x => (Array.isArray(x.adjuntos) ? x.adjuntos.length : 0);
  const o = v => (v === undefined ? null : v);

  /**
   * Lo que entra en la huella del mes, como texto. Cada registro va
   * como una lista de valores en orden fijo (no como objeto), así el
   * orden de las llaves no puede cambiar el resultado.
   */
  function contenidoDelMes(negocio, periodo) {
    const n = negocio || {};
    const ventas = (n.ventas || []).filter(v => delMes(v.fecha, periodo)).slice().sort(porId)
      .map(v => ['venta', v.id, o(v.folio), v.fecha, o(v.documento), Negocio.totalDe(v),
        entero(v.pagado), o(v.estado), cuantos(v)]);
    const compras = (n.compras || []).filter(c => delMes(c.fecha, periodo)).slice().sort(porId)
      .map(c => ['compra', c.id, o(c.folio), c.fecha, o(c.documento), entero(c.monto),
        o(c.ivaFactura), o(c.estado), cuantos(c)]);
    const retiros = (n.retiros || []).filter(r => delMes(r.fecha, periodo)).slice().sort(porId)
      .map(r => ['retiro', r.id, r.fecha, entero(r.monto), o(r.estado)]);
    return JSON.stringify({ periodo, registros: [...ventas, ...compras, ...retiros] });
  }

  /** SHA-256 en hexadecimal (64 caracteres). `subtle` = crypto.subtle. */
  async function huellaDe(texto, subtle) {
    const bytes = new TextEncoder().encode(texto);
    const hash = await subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /** La huella para leer en voz alta o comparar a ojo: 4 grupos de 4. */
  const huellaCorta = h => String(h || '').slice(0, 16).toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');

  /** El último envío de un mes, o null. */
  function ultimoEnvio(envios, periodo) {
    const del = (envios || []).filter(e => e.periodo === periodo);
    return del.length ? del[del.length - 1] : null;
  }

  /** Los ids de todo lo del mes (para saber qué entradas de bitácora le tocan). */
  function idsDelMes(negocio, periodo) {
    const n = negocio || {};
    return new Set([
      ...(n.ventas || []), ...(n.compras || []), ...(n.retiros || []),
    ].filter(x => delMes(x.fecha, periodo)).map(x => x.id));
  }

  /**
   * Lo que cambió en un mes DESPUÉS de mandarlo: las entradas de la
   * bitácora de registros de ese mes con momento posterior al envío.
   * Incluye lo que se anotó nuevo con fecha de ese mes.
   */
  function cambiosDesde(negocio, envio) {
    if (!envio) return [];
    const ids = idsDelMes(negocio, envio.periodo);
    return ((negocio && negocio.bitacora) || [])
      .filter(e => ids.has(e.registroId) && e.momento > envio.momento);
  }

  return { contenidoDelMes, huellaDe, huellaCorta, ultimoEnvio, cambiosDesde, idsDelMes };
})();
