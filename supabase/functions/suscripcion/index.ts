/* ============================================================
   supabase/functions/suscripcion/index.ts

   La única puerta entre la app y el cobro. Tiene dos visitas:

     - la app, que pregunta el precio, el estado, y pide suscribir
       cancelar o borrar la cuenta. Todo menos el precio exige haber entrado.
     - Mercado Pago, que avisa en …/suscripcion/aviso cuando alguien
       pagó o dejó de pagar. Ese aviso se cree solo si viene firmado.

   Lo que se decide vive en cobro.js, para poder probarlo en Node:
     node herramientas/probar-cobro.js

   LOS SECRETOS van en Supabase → Edge Functions → Secrets y NUNCA en
   el repositorio. La lista está en PAGOS.md.
   ============================================================ */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { Aviso, crearCobro, firmaValida } from './cobro.js';

const leer = (nombre: string) => (Deno.env.get(nombre) ?? '').trim();

const TOKEN  = leer('MP_ACCESS_TOKEN');
const CLAVE  = leer('MP_CLAVE_AVISOS');
const PRECIO = Number(leer('PRECIO_MENSUAL'));
const PRUEBA = Number(leer('DIAS_DE_PRUEBA'));
const VOLVER = leer('VOLVER_A');

/* Sin precio no se inventa uno: es preferible que no se pueda cobrar a
   que se cobre un monto que nadie eligió. */
const listo = Boolean(TOKEN && CLAVE && VOLVER.startsWith('https://'))
  && Number.isInteger(PRECIO) && PRECIO > 0
  && leer('DIAS_DE_PRUEBA') !== '' && Number.isInteger(PRUEBA) && PRUEBA >= 0;

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
);

const CAMPOS = 'prueba_hasta, preapproval_id, estado, correo_pago, monto, autorizada_desde, pagado_hasta';

// deno-lint-ignore no-explicit-any
const oFalla = ({ data, error }: any) => {
  if (error) throw new Error('la base respondió: ' + error.message);
  return data;
};

const db = {
  leer: async (usuarioId: string) => oFalla(await supabase.from('suscripciones')
    .select(CAMPOS).eq('usuario_id', usuarioId).maybeSingle()),

  // Si dos aparatos llegan a la vez, el segundo no pisa la prueba del
  // primero: se ignora y se lee la que quedó.
  crear: async (usuarioId: string, fila: Record<string, unknown>) => {
    oFalla(await supabase.from('suscripciones')
      .upsert({ usuario_id: usuarioId, ...fila }, { onConflict: 'usuario_id', ignoreDuplicates: true }));
    return db.leer(usuarioId);
  },

  guardar: async (usuarioId: string, cambios: Record<string, unknown>) =>
    oFalla(await supabase.from('suscripciones')
      .update({ ...cambios, actualizada: new Date().toISOString() })
      .eq('usuario_id', usuarioId).select(CAMPOS).single()),

  // La ficha y después la cuenta con su correo. Si se corta entre las
  // dos, repetirlo termina el trabajo.
  borrar: async (usuarioId: string) => {
    oFalla(await supabase.from('suscripciones').delete().eq('usuario_id', usuarioId));
    oFalla(await supabase.auth.admin.deleteUser(usuarioId));
  },
};

const cobro = crearCobro({
  db,
  conf: {
    token: TOKEN, precio: PRECIO, diasDePrueba: PRUEBA, volverA: VOLVER,
    nombre: leer('NOMBRE_COBRO') || 'Suscripción mensual área Negocio',
  },
});

Deno.serve(async (peticion: Request) => {
  if (peticion.method === 'OPTIONS') return responder(null, 204);
  if (peticion.method !== 'POST') return responder({ error: 'no' }, 405);
  if (!listo) return responder({ error: 'El cobro todavía no está configurado.' }, 503);

  const url = new URL(peticion.url);
  try {
    if (url.pathname.endsWith('/aviso')) return await recibirAviso(peticion, url);

    const cuerpo = await peticion.json().catch(() => ({}));
    if (cuerpo.accion === 'precio') return responder(cobro.precio());

    const usuarioId = await quienEs(peticion);
    if (!usuarioId) return responder({ error: 'Tu sesión venció. Vuelve a entrar.' }, 401);

    if (cuerpo.accion === 'estado')   return responder(await cobro.estado(usuarioId));
    if (cuerpo.accion === 'iniciar')  return responder(await cobro.iniciar(usuarioId, cuerpo.correoPago));
    if (cuerpo.accion === 'cancelar') return responder(await cobro.cancelar(usuarioId));
    if (cuerpo.accion === 'borrar')   return responder(await cobro.borrar(usuarioId));
    return responder({ error: 'no' }, 400);
  } catch (error) {
    if (error instanceof Aviso) return responder({ error: error.message }, error.status);
    console.error(error);
    return responder({ error: 'Algo falló de nuestro lado. Prueba de nuevo en un rato.' }, 500);
  }
});

/** El usuario del token, comprobado con Supabase. Lo que diga el cuerpo no cuenta. */
async function quienEs(peticion: Request): Promise<string | null> {
  const token = (peticion.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  const { data } = await supabase.auth.getUser(token);
  return data?.user?.id ?? null;
}

async function recibirAviso(peticion: Request, url: URL) {
  const cuerpo = await peticion.json().catch(() => ({}));
  const id = url.searchParams.get('data.id') ?? '';
  const valida = await firmaValida({
    firma: peticion.headers.get('x-signature'),
    pedido: peticion.headers.get('x-request-id'),
    id, clave: CLAVE,
  });
  if (!valida) return responder({ error: 'no' }, 401);
  /* Si algo falla acá se responde con error, y eso es lo correcto:
     Mercado Pago vuelve a avisar más tarde. */
  return responder(await cobro.aviso({
    tipo: url.searchParams.get('type') ?? cuerpo.type, id,
  }));
}

/* La app vive en otro dominio, así que el navegador pide estos permisos.
   Abrirlo a cualquier origen no regala nada: sin el token de la persona
   lo único que se obtiene es el precio. */
const responder = (cuerpo: unknown, estado = 200) =>
  new Response(cuerpo === null ? null : JSON.stringify(cuerpo), {
    status: estado,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
    },
  });
