/* ============================================================
   src/storage/almacenamiento.js
   Leer y escribir en el dispositivo. Nada más.
   No calcula (eso es /src/core) y no dibuja (eso es /src/ui).

   Lo delicado de este archivo es el arranque, porque es el único
   momento en que se pueden perder datos. El orden es siempre:
     1. leer lo que hay
     2. si está viejo, GUARDAR UN RESPALDO
     3. migrar en memoria
     4. escribir el resultado de una sola vez
   Si el paso 4 falla, lo viejo sigue intacto donde estaba.
   ============================================================ */

const Almacenamiento = (() => {

  let estado = null;
  let hayEspacio = true;          // false si lo último no se pudo escribir

  /* Por qué no se está guardando, o '' si todo va bien:
       'espacio'  el navegador no dejó escribir (memoria llena, incógnito)
       'danado'   lo guardado no se pudo leer NI copiar aparte, así que
                  escribir encima lo destruiría
       'ventana'  otra ventana de la app guardó algo que esta no conoce */
  let problema = '';
  const oyentes = [];
  function contarProblema(cual) {
    const cambio = problema !== cual;
    problema = cual;
    hayEspacio = !cual;
    if (cambio) oyentes.forEach(f => { try { f(cual); } catch (e) { console.error(e); } });
  }

  /* El sello: una marca al azar que cambia con cada guardado. Si la que
     está escrita no es la nuestra, guardó otra ventana y lo que tenemos
     en memoria está viejo. Va en su propia llave para poder mirarla sin
     leer los datos enteros. */
  const LLAVE_SELLO = 'mi-bolsillo:sello';
  let miSello = null;

  /* Lo que no se pudo leer se guarda acá, con la hora en el nombre. */
  const PREFIJO_DANADO = 'mi-bolsillo:danado:';

  /* Que paso en el último arranque. La interfaz lo usa para avisar. */
  const arranque = {
    migro: false,
    desde: null,
    hasta: null,
    respaldoGuardado: false,
    danado: false,          // lo guardado no se pudo leer y se partió de cero
    error: '',
  };

  /* ---------- Lectura y escritura crudas ---------- */
  function leerCrudo(llave) {
    try {
      return localStorage.getItem(llave);
    } catch (e) {
      return null;
    }
  }

  function escribirCrudo(llave, texto) {
    try {
      localStorage.setItem(llave, texto);
      return true;
    } catch (e) {
      console.error('No se pudo escribir en este dispositivo.', e);
      return false;
    }
  }

  /* ---------- Guardar ----------

     Guardar es escribir TODO el estado de nuevo: se convierte a texto
     entero y se escribe entero, porque localStorage no sabe cambiar un
     pedacito. Con dos años de movimientos eso son unos 200 KB y unos
     10 milisegundos en un computador; en un teléfono, bastante más.

     Uno no se nota. El problema es anotar de a muchos: leer la cartola
     del banco y anotar 40 movimientos hacía 40 escrituras completas
     seguidas, y la app se quedaba dura mientras tanto. Por eso existe
     `enTanda`: mientras dura, los guardados se juntan en uno solo al
     final. Ver `agregarVarios` en datos.js.                           */

  let tandasAbiertas = 0;
  let quedoSinGuardar = false;

  let cuantosFallos = 0;
  function guardar() {
    const ok = intentarGuardar();
    if (!ok) cuantosFallos++;
    return ok;
  }

  function intentarGuardar() {
    // Dentro de una tanda no se escribe: se anota que hay que hacerlo.
    if (tandasAbiertas > 0) { quedoSinGuardar = true; return true; }

    if (problema === 'danado') return false;
    if (hayOtraVentana()) {
      /* Escribir ahora borraría lo de la otra. No se escribe nada hasta
         ponerse al día, y eso se hace al soltar el hilo: hay operaciones
         que guardan dos veces (un retiro), y ponerse al día en la mitad
         dejaría escrita solo la segunda parte. */
      if (problema !== 'ventana') {
        contarProblema('ventana');
        setTimeout(ponerseAlDia, 0);
      }
      return false;
    }

    // La marca de tiempo va antes de escribir, para que quede guardada
    // junto con el resto. Es lo que le permite a la nube comparar.
    estado.meta.actualizado = new Date().toISOString();
    const ok = escribirCrudo(Esquema.LLAVE, JSON.stringify(estado));
    if (ok) sellar();
    contarProblema(ok ? '' : 'espacio');
    return ok;
  }

  /* Si el sello no cabe se sigue igual: son 20 letras y los datos ya
     están escritos. */
  function sellar() {
    miSello = Esquema.nuevoId();
    if (!escribirCrudo(LLAVE_SELLO, miSello)) miSello = leerCrudo(LLAVE_SELLO);
  }

  const hayOtraVentana = () => leerCrudo(LLAVE_SELLO) !== miSello;

  /** Vuelve a leer lo guardado si otra ventana escribió. true si cambió algo. */
  function ponerseAlDia() {
    if (!estado || problema === 'danado' || !hayOtraVentana()) return false;
    const crudo = leerCrudo(Esquema.LLAVE);
    let leido;
    try { leido = JSON.parse(crudo); } catch (e) { return false; }
    // Si la otra ventana es de una versión más nueva, esta no la entiende:
    // sigue sin escribir hasta que se vuelva a abrir.
    if (!leido || Migraciones.versionDe(leido) !== Esquema.VERSION_ESQUEMA) return false;
    estado = normalizar(leido);
    miSello = leerCrudo(LLAVE_SELLO);
    const perdido = problema === 'ventana';
    contarProblema('');
    alPonerseAlDia.forEach(f => f(perdido));
    return true;
  }
  const alPonerseAlDia = [];

  /**
   * Junta en una sola escritura todos los guardados que pasen adentro.
   * Devuelve lo que devuelva `hacer`.
   *
   * El `finally` no es adorno: si algo revienta a la mitad, igual hay
   * que escribir lo que alcanzó a cambiar. Perder la mitad de una
   * cartola importada por un error en la fila 30 sería peor que el
   * error mismo. Y anida bien, por si una tanda llama a otra.
   */
  function enTanda(hacer) {
    tandasAbiertas++;
    try {
      return hacer();
    } finally {
      tandasAbiertas--;
      if (tandasAbiertas === 0 && quedoSinGuardar) {
        quedoSinGuardar = false;
        guardar();
      }
    }
  }

  const obtener = () => estado;
  const puedeGuardar = () => hayEspacio;
  const estadoDelArranque = () => ({ ...arranque });

  /* ---------- Arranque ---------- */
  function cargar() {
    miSello = leerCrudo(LLAVE_SELLO);
    // 1. Buscamos primero la llave actual; si no está, la del esquema 1.
    let crudo = leerCrudo(Esquema.LLAVE);
    let veniaDeLlaveVieja = false;

    if (!crudo) {
      crudo = leerCrudo(Esquema.LLAVE_VIEJA);
      veniaDeLlaveVieja = Boolean(crudo);
    }

    // 2. Instalación nueva: estado limpio con su cuenta por defecto.
    if (!crudo) {
      estado = Esquema.estadoNuevo();
      estado.cuentas = [Esquema.cuentaPorDefecto()];
      guardar();
      return estado;
    }

    // 3. Leemos. Si el JSON está roto NO borramos nada: el texto se copia
    //    aparte ANTES de partir de cero, porque lo primero que se anote va
    //    a escribir encima. Si la copia no cabe, no se escribe nada.
    let guardado;
    try {
      guardado = JSON.parse(crudo);
      if (!guardado || typeof guardado !== 'object' || Array.isArray(guardado)) throw new Error('No es un estado.');
    } catch (e) {
      console.error('Los datos guardados no se pudieron leer.', e);
      const aparte = escribirCrudo(PREFIJO_DANADO + Date.now(), crudo);
      arranque.error = aparte ? '' : 'No pudimos leer tus datos guardados y tampoco apartarlos. '
        + 'No los tocamos, así que por ahora no se guarda nada de lo que anotes.';
      estado = Esquema.estadoNuevo();
      estado.cuentas = [Esquema.cuentaPorDefecto()];
      arranque.danado = true;
      if (aparte) guardar(); else contarProblema('danado');
      return estado;
    }

    // 4. Si hay que migrar, primero el respaldo. Siempre, sin excepción.
    const version = Migraciones.versionDe(guardado);
    if (version !== Esquema.VERSION_ESQUEMA) {
      arranque.respaldoGuardado = escribirCrudo(Esquema.LLAVE_RESPALDO, crudo);

      if (!arranque.respaldoGuardado) {
        // Sin respaldo no migramos. Preferimos una app que no arranca
        // a una app que arranca habiendo perdido los datos de alguien.
        arranque.error = 'No pudimos guardar una copia de seguridad antes de actualizar tus datos, '
          + 'así que no los tocamos. Libera espacio en el navegador y vuelve a abrir la app.';
        estado = normalizar(guardado);
        return estado;
      }

      try {
        const r = Migraciones.aplicar(guardado);
        estado = normalizar(r.estado);
        arranque.migro = r.migro;
        arranque.desde = r.desde;
        arranque.hasta = r.hasta;
        guardar();                       // se escribe entero, de una sola vez
        if (veniaDeLlaveVieja) {
          // La llave antigua se deja donde está hasta la próxima apertura:
          // si algo salió mal, todavía se puede recuperar a mano.
        }
      } catch (e) {
        console.error('Fallo la migración.', e);
        arranque.error = e.message || 'No pudimos actualizar el formato de tus datos.';
        estado = normalizar(guardado);
        // Sigue siendo de la versión que era: sin esto quedaría marcado
        // como nuevo y nunca más se intentaría actualizar.
        estado.meta.schemaVersion = version;
      }
      return estado;
    }

    estado = normalizar(guardado);
    return estado;
  }

  /**
   * Rellena las llaves que falten sin pisar las que vienen.
   * Es un cinturón de seguridad, no un reemplazo de las migraciones:
   * aquí solo se agregan cajones vacíos, nunca se transforma nada.
   */
  function normalizar(entrante) {
    const base = Esquema.estadoNuevo();
    const salida = {
      ...base,
      ...entrante,
      meta:    { ...base.meta,    ...(entrante.meta || {}) },
      ajustes: { ...base.ajustes, ...(entrante.ajustes || {}) },
    };
    for (const lista of LISTAS) {
      if (!Array.isArray(salida[lista])) salida[lista] = [];
    }
    /* Un elemento vacío en cualquiera de estas listas botaba la app al
       abrirla, para siempre. Se saca, y lo demás se conserva. */
    salida.negocio = { ...base.negocio, ...objeto(entrante.negocio) };
    for (const parte of ['perfil', 'ajustes']) {
      salida.negocio[parte] = { ...base.negocio[parte], ...objeto(salida.negocio[parte]) };
    }
    for (const lista of LISTAS_DEL_NEGOCIO()) {
      if (!Array.isArray(salida.negocio[lista])) salida.negocio[lista] = [];
    }
    sacarVacios(salida);
    // Los topes son montos: se dibujan dentro de value="..." y su llave
    // es una categoría, así que nada más puede entrar acá.
    salida.presupuestos = Object.fromEntries(Object.entries(objeto(entrante.presupuestos))
      .map(([k, v]) => [k.replace(ID_SEGURO, '').slice(0, 80), Dinero.entero(v)])
      .filter(([k, v]) => k && v > 0));

    // Nadie puede quedarse sin ninguna cuenta: los movimientos quedarían sueltos.
    if (!salida.cuentas.length) salida.cuentas = [Esquema.cuentaPorDefecto()];
    // Cinturón de seguridad del esquema 3: la pantalla recorre esta lista sin
    // preguntar si existe, y un movimiento que llegue de la nube desde una app
    // más vieja no la trae.
    for (const m of salida.movimientos) {
      if (!Array.isArray(m.adjuntos)) m.adjuntos = [];
    }
    quitarPeligros(salida);
    return salida;
  }

  const objeto = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const LISTAS = ['cuentas', 'movimientos', 'compromisos',
    'ingresosPrevistos', 'estacionales', 'simulaciones', 'metas'];
  const LISTAS_DEL_NEGOCIO = () => {
    const n = Esquema.negocioNuevo();
    return Object.keys(n).filter(k => Array.isArray(n[k]));
  };

  /** Saca los null de todas las listas, a cualquier profundidad. */
  function sacarVacios(nodo, profundidad = 0) {
    if (!nodo || typeof nodo !== 'object' || profundidad > 12) return;
    for (const clave of Object.keys(nodo)) {
      if (Array.isArray(nodo[clave])) nodo[clave] = nodo[clave].filter(x => x !== null && x !== undefined);
      sacarVacios(nodo[clave], profundidad + 1);
    }
  }

  /**
   * ¿Está entera una copia que se va a restaurar? Se revisa ANTES de
   * reemplazar nada. Al abrir la app se perdona (normalizar arregla lo
   * que puede), pero acá todavía hay datos buenos que cuidar.
   */
  function estaEntera(e) {
    const buena = l => l === undefined
      || (Array.isArray(l) && l.every(x => x && typeof x === 'object' && !Array.isArray(x) && x.id));
    const n = e.negocio;
    if (!LISTAS.every(k => buena(e[k]))) return false;
    if (n === undefined || n === null) return true;
    if (typeof n !== 'object' || Array.isArray(n)) return false;
    if (!LISTAS_DEL_NEGOCIO().every(k => buena(n[k]))) return false;
    // Lo que va adentro de cada registro.
    const adentro = (l, campos) => (l || []).every(x => campos.every(c => x[c] === undefined || x[c] === null
      || (Array.isArray(x[c]) && x[c].every(y => y && typeof y === 'object'))));
    return adentro(e.movimientos, ['adjuntos'])
      && adentro(n.ventas, ['lineas', 'adjuntos', 'abonos'])
      && adentro(n.cotizaciones, ['lineas'])
      && adentro(n.compras, ['adjuntos'])
      && adentro(n.productos, ['variantes']);
  }

  /* ---------- Que un archivo no pueda meter código ----------

     Un respaldo `.json` puede venir de cualquier parte: alguien te lo
     manda "para que veas cómo lo llevo", o lo editaron a mano. La
     pantalla pone los ids, los íconos y los colores dentro del HTML,
     así que un id como  x"><img src=x onerror=...>  ejecutaría
     código con acceso a tus datos y a tu sesión de la nube.

     Por eso, todo lo que entra (respaldo, nube o este mismo teléfono)
     pasa por acá. No se toca lo que escribiste tú —nombres, notas,
     descripciones— porque eso la pantalla ya lo escapa al dibujarlo.
     Solo se limpian los campos que son del programa y que nunca
     llevan comillas ni signos < >.  */

  // Letras, números y  _ . : - / +  (la barra y el más son por el tipo
  // de archivo de los adjuntos, como "image/svg+xml").
  const ID_SEGURO = /[^A-Za-z0-9_.:\/+-]/g;
  // `categoria` NO va acá: en el negocio es texto libre ("Poleras & más").
  const ES_CAMPO_DE_PROGRAMA = clave =>
    clave === 'id' || /Id$/.test(clave) || clave === 'clave'
    || clave === 'tipo' || clave === 'estado'
    || clave === 'medioPago' || clave === 'clase' || clave === 'nivel'
    // El tipo de documento de una venta o compra (esquema 8): boleta,
    // factura o sin_documento. Es un nombre del programa, no texto libre.
    || clave === 'documento' || clave === 'documentoHabitual'
    // La acción de una entrada de la bitácora (esquema 9): crear, anular…
    || clave === 'accion'
    // El mes ('AAAA-MM') y la huella (hexadecimal) de un envío (esquema 10).
    || clave === 'periodo' || clave === 'huella'
    // A qué apunta un pendiente del contador (esquema 11): 'venta' o 'compra'.
    || clave === 'cual'
    // El costeo (esquema 12): nombres del programa, nunca texto libre.
    // 'unidad' NO va: en los productos es texto libre ("bandeja").
    || clave === 'claseCosto' || clave === 'comportamiento' || clave === 'unidadCompra'
    || clave === 'modo' || clave === 'rolCosto' || clave === 'pago' || clave === 'baseCif';
  const COLOR_SEGURO = /^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\))$/i;
  // Montos y fechas van dentro de value="..." en los formularios. Uno de
  // verdad nunca trae comillas ni < >, así que quitárselas no cambia nada.
  // "iva" cubre ivaFactura, el IVA escrito de una factura de compra.
  const ES_MONTO_O_FECHA = clave =>
    /^(monto|precio|costo|saldo|sueldo|descuento|cantidad|objetivo|ahorrado|pagado|interes|iva|stock|folio|dia|fecha|momento|resuelto|hasta|desde|valida|valor|merma|horas|margen)/i
      .test(clave);

  function quitarPeligros(nodo, profundidad = 0) {
    if (!nodo || typeof nodo !== 'object' || profundidad > 12) return;
    for (const clave of Object.keys(nodo)) {
      const valor = nodo[clave];
      if (valor && typeof valor === 'object') {
        quitarPeligros(valor, profundidad + 1);
      } else if (typeof valor === 'string') {
        if (ES_CAMPO_DE_PROGRAMA(clave)) {
          nodo[clave] = valor.replace(ID_SEGURO, '').slice(0, 80);
        } else if (clave === 'icono' || clave === 'emoji') {
          nodo[clave] = valor.replace(/[<>"'&`=]/g, '').slice(0, 16);
        } else if (clave === 'color' && !COLOR_SEGURO.test(valor)) {
          nodo[clave] = '';
        } else if (ES_MONTO_O_FECHA(clave)) {
          nodo[clave] = valor.replace(/[<>"'`&]/g, '');
        }
      }
    }
  }

  /* ---------- Copia de seguridad ---------- */
  function exportar() {
    return JSON.stringify(estado, null, 2);
  }

  /** El respaldo automático que se guardo antes de migrar, o null. */
  const respaldoPrevio = () => leerCrudo(Esquema.LLAVE_RESPALDO);

  /**
   * Restaura un archivo. Válida antes de tocar nada y lo pasa por la
   * misma cadena de migraciones que los datos locales, para que un
   * respaldo de hace seis meses entre igual de bien que uno de ayer.
   */
  function importar(textoJson) {
    let entrante;
    try {
      entrante = JSON.parse(textoJson);
    } catch (e) {
      throw new Error('Ese archivo no es un respaldo de Mes Listo.');
    }
    if (!entrante || typeof entrante !== 'object' || Array.isArray(entrante)) {
      throw new Error('Ese archivo no es un respaldo de Mes Listo.');
    }
    if (!Array.isArray(entrante.movimientos)) {
      throw new Error('Ese archivo no tiene la lista de movimientos, así que no es un respaldo válido.');
    }

    const r = Migraciones.aplicar(entrante);   // tira error si viene del futuro
    if (!estaEntera(r.estado)) {
      throw new Error('Esa copia viene dañada, así que no cambiamos nada. Prueba con otra copia.');
    }
    // Si no se puede guardar, se vuelve a lo que había: quedar mostrando
    // la copia nueva con la antigua escrita sería mentirle a la persona.
    const antes = estado;
    estado = normalizar(r.estado);
    if (!guardar()) {
      estado = antes;
      throw new Error('No pudimos guardar esa copia en este teléfono, así que no cambiamos nada.');
    }
    return { estado, migro: r.migro, desde: r.desde };
  }

  function borrarTodo() {
    // Primero lo apartado: libera espacio y destraba el guardado.
    olvidarDanados();
    try { localStorage.removeItem(LLAVE_SELLO); } catch (e) { /* da lo mismo */ }
    miSello = null;
    contarProblema('');
    estado = Esquema.estadoNuevo();
    estado.cuentas = [Esquema.cuentaPorDefecto()];
    guardar();
    try {
      localStorage.removeItem(Esquema.LLAVE_VIEJA);
      localStorage.removeItem(Esquema.LLAVE_RESPALDO);
    } catch (e) { /* si no se puede, tampoco es grave */ }
    return estado;
  }

  /* ---------- Lo que no se pudo leer ---------- */
  function llavesDanadas() {
    try { return Object.keys(localStorage).filter(k => k.startsWith(PREFIJO_DANADO)).sort(); }
    catch (e) { return []; }
  }
  /** El texto apartado, para poder descargarlo. '' si no hay. */
  const textoDanado = () => (problema === 'danado'
    ? leerCrudo(Esquema.LLAVE) || ''
    : llavesDanadas().map(leerCrudo).join('\n\n'));
  const hayDanados = () => problema === 'danado' || llavesDanadas().length > 0;
  function olvidarDanados() {
    if (problema === 'danado') {
      try { localStorage.removeItem(Esquema.LLAVE); } catch (e) { /* da lo mismo */ }
      problema = 'soltado';           // para que el aviso se entere del cambio
      contarProblema('');
      guardar();
    }
    for (const k of llavesDanadas()) { try { localStorage.removeItem(k); } catch (e) { /* da lo mismo */ } }
  }

  /** Deja constancia de que el usuario descargo una copia. */
  function marcarRespaldo() {
    estado.meta.ultimoRespaldo = Fechas.hoyISO();
    // Con la memoria llena esto no se puede escribir, pero la copia SÍ se
    // descargó: no cuenta como algo que la persona haya perdido.
    intentarGuardar();
  }

  return {
    LLAVE_SELLO,
    problema: () => problema,
    fallos: () => cuantosFallos,
    alHaberProblema: f => { oyentes.push(f); },
    alPonerseAlDia: f => { alPonerseAlDia.push(f); },
    ponerseAlDia, hayDanados, textoDanado, olvidarDanados,
    cargar, guardar, enTanda, obtener, puedeGuardar, estadoDelArranque,
    exportar, importar, borrarTodo, respaldoPrevio, marcarRespaldo,
  };
})();
