/* ============================================================
   src/core/bitacora.js
   La bitácora del negocio: el registro de todo lo que cambió.

   Es la regla 19 de CLAUDE.md hecha código: nada del negocio se
   borra; se anula con un motivo, y queda anotado. Un registro que
   se puede borrar sin dejar rastro es un registro en el que el
   contador no puede confiar.

   Funciones puras: entra la bitácora (una lista), sale otra lista
   o un dato. Sin DOM, sin localStorage, y sin "ahora" escondido:
   el momento y el id de cada entrada los pone quien llama
   (datos-negocio.js). Así se prueba en Node.

   La bitácora SOLO CRECE. agregar() devuelve una lista nueva con
   la entrada al final y nunca toca las anteriores. No hay función
   para editar ni para sacar entradas, y no la va a haber.

   Cada entrada guarda solo lo que cambió (antes y después), no el
   registro entero: así un año de uso pesa poco y se lee rápido.
   ============================================================ */

const Bitacora = (() => {

  // Sobre qué puede ser una entrada.
  const TIPOS = ['venta', 'compra', 'retiro', 'stock'];

  // Qué pasó. El texto es lo que se lee en pantalla.
  const ACCIONES = {
    crear: 'Se anotó',
    abonar: 'Se abonó',
    anular: 'Se anuló',
    documento: 'Se cambió el documento',
    conteo: 'Se contó la bodega',
    ajuste: 'Se ajustó la bodega',
    adjuntar: 'Se adjuntó un respaldo',
    // El costeo (esquema 12): cambia el estado de resultados, no la plata.
    clasificar: 'Se cambió cómo se costea',
  };

  const LARGO_MOTIVO = 200;

  const texto = v => String(v === undefined || v === null ? '' : v).trim();

  /**
   * Lo que cambió entre dos versiones de un registro: solo los campos
   * distintos, con su valor de antes y el de después. Si se pasa
   * `campos`, solo se miran esos.
   */
  function diferencias(antes, despues, campos) {
    const a = antes || {};
    const d = despues || {};
    const llaves = campos || [...new Set([...Object.keys(a), ...Object.keys(d)])];
    const resultado = { antes: {}, despues: {} };
    for (const k of llaves) {
      if (JSON.stringify(a[k]) !== JSON.stringify(d[k])) {
        resultado.antes[k] = a[k] === undefined ? null : a[k];
        resultado.despues[k] = d[k] === undefined ? null : d[k];
      }
    }
    return resultado;
  }

  /** ¿Cambió algo? */
  const hayCambios = dif => Object.keys(dif.antes).length > 0 || Object.keys(dif.despues).length > 0;

  /**
   * Arma una entrada. Revisa que el tipo y la acción existan: una
   * entrada que no se entiende no sirve como registro.
   *
   * @param id        lo pone quien llama (Esquema.nuevoId())
   * @param momento   fecha y hora ISO, lo pone quien llama
   * @param resumen   lo mínimo para leer la entrada sola: folio,
   *                  total, documento… (sin datos de la persona)
   */
  function entrada({ id, momento, tipo, registroId, accion, antes, despues, motivo, resumen }) {
    if (!TIPOS.includes(tipo)) throw new Error(`Tipo de bitácora desconocido: ${tipo}`);
    if (!ACCIONES[accion]) throw new Error(`Acción de bitácora desconocida: ${accion}`);
    if (!id || !momento || !registroId) throw new Error('A la entrada le falta el id, el momento o el registro.');
    // Lo que va vacío NO se guarda: la bitácora vive en el teléfono,
    // que topa en unos 5 MB para toda la app, y un negocio con 30
    // ventas al día suma más de 10.000 entradas al año. Quien la lee
    // usa leer(), que devuelve los campos vacíos de vuelta.
    const e = { id: String(id), momento: String(momento), tipo, registroId: String(registroId), accion };
    if (antes && Object.keys(antes).length) e.antes = antes;
    if (despues && Object.keys(despues).length) e.despues = despues;
    const m = texto(motivo).slice(0, LARGO_MOTIVO);
    if (m) e.motivo = m;
    if (resumen && Object.keys(resumen).length) e.resumen = resumen;
    return e;
  }

  /** Una entrada con todos sus campos, aunque se haya guardado sin los vacíos. */
  const leer = e => ({ antes: {}, despues: {}, motivo: '', resumen: {}, ...e });

  /** La bitácora con la entrada nueva al final. No toca la original. */
  function agregar(bitacora, nueva) {
    return [...(Array.isArray(bitacora) ? bitacora : []), nueva];
  }

  const porMomento = (a, b) => a.momento < b.momento ? -1 : a.momento > b.momento ? 1 : 0;

  /** Todo lo que le pasó a un registro, del primero al último. */
  function historialDe(bitacora, registroId) {
    return (bitacora || []).filter(e => e.registroId === registroId).sort(porMomento).map(leer);
  }

  /** Lo que se anotó en un mes ('AAAA-MM'), del más nuevo al más viejo. */
  function delMes(bitacora, periodo) {
    return (bitacora || [])
      .filter(e => typeof e.momento === 'string' && e.momento.slice(0, 7) === periodo)
      .sort(porMomento)
      .reverse()
      .map(leer);
  }

  /**
   * ¿La bitácora `despues` es la de `antes` con cosas agregadas al
   * final, y nada más? Es la forma de comprobar que nadie la editó
   * ni le sacó entradas entre dos momentos.
   */
  function soloCrecio(antes, despues) {
    const a = antes || [], d = despues || [];
    if (d.length < a.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (JSON.stringify(a[i]) !== JSON.stringify(d[i])) return false;
    }
    return true;
  }

  return { TIPOS, ACCIONES, LARGO_MOTIVO, diferencias, hayCambios, entrada, leer, agregar, historialDe, delMes, soloCrecio };
})();
