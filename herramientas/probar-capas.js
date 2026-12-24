/* ============================================================
   herramientas/probar-capas.js

   Revisa que todo lo que se pone encima de la pantalla viva dentro
   del marco .app de index.html.

   Uso:  node herramientas/probar-capas.js

   Por qué importa: .app es "position: fixed", así que las alturas
   --capa-* de lo que tiene adentro no compiten con lo de afuera. Una
   hoja que quede fuera de .app tapa las ventanas de confirmar y los
   avisos, y la app se queda esperando un toque imposible. Pasó con
   el botón "Mandar" del paquete del contador.
   ============================================================ */

const fs = require('fs');
const path = require('path');

// Sin comentarios ni scripts: adentro puede haber texto que parezca HTML.
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script[\s\S]*?<\/script>/g, '');

let fallas = 0, total = 0;
function revisar(nombre, ok) {
  total++;
  if (ok) console.log('  OK   ', nombre);
  else { fallas++; console.log('  FALLA', nombre); }
}

// Se recorren los <div> llevando la cuenta de los que están abiertos.
const abiertos = [];
let hojas = 0, mensajito = false;
for (const [etiqueta] of html.matchAll(/<div\b[^>]*>|<\/div>/g)) {
  if (etiqueta === '</div>') { abiertos.pop(); continue; }
  const id = (etiqueta.match(/\bid="([^"]*)"/) || [])[1] || '';
  const clases = ((etiqueta.match(/\bclass="([^"]*)"/) || [])[1] || '').split(/\s+/);
  const adentro = abiertos.includes('app');
  if (clases.includes('telon')) { hojas++; revisar(`${id} está dentro de .app`, adentro); }
  if (id === 'mensajito') mensajito = adentro;
  abiertos.push(id);
}
revisar('El mensajito está dentro de .app', mensajito);
revisar('Encontró hojas que revisar', hojas > 0);
revisar('Los <div> abren y cierran parejos', abiertos.length === 0);

console.log(`\n${total - fallas} de ${total} bien.`);
process.exit(fallas ? 1 : 0);
