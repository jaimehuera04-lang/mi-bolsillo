/* ============================================================
   src/core/fechas-sii.js
   Las fechas del SII del mes (Fase 11, G5). Funciones puras: entra
   el mes y la lista de feriados, sale una fecha ISO.

   El F29 de un mes vence el día 12 o el 20 del mes SIGUIENTE, según
   cómo declara el contribuyente (el 20 es para quien emite factura
   electrónica y declara por internet; se elige en Mi negocio). Si ese
   día cae en sábado, domingo o feriado, pasa al día hábil siguiente.

   La renta (F22) no se calcula: su día depende de cada caso y lo dice
   el contador. La app solo recuerda que en abril se declara.

   Las fechas se arman en la zona horaria local (regla 4): nunca con
   new Date('AAAA-MM-DD') a secas.
   ============================================================ */

const FechasSii = (() => {

  const dos = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  const desdeIso = s => { const [a, m, d] = String(s).split('-').map(Number); return new Date(a, m - 1, d); };

  /** ¿Se puede pagar ese día? No si es sábado, domingo o feriado. */
  function esHabil(fechaIso, feriados) {
    const d = desdeIso(fechaIso);
    const dia = d.getDay();
    return dia !== 0 && dia !== 6 && !(feriados || []).includes(fechaIso);
  }

  /** El mismo día si es hábil; si no, el siguiente que lo sea. */
  function siguienteHabil(fechaIso, feriados) {
    const d = desdeIso(fechaIso);
    for (let i = 0; i < 15 && !esHabil(iso(d), feriados); i++) d.setDate(d.getDate() + 1);
    return iso(d);
  }

  /**
   * Cuándo vence el F29 del mes `periodo` ('AAAA-MM').
   * @param dia 12 o 20 (cualquier otro valor se toma como 20)
   */
  function vencimientoF29(periodo, dia, feriados) {
    const [a, m] = String(periodo).split('-').map(Number);
    const d = new Date(a, m, dia === 12 ? 12 : 20);   // m (sin restar 1) = el mes siguiente
    return siguienteHabil(iso(d), feriados);
  }

  /** El mes cuyo F29 se declara en el mes de `hoyIso`: el anterior. */
  function periodoQueVence(hoyIso) {
    const d = desdeIso(hoyIso);
    const p = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    return `${p.getFullYear()}-${dos(p.getMonth() + 1)}`;
  }

  /** Días corridos de `desde` a `hasta` (negativo si ya pasó). */
  function diasEntre(desde, hasta) {
    return Math.round((desdeIso(hasta) - desdeIso(desde)) / 86400000);
  }

  /** La fecha del recordatorio: tres días corridos antes del vencimiento. */
  function recordatorio(venceIso) {
    const d = desdeIso(venceIso);
    d.setDate(d.getDate() - 3);
    return iso(d);
  }

  /** ¿Toca recordar la renta? En marzo y abril. */
  const esTiempoDeRenta = hoyIso => [3, 4].includes(desdeIso(hoyIso).getMonth() + 1);

  return { esHabil, siguienteHabil, vencimientoF29, periodoQueVence, diasEntre, recordatorio, esTiempoDeRenta };
})();
