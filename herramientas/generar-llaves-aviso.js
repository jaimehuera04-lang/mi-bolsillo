/* ============================================================
   herramientas/generar-llaves-aviso.js

   Genera el par de llaves que necesitan las notificaciones (VAPID).
   Se corre UNA vez y nunca más.

   Uso:
     node herramientas/generar-llaves-aviso.js

   Salen dos llaves y van a lugares distintos. Esto importa:

     LA PÚBLICA  va en src/config-nube.js, en llaveAvisos.
                 Puede estar a la vista de cualquiera: sola no sirve
                 para nada, igual que la llave 'anon' de Supabase.

     LA PRIVADA  va SOLO en los secretos de Supabase. Nunca en el
                 repositorio, nunca en un mensaje, nunca en un
                 archivo del proyecto. Con ella cualquiera podría
                 mandarte notificaciones haciéndose pasar por la app.

   Por eso este archivo existe en vez de traer las llaves ya hechas:
   así la privada la genera tu computador y no pasa por nadie más.
   ============================================================ */

const crypto = require('crypto');

/* VAPID usa una curva P-256, la misma de siempre para firmar. */
const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});

/* Las llaves van en base64url: como base64 pero sin +, / ni =,
   porque viajan dentro de direcciones web. */
const aBase64Url = buffer => buffer.toString('base64')
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* La pública es el punto de la curva sin comprimir: 65 bytes que
   empiezan con 0x04. El export DER la trae al final. */
const derPublica = publicKey.export({ type: 'spki', format: 'der' });
const publica = aBase64Url(derPublica.subarray(derPublica.length - 65));

/* La privada son los 32 bytes del escalar. */
const jwk = privateKey.export({ format: 'jwk' });
const privada = jwk.d;

console.log(`
============================================================
  LAS DOS LLAVES DE TUS NOTIFICACIONES
============================================================

1. LA PÚBLICA  —  va en src/config-nube.js

   llaveAvisos: '${publica}',

   Esta puede verse. Súbela al repositorio sin problema.


2. LA PRIVADA  —  va SOLO en Supabase

   ${privada}

   En el panel de Supabase:
     Edge Functions  →  Secrets  →  Add new secret
     Nombre:  VAPID_PRIVADA
     Valor:   la línea de arriba

   NO la guardes en ningún archivo del proyecto.
   NO la mandes por correo ni por chat.
   Si alguna vez se te escapa, vuelve a correr este programa y
   cambia las dos: las viejas dejan de servir.

============================================================
`);
