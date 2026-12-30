/* ============================================================
   herramientas/probar-copia.js
   La copia completa (datos + fotos y archivos) se arma y se vuelve
   a leer igual, y una copia dañada no pasa la revisión.

   Uso:  node herramientas/probar-copia.js
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = vm.createContext({
  console, Math, JSON, Number, Object, Array, String, Map, Set, RegExp, Date, Intl,
  Uint8Array, Uint32Array, DataView, TextEncoder, TextDecoder, Blob, DecompressionStream,
});
for (const a of ['src/ui/excel.js', 'src/ui/archivos.js', 'src/core/copia.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', a), 'utf8'), contexto, { filename: a });
}
const { Excel, Archivos, Copia } = vm.runInContext('({ Excel, Archivos, Copia })', contexto);

let fallas = 0, total = 0;
function revisar(nombre, ok) {
  total++;
  if (ok) console.log('  OK   ', nombre);
  else { fallas++; console.log('  FALLA', nombre); }
}

const aBytes = t => new TextEncoder().encode(t);
const aTexto = b => new TextDecoder().decode(b);
const foto = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) % 256);
const registros = [
  { id: 'adj1', movimientoId: 'mov1', nombre: 'boleta ñandú.jpg', tipo: 'image/jpeg', blob: new Blob([foto]) },
  { id: 'adj2', movimientoId: '', nombre: 'factura.pdf', tipo: 'application/pdf', blob: new Blob(['%PDF-1']) },
];

function partes(prefijo = '') {
  const indice = Copia.indiceDe(registros);
  return [
    { nombre: prefijo + 'copia.json', datos: aBytes('{"movimientos":[]}') },
    { nombre: prefijo + 'adjuntos.json', datos: aBytes(JSON.stringify(indice)) },
    { nombre: prefijo + indice.archivos[0].ruta, datos: foto },
    { nombre: prefijo + indice.archivos[1].ruta, datos: aBytes('%PDF-1') },
  ];
}
const bytesDe = async p => new Uint8Array(await Excel.armarZip(p).arrayBuffer());
const abrir = async p => Copia.revisar(await Archivos.abrirZip(await bytesDe(p)), aTexto);
const rechaza = async trabajo => { try { await trabajo(); return ''; } catch (e) { return e.message; } };

(async () => {
  const c = await abrir(partes());
  revisar('los datos vuelven idénticos', c.texto === '{"movimientos":[]}');
  revisar('vuelven las dos fotos con su dueño', c.archivos.length === 2 && c.archivos[0].movimientoId === 'mov1');
  revisar('el nombre conserva tildes y eñes', c.archivos[0].nombre === 'boleta ñandú.jpg');
  revisar('la foto vuelve byte a byte', Buffer.from(c.archivos[0].datos).equals(Buffer.from(foto)));
  revisar('sirve si la carpeta se volvió a comprimir', (await abrir(partes('mi-copia/'))).archivos.length === 2);

  revisar('rechaza si falta una foto', /faltan fotos/.test(await rechaza(() => abrir(partes().slice(0, 3)))));
  const corta = partes(); corta[2].datos = foto.slice(0, 100);
  revisar('rechaza si una foto llegó cortada', /faltan fotos/.test(await rechaza(() => abrir(corta))));
  revisar('rechaza si falta la lista', /falta la lista/.test(
    await rechaza(() => abrir(partes().filter(p => p.nombre !== 'adjuntos.json')))));
  const entero = await bytesDe(partes());
  revisar('rechaza un archivo a medio bajar', /no es una copia/.test(
    await rechaza(async () => Copia.revisar(await Archivos.abrirZip(entero.slice(0, 3000)), aTexto))));
  const malo = partes(); malo[1].datos = aBytes(aTexto(malo[1].datos).replace('"adj1"', '"x\\"><img>"'));
  revisar('rechaza un id con código', Boolean(await rechaza(() => abrir(malo))));
  const futuro = partes(); futuro[1].datos = aBytes(aTexto(futuro[1].datos).replace('"formato":1', '"formato":2'));
  revisar('avisa si la copia es de una versión más nueva', /más nueva/.test(await rechaza(() => abrir(futuro))));

  console.log(`\n${total - fallas} de ${total} bien.`);
  process.exit(fallas ? 1 : 0);
})();
