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
  let hayEspacio = true;          // false si el navegador nos bloqueo la escritura

  /* Que paso en el último arranque. La interfaz lo usa para avisar. */
  const arranque = {
    migro: false,
    desde: null,
    hasta: null,
    respaldoGuardado: false,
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
      hayEspacio = false;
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

  function guardar() {
    // Dentro de una tanda no se escribe: se anota que hay que hacerlo.
    if (tandasAbiertas > 0) { quedoSinGuardar = true; return hayEspacio; }

    // La marca de tiempo va antes de escribir, para que quede guardada
    // junto con el resto. Es lo que le permite a la nube comparar.
    estado.meta.actualizado = new Date().toISOString();
    const ok = escribirCrudo(Esquema.LLAVE, JSON.stringify(estado));
    if (!ok) {
      arranque.error = 'No pudimos guardar en este dispositivo. '
        + 'Suele pasar en modo incógnito o cuando la memoria del navegador está llena. '
        + 'Descarga una copia de seguridad antes de cerrar.';
    }
    return ok;
  }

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

    // 3. Leemos. Si el JSON está roto NO borramos nada: dejamos el texto
    //    donde está para poder rescatarlo a mano y partimos de cero.
    let guardado;
    try {
      guardado = JSON.parse(crudo);
    } catch (e) {
      console.error('Los datos guardados no se pudieron leer.', e);
      arranque.error = 'No pudimos leer tus datos guardados. '
        + 'No los borramos: siguen en este dispositivo. Escríbenos antes de anotar cosas nuevas.';
      estado = Esquema.estadoNuevo();
      estado.cuentas = [Esquema.cuentaPorDefecto()];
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
      presupuestos: { ...(entrante.presupuestos || {}) },
    };
    for (const lista of ['cuentas', 'movimientos', 'compromisos',
                         'ingresosPrevistos', 'estacionales', 'simulaciones', 'metas']) {
      if (!Array.isArray(salida[lista])) salida[lista] = [];
    }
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
      throw new Error('Ese archivo no es un respaldo de Mi Bolsillo.');
    }
    if (!entrante || typeof entrante !== 'object' || Array.isArray(entrante)) {
      throw new Error('Ese archivo no es un respaldo de Mi Bolsillo.');
    }
    if (!Array.isArray(entrante.movimientos)) {
      throw new Error('Ese archivo no tiene la lista de movimientos, así que no es un respaldo válido.');
    }

    const r = Migraciones.aplicar(entrante);   // tira error si viene del futuro
    estado = normalizar(r.estado);
    guardar();
    return { estado, migro: r.migro, desde: r.desde };
  }

  function borrarTodo() {
    estado = Esquema.estadoNuevo();
    estado.cuentas = [Esquema.cuentaPorDefecto()];
    guardar();
    try {
      localStorage.removeItem(Esquema.LLAVE_VIEJA);
      localStorage.removeItem(Esquema.LLAVE_RESPALDO);
    } catch (e) { /* si no se puede, tampoco es grave */ }
    return estado;
  }

  /** Deja constancia de que el usuario descargo una copia. */
  function marcarRespaldo() {
    estado.meta.ultimoRespaldo = Fechas.hoyISO();
    guardar();
  }

  return {
    cargar, guardar, enTanda, obtener, puedeGuardar, estadoDelArranque,
    exportar, importar, borrarTodo, respaldoPrevio, marcarRespaldo,
  };
})();
