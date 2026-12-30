/* ============================================================
   nube.js - La copia de tus datos que vive fuera del teléfono.

   Qué hace y qué NO hace:

     - El teléfono sigue siendo el que manda para lo inmediato.
       Anotas un gasto, se guarda en `localStorage` al tiro y la
       pantalla responde sin esperar a internet.
     - Unos segundos después, en silencio, sube una copia a tu
       proyecto de Supabase. Si no hay señal, queda pendiente y
       sube sola cuando vuelva.
     - Nunca borra nada del teléfono por su cuenta.

   Se habla con Supabase por HTTP pelado (`fetch`), sin su
   librería: el proyecto no usa librerías ni tiene compilación.

   Si `config-nube.js` está vacío, todo esto queda apagado y la
   app se comporta exactamente como antes.
   ============================================================ */

const Nube = (() => {
  'use strict';

  const LLAVE_SESION = 'mi-bolsillo:sesion';
  const LLAVE_CONFIG = 'mi-bolsillo:nube';
  const TABLA = 'estados';

  // Cuánto esperamos, después del último cambio, antes de subir.
  // Anotar tres gastos seguidos sube una vez, no tres.
  const ESPERA_ANTES_DE_SUBIR = 2500;

  /* ---------------- 0. De dónde salen la dirección y la llave ----------------

     Hay dos caminos y el orden importa:

       1. Lo que la persona pegó en Ajustes, guardado en este teléfono.
          Es el camino normal: no hay que tocar código ni publicar nada.
       2. `config-nube.js`, para dejarlo fijo en el repositorio.

     Si no hay ninguno de los dos, la nube no existe y la app funciona
     igual que siempre, guardando solo en el teléfono. */

  function configGuardada() {
    try {
      const crudo = localStorage.getItem(LLAVE_CONFIG);
      if (!crudo) return null;
      const c = JSON.parse(crudo);
      return (c && c.url && c.llavePublica) ? c : null;
    } catch (_) {
      return null;
    }
  }

  const configDelArchivo = () =>
    (typeof CONFIG_NUBE !== 'undefined' && CONFIG_NUBE.url && CONFIG_NUBE.llavePublica)
      ? CONFIG_NUBE : null;

  let conf = configGuardada() || configDelArchivo() || {};

  /** true si hay un proyecto configurado. Si no, la nube ni existe. */
  const configurada = () => Boolean(conf.url && conf.llavePublica);

  /** true si la conexión la pegó la persona desde Ajustes. */
  const configEsDelTelefono = () => Boolean(configGuardada());

  const direccionDelProyecto = () => conf.url || '';

  /** La llave pública, para poder copiarla a otro aparato. */
  const llaveDelProyecto = () => conf.llavePublica || '';

  /**
   * Abre un JWT y devuelve lo que trae escrito adentro.
   * Un JWT son tres partes separadas por punto; la del medio es el
   * contenido, en base64. No verificamos la firma: no nos hace falta,
   * solo queremos leer de quién es.
   */
  function leerJWT(token) {
    const partes = String(token || '').split('.');
    if (partes.length !== 3) return null;
    try {
      const limpio = partes[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(limpio + '==='.slice((limpio.length + 3) % 4)));
    } catch (_) {
      return null;
    }
  }

  /** Limpia la dirección: sin barra final y siempre con https. */
  function ordenarUrl(texto) {
    let url = String(texto || '').trim().replace(/\/+$/, '');
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
    return url;
  }

  /**
   * Revisa que la dirección y la llave sirvan de verdad, y de paso que
   * la tabla exista. Devuelve { ok: true } o { ok: false, mensaje }.
   * Vale la pena hacer las dos preguntas por separado: así podemos
   * decir "te faltó el paso del SQL" en vez de un error genérico.
   */
  async function probarConexion(urlCruda, llave) {
    const url = ordenarUrl(urlCruda);
    const apikey = String(llave || '').trim();

    if (!url) return { ok: false, mensaje: 'Falta la dirección del proyecto.' };
    if (!apikey) return { ok: false, mensaje: 'Falta la llave pública.' };

    // Sin https, tu sesión y tus datos viajarían legibles por la red (el
    // wifi de un café, por ejemplo). Solo se perdona en la nube de prueba.
    if (/^http:\/\//i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url)) {
      return { ok: false, mensaje: 'La dirección tiene que empezar con https://. Sin eso tus datos viajarían sin protección.' };
    }

    const revision = revisarLlave(apikey, url);
    if (revision) return revision;

    // 1. ¿Responde el proyecto y acepta la llave?
    let respuesta;
    try {
      respuesta = await fetch(url + '/auth/v1/settings', { headers: { apikey } });
    } catch (_) {
      return { ok: false, mensaje: 'No se pudo llegar a esa dirección. Revísala, o revisa tu internet.' };
    }
    if (respuesta.status === 401 || respuesta.status === 403) {
      return { ok: false, mensaje: 'El proyecto responde, pero rechaza la llave. Copia la que dice "anon public".' };
    }
    if (!respuesta.ok) {
      return { ok: false, mensaje: 'Esa dirección no parece un proyecto de Supabase.' };
    }

    // 2. ¿Existe la tabla? Sin sesión, con las reglas puestas, esto
    //    devuelve una lista vacía. Si la tabla no existe, da 404.
    let tabla;
    try {
      tabla = await fetch(url + '/rest/v1/' + TABLA + '?select=usuario_id&limit=1',
        { headers: { apikey, Authorization: 'Bearer ' + apikey } });
    } catch (_) {
      return { ok: false, mensaje: 'El proyecto responde, pero no pudimos revisar la tabla.' };
    }
    if (tabla.status === 404) {
      // "faltaTabla" le sirve a la interfaz para mostrar el SQL ahí
      // mismo, en vez de mandar a la persona a buscar un archivo.
      return {
        ok: false,
        faltaTabla: true,
        mensaje: 'Tu proyecto responde bien, pero todavía no existe la tabla donde guardar.',
      };
    }

    return { ok: true, url, llavePublica: apikey };
  }

  /**
   * Se fija en la llave ANTES de mandarla a ninguna parte.
   *
   * Supabase tiene dos generaciones de llaves y las dos sirven:
   *   - las viejas son un JWT y empiezan con "eyJ" (dicen "anon public");
   *   - las nuevas empiezan con "sb_publishable_".
   *
   * Lo que NO puede pasar es que alguien pegue la llave secreta: esa se
   * salta las reglas de seguridad de la tabla y, en una app que vive en
   * el navegador, le abriría los datos a cualquiera. Por eso la
   * reconocemos y la rechazamos antes de guardarla.
   *
   * Devuelve null si la llave se ve bien, o el error si no.
   */
  function revisarLlave(apikey, url) {
    if (apikey.startsWith('sb_secret_')) {
      return {
        ok: false,
        mensaje: 'Esa es la llave secreta. En una app que corre en el navegador le abriría '
          + 'tus datos a cualquiera. Usa la que dice "publishable" o "anon public".',
      };
    }

    // Las llaves viejas son un JWT: tres partes separadas por punto, y
    // en la del medio viene escrito para qué rol sirve.
    if (apikey.startsWith('ey')) {
      const contenido = leerJWT(apikey);
      if (contenido && contenido.role === 'service_role') {
        return {
          ok: false,
          mensaje: 'Esa es la llave "service_role", la que se salta todas las reglas de '
            + 'seguridad. Nunca va en una app. Usa la que dice "anon public".',
        };
      }
      return null;
    }

    if (apikey.startsWith('sb_publishable_')) return null;

    // El simulador de pruebas usa llaves inventadas
    if (/localhost|127\.0\.0\.1/.test(url)) return null;

    return {
      ok: false,
      mensaje: 'Esa no parece una llave de Supabase. Las buenas empiezan con "sb_publishable_" '
        + 'o con "eyJ".',
    };
  }

  /** Guarda la conexión en este teléfono y la deja andando. */
  function guardarConfig(url, llavePublica) {
    conf = { url, llavePublica };
    try {
      localStorage.setItem(LLAVE_CONFIG, JSON.stringify(conf));
    } catch (_) { /* si no se puede guardar, dura lo que dure la pestaña */ }
    avisarCambio(haySesion() ? 'pendiente' : 'sin-sesion');
  }

  /** Olvida la conexión. Los datos del teléfono no se tocan. */
  function borrarConfig() {
    try { localStorage.removeItem(LLAVE_CONFIG); } catch (_) { /* da lo mismo */ }
    guardarSesion(null);
    conf = configDelArchivo() || {};
    ultimoSubido = '';
    avisarCambio(configurada() ? 'sin-sesion' : 'apagada');
  }

  /* ---------------- 1. La sesión ---------------- */

  let sesion = null;          // { token, refresco, expira, usuarioId, correo }
  let obtenerEstado = null;   // se lo pasa datos.js: devuelve el objeto a subir
  let temporizador = null;
  let ultimoSubido = '';      // para no subir dos veces lo mismo

  function leerSesionGuardada() {
    try {
      const crudo = localStorage.getItem(LLAVE_SESION);
      if (!crudo) return null;
      const s = JSON.parse(crudo);
      return (s && s.token && s.usuarioId) ? s : null;
    } catch (_) {
      return null;
    }
  }

  function guardarSesion(s) {
    sesion = s;
    try {
      if (s) localStorage.setItem(LLAVE_SESION, JSON.stringify(s));
      else localStorage.removeItem(LLAVE_SESION);
    } catch (_) { /* si no se puede guardar, la sesión dura lo que dure la pestaña */ }
  }

  const haySesion = () => Boolean(sesion && sesion.token);
  const correoDeLaSesion = () => (sesion ? sesion.correo : '');

  /* ---------------- 2. El estado que ve la interfaz ---------------- */

  // 'apagada'    no hay proyecto configurado
  // 'sin-sesion' hay proyecto pero nadie entró
  // 'al-dia'     lo del teléfono y lo de la nube son lo mismo
  // 'subiendo'   en eso estamos
  // 'pendiente'  hay cambios sin subir (sin internet, por ejemplo)
  // 'error'      algo falló; el detalle va en `ultimoError`
  let estadoActual = 'apagada';
  let ultimoError = '';
  const oyentes = [];

  function avisarCambio(nuevo, error) {
    estadoActual = nuevo;
    ultimoError = error || '';
    for (const oyente of oyentes) {
      try { oyente(estadoActual, ultimoError); } catch (_) { /* un oyente roto no rompe al resto */ }
    }
  }

  const alCambiar = f => { oyentes.push(f); f(estadoActual, ultimoError); };
  const estado = () => estadoActual;
  const errorActual = () => ultimoError;

  /* ---------------- 3. Hablar con Supabase ---------------- */

  /** Traduce los errores de Supabase a algo que una persona entienda. */
  function mensajeDeError(datos, respuesta) {
    const crudo = String(
      (datos && (datos.error_description || datos.msg || datos.message || datos.error)) || ''
    ).toLowerCase();

    if (crudo.includes('invalid login')) return 'Ese correo o esa contraseña no calzan.';
    if (crudo.includes('already registered')) return 'Ese correo ya tiene cuenta. Prueba con Entrar.';
    if (crudo.includes('email not confirmed')) return 'Falta confirmar tu correo. Revisa tu bandeja.';
    if (crudo.includes('password should be')) return 'La contraseña tiene que tener al menos 6 letras o números.';
    // los del código de un solo uso
    if (crudo.includes('expired') || crudo.includes('invalid') && crudo.includes('token')) {
      return 'Ese código ya venció o no es el correcto. Pide uno nuevo.';
    }
    if (crudo.includes('otp_disabled') || crudo.includes('signups not allowed')) {
      return 'Tu proyecto tiene apagado el ingreso por correo. Se enciende en Supabase, '
        + 'en Authentication → Providers → Email.';
    }
    if (crudo.includes('rate limit') || crudo.includes('too many') || (respuesta && respuesta.status === 429)) {
      return 'Pediste varios códigos seguidos. Espera un minuto y vuelve a intentar.';
    }
    if (respuesta && respuesta.status === 401) return 'Tu sesión venció. Vuelve a entrar.';
    return crudo ? crudo.charAt(0).toUpperCase() + crudo.slice(1) : 'No se pudo conectar con la nube.';
  }

  async function pedir(ruta, { metodo = 'GET', cuerpo, conSesion = true, cabeceras = {} } = {}) {
    if (!configurada()) throw new Error('La nube no está configurada.');

    const opciones = {
      method: metodo,
      headers: {
        apikey: conf.llavePublica,
        'Content-Type': 'application/json',
        ...cabeceras,
      },
    };
    if (conSesion && sesion && sesion.token) {
      opciones.headers.Authorization = 'Bearer ' + sesion.token;
    }
    if (cuerpo !== undefined) opciones.body = JSON.stringify(cuerpo);

    let respuesta;
    try {
      respuesta = await fetch(conf.url.replace(/\/+$/, '') + ruta, opciones);
    } catch (_) {
      // esto es quedarse sin internet, no un error del servidor
      const error = new Error('Sin conexión');
      error.sinConexion = true;
      throw error;
    }

    const texto = await respuesta.text();
    let datos = null;
    if (texto) { try { datos = JSON.parse(texto); } catch (_) { datos = null; } }

    if (!respuesta.ok) {
      const error = new Error(mensajeDeError(datos, respuesta));
      error.status = respuesta.status;
      throw error;
    }
    return datos;
  }

  /** Cambia el token vencido por uno nuevo. Devuelve true si lo logró. */
  async function refrescarSesion() {
    if (!sesion || !sesion.refresco) return false;
    try {
      const datos = await pedir('/auth/v1/token?grant_type=refresh_token', {
        metodo: 'POST',
        cuerpo: { refresh_token: sesion.refresco },
        conSesion: false,
      });
      guardarSesion(sesionDesdeRespuesta(datos, sesion.correo));
      return true;
    } catch (_) {
      return false;
    }
  }

  /** Repite la petición una sola vez si el token estaba vencido. */
  async function pedirConReintento(ruta, opciones) {
    try {
      return await pedir(ruta, opciones);
    } catch (error) {
      if (error.status !== 401) throw error;
      if (!(await refrescarSesion())) {
        guardarSesion(null);
        avisarCambio('sin-sesion');
        throw new Error('Tu sesión venció. Vuelve a entrar.');
      }
      return pedir(ruta, opciones);
    }
  }

  function sesionDesdeRespuesta(datos, correoDeRespaldo) {
    if (!datos || !datos.access_token) return null;
    return {
      token: datos.access_token,
      refresco: datos.refresh_token || '',
      expira: Date.now() + (Number(datos.expires_in || 3600) * 1000),
      usuarioId: (datos.user && datos.user.id) || (sesion && sesion.usuarioId) || '',
      correo: (datos.user && datos.user.email) || correoDeRespaldo || '',
    };
  }

  /* ---------------- 4. Entrar con un código al correo ----------------

     Sin contraseña. Pides un código, te llega al correo, lo escribes y
     entras. Si la cuenta no existe, se crea sola.

     Se usa código y no un enlace a propósito: en un teléfono, tocar un
     enlace del correo abre el navegador, NO la app instalada, y la
     sesión quedaría en el lugar equivocado. El código lo escribes donde
     estés. (Aun así, si alguien toca el enlace, más abajo recogemos la
     sesión que viene en la dirección.) */

  /** Pide que le manden un código al correo. Crea la cuenta si no existe. */
  async function mandarCodigo(correo) {
    const limpio = String(correo).trim().toLowerCase();
    await pedir('/auth/v1/otp', {
      metodo: 'POST',
      cuerpo: { email: limpio, create_user: true },
      conSesion: false,
    });
    // Se anota que ESTE aparato pidió entrar, con qué correo y cuándo.
    // Sin esa nota, recogerSesionDelEnlace() no acepta nada: ver ahí por qué.
    try {
      localStorage.setItem(LLAVE_ESPERANDO, JSON.stringify({ correo: limpio, cuando: Date.now() }));
    } catch (_) { /* sin nota, el enlace no sirve; el código sí */ }
    return true;
  }

  const LLAVE_ESPERANDO = 'mi-bolsillo:esperando-codigo';
  const VIGENCIA_DEL_ENLACE = 60 * 60 * 1000;   // lo mismo que dura el código

  /** Cambia el código por una sesión de verdad. */
  async function entrarConCodigo(correo, codigo) {
    const limpio = String(codigo || '').replace(/\D/g, '');
    if (limpio.length < 6) throw new Error('El código son 6 números.');

    const datos = await pedir('/auth/v1/verify', {
      metodo: 'POST',
      cuerpo: {
        email: String(correo).trim().toLowerCase(),
        token: limpio,
        type: 'email',
      },
      conSesion: false,
    });

    const nueva = sesionDesdeRespuesta(datos, correo);
    if (!nueva) throw new Error('La nube no devolvió una sesión válida.');

    guardarSesion(nueva);
    try { localStorage.removeItem(LLAVE_ESPERANDO); } catch (_) {}
    avisarCambio('pendiente');
    return true;
  }

  /**
   * Si la persona tocó el enlace del correo en vez de escribir el código,
   * vuelve con la sesión colgando de la dirección. La recogemos, la
   * guardamos, y limpiamos la dirección para que no quede a la vista.
   * Devuelve true si había una sesión ahí.
   *
   * OJO, ESTO ES UNA PUERTA Y SE CUIDA: cualquiera puede armar un enlace
   * a la app con SU propia sesión pegada en el #. Si lo aceptáramos a
   * ciegas, tocar ese enlace te dejaría conectado a la cuenta de otro, y
   * la app le subiría tus movimientos a él sin que lo notes. Por eso
   * solo se acepta si:
   *   1. este aparato pidió un código en la última hora,
   *   2. la sesión es del MISMO correo que se escribió al pedirlo, y
   *   3. no había ya una sesión abierta.
   */
  function recogerSesionDelEnlace() {
    const trozo = (location.hash || '').replace(/^#/, '');
    if (!trozo.includes('access_token')) return false;

    const limpiarDireccion = () => {
      try { history.replaceState(history.state, '', location.pathname); } catch (_) {}
    };

    const datos = new URLSearchParams(trozo);
    const token = datos.get('access_token');
    if (!token) { limpiarDireccion(); return false; }

    let esperando = null;
    try { esperando = JSON.parse(localStorage.getItem(LLAVE_ESPERANDO) || 'null'); } catch (_) {}

    const contenido = leerJWT(token) || {};
    const correoDelEnlace = String(contenido.email || '').toLowerCase();
    const valido = esperando
      && Date.now() - Number(esperando.cuando || 0) < VIGENCIA_DEL_ENLACE
      && correoDelEnlace && correoDelEnlace === esperando.correo
      && !haySesion() && !leerSesionGuardada();

    if (!valido) { limpiarDireccion(); return false; }

    try { localStorage.removeItem(LLAVE_ESPERANDO); } catch (_) {}
    guardarSesion({
      token,
      refresco: datos.get('refresh_token') || '',
      expira: Date.now() + (Number(datos.get('expires_in') || 3600) * 1000),
      usuarioId: contenido.sub || '',
      correo: contenido.email || '',
    });

    // fuera de la barra de direcciones: ahí no pinta nada
    try { history.replaceState(history.state, '', location.pathname); } catch (_) {}
    avisarCambio('pendiente');
    return true;
  }

  /* ---------------- 4b. Entrar, crear cuenta, salir ---------------- */

  /**
   * Crea la cuenta. Si el proyecto pide confirmar el correo,
   * devuelve { confirmarCorreo: true } y todavía no hay sesión.
   */
  async function crearCuenta(correo, clave) {
    const datos = await pedir('/auth/v1/signup', {
      metodo: 'POST',
      cuerpo: { email: String(correo).trim().toLowerCase(), password: clave },
      conSesion: false,
    });

    const nueva = sesionDesdeRespuesta(datos, correo);
    if (!nueva) return { confirmarCorreo: true };

    guardarSesion(nueva);
    avisarCambio('pendiente');
    return { confirmarCorreo: false };
  }

  async function entrar(correo, clave) {
    const datos = await pedir('/auth/v1/token?grant_type=password', {
      metodo: 'POST',
      cuerpo: { email: String(correo).trim().toLowerCase(), password: clave },
      conSesion: false,
    });

    const nueva = sesionDesdeRespuesta(datos, correo);
    if (!nueva) throw new Error('La nube no devolvió una sesión válida.');

    guardarSesion(nueva);
    avisarCambio('pendiente');
    return true;
  }

  /** Manda el correo para poner una contraseña nueva. */
  async function recuperarClave(correo) {
    await pedir('/auth/v1/recover', {
      metodo: 'POST',
      cuerpo: { email: String(correo).trim().toLowerCase() },
      conSesion: false,
    });
    return true;
  }

  /** Cierra sesión. Los datos del teléfono quedan intactos. */
  async function salir() {
    clearTimeout(temporizador);
    try { await pedir('/auth/v1/logout', { metodo: 'POST' }); } catch (_) { /* da lo mismo si falla */ }
    guardarSesion(null);
    ultimoSubido = '';
    /* La marca de "la última vez que estuvimos de acuerdo" era de ESA
       sesión. Si quedara, al volver a entrar con el teléfono vacío (o con
       otra cuenta) la app creería que lo de acá es lo más nuevo y pisaría
       la nube. Sin marca, si los dos lados tienen algo, pregunta. */
    olvidarMarca();
    avisarCambio('sin-sesion');
  }

  /* ---------------- 5. Subir y bajar ---------------- */

  /** Trae lo que hay en la nube. Devuelve null si todavía no hay nada. */
  async function bajar() {
    if (!haySesion()) throw new Error('Primero tienes que entrar a tu cuenta.');
    const filas = await pedirConReintento(
      '/rest/v1/' + TABLA + '?select=datos,actualizado',
      { cabeceras: { Accept: 'application/json' } }
    );
    if (!Array.isArray(filas) || !filas.length) return null;
    return { datos: filas[0].datos, actualizado: filas[0].actualizado };
  }

  /**
   * Sube el objeto completo, pero SOLO si la nube sigue como la dejamos.
   *
   * Con dos aparatos abiertos a la vez, subir a ciegas borraba lo que el
   * otro anotó hace un minuto. Por eso el cambio se pide con condición
   * ("actualiza si `actualizado` es el que yo conozco") y es la base la
   * que decide, en un solo paso: mirar primero y escribir después dejaría
   * un hueco entre medio.
   *
   * Si la nube cambió, tira un error con `conflicto: true` y no toca nada.
   * `forzar` es para cuando la persona ya eligió quedarse con lo de acá.
   */
  async function subir(objeto, { forzar = false } = {}) {
    if (!haySesion()) throw new Error('Primero tienes que entrar a tu cuenta.');

    const fila = {
      usuario_id: sesion.usuarioId,
      datos: objeto,
      version_esquema: (objeto && objeto.meta && objeto.meta.schemaVersion) || 1,
      actualizado: new Date().toISOString(),
    };

    /* Se anota ANTES de mandar. Si la subida llega pero la respuesta se
       pierde en el camino, la próxima vez la nube va a tener una fecha que
       no conocemos: con esto se reconoce que ese cambio era nuestro. */
    const intentoAnterior = leerLlave(LLAVE_INTENTO);
    guardarLlave(LLAVE_INTENTO, fila.actualizado);

    if (forzar) await reemplazar(fila);
    else {
      const conocida = leerMarca();
      const listo = (conocida && await actualizarSi(fila, conocida))
        || (intentoAnterior && await actualizarSi(fila, intentoAnterior))
        || await crear(fila);
      if (!listo) {
        guardarLlave(LLAVE_INTENTO, intentoAnterior);
        const error = new Error('Tu nube tiene cambios de otro aparato.');
        error.conflicto = true;
        throw error;
      }
    }

    ultimoSubido = JSON.stringify(objeto);
    marcarSincronizado(fila.actualizado, objeto.meta && objeto.meta.actualizado);
    return true;
  }

  const reemplazar = fila => pedirConReintento('/rest/v1/' + TABLA, {
    metodo: 'POST',
    cuerpo: [fila],
    // merge-duplicates = si ya existe tu fila, la reemplaza en vez de fallar
    cabeceras: { Prefer: 'resolution=merge-duplicates,return=minimal' },
  });

  /** Cambia la fila solo si su fecha es la que creemos. true si la cambió. */
  async function actualizarSi(fila, fecha) {
    const cambiadas = await pedirConReintento('/rest/v1/' + TABLA
      + '?usuario_id=eq.' + encodeURIComponent(fila.usuario_id)
      + '&actualizado=eq.' + encodeURIComponent(fecha) + '&select=actualizado', {
      metodo: 'PATCH', cuerpo: fila, cabeceras: { Prefer: 'return=representation' },
    });
    return Array.isArray(cambiadas) && cambiadas.length > 0;
  }

  /** La primera subida. false si ya había una fila: esa no se toca. */
  async function crear(fila) {
    try {
      await pedirConReintento('/rest/v1/' + TABLA,
        { metodo: 'POST', cuerpo: [fila], cabeceras: { Prefer: 'return=minimal' } });
      return true;
    } catch (error) {
      if (error.status === 409) return false;
      throw error;
    }
  }

  /* ---------------- 5b. Quién tiene lo más nuevo ----------------

     Con dos dispositivos, "sube solo" no basta: si el celular estuvo
     sin internet y el computador siguió anotando, subir a ciegas
     borraría lo del computador. Así que guardamos una marca del
     último momento en que los dos lados estuvieron iguales, y al
     abrir comparamos. */

  const LLAVE_MARCA = 'mi-bolsillo:sincronizado';

  // La fecha que tenía lo de ACÁ en ese mismo momento. Son dos relojes:
  // comparar lo de acá con la fecha de la nube decía "cambió" recién
  // traído, y al otro día preguntaba por un conflicto que no existía.
  const LLAVE_MARCA_LOCAL = 'mi-bolsillo:sincronizado-aca';
  const LLAVE_INTENTO = 'mi-bolsillo:subiendo';

  function leerLlave(llave) {
    try { return localStorage.getItem(llave) || ''; } catch (_) { return ''; }
  }
  function guardarLlave(llave, valor) {
    try {
      if (valor) localStorage.setItem(llave, valor); else localStorage.removeItem(llave);
    } catch (_) { /* da lo mismo */ }
  }

  const instante = t => {
    const n = Date.parse(t);
    return Number.isFinite(n) ? n : 0;
  };

  const leerMarca = () => leerLlave(LLAVE_MARCA);

  function marcarSincronizado(iso, isoDeAca) {
    guardarLlave(LLAVE_MARCA, iso);
    guardarLlave(LLAVE_MARCA_LOCAL, isoDeAca || iso);
    guardarLlave(LLAVE_INTENTO, '');
    enConflicto = false;
  }

  function olvidarMarca() {
    for (const llave of [LLAVE_MARCA, LLAVE_MARCA_LOCAL, LLAVE_INTENTO]) guardarLlave(llave, '');
    enConflicto = false;
  }

  /** Lo de este teléfono acaba de quedar igual a lo que se bajó. */
  function marcarTraido(remoto) {
    clearTimeout(temporizador);
    const local = obtenerEstado();
    ultimoSubido = JSON.stringify(local);
    marcarSincronizado(remoto.actualizado, local.meta && local.meta.actualizado);
    avisarCambio('al-dia');
  }

  /**
   * Cuántas cosas hay anotadas, del negocio y personales. Sirve para saber
   * si un lado está vacío: mirar solo los movimientos personales daba por
   * vacío el teléfono de quien tenía nada más que ventas, y se las pisaba.
   */
  function cuantoHay(estado) {
    const largo = l => (Array.isArray(l) ? l.length : 0);
    const e = estado || {}, n = e.negocio || {};
    return ['movimientos', 'compromisos', 'ingresosPrevistos', 'estacionales', 'metas']
      .reduce((t, k) => t + largo(e[k]), 0)
      + ['ventas', 'compras', 'retiros', 'productos', 'insumos', 'clientes', 'proveedores',
        'empleados', 'cotizaciones', 'stock'].reduce((t, k) => t + largo(n[k]), 0);
  }

  /**
   * Se llama al abrir la app. Decide qué hacer y le devuelve el
   * veredicto a la interfaz, que es la que puede preguntar.
   * Devuelve { accion: 'nada' | 'subio' | 'bajar' | 'conflicto', ... }
   */
  async function revisarAlAbrir() {
    if (!configurada() || !haySesion() || !obtenerEstado) return { accion: 'nada' };

    let remoto;
    try {
      remoto = await bajar();
    } catch (error) {
      avisarCambio(error.sinConexion ? 'pendiente' : 'error', error.message);
      return { accion: 'nada' };
    }

    const marca = instante(leerMarca());
    const local = obtenerEstado();
    const fechaLocal = instante(local.meta && local.meta.actualizado);

    // La nube está vacía: subimos y listo.
    if (!remoto || !remoto.datos) {
      await subirAhora();
      return { accion: 'subio' };
    }

    const cambioAca  = fechaLocal > instante(leerLlave(LLAVE_MARCA_LOCAL) || leerMarca());
    const cambioAlla = instante(remoto.actualizado) > marca;

    // Acá no hay nada y allá sí: se baja. Subir un teléfono vacío encima
    // de la nube nunca es lo que alguien quiso.
    if (!cuantoHay(local) && cuantoHay(remoto.datos)) return { accion: 'bajar', remoto };

    if (cambioAca && cambioAlla) {
      return {
        accion: 'conflicto',
        remoto,
        cuantoAca:  cuantoHay(local),
        cuantoAlla: cuantoHay(remoto.datos),
      };
    }
    if (cambioAlla) return { accion: 'bajar', remoto };
    if (cambioAca)  { await subirAhora(); return { accion: 'subio' }; }

    avisarCambio('al-dia');
    return { accion: 'nada' };
  }

  /* ---------------- 6. La sincronización automática ---------------- */

  /**
   * datos.js llama a esto cada vez que algo cambia. No sube al tiro:
   * espera un par de segundos por si vienen más cambios detrás.
   */
  function anotarCambio() {
    if (!configurada() || !haySesion() || !obtenerEstado) return;
    avisarCambio('pendiente');
    clearTimeout(temporizador);
    // Con un conflicto sin resolver no se insiste en cada anotación: se
    // vuelve a preguntar al abrir la app o al tocar "Subir".
    if (enConflicto) return;
    temporizador = setTimeout(subirAhora, ESPERA_ANTES_DE_SUBIR);
  }

  let enConflicto = false;
  let alHaberConflicto = null;
  const siHayConflicto = f => { alHaberConflicto = f; };

  /* De a una. Dos subidas a la vez se verían entre ellas como si fueran
     de aparatos distintos. */
  let enCurso = Promise.resolve();
  function subirAhora(opciones = {}) {
    const turno = enCurso.then(() => hacerSubida(opciones));
    enCurso = turno.catch(() => {});
    return turno;
  }

  /** Sube ya, sin esperar. Se usa al entrar y al volver la conexión. */
  async function hacerSubida({ forzar = false } = {}) {
    if (!configurada() || !haySesion() || !obtenerEstado) return false;

    const objeto = obtenerEstado();
    const comoTexto = JSON.stringify(objeto);
    if (comoTexto === ultimoSubido) {           // nada cambió desde la última vez
      avisarCambio('al-dia');
      return true;
    }

    avisarCambio('subiendo');
    try {
      await subir(objeto, { forzar });
      avisarCambio('al-dia');
      return true;
    } catch (error) {
      if (error.conflicto) {
        enConflicto = true;
        avisarCambio('pendiente', error.message);
        if (alHaberConflicto) setTimeout(alHaberConflicto, 0);
        return false;
      }
      // sin internet no es un error del usuario: queda pendiente y ya subirá
      avisarCambio(error.sinConexion ? 'pendiente' : 'error', error.message);
      return false;
    }
  }

  /* ---------------- 7. Arranque ---------------- */

  /**
   * Lo llama datos.js al abrir la app. `dameElEstado` es una función
   * que devuelve el objeto completo que hay que subir.
   */
  function iniciar(dameElEstado) {
    obtenerEstado = dameElEstado;

    if (!configurada()) { avisarCambio('apagada'); return; }

    sesion = leerSesionGuardada();
    avisarCambio(haySesion() ? 'pendiente' : 'sin-sesion');

    // Ojo: acá NO subimos. Quien decide es revisarAlAbrir(), que la
    // interfaz llama en cuanto termina de dibujar la primera pantalla.
    if (haySesion() && sesion.expira && sesion.expira < Date.now() + 60000) {
      refrescarSesion();
    }

    // cuando vuelve internet, mandamos lo que haya quedado pendiente
    window.addEventListener('online', () => {
      if (!enConflicto && (estadoActual === 'pendiente' || estadoActual === 'error')) subirAhora();
    });

    // al volver a la app después de dejarla en segundo plano
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !enConflicto && estadoActual === 'pendiente') subirAhora();
    });
  }

  return {
    configurada, configEsDelTelefono, direccionDelProyecto, llaveDelProyecto,
    probarConexion, guardarConfig, borrarConfig,
    iniciar,
    mandarCodigo, entrarConCodigo, recogerSesionDelEnlace,
    crearCuenta, entrar, salir, recuperarClave,
    haySesion, correoDeLaSesion,
    bajar, subir, anotarCambio, subirAhora, marcarTraido, olvidarMarca, cuantoHay, siHayConflicto,
    // Se abre para que storage/avisos.js hable con el mismo Supabase
    // sin volver a escribir las cabeceras, el manejo de errores y la
    // detección de "te quedaste sin internet".
    pedir,
    revisarAlAbrir,
    estado, errorActual, alCambiar,
  };
})();
