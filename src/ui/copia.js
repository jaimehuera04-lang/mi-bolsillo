/* ============================================================
   src/ui/copia.js
   Descargar y restaurar la copia completa: los datos MÁS las fotos
   y archivos. Llega con el cargador (grupo "copia") al tocar
   Descargar o al elegir un .zip en Restaurar.

   Las reglas de qué lleva y cómo se revisa están en core/copia.js.
   ============================================================ */

const UiCopia = (() => {
  'use strict';

  const cuantos = n => `${n} ${n === 1 ? 'foto o archivo' : 'fotos y archivos'}`;

  /**
   * Arma la copia con lo que hay en este aparato.
   * `faltan` son los adjuntos anotados cuyo archivo no está acá: hay
   * que decirlo, porque esa copia no los va a llevar.
   */
  async function armar() {
    const registros = [];
    let faltan = 0;
    for (const id of Datos.idsDeAdjuntosVivos()) {
      const r = await Adjuntos.obtener(id);
      if (r && r.blob) registros.push(r); else faltan++;
    }

    const aBytes = t => new TextEncoder().encode(t);
    const indice = Copia.indiceDe(registros);
    const archivos = [
      { nombre: Copia.DATOS, datos: aBytes(Datos.exportar()) },
      { nombre: Copia.INDICE, datos: aBytes(JSON.stringify(indice, null, 2)) },
    ];
    for (let n = 0; n < registros.length; n++) {
      archivos.push({
        nombre: indice.archivos[n].ruta,
        datos: new Uint8Array(await registros[n].blob.arrayBuffer()),
      });
    }
    return {
      blob: new Blob([Excel.armarZip(archivos)], { type: 'application/zip' }),
      van: registros.length,
      faltan,
    };
  }

  /**
   * Restaura una copia completa. El orden importa: primero se revisa
   * todo, después se guardan las fotos y AL FINAL se cambian los datos.
   * Si algo falla antes, lo que había en el teléfono sigue intacto.
   */
  async function restaurar(archivo, confirmar) {
    const zip = await Archivos.abrirZip(new Uint8Array(await archivo.arrayBuffer()));
    const copia = Copia.revisar(zip, bytes => new TextDecoder().decode(bytes));
    if (!(await confirmar(copia.archivos.length))) return null;

    const ids = copia.archivos.map(a => a.id);
    const yaEstaban = await Adjuntos.cuales(ids);
    try {
      for (const a of copia.archivos) {
        const ficha = await Adjuntos.guardar({
          id: a.id, movimientoId: a.movimientoId, nombre: a.nombre, tipo: a.tipo,
          blob: new Blob([a.datos], { type: a.tipo }),
        });
        if (!ficha) {
          throw new Error('No hay espacio para las fotos de la copia, así que no cambiamos nada. '
            + 'Libera espacio y vuelve a intentar.');
        }
      }
      const r = Datos.importar(copia.texto);
      return { ...r, archivos: copia.archivos.length };
    } catch (e) {
      // Se va solo lo que entró recién. Lo demás no se toca: pueden ser
      // fotos de datos que no se pudieron leer y que alguien va a rescatar.
      for (const id of ids) if (!yaEstaban.has(id)) await Adjuntos.borrar(id);
      throw e;
    }
  }

  return { armar, restaurar, cuantos };
})();
