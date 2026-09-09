/* ============================================================
   src/storage/avisos.js
   Las notificaciones al celular.

   Reparto de trabajo, y conviene tenerlo claro porque es lo que
   hace que esto no se descontrole:

     core/avisos.js   decide QUÉ avisar y CUÁNDO. Puro, probado.
     este archivo     pide permiso, se suscribe y deja los avisos
                      escritos en tu Supabase.
     el servidor      lee los avisos cuya fecha llegó y los manda.
                      No sabe sumar y no tiene por qué.
     sw.js            los muestra cuando llegan.

   ------------------------------------------------------------
   LO QUE HAY QUE SABER ANTES

   Una página web NO puede despertar un teléfono apagado por su
   cuenta: no existe forma de programar una notificación para
   mañana si la app está cerrada. Por eso hace falta un servidor
   que las mande, y por eso esto necesita tu nube encendida.

   En iPhone hay algo más: las notificaciones web solo funcionan
   si la app está INSTALADA en la pantalla de inicio. Abierta como
   pestaña de Safari, nunca llegan. La pantalla lo dice antes de
   pedir permiso, para no prometer algo que no va a pasar.
   ============================================================ */

const AvisosNube = (() => {
  'use strict';

  const TABLA = 'avisos';              // a quién mandarle
  const TABLA_COLA = 'avisos_cola';    // qué mandarle y cuándo

  const llavePublica = () =>
    (typeof CONFIG_NUBE !== 'undefined' && CONFIG_NUBE.llaveAvisos) || '';

  /* ============================================================
     1. ¿SE PUEDE?
     ============================================================ */

  /**
   * Todo lo que hace falta, y qué falta si no se puede. Se devuelve
   * el motivo y no un simple false: "no se puede" a secas deja a la
   * persona sin saber qué hacer.
   */
  function revisar() {
    if (!('Notification' in window) || !('PushManager' in window)) {
      return { puede: false, motivo: 'navegador',
        texto: 'Este navegador no sabe recibir notificaciones. En el iPhone tiene que ser Safari.' };
    }
    if (!llavePublica()) {
      return { puede: false, motivo: 'sin-llave',
        texto: 'Esta copia de la app se publicó sin la llave de las notificaciones, así que no hay forma de encenderlas desde acá.' };
    }
    if (typeof Nube === 'undefined' || !Nube.configurada()) {
      return { puede: false, motivo: 'sin-nube',
        texto: 'Las notificaciones las manda tu nube, así que primero hay que encenderla en Ajustes.' };
    }
    if (!Nube.haySesion()) {
      return { puede: false, motivo: 'sin-sesion',
        texto: 'Entra con tu correo para que la app sepa a qué teléfono mandarlas.' };
    }
    // En iPhone, sin instalar, esto NO funciona. Y no es un detalle:
    // pedir permiso igual haría que Safari lo conceda y que después no
    // llegue nunca nada, sin ningún mensaje de error.
    if (esIphone() && !estaInstalada()) {
      return { puede: false, motivo: 'instalar',
        texto: 'En el iPhone las notificaciones solo llegan con la app instalada. '
             + 'Toca Compartir y después "Agregar a inicio", y vuelve acá.' };
    }
    return { puede: true, motivo: '', texto: '' };
  }

  const esIphone = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const estaInstalada = () => window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone === true;

  const estado = () => (('Notification' in window) ? Notification.permission : 'denegado');
  const encendidas = () => estado() === 'granted' && Boolean(guardadaLocal());

  const guardadaLocal = () => {
    try { return localStorage.getItem('mi-bolsillo:avisos'); } catch (e) { return null; }
  };
  const recordar = v => {
    try {
      if (v) localStorage.setItem('mi-bolsillo:avisos', v);
      else localStorage.removeItem('mi-bolsillo:avisos');
    } catch (e) {}
  };

  /* ============================================================
     2. ENCENDERLAS
     ============================================================ */

  async function encender() {
    const r = revisar();
    if (!r.puede) throw new Error(r.texto);

    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') {
      throw new Error('Sin permiso no puedo mandarte nada. Lo puedes cambiar en los '
        + 'ajustes del teléfono, en la sección de notificaciones.');
    }

    const registro = await navigator.serviceWorker.ready;
    const suscripcion = await registro.pushManager.subscribe({
      // Obligatorio: cada notificación tiene que verse. Nada de
      // despertar el teléfono en silencio para hacer otra cosa.
      userVisibleOnly: true,
      applicationServerKey: aBytes(llavePublica()),
    });

    try { await guardarSuscripcion(suscripcion); }
    catch (e) { throw traducir(e); }
    recordar(suscripcion.endpoint);
    await sincronizar();
    return true;
  }

  async function apagar() {
    try {
      const registro = await navigator.serviceWorker.ready;
      const s = await registro.pushManager.getSubscription();
      if (s) {
        await borrarSuscripcion(s.endpoint);
        await s.unsubscribe();
      }
    } catch (e) { /* si ya no estaba, mejor */ }
    recordar(null);
    return true;
  }

  /** La llave pública viene en base64url y la API la quiere en bytes. */
  function aBytes(base64url) {
    const relleno = '='.repeat((4 - base64url.length % 4) % 4);
    const base64 = (base64url + relleno).replace(/-/g, '+').replace(/_/g, '/');
    const crudo = atob(base64);
    const bytes = new Uint8Array(crudo.length);
    for (let i = 0; i < crudo.length; i++) bytes[i] = crudo.charCodeAt(i);
    return bytes;
  }

  /* ============================================================
     3. HABLAR CON SUPABASE

     Todo pasa por Nube.pedir(), que ya sabe poner las cabeceras, usar
     la sesión, armar la dirección y distinguir un error del servidor
     de un "te quedaste sin internet". Reescribir eso acá habría sido
     tener dos formas distintas de hablar con el mismo Supabase, que
     es como empiezan las inconsistencias.
     ============================================================ */

  async function guardarSuscripcion(suscripcion) {
    const s = suscripcion.toJSON();
    await Nube.pedir(`/rest/v1/${TABLA}`, {
      metodo: 'POST',
      cabeceras: { Prefer: 'resolution=merge-duplicates' },
      cuerpo: {
        endpoint: s.endpoint,
        p256dh: s.keys.p256dh,
        auth: s.keys.auth,
        // Para poder mandarlas a una hora decente sin adivinar el país.
        zona: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Santiago',
        aparato: navigator.userAgent.slice(0, 120),
      },
    });
  }

  async function borrarSuscripcion(endpoint) {
    await Nube.pedir(
      `/rest/v1/${TABLA}?endpoint=eq.${encodeURIComponent(endpoint)}`,
      { metodo: 'DELETE' });
  }

  /**
   * Deja la cola al día: escribe los avisos que corresponden y borra
   * los que dejaron de corresponder.
   *
   * Se llama al encender y cada vez que la app guarda algo. Es barato:
   * son dos o tres filas.
   */
  async function sincronizar() {
    if (!encendidas()) return { escritos: 0, borrados: 0 };
    if (typeof Avisos === 'undefined' || typeof Datos === 'undefined') return null;

    const quiero = Avisos.programar(Datos.obtener(), Datos.hoyISO());

    let yaEstan = [];
    try {
      yaEstan = await Nube.pedir(
        `/rest/v1/${TABLA_COLA}?select=clave,fecha,cuerpo&mandado=is.null`) || [];
    } catch (e) {
      // Sin internet no pasa nada: se reintenta la próxima vez que guarde.
      if (e.sinConexion) return null;
      throw traducir(e);
    }

    const { nuevos, cambiados, sobran } = Avisos.diferencia(yaEstan, quiero);

    // Los que sobran se borran: el mes dejó de estar apretado porque la
    // persona hizo algo al respecto. Mandar ese aviso sería mentirle.
    for (const a of sobran) {
      await Nube.pedir(
        `/rest/v1/${TABLA_COLA}?clave=eq.${encodeURIComponent(a.clave)}&mandado=is.null`,
        { metodo: 'DELETE' });
    }

    const porEscribir = [...nuevos, ...cambiados];
    if (porEscribir.length) {
      await Nube.pedir(`/rest/v1/${TABLA_COLA}`, {
        metodo: 'POST',
        cabeceras: { Prefer: 'resolution=merge-duplicates' },
        cuerpo: porEscribir.map(a => ({
          clave: a.clave, fecha: a.fecha, titulo: a.titulo, cuerpo: a.cuerpo,
        })),
      });
    }
    return { escritos: porEscribir.length, borrados: sobran.length };
  }

  /**
   * Traduce el error de Supabase a algo que se pueda HACER.
   *
   * Devuelve un Error, no un texto, para poder marcarlo. El caso de
   * las tablas que faltan lleva faltanTablas: true, y con eso la
   * pantalla abre la hoja que muestra y copia el SQL.
   *
   * Antes esto decía "el SQL está en AVISOS.md" y ahí se acababa: un
   * archivo del repositorio, imposible de abrir desde el teléfono,
   * que es justo donde sale el mensaje. Un aviso que nombra algo que
   * no puedes alcanzar no es ayuda, es un callejón sin salida.
   */
  function traducir(error) {
    const texto = String((error && error.message) || '');
    if ((error && error.status === 404) || /does not exist|relation/i.test(texto)) {
      const e = new Error(
        'Todavía faltan las dos tablas de las notificaciones en tu Supabase. '
      + 'Es un paso de una sola vez y te lo dejo listo para copiar.');
      e.faltanTablas = true;
      return e;
    }
    return new Error(texto || 'Tu nube no respondió como esperábamos.');
  }

  /**
   * La dirección del SQL Editor de SU proyecto, sacada de la que ya
   * tiene configurada. Así el botón lleva al lugar exacto en vez de
   * a la portada de Supabase a buscarlo.
   */
  function panelDelProyecto() {
    const url = (typeof Nube !== 'undefined' && Nube.direccionDelProyecto()) || '';
    const ref = (url.match(/^https?:\/\/([a-z0-9]+)\.supabase\./i) || [])[1];
    return ref ? `https://supabase.com/dashboard/project/${ref}/sql/new` : '';
  }


  /** Una de prueba, para comprobar que llegan de verdad. */
  async function probar() {
    const registro = await navigator.serviceWorker.ready;
    await registro.showNotification('Así se van a ver', {
      body: 'Cuando marzo venga apretado te voy a avisar con meses de anticipación.',
      icon: 'iconos/icono-192.png',
      badge: 'iconos/icono-192.png',
      tag: 'prueba',
    });
  }

  return {
    revisar, estado, encendidas, encender, apagar, sincronizar, probar,
    esIphone, estaInstalada, panelDelProyecto,
  };
})();
