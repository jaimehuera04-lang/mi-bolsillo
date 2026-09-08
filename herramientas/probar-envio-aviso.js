/* ============================================================
   herramientas/probar-envio-aviso.js

   Comprueba la parte que falla EN SILENCIO: la criptografía de
   las notificaciones.

   Cierra un sobre con el mismo código que usa el servidor y
   después lo abre HACIENDO DE TELÉFONO, con las cuentas que hace
   el navegador de verdad. Si un byte está en el lugar equivocado,
   acá se cae. Sin esto, el síntoma sería una notificación que
   nunca llega, sin ningún error en ninguna parte.

   También comprueba la firma del permiso (VAPID) verificándola
   con la llave pública, que es exactamente lo que hace el
   servidor de Apple o de Google antes de aceptar el envío.

   Corre en Node, sin Supabase, sin internet y sin teléfono.

   Uso:
     node herramientas/probar-envio-aviso.js
   ============================================================ */

import { webcrypto as cripto } from 'node:crypto';
import {
  aB64Url, deB64Url, unir, firmarPermiso, cerrarSobre, derivar,
} from '../supabase/functions/mandar-avisos/push.js';

// El módulo usa btoa/atob, que en Node no son globales tan viejas.
globalThis.atob ??= t => Buffer.from(t, 'base64').toString('binary');
globalThis.btoa ??= t => Buffer.from(t, 'binary').toString('base64');

let fallos = 0, hechas = 0;
function revisar(titulo, obtenido, esperado) {
  hechas++;
  if (JSON.stringify(obtenido) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`  ✗ ${titulo}`);
    console.log(`      esperaba: ${JSON.stringify(esperado)}`);
    console.log(`      obtuvo:   ${JSON.stringify(obtenido)}`);
  } else {
    console.log(`  ✓ ${titulo}`);
  }
}

const deTexto = t => new TextEncoder().encode(t);

/* ============================================================
   Las llaves de la app (lo que genera generar-llaves-aviso.js)
   ============================================================ */

const par = await cripto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const crudaPublica = new Uint8Array(await cripto.subtle.exportKey('raw', par.publicKey));
const jwkPrivada = await cripto.subtle.exportKey('jwk', par.privateKey);

const PUBLICA = aB64Url(crudaPublica);
const PRIVADA = jwkPrivada.d;

console.log('\nLas llaves de la app');
revisar('La pública son 65 bytes', deB64Url(PUBLICA).length, 65);
revisar('Y empieza con 0x04, que es "sin comprimir"', deB64Url(PUBLICA)[0], 4);
revisar('La privada son 32 bytes', deB64Url(PRIVADA).length, 32);

/* ============================================================
   EL PERMISO (VAPID)
   ============================================================ */

console.log('\nEl permiso firmado');

const permiso = await firmarPermiso({
  destino: 'https://web.push.apple.com/algo/muy/largo',
  publica: PUBLICA, privada: PRIVADA, contacto: 'mailto:hola@ejemplo.cl',
}, cripto);

const [cab, cuerpo, firma] = permiso.split('.');
const leer = t => JSON.parse(Buffer.from(t.replace(/-/g,'+').replace(/_/g,'/'), 'base64').toString());

revisar('Tiene las tres partes de un JWT', permiso.split('.').length, 3);
revisar('Dice que es ES256', leer(cab).alg, 'ES256');
revisar('Va dirigido al servidor correcto', leer(cuerpo).aud, 'https://web.push.apple.com');
revisar('Y no a la dirección completa, solo al origen',
  leer(cuerpo).aud.includes('/algo/'), false);
revisar('Lleva el contacto', leer(cuerpo).sub, 'mailto:hola@ejemplo.cl');
revisar('Y caduca dentro de un día', leer(cuerpo).exp < Math.floor(Date.now()/1000) + 86400, true);

// Esto es LO QUE HACE APPLE: comprobar la firma con la llave pública.
const publicaImportada = await cripto.subtle.importKey(
  'raw', crudaPublica, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const firmaValida = await cripto.subtle.verify(
  { name: 'ECDSA', hash: 'SHA-256' }, publicaImportada,
  deB64Url(firma), deTexto(cab + '.' + cuerpo));
revisar('LA FIRMA ES VÁLIDA con la llave pública', firmaValida, true);

// Y con otra llave NO debe validar: si validara, no estaría firmando nada.
const otro = await cripto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
revisar('Y no vale con la llave de otra app',
  await cripto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, otro.publicKey,
    deB64Url(firma), deTexto(cab + '.' + cuerpo)), false);

/* ============================================================
   EL SOBRE: cerrarlo y abrirlo como lo haría el teléfono
   ============================================================ */

console.log('\nEl sobre cifrado');

// Un teléfono suscrito: su par de llaves y su secreto.
const telefono = await cripto.subtle.generateKey(
  { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const telefonoPublica = new Uint8Array(await cripto.subtle.exportKey('raw', telefono.publicKey));
const telefonoSecreto = cripto.getRandomValues(new Uint8Array(16));

const P256DH = aB64Url(telefonoPublica);
const AUTH = aB64Url(telefonoSecreto);

const MENSAJE = JSON.stringify({
  clave: 'apretado:2027-03:3m',
  titulo: 'Marzo viene apretado',
  cuerpo: 'Te faltarían $223.980. Si guardas $74.660 al mes desde ahora, llegas cubierto.',
});

const sobre = await cerrarSobre({ mensaje: MENSAJE, p256dh: P256DH, auth: AUTH }, cripto);

revisar('El sobre tiene cabecera y contenido', sobre.length > 86, true);
revisar('El texto NO va a la vista',
  Buffer.from(sobre).toString('utf8').includes('Marzo'), false);

/* --- Ahora abrimos el sobre como lo hace el navegador --- */

const sal = sobre.slice(0, 16);
const largoLlave = sobre[20];
const servidorPublica = sobre.slice(21, 21 + largoLlave);
const cifrado = sobre.slice(21 + largoLlave);

revisar('La cabecera declara una llave de 65 bytes', largoLlave, 65);
revisar('El bloque declarado son 4096 bytes',
  (sobre[16] << 24) | (sobre[17] << 16) | (sobre[18] << 8) | sobre[19], 4096);

const servidorImportada = await cripto.subtle.importKey(
  'raw', servidorPublica, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
const compartido = new Uint8Array(await cripto.subtle.deriveBits(
  { name: 'ECDH', public: servidorImportada }, telefono.privateKey, 256));

const { llaveContenido, vector } = await derivar({
  compartido,
  secretoTelefono: telefonoSecreto,
  llaveTelefono: telefonoPublica,
  miPublica: servidorPublica,
  sal,
}, cripto);

const llaveAes = await cripto.subtle.importKey(
  'raw', llaveContenido, { name: 'AES-GCM' }, false, ['decrypt']);

let abierto = null, errorAlAbrir = '';
try {
  const claro = new Uint8Array(await cripto.subtle.decrypt(
    { name: 'AES-GCM', iv: vector }, llaveAes, cifrado));
  // Se le quita el 0x02 del relleno del final.
  abierto = new TextDecoder().decode(claro.slice(0, claro.length - 1));
} catch (e) { errorAlAbrir = e.message; }

revisar('EL TELÉFONO PUEDE ABRIR EL SOBRE', errorAlAbrir, '');
revisar('Y adentro está exactamente lo que se mandó', abierto, MENSAJE);

const leido = abierto ? JSON.parse(abierto) : {};
revisar('Con su título', leido.titulo, 'Marzo viene apretado');
revisar('Su cuerpo con el monto', leido.cuerpo.includes('$74.660'), true);
revisar('Y su clave, para que no se apilen', leido.clave, 'apretado:2027-03:3m');

/* --- Y el teléfono de al lado NO puede abrirlo --- */

console.log('\nEl sobre es para un solo teléfono');

const otroTelefono = await cripto.subtle.generateKey(
  { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const compartidoAjeno = new Uint8Array(await cripto.subtle.deriveBits(
  { name: 'ECDH', public: servidorImportada }, otroTelefono.privateKey, 256));
const ajeno = await derivar({
  compartido: compartidoAjeno,
  secretoTelefono: telefonoSecreto,
  llaveTelefono: telefonoPublica,
  miPublica: servidorPublica,
  sal,
}, cripto);

let seAbrio = false;
try {
  const k = await cripto.subtle.importKey('raw', ajeno.llaveContenido,
    { name: 'AES-GCM' }, false, ['decrypt']);
  await cripto.subtle.decrypt({ name: 'AES-GCM', iv: ajeno.vector }, k, cifrado);
  seAbrio = true;
} catch (e) { /* tiene que fallar */ }
revisar('Otro teléfono NO lo puede abrir', seAbrio, false);

/* --- Dos sobres del mismo mensaje tienen que ser distintos --- */

const sobre2 = await cerrarSobre({ mensaje: MENSAJE, p256dh: P256DH, auth: AUTH }, cripto);
revisar('Dos envíos del mismo texto dan sobres distintos',
  Buffer.from(sobre).equals(Buffer.from(sobre2)), false);

console.log('\n--------------------------------------');
if (fallos) {
  console.log(`${fallos} de ${hechas} pruebas fallaron.`);
  process.exit(1);
}
console.log(`Las ${hechas} pruebas pasaron: el aviso se firma, se cierra y el teléfono lo abre.`);
