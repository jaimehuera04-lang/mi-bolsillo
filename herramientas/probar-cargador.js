/* ============================================================
   herramientas/probar-cargador.js

   Revisa que el reparto entre "lo que viene en el arranque" y "lo
   que llega cuando se toca" siga siendo coherente.

   Uso:  node herramientas/probar-cargador.js

   Son tres cosas, y las tres rompen la app en silencio si se
   descuadran:

   1. Un archivo del cargador NO puede estar también en index.html.
      Si está en los dos, se lee dos veces, y la segunda vez
      `const UiFotos = ...` es un error de "ya está declarado" que
      se lleva la pantalla entera.

   2. Todo lo que pida el cargador tiene que estar en la lista de
      sw.js, o el día que la persona abra el negocio sin internet
      se va a encontrar con una pantalla que no abre.

   3. Y lo mismo para lo del arranque: si falta en sw.js, la app
      no abre sin internet y punto.
   ============================================================ */

const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const leer = archivo => fs.readFileSync(path.join(RAIZ, archivo), 'utf8');

let fallas = 0, total = 0;
function revisar(nombre, ok, detalle) {
  total++;
  if (ok) console.log('  OK   ', nombre);
  else { fallas++; console.log('  FALLA', nombre, detalle !== undefined ? `  (${detalle})` : ''); }
}

const index = leer('index.html');
const sw = leer('sw.js');
const cargador = leer('src/cargador.js');

/* Lo que index.html pide al arrancar: <script src> y <link rel=stylesheet>. */
const delArranque = [
  ...index.matchAll(/<script\s+(?:defer\s+)?src="([^"]+)"/g),
  ...index.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g),
].map(m => m[1]);

/* Lo que el cargador pide más tarde: las rutas de los GRUPOS. */
const delCargador = [...cargador.matchAll(/'(src\/[^']+\.(?:js|css))'/g)].map(m => m[1]);

/* La lista del ayudante, sin el './' de adelante. */
const delAyudante = new Set(
  [...sw.matchAll(/'\.\/([^']+)'/g)].map(m => m[1])
);

console.log('\n1. Nada se carga dos veces');
{
  const repetidos = delCargador.filter(a => delArranque.includes(a));
  revisar('ningún archivo del cargador está también en index.html',
    repetidos.length === 0, repetidos.join(', '));
  revisar('el cargador no se pide a sí mismo',
    !delCargador.includes('src/cargador.js'));
  revisar('index.html sí trae el cargador',
    delArranque.includes('src/cargador.js'));
}

console.log('\n2. Todo funciona sin internet');
{
  const faltanDelCargador = delCargador.filter(a => !delAyudante.has(a));
  revisar('lo que llega tarde está guardado en sw.js',
    faltanDelCargador.length === 0, faltanDelCargador.join(', '));

  const faltanDelArranque = delArranque.filter(a => !delAyudante.has(a));
  revisar('lo del arranque está guardado en sw.js',
    faltanDelArranque.length === 0, faltanDelArranque.join(', '));
}

console.log('\n3. Los archivos existen');
{
  const perdidos = [...delArranque, ...delCargador]
    .filter(a => !fs.existsSync(path.join(RAIZ, a)));
  revisar('todos los archivos nombrados existen de verdad',
    perdidos.length === 0, perdidos.join(', '));
}

revisar('todos los <script> del arranque llevan defer (si no, bajan de a uno)',
  !/<script\s+src=/.test(index));

console.log('');
console.log(`El arranque pide ${delArranque.length} archivos; `
  + `${delCargador.length} más llegan cuando se tocan.`);
if (fallas) {
  console.log(`${fallas} de ${total} revisiones fallaron: el reparto quedó descuadrado.`);
  process.exit(1);
}
console.log(`Las ${total} revisiones pasaron: el reparto del arranque cuadra.`);
