/* ============================================================
   src/ui/robots.js
   ¿Quien pide el código es una persona?

   Sin esto, cualquiera puede hacer que le lleguen correos nuestros a
   gente que nunca los pidió. Usa Turnstile, de Cloudflare: casi siempre
   comprueba solo, y a veces pide marcar una casilla.

   ES LO SEGUNDO QUE LA APP PUEDE BAJAR DE AFUERA, y por eso está
   apagado: con CONFIG_PAGOS.llaveRobots vacía no se baja nada. Con ella
   se baja solo al pedir un código, nunca al abrir la app. Cómo se
   enciende y qué se gana y se pierde está en PAGOS.md.
   ============================================================ */

const Robots = (() => {
  'use strict';

  const DE_DONDE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  const ESPERA = 60000;
  const NO_SE_PUDO = 'No pudimos comprobar que eres una persona. Revisa tu internet y prueba de nuevo.';
  let bajando = null;

  function traer() {
    bajando = bajando || new Promise((bien, mal) => {
      const s = document.createElement('script');
      s.src = DE_DONDE;
      s.onload = bien;
      s.onerror = () => { bajando = null; s.remove(); mal(new Error(NO_SE_PUDO)); };
      document.head.appendChild(s);
    });
    return bajando;
  }

  /** Devuelve el comprobante que pide el servidor, o null si está apagado. */
  async function comprobar(donde) {
    const llave = CONFIG_PAGOS.llaveRobots;
    if (!llave) return null;
    await traer();
    // Va fuera de lo que se redibuja: si se borrara a medio camino, la
    // comprobación no terminaría nunca.
    const caja = document.createElement('div');
    donde.appendChild(caja);
    let cual, reloj;
    try {
      return await new Promise((bien, mal) => {
        const fallar = () => mal(new Error(NO_SE_PUDO));
        reloj = setTimeout(fallar, ESPERA);
        cual = window.turnstile.render(caja, {
          sitekey: llave, language: 'es', callback: bien, 'error-callback': fallar,
        });
      });
    } finally {
      clearTimeout(reloj);
      if (cual !== undefined) window.turnstile.remove(cual);
      caja.remove();
    }
  }

  return { comprobar };
})();
