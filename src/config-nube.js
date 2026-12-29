/* ============================================================
   config-nube.js - Los dos datos de tu proyecto de Supabase.

   MIENTRAS ESTO ESTÉ VACÍO, LA APP FUNCIONA COMO SIEMPRE:
   guarda solo en el teléfono y no hay nada de nube. No se rompe
   nada. Recién cuando pegues los dos valores de abajo aparece la
   opción de tener cuenta y sincronizar.

   De dónde salen los dos valores está explicado paso a paso en
   SUPABASE.md, en la raíz del proyecto.

   ¿Es seguro que la llave esté aquí, a la vista de cualquiera?
   Sí. La "anon key" de Supabase está hecha para vivir en el
   navegador: sola no sirve para nada. Quien manda es la regla de
   seguridad de la tabla (RLS), que solo deja ver y escribir a
   quien inició sesión, y solo sus propias filas. La llave que
   NUNCA va aquí es la "service_role": esa se salta las reglas.
   ============================================================ */

const CONFIG_NUBE = {
  // Ejemplo: 'https://abcdefghijklm.supabase.co'
  url: '',

  // La llave "anon public", la larga que empieza con "eyJ..."
  llavePublica: '',

  /* La llave PÚBLICA de las notificaciones. Se saca corriendo una
     sola vez:  node herramientas/generar-llaves-aviso.js

     Mientras esté vacía no hay notificaciones y la app funciona
     igual que siempre, sin pedir permisos ni prometer nada.

     Igual que la llave anon: esta puede verse, sola no sirve. La
     que NUNCA entra acá es la privada, que vive en los secretos de
     Supabase. Ver AVISOS.md. */
  llaveAvisos: 'BP6P4DBI-eAyGjUrAsA41TSGsUU6y8xXkwpUP7AyqtqeCRfFWnEdmWonNYSk7IqVGIUavfOJiH0bRNJpF2CXkwE',
};

/* ------------------------------------------------------------
   LA SUSCRIPCIÓN DEL ÁREA NEGOCIO (PAGOS.md)

   Va aparte de lo de arriba porque es otro servidor: este es uno
   solo para todas las personas que usan la app, y solo sabe su correo
   y hasta cuándo está pagado.

   MIENTRAS ESTÉ VACÍO NO SE COBRA NADA y el Negocio funciona como
   siempre. Al llenar los tres valores y publicar, el cobro se enciende
   para todos. El precio y los días de prueba no van acá: viven en el
   servidor, para que nadie los cambie desde su teléfono.
   ------------------------------------------------------------ */
const CONFIG_PAGOS = {
  url: '',
  llavePublica: '',

  /* El correo público donde se pide la devolución. Sin él el cobro no
     se enciende: la pantalla promete un derecho y hay que poder usarlo. */
  contacto: '',

  // El nombre del paquete en Google Play (android/twa-manifest.json).
  // Abierta desde ahí, la app no muestra precio ni botón de pago.
  paquetePlay: 'io.github.jaimehuera04lang.mibolsillo',
};

/* ============================================================
   El traslado a otra dirección.

   Mientras `hacia` esté vacío no pasa nada. Al poner acá la dirección
   nueva, la app publicada en la ANTIGUA muestra en Inicio los pasos
   para llevarse los datos. En la nueva no muestra nada, aunque el
   archivo sea el mismo. Ver TRASLADO.md antes de encenderlo.
   ============================================================ */
const CONFIG_TRASLADO = {
  // Ejemplo: 'https://app.meslisto.cl/'
  hacia: '',
};
