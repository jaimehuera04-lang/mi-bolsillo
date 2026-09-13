/* ============================================================
   servidor.js - Servidor local para probar la app.
   No necesita instalar nada: solo Node.
   Uso:  node herramientas/servidor.js
   Luego abre http://localhost:5173 en el navegador.

   Por defecto solo lo ve ESTE computador. Para probar desde el
   celular en el mismo wifi:
     ABIERTO=1 node herramientas/servidor.js
   y ciérralo al terminar: mientras corre, cualquiera en esa red
   puede abrir la app.
   ============================================================ */

const http = require('http');
const fs = require('fs');
const path = require('path');

const PUERTO = process.env.PUERTO || 5173;
const HOST = process.env.ABIERTO ? '0.0.0.0' : '127.0.0.1';
const RAIZ = path.join(__dirname, '..');

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png':  'image/png',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.sql':  'text/plain; charset=utf-8',
};

http.createServer((peticion, respuesta) => {
  let ruta;
  try {
    ruta = decodeURIComponent(peticion.url.split('?')[0]);
  } catch (_) {
    respuesta.writeHead(400).end('Dirección mal escrita');
    return;
  }
  if (ruta === '/') ruta = '/index.html';

  const archivo = path.join(RAIZ, path.normalize(ruta).replace(/^(\.\.[/\\])+/, ''));

  // no dejamos salir de la carpeta del proyecto, ni mirar lo escondido
  // (.git guarda la historia entera; .claude, la configuración local)
  const relativo = path.relative(RAIZ, archivo);
  if (relativo.startsWith('..') || path.isAbsolute(relativo)
      || relativo.split(path.sep).some(parte => parte.startsWith('.'))) {
    respuesta.writeHead(403).end('Prohibido');
    return;
  }

  fs.readFile(archivo, (error, contenido) => {
    if (error) {
      respuesta.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      respuesta.end('<h1>404</h1><p>No encontre ese archivo.</p>');
      return;
    }
    respuesta.writeHead(200, {
      'Content-Type': TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    respuesta.end(contenido);
  });
}).listen(PUERTO, HOST, () => {
  console.log(`Mi Bolsillo corriendo en http://localhost:${PUERTO}`
    + (HOST === '0.0.0.0' ? '  (ABIERTO a tu red wifi)' : ''));
});
