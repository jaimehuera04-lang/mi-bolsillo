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

Deno.serve(async () => {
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

  let mandados = 0, fallados = 0, muertos = 0;

  for (const aviso of pendientes) {
    const { data: telefonos } = await db
      .from('avisos')
      .select('endpoint, p256dh, auth')
      .eq('usuario_id', aviso.usuario_id);

    /* Nadie a quien mandarle: se marca igual. Si no, esta fila se
       reintentaría todos los días para siempre. */
    if (!telefonos?.length) {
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

  return responder({ mandados, fallados, telefonosMuertosBorrados: muertos });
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
