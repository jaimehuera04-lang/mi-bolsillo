/* ============================================================
   src/core/respaldo.js
   ¿Toca recordar la copia de seguridad?

   Todo lo anotado vive en un solo aparato. Si se pierde o se echa a
   perder, la copia es lo único que queda, y nadie se acuerda de hacerla.
   Pero el silencio también es una función (VOZ, regla 4): se recuerda
   una vez al mes, y "Ahora no" se respeta una semana.

   Función pura: entran fechas AAAA-MM-DD, sale sí o no.
   Se prueba con `node herramientas/probar-cuidado.js`.
   ============================================================ */

const Respaldo = (() => {
  'use strict';

  const DIAS_ENTRE_COPIAS = 30;
  const DIAS_PARA_LA_PRIMERA = 7;
  const DIAS_DE_DESCANSO = 7;

  const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;
  /** Días de a hasta b, o null si falta una fecha. En UTC, por el cambio de hora. */
  function dias(a, b) {
    if (!ES_FECHA.test(a || '') || !ES_FECHA.test(b || '')) return null;
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }

  /**
   * @param hayDatos   ¿hay algo que perder?
   * @param creado     el día que se empezó a usar la app
   * @param ultima     la última copia descargada, o ''
   * @param descartado el día que se tocó "Ahora no", o ''
   * @returns null si no toca, o { diasDesdeLaUltima } (null = nunca se hizo)
   */
  function toca({ hayDatos, creado, ultima, descartado, hoy }) {
    if (!hayDatos) return null;
    const descanso = dias(descartado, hoy);
    // Una fecha futura (reloj cambiado) no lo calla para siempre.
    if (descanso !== null && descanso >= 0 && descanso < DIAS_DE_DESCANSO) return null;

    const desdeLaUltima = dias(ultima, hoy);
    if (desdeLaUltima !== null) {
      return desdeLaUltima >= DIAS_ENTRE_COPIAS ? { diasDesdeLaUltima: desdeLaUltima } : null;
    }
    const usando = dias(creado, hoy);
    return usando === null || usando >= DIAS_PARA_LA_PRIMERA ? { diasDesdeLaUltima: null } : null;
  }

  return { toca };
})();
