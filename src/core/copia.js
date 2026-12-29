/* ============================================================
   src/core/copia.js
   Las reglas de la copia completa: qué lleva y cómo se revisa.

   La copia completa es un .zip con tres cosas:
     copia.json        el mismo texto del respaldo .json de siempre
     adjuntos.json     la lista de las fotos y archivos, con su dueño
     adjuntos/0001...  cada foto o archivo

   Existe porque los datos viven amarrados a la dirección de la app:
   al cambiar de teléfono o de dirección no viajan solos, y el .json
   nunca llevó las fotos (regla 12).

   Funciones puras: entran listas y mapas de bytes, salen listas. Leer
   la bodega y armar el .zip es de src/ui/copia.js.

   Se prueba con `node herramientas/probar-copia.js`.
   ============================================================ */

const Copia = (() => {
  'use strict';

  const DATOS = 'copia.json';
  const INDICE = 'adjuntos.json';
  const CARPETA = 'adjuntos/';
  const FORMATO = 1;

  // El mismo criterio de quitarPeligros() en almacenamiento.js: un id
  // que allá cambiaría no calzaría con ninguna ficha, así que no entra.
  const ID_BUENO = /^[A-Za-z0-9_.:\/+-]{1,80}$/;

  const rutaDe = n => CARPETA + String(n + 1).padStart(4, '0');

  /** La lista que viaja en adjuntos.json. `registros` son los de la bodega. */
  function indiceDe(registros) {
    return {
      formato: FORMATO,
      archivos: registros.map((r, n) => ({
        id: r.id,
        movimientoId: r.movimientoId || '',
        nombre: r.nombre,
        tipo: r.tipo,
        tamano: r.blob.size,
        ruta: rutaDe(n),
      })),
    };
  }

  /**
   * Revisa un .zip ya abierto. Tira un error con un mensaje para la
   * persona si no es una copia o si llegó incompleta: es mejor no
   * restaurar nada que dejar fotos perdidas sin que nadie se entere.
   * @param {Map<string, Uint8Array>} zip ruta -> contenido
   * @param {(bytes: Uint8Array) => string} aTexto
   * @returns {{ texto: string, archivos: Array }}
   */
  function revisar(zip, aTexto) {
    // En un Mac, Safari abre los .zip solo; al comprimir la carpeta de
    // nuevo, todo queda un nivel más adentro. Se acepta igual.
    const principal = [...zip.keys()]
      .filter(n => (n === DATOS || n.endsWith('/' + DATOS)) && !n.startsWith('__MACOSX/'))
      .sort((a, b) => a.length - b.length)[0];
    if (!principal) {
      throw new Error('Ese archivo no es una copia de la app, o se bajó incompleto.');
    }
    const base = principal.slice(0, -DATOS.length);

    let indice;
    try {
      indice = JSON.parse(aTexto(zip.get(base + INDICE)));
    } catch (e) {
      throw new Error('A la copia le falta la lista de fotos y archivos. No cambiamos nada.');
    }
    if (!indice || !Array.isArray(indice.archivos)) {
      throw new Error('A la copia le falta la lista de fotos y archivos. No cambiamos nada.');
    }
    if (Number(indice.formato) > FORMATO) {
      throw new Error('Esta copia se hizo con una versión más nueva de la app. Actualízala y vuelve a intentar.');
    }

    const archivos = indice.archivos.map(a => {
      const datos = a && zip.get(base + a.ruta);
      if (!datos || !ID_BUENO.test(a.id) || datos.length !== a.tamano) {
        throw new Error('A la copia le faltan fotos o archivos. No cambiamos nada: descárgala de nuevo.');
      }
      return {
        id: a.id,
        movimientoId: ID_BUENO.test(a.movimientoId) ? a.movimientoId : '',
        nombre: String(a.nombre || 'archivo'),
        tipo: String(a.tipo || ''),
        datos,
      };
    });
    return { texto: aTexto(zip.get(principal)), archivos };
  }

  return { DATOS, INDICE, indiceDe, revisar };
})();
