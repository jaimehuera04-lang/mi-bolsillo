/* ============================================================
   src/core/suscripcion.js
   ¿Puede esta persona anotar cosas nuevas en el Negocio?

   Función pura: entran las fechas que mandó el servidor y el día de
   hoy, sale la respuesta. Sin red, sin pantalla.

   LO QUE NO CAMBIA NUNCA, PAGUE O NO PAGUE
   El registro es de la persona. Aunque no esté al día puede ver todo,
   corregir, anular, adjuntar respaldos y mandarle el mes a su
   contador. Lo único que se pausa es anotar cosas NUEVAS. Un cuaderno
   que se tranca con tus ventas adentro no es un cuaderno en el que se
   pueda confiar.
   ============================================================ */

const Suscripcion = (() => {

  /* Mercado Pago reintenta un cobro rechazado durante varios días. En
     ese rato no se le corta a nadie: casi siempre es una tarjeta
     vencida o sin cupo, y se arregla sola. */
  const DIAS_DE_GRACIA = 5;

  /* Desde que se pone la tarjeta hasta que el primer cobro queda
     aprobado puede pasar un rato. */
  const DIAS_PARA_CONFIRMAR = 3;

  const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;
  const fecha = f => (ES_FECHA.test(String(f || '')) ? f : null);

  /** Días desde a hasta b. En UTC, para que el cambio de hora no reste uno. */
  function diasEntre(a, b) {
    const dia = iso => { const [x, y, z] = iso.split('-').map(Number); return Date.UTC(x, y - 1, z); };
    return Math.round((dia(b) - dia(a)) / 86400000);
  }

  /**
   * @param encendido  ¿hay cobro configurado? Si no, todo sigue gratis.
   * @param ficha      lo último que dijo el servidor, o null
   * @param hoy        AAAA-MM-DD
   * @param desde      el día en que empieza a pedirse la suscripción.
   *                   Antes de ese día nadie queda sin poder anotar.
   * @returns { fase, puedeAnotar, hasta, dias, seRenueva }
   *   fase: 'sin-cobro' | 'aviso' | 'sin-cuenta' | 'al-dia' | 'prueba' |
   *         'confirmando' | 'gracia' | 'vencida'
   */
  function estadoDe({ encendido, ficha, hoy, desde }) {
    const r = (fase, puedeAnotar, hasta) => ({
      fase, puedeAnotar,
      hasta: hasta || null,
      dias: hasta ? diasEntre(hoy, hasta) : null,
      seRenueva: Boolean(ficha && ficha.estado === 'authorized'),
    });

    if (!encendido) return r('sin-cobro', true);
    const avisando = Boolean(fecha(desde) && hoy < desde);
    if (!ficha) return avisando ? r('aviso', true) : r('sin-cuenta', false);

    const pagado = fecha(ficha.pagadoHasta);
    const prueba = fecha(ficha.pruebaHasta);
    const autorizada = fecha(ficha.autorizadaDesde);

    // Si están las dos vigentes, manda la que llega más lejos.
    if (pagado && hoy <= pagado && !(prueba && prueba > pagado)) return r('al-dia', true, pagado);
    if (prueba && hoy <= prueba) return r('prueba', true, prueba);

    // Lo último que tuvo cubierto, sea pagado o de prueba. La gracia se
    // cuenta desde ahí: quien se suscribió durante la prueba recibe su
    // primer cobro cuando la prueba termina.
    const cubierto = [pagado, prueba].filter(Boolean).sort().pop() || null;
    if (ficha.estado === 'authorized') {
      if (autorizada && diasEntre(autorizada, hoy) <= DIAS_PARA_CONFIRMAR) return r('confirmando', true);
      if (cubierto && diasEntre(cubierto, hoy) <= DIAS_DE_GRACIA) return r('gracia', true, cubierto);
    }
    // Quien entró temprano y ya gastó su prueba no puede quedar peor que
    // quien esperó sin hacer nada.
    return avisando ? r('aviso', true) : r('vencida', false, cubierto);
  }

  /* Quien toca "Ahora no" no lo vuelve a ver en un mes. Un anuncio que
     insiste todos los días enseña a no mirar la pantalla (VOZ, regla 4). */
  const DIAS_DE_DESCANSO = 30;

  /**
   * Qué anuncio del Negocio va en Inicio, o null si ninguno.
   *   'probar'     no lo usa y nunca ha tenido prueba
   *   'avisar'     lo usa y todavía no llega el día en que se cobra
   *   'entrar'     lo usa desde antes del cobro y le falta su cuenta
   *   'suscribir'  se le acabó la prueba o lo pagado
   * A quien está probando o pagando no se le ofrece lo que ya tiene.
   */
  function anuncioDe({ fase, negocioActivo, descartado, hoy }) {
    const d = fecha(descartado);
    // Una fecha futura (reloj cambiado) no lo esconde para siempre.
    if (d && d <= hoy && diasEntre(d, hoy) < DIAS_DE_DESCANSO) return null;
    if (fase === 'aviso') return negocioActivo ? 'avisar' : 'probar';
    if (fase === 'sin-cuenta') return negocioActivo ? 'entrar' : 'probar';
    if (fase === 'vencida') return 'suscribir';
    return null;
  }

  return { estadoDe, anuncioDe, DIAS_DE_DESCANSO, DIAS_DE_GRACIA, DIAS_PARA_CONFIRMAR };
})();
