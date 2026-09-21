/* ============================================================
   supabase/functions/mandar-avisos/index.ts

   La función que manda las notificaciones. Corre en Supabase una
   vez al día, la despierta la tarea de avisos.sql.

   ES TONTA A PROPÓSITO. Lee las filas de avisos_cola cuya fecha
   ya llegó, las manda y las marca. No calcula nada, no sabe qué
   es un sueldo libre y no mira los datos de nadie: el texto viene
   escrito desde el teléfono (src/core/avisos.js).

   Eso no es pereza, es la decisión importante de todo esto: si el
   servidor calculara, el motor del sueldo libre existiría dos
   veces —una en el teléfono y otra acá— y dos copias de una misma
   cuenta siempre terminan dando resultados distintos. Y cuando
   eso pasa, ya no sabes a cuál creerle.

   Lo de firmar y cifrar vive en push.js, sin tipos, para que se
   pueda probar en Node:  node herramientas/probar-envio-aviso.js

   ------------------------------------------------------------
   LOS SECRETOS

   VAPID_PRIVADA y VAPID_PUBLICA se ponen en Supabase, en
   Edge Functions → Secrets. NUNCA en el repositorio: con la
   privada cualquiera podría mandarte notificaciones haciéndose
   pasar por la app. Ver AVISOS.md.
   ============================================================ */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { mandarAviso } from './push.js';

const PRIVADA  = Deno.env.get('VAPID_PRIVADA') ?? '';
const PUBLICA  = Deno.env.get('VAPID_PUBLICA') ?? '';
const CONTACTO = Deno.env.get('VAPID_CONTACTO') ?? 'mailto:avisos@mi-bolsillo.app';

/* Cuántos avisos por ronda. Con uno al día por persona esto sobra,
   y pone un techo por si algo se descontrola: mejor que queden
   pendientes para mañana a que la función se caiga a la mitad. */
const POR_RONDA = 500;

/* ------------------------------------------------------------
   LAS DEFENSAS

   Las filas de avisos y avisos_cola las escribe el teléfono de cada
   persona. Eso significa que quien tenga una cuenta en tu proyecto
   puede escribir ahí lo que quiera. La función no se fía:

   1. Solo manda a servicios de notificación de verdad (Google, Apple,
      Mozilla, Microsoft). Si no, alguien podría registrar como
      "teléfono" la dirección de cualquier sitio y usar tu servidor
      para mandarle peticiones.
   2. Máximo de avisos y de teléfonos por persona, para que una sola
      cuenta no llene la ronda y deje sin aviso a las demás.
   3. Textos cortados a un largo razonable.
   4. Si pusiste el secreto CRON_SECRETO, solo despierta quien lo
      traiga. Ver supabase/seguridad.sql.
   ------------------------------------------------------------ */
const CRON_SECRETO = Deno.env.get('CRON_SECRETO') ?? '';
const POR_PERSONA = 5;
const TELEFONOS_POR_PERSONA = 5;

const SERVICIOS_DE_AVISOS = [
  /(^|\.)fcm\.googleapis\.com$/,
  /(^|\.)push\.apple\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /(^|\.)notify\.windows\.com$/,
];

function esServicioDeAvisos(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === 'https:' && SERVICIOS_DE_AVISOS.some(r => r.test(url.hostname));
  } catch {
    return false;
  }
}

/** Compara sin filtrar cuánto se parecen (el tiempo no depende del texto). */
function igualesSinPista(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let distinto = 0;
  for (let i = 0; i < a.length; i++) distinto |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return distinto === 0;
}

Deno.serve(async (peticion: Request) => {
  if (CRON_SECRETO) {
    const traida = peticion.headers.get('x-cron-secreto') ?? '';
    if (!igualesSinPista(traida, CRON_SECRETO)) return responder({ error: 'no' }, 401);
  }

  if (!PRIVADA || !PUBLICA) {
    return responder(
      { error: 'Faltan VAPID_PRIVADA o VAPID_PUBLICA en los secretos. Ver AVISOS.md.' },
      500);
  }

  /* La llave de servicio solo vive acá dentro. Es la única forma de
     leer las filas de todas las personas para poder repartirlas, y
     por eso mismo esta función nunca devuelve datos de nadie: solo
     cuántos avisos salieron. */
  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const hoy = new Date().toISOString().slice(0, 10);

  const { data: pendientes, error } = await db
    .from('avisos_cola')
    .select('clave, usuario_id, titulo, cuerpo')
    .lte('fecha', hoy)
    .is('mandado', null)
    .limit(POR_RONDA);

  if (error) return responder({ error: error.message }, 500);
  if (!pendientes?.length) return responder({ mandados: 0, nota: 'nada que mandar hoy' });

  let mandados = 0, fallados = 0, muertos = 0, descartados = 0;
  const cuantosPorPersona = new Map<string, number>();

  for (const aviso of pendientes) {
    const yaVan = cuantosPorPersona.get(aviso.usuario_id) ?? 0;
    cuantosPorPersona.set(aviso.usuario_id, yaVan + 1);
    if (yaVan >= POR_PERSONA) {
      await marcarMandado(db, aviso);
      descartados++;
      continue;
    }

    aviso.titulo = String(aviso.titulo ?? '').slice(0, 80);
    aviso.cuerpo = String(aviso.cuerpo ?? '').slice(0, 300);

    const { data: todos } = await db
      .from('avisos')
      .select('endpoint, p256dh, auth')
      .eq('usuario_id', aviso.usuario_id)
      .limit(TELEFONOS_POR_PERSONA);

    const telefonos = (todos ?? []).filter((t: { endpoint: string }) => esServicioDeAvisos(t.endpoint));

    /* Nadie a quien mandarle: se marca igual. Si no, esta fila se
       reintentaría todos los días para siempre. */
    if (!telefonos.length) {
      await marcarMandado(db, aviso);
      continue;
    }

    for (const t of telefonos) {
      try {
        const r = await mandarAviso({
          suscripcion: t, aviso, publica: PUBLICA, privada: PRIVADA, contacto: CONTACTO,
        });

        if (r.ok) { mandados++; continue; }

        /* 404 y 410 significan que ese teléfono ya no existe: borró la
           app, o el navegador rotó la suscripción. Se limpia; si no,
           se acumulan destinos muertos que se reintentan a diario. */
        if (r.status === 404 || r.status === 410) {
          await db.from('avisos').delete().eq('endpoint', t.endpoint);
          muertos++;
        } else {
          fallados++;
          console.error('el servidor de notificaciones respondió', r.status, await r.text());
        }
      } catch (e) {
        fallados++;
        console.error('no se pudo mandar:', e);
      }
    }

    await marcarMandado(db, aviso);
  }

  return responder({ mandados, fallados, descartados, telefonosMuertosBorrados: muertos });
});

// deno-lint-ignore no-explicit-any
function marcarMandado(db: any, aviso: { usuario_id: string; clave: string }) {
  return db.from('avisos_cola')
    .update({ mandado: new Date().toISOString() })
    .eq('usuario_id', aviso.usuario_id)
    .eq('clave', aviso.clave);
}

// deno-lint-ignore no-explicit-any
const responder = (cuerpo: any, estado = 200) =>
  new Response(JSON.stringify(cuerpo),
    { status: estado, headers: { 'Content-Type': 'application/json' } });
