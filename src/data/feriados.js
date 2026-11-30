/* ============================================================
   src/data/feriados.js
   Los feriados nacionales de Chile, para correr un vencimiento del
   SII al día hábil siguiente (core/fechas-sii.js).

   OJO: hay que REVISAR ESTA LISTA CADA AÑO. Algunos feriados se
   mueven al lunes según la ley, otros dependen de la Semana Santa o
   del solsticio, y a veces se agrega un feriado o un "interferiado"
   nuevo. Si falta uno, la app calcularía un vencimiento un día antes
   del real: nunca uno después.

   Fuente de cada año: la lista oficial de feriados legales
   (feriados.cl / Biblioteca del Congreso).
   ============================================================ */

const Feriados = (() => {
  const LISTA = [
    // 2026
    '2026-01-01', '2026-04-03', '2026-04-04', '2026-05-01', '2026-05-21',
    '2026-06-21', '2026-06-29', '2026-07-16', '2026-08-15', '2026-09-18',
    '2026-09-19', '2026-10-12', '2026-10-31', '2026-11-01', '2026-12-08',
    '2026-12-25',
    // 2027
    '2027-01-01', '2027-03-26', '2027-03-27', '2027-05-01', '2027-05-21',
    '2027-06-21', '2027-06-28', '2027-07-16', '2027-08-15', '2027-09-18',
    '2027-09-19', '2027-10-11', '2027-10-31', '2027-11-01', '2027-12-08',
    '2027-12-25',
  ];
  return { LISTA, ULTIMO_ANIO: 2027 };
})();
