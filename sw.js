/* ============================================================
   sw.js - "Service Worker"
   Es un ayudante que corre en segundo plano y guarda una copia
   de la app en el celular. Gracias a el, Mes Listo abre aunque
   estes sin internet.

   IMPORTANTE: cuando cambies archivos, sube el número de VERSIÓN.
   Así el celular sabe que tiene que bajar la versión nueva.
   ============================================================ */

const VERSION = 'mi-bolsillo-v103';

const ARCHIVOS = [
  './',
  './index.html',
  './src/ui/estilos.css',
  './src/ui/sueldo.css',
  './src/ui/voz.css',
  './src/ui/negocio.css',
  './src/cargador.js',
  './src/config-nube.js',
  './src/data/categorias.js',
  './src/data/tecnicas.js',
  './src/data/pistas.js',
  './src/data/estacionales.js',
  './src/data/feriados.js',
  './src/core/fechas.js',
  './src/core/dinero.js',
  './src/core/calculos.js',
  './src/core/sugerencias.js',
  './src/core/lector.js',
  './src/core/sueldo.js',
  './src/core/fechas-sii.js',
  './src/core/avisos.js',
  './src/core/voz.js',
  './src/core/negocio.js',
  './src/core/bitacora.js',
  './src/core/iva.js',
  './src/core/costeo.js',
  './src/core/crecimiento.js',
  './src/core/paquete.js',
  './src/core/cierre.js',
  './src/core/copia.js',
  './src/core/respaldo.js',
  './src/storage/esquema.js',
  './src/storage/migraciones.js',
  './src/storage/almacenamiento.js',
  './src/storage/adjuntos.js',
  './src/storage/nube.js',
  './src/storage/avisos.js',

  /* El SQL de las notificaciones. Va acá porque la hoja que lo
     muestra lo baja de este archivo, y sin cache esa hoja se queda
     en blanco justo cuando la conexión anda mal, que es cuando más
     rabia da. Son 5 KB. */
  './supabase/avisos.sql',
  './src/datos.js',
  './src/datos-negocio.js',
  './src/datos-costeo.js',
  './src/ui/iconos.js',
  './src/ui/capas.js',
  './src/ui/dialogos.js',
  './src/ui/cuidado.js',
  './src/ui/archivos.js',
  './src/ui/excel.js',
  './src/ui/copia.js',
  './src/ui/graficos.js',
  './src/ui/voz.js',
  './src/ui/ocr.js',
  './src/ui/sueldo.js',
  './src/ui/fotos.js',
  './src/ui/catalogo.js',
  './src/ui/reportes.js',
  './src/ui/crecimiento.js',
  './src/ui/costeo.js',
  './src/ui/negocio.js',
  './src/ui/app.js',
  './manifest.json',

  /* La letra de la marca. Un solo archivo "variable" trae todos los
     gruesos (del 200 al 1000), así que no hacen falta tres. */
  './fuentes/nunito.woff2',
  './iconos/iconos.svg',
  './iconos/zorro.svg',
  './iconos/icono-192.png',
  './iconos/icono-512.png',
];

// 1. Al instalar: guardamos una copia de todo
//
// El "cache: 'reload'" de acá abajo no es un adorno, y costó encontrarlo:
// cache.addAll() pide los archivos pasando por la caché normal del
// navegador, y GitHub Pages los manda con "max-age=600". O sea que
// durante diez minutos después de publicar, el ayudante guarda la
// versión NUEVA bajo el nombre nuevo... con el contenido VIEJO adentro.
// Subir la VERSIÓN de arriba no sirve de nada si pasa eso: el celular
// se queda con el diseño anterior y no hay forma de darse cuenta.
// Con 'reload' cada archivo se pide de nuevo al servidor, sin atajos.
//
// Y va todo o nada. Si un archivo no llega, esta versión NO se instala:
// el teléfono sigue con la anterior completa y lo vuelve a intentar la
// próxima vez. Antes se instalaba con lo que hubiera alcanzado a bajar y
// se borraba la anterior, y sin internet la app no abría.
self.addEventListener('install', evento => {
  evento.waitUntil(
    caches.open(VERSION)
      .then(cache => Promise.all(ARCHIVOS.map(archivo =>
        bajar(archivo).catch(() => bajar(archivo))      // un segundo intento
          .then(respuesta => cache.put(archivo, sinRedireccion(respuesta)))
      )))
      .then(() => self.skipWaiting())
      .catch(error => caches.delete(VERSION).then(() => { throw error; }))
  );
});

async function bajar(archivo) {
  const respuesta = await fetch(new Request(archivo, { cache: 'reload' }));
  if (!respuesta.ok) throw new Error(archivo + ' respondió ' + respuesta.status);
  return respuesta;
}

/* Cloudflare redirige /index.html a /. El navegador se niega a abrir una
   página con una copia que quedó marcada como redirigida, y la app
   instalada parte justo en index.html: sin internet no abriría. Con esto
   se guarda el mismo contenido sin la marca. */
function sinRedireccion(respuesta) {
  if (!respuesta.redirected) return respuesta;
  return new Response(respuesta.body, { status: respuesta.status, headers: respuesta.headers });
}

// 2. Al activarse: borramos las copias viejas
//
// Menos la del lector de texto. Ese pesa varios megas, no cambia entre
// versiones de la app y la persona ya lo bajó una vez: borrarlo cada
// vez que publicamos un arreglo de una línea sería hacerle gastar
// cinco megas de datos por nada.
self.addEventListener('activate', evento => {
  evento.waitUntil(
    caches.keys()
      .then(nombres => Promise.all(
        nombres
          .filter(n => n !== VERSION && n !== CACHE_LECTOR)
          .map(n => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

// 3. Al pedir un archivo: primero la copia guardada, y si no está, la red.
//
//    Antes era al revés, y con una señal que no responde (el metro, un
//    subterráneo) la app se quedaba esperando con todo ya guardado. Así
//    además todos los archivos son de la misma versión.
//
//    La versión nueva llega igual: el navegador revisa este archivo cada
//    vez que se abre la app y, si cambió, la baja por detrás. Se ve la
//    SIGUIENTE vez que se abre. Por eso subir VERSION es obligatorio.
//
//    En el computador de quien programa va primero la red, para ver los
//    cambios al tiro.
const PROBANDO = ['localhost', '127.0.0.1'].includes(self.location.hostname)
  && !new URL(self.location.href).searchParams.has('como-publicada');
self.addEventListener('fetch', evento => {
  if (evento.request.method !== 'GET') return;

  // SOLO nos hacemos cargo de los archivos de la app.
  //
  // Esto no es un detalle: cuando este ayudante atendía TODO, también
  // atendía las consultas a la nube y las respondía con una copia
  // guardada. La app entonces creía que la nube estaba vacía y le
  // pasaba por encima con los datos de este teléfono. Todo lo que no
  // sea de nuestro propio sitio pasa derecho al navegador.
  const url = new URL(evento.request.url);

  // ÚNICA excepción a la regla de arriba, y es deliberada: el lector de
  // texto (Tesseract) vive en un CDN y pesa varios megas. Sin guardarlo,
  // cada pantallazo del banco volvería a bajarlo.
  //
  // Es seguro porque son SOLO archivos de programa, iguales para todo
  // el mundo, que nunca llevan datos de nadie. Lo que esta guarda
  // protege —que las consultas a la nube NO se respondan con copias
  // viejas— sigue intacto: cualquier otro origen pasa derecho.
  if (url.origin !== self.location.origin) {
    if (esDelLectorDeTexto(url)) return evento.respondWith(deLaCopiaPrimero(evento.request));
    return;
  }

  evento.respondWith(PROBANDO ? redPrimero(evento.request) : copiaPrimero(evento.request));
});

/* Abrir la app con una marca en la dirección (?accion=gasto) es abrir la
   misma página: para eso la marca se ignora. */
const guardado = peticion => caches.open(VERSION)
  .then(cache => cache.match(peticion, { ignoreSearch: peticion.mode === 'navigate' }));

function copiaPrimero(peticion) {
  return guardado(peticion).then(copia => copia
    // './' y no './index.html': Cloudflare redirige /index.html a /, y el
    // navegador no acepta una copia redirigida para abrir una página.
    || fetch(peticion).catch(error => {
      if (peticion.mode !== 'navigate') throw error;
      return caches.match('./');
    }));
}

function redPrimero(peticion) {
  return fetch(peticion)
      .then(respuesta => {
        // una respuesta con error no merece quedar guardada
        if (respuesta && respuesta.ok) {
          const copia = respuesta.clone();
          caches.open(VERSION).then(cache => cache.put(peticion, copia));
        }
        return respuesta;
      })
      .catch(() => guardado(peticion).then(r => r || caches.match('./')));
}

/* ============================================================
   El lector de texto (OCR)

   Vive en un CDN y pesa varios megas entre el motor y el idioma.
   Se guarda con nombre propio y NO se borra al cambiar de versión
   de la app: subir la VERSION de arriba no tiene por qué obligar
   a la persona a bajar cinco megas de nuevo.

   Solo se aceptan estos dos dominios y nada más. Si mañana el
   lector cambia de casa, hay que tocar esta lista a mano, a
   propósito: una lista abierta acá sería una puerta abierta.
   ============================================================ */

const CACHE_LECTOR = 'mi-bolsillo-lector-v1';

const CASAS_DEL_LECTOR = [
  'cdn.jsdelivr.net',            // la librería y su motor
  'tessdata.projectnaptha.com',  // los idiomas
];

function esDelLectorDeTexto(url) {
  if (!CASAS_DEL_LECTOR.includes(url.hostname)) return false;
  // Y dentro de esos dominios, solo lo del lector.
  return /tesseract|tessdata/i.test(url.pathname);
}

/**
 * Primero la copia guardada; si no está, se baja y se guarda.
 * Al revés del resto de la app, que va primero a la red: estos
 * archivos no cambian nunca dentro de una misma versión, así que
 * preguntarle a internet cada vez solo haría esperar a la persona.
 */
function deLaCopiaPrimero(peticion) {
  return caches.open(CACHE_LECTOR).then(cache =>
    cache.match(peticion).then(copia => {
      // Una copia 'opaque' de antes no sirve si ahora se pide comprobando
      // que el archivo sea el original (integrity, en ui/ocr.js).
      if (copia && !(copia.type === 'opaque' && peticion.mode === 'cors')) return copia;
      return fetch(peticion).then(respuesta => {
        // 'opaque' es lo que devuelve un CDN sin CORS: se puede
        // guardar y servir, aunque no se pueda mirar por dentro.
        if (respuesta && (respuesta.ok || respuesta.type === 'opaque')) {
          cache.put(peticion, respuesta.clone());
        }
        return respuesta;
      });
    })
  );
}

/* ============================================================
   LAS NOTIFICACIONES

   El ayudante es lo único que sigue vivo cuando la app está
   cerrada, así que las notificaciones tienen que llegar acá.

   Ojo con algo que no es evidente: el servidor manda el texto YA
   ESCRITO. Acá no se calcula nada. Quien decide qué decir es
   src/core/avisos.js, en el teléfono, con los datos de la
   persona; el servidor solo reparte. Así el motor del sueldo
   libre existe una sola vez.
   ============================================================ */

self.addEventListener('push', evento => {
  let aviso = {};
  try { aviso = evento.data ? evento.data.json() : {}; } catch (e) { aviso = {}; }

  const titulo = aviso.titulo || 'Mes Listo';
  const opciones = {
    body: aviso.cuerpo || '',
    icon: './iconos/icono-192.png',
    badge: './iconos/icono-192.png',
    lang: 'es-CL',
    // 'tag' hace que un aviso del mismo mes reemplace al anterior en
    // vez de apilarse. Tres notificaciones diciendo lo mismo sobre
    // marzo es la forma más rápida de que las silencien.
    tag: aviso.clave || 'mi-bolsillo',
    renotify: true,
    data: { url: aviso.url || './', clave: aviso.clave || '' },
  };

  // waitUntil es obligatorio: sin él, el navegador puede apagar el
  // ayudante antes de que alcance a dibujar la notificación, y el
  // sistema muestra una genérica de "esta app envió algo".
  evento.waitUntil(self.registration.showNotification(titulo, opciones));
});

/* Al tocarla se abre la app. Si ya estaba abierta se trae al frente
   en vez de abrir una segunda: dos copias de la misma app cada una
   con sus datos a medio cargar es peor que no abrir nada. */
self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  const destino = new URL((evento.notification.data || {}).url || './', self.location.href).href;

  evento.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ventanas => {
      for (const v of ventanas) {
        if (v.url.startsWith(self.location.origin) && 'focus' in v) return v.focus();
      }
      return self.clients.openWindow(destino);
    })
  );
});
