/* ============================================================
   src/core/avisos.js
   QUÉ avisar y CUÁNDO. Funciones puras.

   Este archivo no manda nada ni sabe qué es una notificación: solo
   arma la lista de avisos con su fecha. Quien los manda es el
   servidor (ver AVISOS.md) y quien los muestra es sw.js.

   ------------------------------------------------------------
   POR QUÉ EL AVISO SE CALCULA ACÁ Y NO EN EL SERVIDOR

   La tentación era hacer que el servidor mirara tus datos y
   decidiera. Eso significaría escribir el motor del sueldo libre
   DOS VECES: una en core/sueldo.js y otra en el servidor. Dos
   copias de una misma cuenta siempre terminan dando resultados
   distintos, y ahí ya no sabes cuál creer.

   Así que la app calcula el aviso completo —el texto incluido— y
   lo deja programado con su fecha. El servidor es tonto a
   propósito: lee las filas cuya fecha ya llegó y las manda. No
   sabe sumar y no tiene por qué.

   ------------------------------------------------------------
   Y NO SE AVISA DE CUALQUIER COSA

   Un aviso que no se puede accionar es una molestia con permiso.
   Por eso cada uno trae el número concreto de qué hacer, y por
   eso hay como máximo dos por mes apretado: uno con tiempo para
   guardar, y otro de última llamada. Una app que avisa todos los
   días termina silenciada, y ahí ya no avisa nunca.
   ============================================================ */

const Avisos = (() => {

  /* Cuántos meses antes se avisa. Dos momentos y nada más:
       3 meses  -> todavía se puede guardar de a poco
       1 mes    -> última llamada, ya es para reordenar el mes
     Un tercer aviso en el medio no agrega información: repite. */
  const CUANDO_AVISAR = [3, 1];

  const dosDigitos = n => String(n).padStart(2, '0');
  const enteros = n => Math.round(Number(n) || 0);

  const fechaDe = (anio, mes, dia) => {
    const ultimo = new Date(anio, mes + 1, 0).getDate();
    return `${anio}-${dosDigitos(mes + 1)}-${dosDigitos(Math.min(dia, ultimo))}`;
  };

  /** Los pesos, escritos como los lee una persona. */
  const plata = n => '$' + enteros(n).toLocaleString('es-CL');

  /**
   * Los avisos que hay que dejar programados, con su fecha.
   *
   * @param {object} estado   el estado completo de la app
   * @param {string} hoyISO   desde cuándo se mira
   * @returns [{ clave, fecha, titulo, cuerpo, mesApretado }]
   *
   * 'clave' identifica el aviso de forma única y estable. Sirve para
   * no mandar dos veces lo mismo: si mañana la persona cambia un
   * compromiso y se recalcula todo, el aviso de marzo a 3 meses sigue
   * teniendo la misma clave y el servidor sabe que ya lo mandó.
   */
  function programar(estado, hoyISO) {
    if (typeof Sueldo === 'undefined') return [];

    const [anioHoy, mesHoy] = String(hoyISO).split('-').map(Number);
    const apretados = Sueldo.mesesQueVienenApretados(estado, anioHoy, mesHoy - 1, 12);
    const salida = [];

    for (const m of apretados) {
      for (const cuantosMeses of CUANDO_AVISAR) {
        // El día 1 del mes que corresponde: se avisa al principio del
        // mes, cuando todavía queda mes por delante para hacer algo.
        const f = new Date(m.anio, m.mes - cuantosMeses, 1);
        const fecha = fechaDe(f.getFullYear(), f.getMonth(), 1);

        // Un aviso con fecha pasada no se manda: llegaría tarde y
        // hablando de algo que la persona ya vivió.
        if (fecha < hoyISO) continue;

        salida.push({
          clave: `apretado:${m.clave}:${cuantosMeses}m`,
          fecha,
          mesApretado: m.clave,
          titulo: tituloDe(m, cuantosMeses),
          cuerpo: cuerpoDe(m, cuantosMeses),
        });
      }
    }

    // Por fecha, y sin dos el mismo día: si dos meses distintos caen
    // en el mismo aviso, se manda el más urgente y el otro espera.
    const porFecha = new Map();
    for (const a of salida.sort((x, y) => (x.fecha < y.fecha ? -1 : 1))) {
      if (!porFecha.has(a.fecha)) porFecha.set(a.fecha, a);
    }
    return [...porFecha.values()];
  }

  const NOMBRES_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
    'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

  function tituloDe(m, cuantosMeses) {
    const mes = NOMBRES_MES[m.mes];
    if (cuantosMeses === 1) return `${mayuscula(mes)} es el mes que viene`;
    return `${mayuscula(mes)} viene apretado`;
  }

  /**
   * El cuerpo del aviso.
   *
   * Regla de VOZ.md que acá pesa más que en ninguna parte: decir el
   * problema Y qué hacer, con un número. "Ojo con marzo" no sirve de
   * nada; "guarda $74.660 al mes" sí. Un aviso sin acción concreta
   * solo genera angustia a las nueve de la mañana.
   */
  function cuerpoDe(m, cuantosMeses) {
    const falta = m.libre < 0
      ? `Te faltarían ${plata(Math.abs(m.libre))}.`
      : `Te quedarían solo ${plata(m.libre)} libres.`;

    if (cuantosMeses === 1 || !m.guardarPorMes) {
      return `${falta} Mira qué puedes mover antes de que llegue.`;
    }
    return `${falta} Si guardas ${plata(m.guardarPorMes)} al mes desde ahora, llegas cubierto.`;
  }

  const mayuscula = t => String(t).charAt(0).toUpperCase() + String(t).slice(1);

  /**
   * Qué cambió entre lo que ya estaba programado y lo que toca ahora.
   *
   * Se usa al sincronizar: en vez de borrar todo y volver a escribir
   * —que haría que el servidor mandara de nuevo avisos ya mandados—
   * se calcula la diferencia por clave.
   */
  function diferencia(programadosAntes, ahora) {
    const antes = new Map((programadosAntes || []).map(a => [a.clave, a]));
    const nuevos = [];
    const cambiados = [];

    for (const a of ahora) {
      const previo = antes.get(a.clave);
      if (!previo) { nuevos.push(a); continue; }
      // Mismo aviso pero con otro número: el mes empeoró o mejoró.
      if (previo.cuerpo !== a.cuerpo || previo.fecha !== a.fecha) cambiados.push(a);
      antes.delete(a.clave);
    }

    // Lo que quedó en 'antes' ya no corresponde: el mes dejó de estar
    // apretado porque la persona hizo algo. Ese aviso se cancela, y
    // eso es una buena noticia que no hay que mandar.
    return { nuevos, cambiados, sobran: [...antes.values()] };
  }

  return { CUANDO_AVISAR, programar, diferencia, plata };
})();

/* Para poder probarlo en Node sin navegador. */
if (typeof module !== 'undefined' && module.exports) module.exports = Avisos;
