/* ============================================================
   src/cargador.js
   Trae pedazos de la app recién cuando hacen falta.

   Por qué existe. La app no tiene compilador: son archivos sueltos
   que el navegador baja y lee uno por uno al arrancar. Cuando eran
   diez daba lo mismo. Ya son treinta y cinco, y entre todos pesan
   más de 700 KB que el teléfono tiene que leer ENTEROS antes de
   poder dibujar el primer número en pantalla.

   Y buena parte de eso casi nadie lo usa el primer minuto: la
   pestaña Negocio viene apagada de fábrica, el catálogo y los
   reportes son suyos, la planilla de Excel solo se arma cuando la
   pides, y el lector de pantallazos solo cuando subes uno.

   Así que esos pedazos ya no vienen en el arranque: se piden al
   tocarlos, una sola vez, y quedan puestos para el resto de la
   sesión. El ayudante (sw.js) ya los tiene guardados en el
   teléfono desde la instalación, así que llegan al tiro y también
   sin internet.

   REGLAS PARA NO ROMPERLO
   1. Lo que se pida acá NO puede estar también en index.html, o se
      lee dos veces.
   2. Lo que se pida acá SÍ tiene que seguir en la lista de sw.js, o
      deja de funcionar sin internet.
   3. Quien use uno de estos módulos lo espera primero:
        await Cargador.traer('negocio');
      y nunca da por hecho que la variable global ya existe.
   ============================================================ */

const Cargador = (() => {

  /* Cada grupo es lo que hace falta para que una pantalla funcione,
     en el orden en que se escribiría a mano en el index.
     El CSS va primero para que la pantalla no aparezca sin estilo. */
  const GRUPOS = {
    // La pestaña Negocio entera: su pantalla, el catálogo y los reportes.
    negocio: [
      'src/ui/negocio.css',
      // El IVA del resumen para el contador (Fase F). Antes de reportes.js, que lo usa.
      'src/core/iva.js',
      'src/core/costeo.js',
      // Mes contra mes, qué deja más y qué mejorar. Usa costeo.js.
      'src/core/crecimiento.js',
      // Los nombres y el LEEME del paquete del contador (G3).
      'src/core/paquete.js',
      // La huella del cierre de mes (G4).
      'src/core/cierre.js',
      'src/ui/reportes.js',
      'src/ui/crecimiento.js',
      'src/ui/catalogo.js',
      'src/datos-costeo.js',
      'src/ui/costeo.js',
      // La suscripción mensual (PAGOS.md): la regla, el servidor y la hoja.
      'src/core/suscripcion.js',
      'src/storage/suscripcion.js',
      'src/ui/robots.js',
      'src/ui/suscripcion.js',
      'src/ui/negocio.js',
    ],
    /* El anuncio del Negocio en Inicio. Se pide después de dibujar la
       primera pantalla, y solo si el cobro está encendido. Comparte dos
       archivos con el grupo negocio; el cargador los pide una vez. */
    anuncio: [
      'src/core/suscripcion.js',
      'src/storage/suscripcion.js',
      'src/ui/anuncio.js',
    ],
    // Recortar y aclarar una foto. Lo usan el perfil y los productos.
    fotos: ['src/ui/fotos.js'],
    // Armar el .xlsx de verdad, con sus gráficos.
    excel: ['src/ui/excel.js'],
    // Leer las letras de un pantallazo. Este además baja su propio motor.
    ocr: ['src/ui/ocr.js'],
    // La copia completa, con fotos y archivos. excel.js arma el .zip.
    copia: ['src/ui/excel.js', 'src/core/copia.js', 'src/ui/copia.js'],
  };

  /* ARCHIVO -> la promesa de que ya está puesto. La cuenta se lleva por
     archivo y no por grupo a propósito: si un día dos grupos comparten
     uno, se pide UNA vez. Leer dos veces el mismo archivo no es solo
     lento, revienta: `const UiFotos = ...` la segunda vez es un error
     de "ya está declarado" y se lleva la pantalla entera.

     Y se guarda la promesa, no un simple sí/no, para que dos toques
     seguidos no lo pidan dos veces: el segundo se cuelga del primero. */
  const pedidos = new Map();

  function traerUno(ruta) {
    if (pedidos.has(ruta)) return pedidos.get(ruta);
    const promesa = ponerEnLaPagina(ruta)
      .catch(error => { pedidos.delete(ruta); throw error; });
    pedidos.set(ruta, promesa);
    return promesa;
  }

  function ponerEnLaPagina(ruta) {
    return new Promise((listo, falla) => {
      if (ruta.endsWith('.css')) {
        const hoja = document.createElement('link');
        hoja.rel = 'stylesheet';
        hoja.href = ruta;
        hoja.onload = () => listo();
        // Que falte el estilo no puede dejar la pantalla sin abrir:
        // se ve fea, pero se ve.
        hoja.onerror = () => listo();
        document.head.appendChild(hoja);
        return;
      }

      const guion = document.createElement('script');
      guion.src = ruta;
      /* async = false es la pieza que no es obvia: un <script> que se
         agrega desde JavaScript se ejecuta apenas llega, sin respetar
         el orden. Con esto el navegador los baja todos en paralelo
         pero los ejecuta en el orden en que se pidieron, que es lo
         que necesitan los que se llaman entre ellos. */
      guion.async = false;
      guion.onload = () => listo();
      guion.onerror = () => falla(new Error('No se pudo cargar ' + ruta));
      document.head.appendChild(guion);
    });
  }

  /**
   * Deja puesto un grupo y avisa cuando está listo.
   * Si falla, se olvida el intento para que el siguiente toque vuelva a
   * probar: quedarse pegado en "no se pudo" para siempre por un
   * parpadeo de la conexión sería peor que reintentar.
   */
  function traer(nombre) {
    const archivos = GRUPOS[nombre];
    if (!archivos) return Promise.reject(new Error('Grupo desconocido: ' + nombre));
    return Promise.all(archivos.map(traerUno));
  }

  /** ¿Está ya puesto todo este grupo? Sirve para no mostrar "cargando" de más. */
  const yaEsta = nombre => (GRUPOS[nombre] || []).every(a => pedidos.has(a));

  return { traer, yaEsta, GRUPOS };
})();
