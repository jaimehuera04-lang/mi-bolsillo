/* ============================================================
   supabase/functions/suscripcion/cobro.js

   Lo que pasa entre la app y Mercado Pago. Está sin tipos y sin
   Supabase adentro para poder probarlo en Node con un Mercado Pago
   de mentira:  node herramientas/probar-cobro.js

   LAS DOS REGLAS QUE NO SE NEGOCIAN

   1. "Pagado hasta" se mueve SOLO cuando Mercado Pago dice que un
      cobro quedó aprobado. Ni la app ni el aviso que llega por
      internet pueden decir "pagué": el aviso trae un número, y con ese
      número se le pregunta a Mercado Pago qué pasó.
   2. Nunca dos suscripciones cobrando a la vez a la misma persona.
      Antes de crear una nueva, la anterior tiene que estar cancelada.

   3. Devolver la plata corta lo que esa plata pagaba. Es lo único que
      puede mover "pagado hasta" hacia atrás.

   Acá NO se decide si la persona puede anotar o no. Eso lo sabe
   src/core/suscripcion.js, en el teléfono. Esto entrega fechas.
   ============================================================ */

const MERCADO_PAGO = 'https://api.mercadopago.com';

/** Un error que la persona puede leer tal cual. */
export class Aviso extends Error {
  constructor(mensaje, status = 400) { super(mensaje); this.status = status; }
}

/* ---------------- Fechas (texto AAAA-MM-DD) ---------------- */

/** El día que es en Chile. El servidor vive en UTC. */
export const hoyEnChile = (ahora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(ahora);

export function sumarDias(iso, dias) {
  const f = new Date(iso + 'T00:00:00Z');
  f.setUTCDate(f.getUTCDate() + dias);
  return f.toISOString().slice(0, 10);
}

/** Un mes después. El 31 de enero pasa al último día de febrero. */
export function sumarUnMes(iso) {
  const [a, m, d] = iso.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/* ---------------- ¿El aviso es de Mercado Pago? ---------------- */

/** Compara sin filtrar cuánto se parecen (el tiempo no depende del texto). */
function iguales(a, b) {
  if (a.length !== b.length) return false;
  let distinto = 0;
  for (let i = 0; i < a.length; i++) distinto |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return distinto === 0;
}

/**
 * Mercado Pago firma cada aviso con una clave que solo conocen ellos y
 * este servidor. La receta: HMAC-SHA256 de "id:…;request-id:…;ts:…;".
 */
export async function firmaValida({ firma, pedido, id, clave }) {
  if (!clave || !firma) return false;
  const partes = {};
  for (const trozo of String(firma).split(',')) {
    const i = trozo.indexOf('=');
    if (i > 0) partes[trozo.slice(0, i).trim()] = trozo.slice(i + 1).trim();
  }
  if (!/^\d+$/.test(partes.ts || '') || !partes.v1) return false;

  const texto = (id ? `id:${String(id).toLowerCase()};` : '')
    + (pedido ? `request-id:${pedido};` : '')
    + `ts:${partes.ts};`;
  const codificar = t => new TextEncoder().encode(t);
  const llave = await crypto.subtle.importKey(
    'raw', codificar(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const bytes = new Uint8Array(await crypto.subtle.sign('HMAC', llave, codificar(texto)));
  return iguales([...bytes].map(b => b.toString(16).padStart(2, '0')).join(''), partes.v1);
}

/* ---------------- El cobro ---------------- */

/**
 * @param db      { leer(usuarioId), guardar(usuarioId, cambios), crear(usuarioId, fila), borrar(usuarioId) }
 * @param conf    { token, precio, diasDePrueba, volverA, nombre }
 * @param pedir   el fetch (se cambia en las pruebas)
 * @param hoy     función que devuelve AAAA-MM-DD
 */
export function crearCobro({ db, conf, pedir = fetch, hoy = hoyEnChile }) {

  async function mercadoPago(ruta, { metodo = 'GET', cuerpo, unaVez } = {}) {
    const r = await pedir(MERCADO_PAGO + ruta, {
      method: metodo,
      headers: {
        Authorization: 'Bearer ' + conf.token,
        'Content-Type': 'application/json',
        ...(unaVez ? { 'X-Idempotency-Key': unaVez } : {}),
      },
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    }).catch(error => {
      console.error('No se pudo llegar a Mercado Pago:', error);
      throw new Aviso('No pudimos llegar a Mercado Pago. Prueba de nuevo en un rato.', 502);
    });
    const datos = await r.json().catch(() => null);
    if (!r.ok) {
      // El detalle queda en los registros de Supabase; a la persona no
      // le sirve de nada un "invalid_field_content".
      console.error('Mercado Pago respondió', r.status, metodo, ruta.split('?')[0],
        datos && (datos.message || datos.error));
      throw new Aviso('Mercado Pago no respondió bien. Prueba de nuevo en un rato.', 502);
    }
    return datos;
  }

  const suscripcionEnMP = id => mercadoPago('/preapproval/' + encodeURIComponent(id));

  /** Todos los cobros de una suscripción, de a páginas. */
  async function cobrosDe(preapprovalId) {
    const todos = [];
    for (let pagina = 0; pagina < 40; pagina++) {
      const r = await mercadoPago('/authorized_payments/search?preapproval_id='
        + encodeURIComponent(preapprovalId) + '&limit=12&offset=' + todos.length);
      const lote = (r && r.results) || [];
      todos.push(...lote);
      const total = Number(r && r.paging && r.paging.total) || 0;
      if (!lote.length || todos.length >= total) break;
    }
    return todos;
  }

  const DEVUELTOS = ['refunded', 'charged_back'];
  // Una devolución parcial es un ajuste entre ustedes y no corta nada.
  const seDevolvio = pago => DEVUELTOS.includes(pago.status)
    || (pago.transaction_amount > 0 && pago.transaction_amount_refunded >= pago.transaction_amount);

  /** Hasta cuándo cubre un cobro, o null si nunca se aprobó. */
  function cubreHasta(cobro) {
    // Ojo: que el cobro diga "processed" NO significa aprobado. Manda
    // el estado del pago que lleva adentro.
    if (!cobro || !cobro.payment || !['approved', ...DEVUELTOS].includes(cobro.payment.status)) return null;
    const dia = String(cobro.debit_date || cobro.date_created || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(dia) ? sumarUnMes(dia) : null;
  }

  /**
   * Hasta cuándo está pagado de verdad. Va del cobro más nuevo al más
   * viejo y para en el primero que sigue en pie: a ese se le pregunta a
   * Mercado Pago por el pago mismo, porque la lista de cobros puede
   * seguir diciendo "approved" después de una devolución.
   */
  async function pagadoSegun(cobros, antes) {
    const cubren = cobros.map(c => ({ hasta: cubreHasta(c), pago: c && c.payment }))
      .filter(c => c.hasta).sort((a, b) => (a.hasta < b.hasta ? 1 : -1));
    const devueltos = [];
    let vigente = null;
    for (const { hasta, pago } of cubren) {
      const fuera = seDevolvio(pago)
        || (pago.id && seDevolvio(await mercadoPago('/v1/payments/' + encodeURIComponent(pago.id))));
      if (!fuera) { vigente = hasta; break; }
      devueltos.push(hasta);
    }
    // Lo que ya se pagó no se le quita a nadie, salvo que se haya devuelto.
    return elMasLejano([devueltos.includes(antes) ? null : antes, vigente]);
  }

  const elMasLejano = fechas => fechas.filter(Boolean).sort().pop() || null;

  /** ¿El enlace que quedó a medias parte el día que corresponde? Uno que
      cobra "al tiro" no trae fecha futura, y ahí no hay nada que comparar. */
  const parteCuandoCorresponde = (inicio, primerCobro) => {
    const dia = String(inicio || '').slice(0, 10);
    return primerCobro ? dia === primerCobro : !dia || dia <= hoy();
  };

  /** Le pregunta a Mercado Pago cómo está todo y deja la fila al día. */
  async function ponerAlDia(usuarioId, fila) {
    const mp = await suscripcionEnMP(fila.preapproval_id);
    const cobros = mp.status === 'pending' ? [] : await cobrosDe(fila.preapproval_id);
    const cambios = {
      estado: mp.status,
      pagado_hasta: await pagadoSegun(cobros, fila.pagado_hasta),
    };
    if (mp.status === 'authorized' && !fila.autorizada_desde) cambios.autorizada_desde = hoy();
    return db.guardar(usuarioId, cambios);
  }

  /** Lo que ve la app. Nada de números internos de Mercado Pago. */
  const paraLaApp = fila => ({
    precio: conf.precio,
    monto: fila.monto || null,
    estado: fila.estado || null,
    pruebaHasta: fila.prueba_hasta,
    pagadoHasta: fila.pagado_hasta || null,
    autorizadaDesde: fila.autorizada_desde || null,
    correoPago: fila.correo_pago || null,
  });

  /** La fila de la persona. La primera vez se crea y parte su prueba. */
  async function filaDe(usuarioId) {
    return (await db.leer(usuarioId))
      || db.crear(usuarioId, { prueba_hasta: sumarDias(hoy(), conf.diasDePrueba - 1) });
  }

  return {

    /** Lo que se puede saber sin tener cuenta. */
    precio: () => ({ precio: conf.precio, diasDePrueba: conf.diasDePrueba }),

    async estado(usuarioId) {
      let fila = await filaDe(usuarioId);
      if (fila.preapproval_id) {
        try { fila = await ponerAlDia(usuarioId, fila); }
        // Mercado Pago caído no puede dejar a nadie sin saber su estado:
        // se responde con lo último que supimos.
        catch (error) { if (!(error instanceof Aviso)) throw error; }
      }
      return paraLaApp(fila);
    },

    /** Crea la suscripción y devuelve la dirección donde se paga. */
    async iniciar(usuarioId, correoPago) {
      const correo = String(correoPago || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 200) {
        throw new Aviso('Revisa el correo de tu cuenta de Mercado Pago.');
      }

      const fila = await filaDe(usuarioId);
      /* Si todavía le quedan días (de prueba, o de un mes que pagó y
         después canceló), el primer cobro cae cuando se acaban. Pagar
         antes no puede costarle los días que ya tiene. */
      const cubierto = elMasLejano([fila.prueba_hasta, fila.pagado_hasta]);
      const primerCobro = cubierto && cubierto >= hoy() ? sumarDias(cubierto, 1) : null;

      if (fila.preapproval_id) {
        const mp = await suscripcionEnMP(fila.preapproval_id);
        if (mp.status === 'authorized') {
          await ponerAlDia(usuarioId, fila);
          throw new Aviso('Tu suscripción ya está andando. No hace falta pagar de nuevo.', 409);
        }
        const sirve = mp.status === 'pending' && mp.init_point
          && fila.correo_pago === correo && fila.monto === conf.precio
          && parteCuandoCorresponde(mp.auto_recurring && mp.auto_recurring.start_date, primerCobro);
        if (sirve) return { url: mp.init_point };
        // Si esto falla, se corta acá: mejor "prueba de nuevo" que dos
        // suscripciones cobrándole a la misma persona.
        if (mp.status !== 'cancelled') await cancelarEnMP(fila.preapproval_id);
      }

      const nueva = await mercadoPago('/preapproval', {
        metodo: 'POST',
        // Dos toques seguidos piden lo mismo con la misma marca.
        unaVez: [usuarioId, fila.preapproval_id || 'primera', correo, conf.precio, primerCobro || 'hoy'].join(':'),
        cuerpo: {
          reason: conf.nombre,
          external_reference: usuarioId,
          payer_email: correo,
          back_url: conf.volverA,
          status: 'pending',
          auto_recurring: {
            frequency: 1, frequency_type: 'months',
            transaction_amount: conf.precio, currency_id: 'CLP',
            ...(primerCobro ? { start_date: primerCobro + 'T12:00:00.000-04:00' } : {}),
          },
        },
      });
      await db.guardar(usuarioId, {
        preapproval_id: nueva.id, estado: nueva.status || 'pending',
        correo_pago: correo, monto: conf.precio, autorizada_desde: null,
      });
      return { url: nueva.init_point };
    },

    /** Deja de cobrar. Lo que ya está pagado se sigue usando. */
    async cancelar(usuarioId) {
      const fila = await db.leer(usuarioId);
      if (!fila || !fila.preapproval_id) throw new Aviso('No tienes una suscripción que cancelar.');
      const mp = await suscripcionEnMP(fila.preapproval_id);
      if (mp.status !== 'cancelled') await cancelarEnMP(fila.preapproval_id);
      return paraLaApp(await ponerAlDia(usuarioId, fila));
    },

    /**
     * Borra la cuenta. El orden importa: primero se deja de cobrar, y
     * solo si Mercado Pago lo confirma se borra. Al revés quedaría un
     * cobro andando de alguien que ya no podemos encontrar.
     */
    async borrar(usuarioId) {
      const fila = await db.leer(usuarioId);
      if (fila && fila.preapproval_id) {
        const mp = await suscripcionEnMP(fila.preapproval_id);
        if (mp.status !== 'cancelled') await cancelarEnMP(fila.preapproval_id);
      }
      await db.borrar(usuarioId);
      return { borrada: true };
    },

    /**
     * Mercado Pago avisa que algo pasó. Solo se usa el número que trae:
     * lo demás se le pregunta a él.
     */
    async aviso({ tipo, id }) {
      let preapprovalId = null;
      if (tipo === 'subscription_preapproval') preapprovalId = id;
      else if (tipo === 'subscription_authorized_payment') {
        const cobro = await mercadoPago('/authorized_payments/' + encodeURIComponent(id));
        preapprovalId = cobro && cobro.preapproval_id;
      }
      if (!preapprovalId) return { hecho: false };

      const mp = await suscripcionEnMP(preapprovalId);
      const usuarioId = String(mp.external_reference || '');
      // Puede ser otra suscripción de la misma cuenta de Mercado Pago,
      // que no tiene que ver con la app.
      if (!/^[0-9a-f-]{36}$/i.test(usuarioId)) return { hecho: false };
      const fila = await db.leer(usuarioId);
      // Un aviso atrasado de una suscripción vieja no pisa la actual.
      if (!fila || fila.preapproval_id !== preapprovalId) return { hecho: false };

      await ponerAlDia(usuarioId, fila);
      return { hecho: true };
    },
  };

  function cancelarEnMP(id) {
    return mercadoPago('/preapproval/' + encodeURIComponent(id),
      { metodo: 'PUT', cuerpo: { status: 'cancelled' } });
  }
}
