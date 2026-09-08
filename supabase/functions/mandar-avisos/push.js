/* ============================================================
   supabase/functions/mandar-avisos/push.js
   Mandar una notificación web: firmar el permiso y cerrar el sobre.

   Está en un archivo aparte y sin tipos a propósito: así lo puede
   usar Deno (en el servidor) y también Node, y por lo tanto se
   puede PROBAR de verdad con
   `node herramientas/probar-envio-aviso.js`, que cifra un mensaje
   y lo vuelve a abrir haciendo de teléfono.

   Eso importa más de lo que parece: la criptografía es la parte
   que falla EN SILENCIO. Un byte mal puesto no da error acá, da
   un 400 del servidor de Apple tres días después, o peor, una
   notificación que nunca llega y nadie sabe por qué.

   No usa ninguna librería. Son dos cosas y las dos las sabe hacer
   el propio navegador:

     1. VAPID (RFC 8292): un permiso firmado que dice "soy la app".
     2. aes128gcm (RFC 8291): el mensaje cifrado para que solo lo
        abra ese teléfono. Ni Apple ni Google pueden leerlo: solo
        reparten el sobre cerrado.
   ============================================================ */

/* ------------------------------------------------------------
   Bytes y base64url. Todo viaja en base64url: como base64 pero
   sin +, / ni =, porque va dentro de direcciones web.
   ------------------------------------------------------------ */

export const aB64Url = bytes =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export const deB64Url = texto => {
  const relleno = '='.repeat((4 - (texto.length % 4)) % 4);
  const base64 = (texto + relleno).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
};

export const unir = (...trozos) => {
  const total = trozos.reduce((n, t) => n + t.length, 0);
  const salida = new Uint8Array(total);
  let i = 0;
  for (const t of trozos) { salida.set(t, i); i += t.length; }
  return salida;
};

const deTexto = t => new TextEncoder().encode(t);

/* ------------------------------------------------------------
   1. EL PERMISO (VAPID)

   Un JWT firmado con la llave privada que dice "yo soy la app y
   esto va para tal servidor de notificaciones". El servidor de
   Apple o Google conoce la pública y comprueba la firma.
   ------------------------------------------------------------ */

export async function firmarPermiso({ destino, publica, privada, contacto }, cripto) {
  const c = cripto || crypto;
  const { origin } = new URL(destino);

  const cabecera = { typ: 'JWT', alg: 'ES256' };
  const cuerpo = {
    aud: origin,
    // Doce horas: de sobra para una ronda diaria, y poco tiempo de
    // exposición si el permiso se filtrara.
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: contacto,
  };

  const sinFirma = aB64Url(deTexto(JSON.stringify(cabecera)))
    + '.' + aB64Url(deTexto(JSON.stringify(cuerpo)));

  // La privada son 32 bytes sueltos, pero WebCrypto la quiere como
  // JWK, y un JWK de curva necesita también las coordenadas de la
  // pública. Por eso hay que partir la pública en sus dos mitades.
  const pub = deB64Url(publica);
  const llave = await c.subtle.importKey(
    'jwk',
    {
      kty: 'EC', crv: 'P-256', ext: true,
      d: privada,
      x: aB64Url(pub.slice(1, 33)),
      y: aB64Url(pub.slice(33, 65)),
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );

  const firma = new Uint8Array(await c.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' }, llave, deTexto(sinFirma)));

  return sinFirma + '.' + aB64Url(firma);
}

/* ------------------------------------------------------------
   2. EL SOBRE CERRADO (aes128gcm, RFC 8291)

   La llave del cifrado sale de combinar una llave nuestra de un
   solo uso con la del teléfono. Nadie más puede rehacerla.
   ------------------------------------------------------------ */

export async function cerrarSobre({ mensaje, p256dh, auth }, cripto) {
  const c = cripto || crypto;
  const llaveTelefono = deB64Url(p256dh);
  const secretoTelefono = deB64Url(auth);

  // Un par de llaves NUEVO para cada mensaje. Reusarlo permitiría
  // relacionar dos notificaciones entre sí.
  const mio = await c.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const miPublica = new Uint8Array(await c.subtle.exportKey('raw', mio.publicKey));

  const suPublica = await c.subtle.importKey(
    'raw', llaveTelefono, { name: 'ECDH', namedCurve: 'P-256' }, false, []);

  const compartido = new Uint8Array(await c.subtle.deriveBits(
    { name: 'ECDH', public: suPublica }, mio.privateKey, 256));

  const sal = c.getRandomValues(new Uint8Array(16));

  const { llaveContenido, vector } = await derivar(
    { compartido, secretoTelefono, llaveTelefono, miPublica, sal }, c);

  const llaveAes = await c.subtle.importKey(
    'raw', llaveContenido, { name: 'AES-GCM' }, false, ['encrypt']);

  // El 0x02 del final es el relleno que exige el formato para decir
  // "este es el último bloque".
  const claro = unir(deTexto(mensaje), new Uint8Array([2]));
  const cifrado = new Uint8Array(await c.subtle.encrypt(
    { name: 'AES-GCM', iv: vector }, llaveAes, claro));

  // Cabecera: la sal, el tamaño de bloque y nuestra llave pública,
  // para que el teléfono pueda rehacer la misma llave.
  return unir(
    sal,
    new Uint8Array([0, 0, 16, 0]),          // 4096 bytes por bloque
    new Uint8Array([miPublica.length]),
    miPublica,
    cifrado,
  );
}

/**
 * De dónde salen la llave y el vector. Se comparte con la prueba,
 * que hace de teléfono para abrir el sobre: si el que cierra y el
 * que abre no usaran exactamente esto, la prueba no probaría nada.
 */
export async function derivar({ compartido, secretoTelefono, llaveTelefono, miPublica, sal }, cripto) {
  const c = cripto || crypto;
  const hkdf = async (salParaEsto, base, info, largo) => {
    const k = await c.subtle.importKey('raw', base, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await c.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: salParaEsto, info }, k, largo * 8));
  };

  // El orden es teléfono y después servidor. Al revés el teléfono
  // deriva otra llave y el mensaje llega y no se puede abrir, sin
  // ningún error visible en el camino.
  const infoBase = unir(deTexto('WebPush: info\0'), llaveTelefono, miPublica);
  const prk = await hkdf(secretoTelefono, compartido, infoBase, 32);

  return {
    prk,
    llaveContenido: await hkdf(sal, prk, deTexto('Content-Encoding: aes128gcm\0'), 16),
    vector:         await hkdf(sal, prk, deTexto('Content-Encoding: nonce\0'), 12),
  };
}

/* ------------------------------------------------------------
   3. MANDARLA
   ------------------------------------------------------------ */

export async function mandarAviso({ suscripcion, aviso, publica, privada, contacto }, cripto) {
  const cuerpo = await cerrarSobre({
    mensaje: JSON.stringify({ clave: aviso.clave, titulo: aviso.titulo, cuerpo: aviso.cuerpo }),
    p256dh: suscripcion.p256dh,
    auth: suscripcion.auth,
  }, cripto);

  const permiso = await firmarPermiso({
    destino: suscripcion.endpoint, publica, privada, contacto,
  }, cripto);

  return await fetch(suscripcion.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `vapid t=${permiso}, k=${publica}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      // Cuánto puede guardarlo el servidor si el teléfono está
      // apagado. Un día: pasado eso el aviso ya no sirve de nada.
      'TTL': '86400',
      'Urgency': 'normal',
    },
    body: cuerpo,
  });
}
