/* ============================================================
   src/storage/suscripcion.js
   Habla con el servidor de la suscripción y recuerda lo último
   que dijo, para que la app sepa si estás al día sin internet.

   POR QUÉ NO USA nube.js
   La nube de nube.js guarda TODOS tus datos, y cada persona puede
   conectar la suya. Esto es otra cosa: un solo servidor, igual para
   todos, que sabe tu correo y hasta cuándo está pagado, y nada más.
   Si compartieran cuenta, suscribirse terminaría subiendo las ventas
   de cada cliente a un servidor ajeno, que es justo lo que
   PRODUCTO.md dice que no va a pasar. Por eso la sesión va aparte.

   Mientras CONFIG_PAGOS esté vacío no hay cobro y el Negocio
   funciona como siempre.

   Lo que se guarda acá se puede cambiar a mano en el teléfono, y no
   importa: es un cuaderno que vive en el aparato de la persona, no una
   caja fuerte. Quien decide si hay plata es Mercado Pago. Ver PAGOS.md.
   ============================================================ */

const SuscripcionNube = (() => {
  'use strict';

  const LLAVE = 'mi-bolsillo:suscripcion';
  const conf = (typeof CONFIG_PAGOS !== 'undefined' && CONFIG_PAGOS) || {};

  const desde = () => (/^\d{4}-\d{2}-\d{2}$/.test(conf.desde || '') ? conf.desde : '');
  const encendida = () => Boolean(conf.url && conf.llavePublica && conf.contacto && desde());
  const contacto = () => conf.contacto || '';

  /* { sesion: { token, refresco, correo }, ficha, precio } */
  let guardado = leer();

  function leer() {
    try { return JSON.parse(localStorage.getItem(LLAVE) || '{}') || {}; }
    catch (_) { return {}; }
  }
  function guardar(cambios) {
    guardado = { ...guardado, ...cambios };
    try { localStorage.setItem(LLAVE, JSON.stringify(guardado)); }
    catch (_) { /* si no se puede guardar, dura lo que dure la app abierta */ }
  }

  const haySesion = () => Boolean(guardado.sesion && guardado.sesion.token);
  const correo = () => (guardado.sesion && guardado.sesion.correo) || '';
  const ficha = () => (haySesion() && guardado.ficha) || null;
  /** { precio, diasDePrueba } o null si todavía no se sabe. */
  const precio = () => guardado.precio || null;

  function estado() {
    return Suscripcion.estadoDe({ encendido: encendida(), ficha: ficha(), hoy: Fechas.hoyISO(), desde: desde() });
  }

  /* ---------------- Hablar con el servidor ---------------- */

  async function pedir(ruta, cuerpo, token) {
    let respuesta;
    try {
      respuesta = await fetch(conf.url.replace(/\/+$/, '') + ruta, {
        method: 'POST',
        headers: {
          apikey: conf.llavePublica,
          'Content-Type': 'application/json',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(cuerpo),
      });
    } catch (_) {
      throw new Error('No hay conexión. Revisa tu internet y prueba de nuevo.');
    }
    const datos = await respuesta.json().catch(() => null);
    if (!respuesta.ok) {
      const error = new Error(mensajeDe(ruta, respuesta.status, datos));
      error.status = respuesta.status;
      throw error;
    }
    return datos || {};
  }

  function mensajeDe(ruta, status, datos) {
    if (ruta.startsWith('/functions/') && datos && datos.error) return String(datos.error);
    if (status === 429) return 'Pediste varios códigos seguidos. Espera un minuto y prueba de nuevo.';
    if (ruta === '/auth/v1/verify') return 'Ese código ya venció o no es el correcto. Pide uno nuevo.';
    if (ruta === '/auth/v1/otp') return 'No pudimos mandar el código. Revisa el correo y prueba de nuevo.';
    return 'No pudimos revisar tu suscripción. Prueba de nuevo en un rato.';
  }

  function guardarSesion(d, elCorreo) {
    if (!d || !d.access_token) throw new Error('No pudimos abrir tu cuenta. Pide un código nuevo.');
    guardar({ sesion: { token: d.access_token, refresco: d.refresh_token || '', correo: elCorreo } });
  }

  /* El refresco se usa una sola vez: dos a la vez dejarían a la segunda
     con uno ya gastado, y sacarían a la persona de su cuenta. */
  let refrescando = null;
  function refrescar() {
    refrescando = refrescando || pedir('/auth/v1/token?grant_type=refresh_token',
      { refresh_token: guardado.sesion.refresco })
      .then(d => guardarSesion(d, correo()))
      .finally(() => { refrescando = null; });
    return refrescando;
  }

  async function llamar(cuerpo) {
    const intento = () => pedir('/functions/v1/suscripcion', cuerpo, guardado.sesion.token);
    if (!haySesion()) throw new Error('Primero entra con tu correo.');
    try { return await intento(); }
    catch (error) {
      if (error.status !== 401) throw error;
      try { await refrescar(); }
      catch (fallo) {
        // Sin internet no se cierra nada. Solo si el servidor dijo que no.
        if (fallo.status === 400 || fallo.status === 401 || fallo.status === 403) {
          guardar({ sesion: { ...guardado.sesion, vencida: true } });
          throw new Error('Tu sesión venció. Entra de nuevo con tu correo.');
        }
        throw fallo;
      }
      return intento();
    }
  }

  /** true si hay que volver a pedir el código. La ficha se conserva. */
  const sesionVencida = () => Boolean(guardado.sesion && guardado.sesion.vencida);

  /* ---------------- Lo que usa la pantalla ---------------- */

  async function traerPrecio() {
    const p = await pedir('/functions/v1/suscripcion', { accion: 'precio' });
    guardar({ precio: { precio: Number(p.precio) || 0, diasDePrueba: Number(p.diasDePrueba) || 0 } });
    return precio();
  }

  /**
   * @param robot  lo que respondió la protección contra robots, si está puesta
   * @param crear  false para no abrirle una cuenta a quien viene a borrarla
   */
  const mandarCodigo = (elCorreo, { robot, crear = true } = {}) => pedir('/auth/v1/otp', {
    email: elCorreo.trim().toLowerCase(), create_user: crear,
    ...(robot ? { gotrue_meta_security: { captcha_token: robot } } : {}),
  });

  async function entrar(elCorreo, codigo) {
    const limpio = String(codigo || '').replace(/\D/g, '');
    if (limpio.length < 6) throw new Error('El código son 6 números.');
    const suyo = elCorreo.trim().toLowerCase();
    const d = await pedir('/auth/v1/verify', { email: suyo, token: limpio, type: 'email' });
    // Otra cuenta no hereda lo que se sabía de la anterior.
    if (suyo !== correo()) guardar({ ficha: null });
    guardarSesion(d, suyo);
    return actualizar();
  }

  async function actualizar() {
    const f = await llamar({ accion: 'estado' });
    guardar({ ficha: f });
    return f;
  }

  async function suscribir(correoPago) {
    const { url } = await llamar({ accion: 'iniciar', correoPago });
    /* La dirección viene de afuera y la app va a ir para allá: solo se
       acepta si de verdad es de Mercado Pago. */
    let destino;
    try { destino = new URL(url); } catch (_) { destino = null; }
    if (!destino || destino.protocol !== 'https:'
        || !/(^|\.)mercadopago\.(cl|com)$/.test(destino.hostname)) {
      throw new Error('No pudimos abrir Mercado Pago. Prueba de nuevo en un rato.');
    }
    return destino.href;
  }

  async function cancelar() {
    const f = await llamar({ accion: 'cancelar' });
    guardar({ ficha: f });
    return f;
  }

  /**
   * Borra la cuenta en el servidor: cancela el cobro y elimina el correo y
   * las fechas. Lo del negocio está en el teléfono y no se toca.
   */
  async function borrar() {
    await llamar({ accion: 'borrar' });
    salir();
  }

  /** Olvida la cuenta en este aparato. La suscripción sigue como estaba. */
  function salir() {
    guardado = guardado.precio ? { precio: guardado.precio } : {};
    try { localStorage.removeItem(LLAVE); } catch (_) { /* da lo mismo */ }
  }

  /**
   * ¿La app se abrió desde Google Play? Las reglas de Google no dejan
   * vender adentro de una app de la tienda con otro medio de pago, ni
   * mandar a la persona a pagar afuera. Ahí la pantalla muestra el
   * estado, sin precio ni botón. Se recuerda mientras dure la sesión,
   * porque la marca solo viene en la primera página que se abre.
   */
  function desdeGooglePlay() {
    const MARCA = 'mi-bolsillo:desde-play';
    try {
      if (conf.paquetePlay && document.referrer.startsWith('android-app://' + conf.paquetePlay)) {
        sessionStorage.setItem(MARCA, '1');
      }
      return sessionStorage.getItem(MARCA) === '1';
    } catch (_) { return false; }
  }

  return {
    encendida, contacto, desde, haySesion, sesionVencida, correo, ficha, precio, estado,
    traerPrecio, mandarCodigo, entrar, actualizar, suscribir, cancelar, borrar, salir,
    desdeGooglePlay,
  };
})();
