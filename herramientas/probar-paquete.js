/* ============================================================
   herramientas/probar-paquete.js
   Revisa los nombres de archivo y el LEEME.txt del paquete del mes
   para el contador (src/core/paquete.js). Corre en Node.

   Uso:  node herramientas/probar-paquete.js
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = vm.createContext({ console, Math, JSON, Number, Object, Array, String, Set, RegExp });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src/core/paquete.js'), 'utf8'), contexto);
const { Paquete } = vm.runInContext('({ Paquete })', contexto);

let fallos = 0, hechas = 0;
function revisar(titulo, obtenido, esperado) {
  hechas++;
  if (JSON.stringify(obtenido) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`  ✗ ${titulo}\n      esperaba: ${JSON.stringify(esperado)}\n      obtuvo:   ${JSON.stringify(obtenido)}`);
  } else console.log(`  ✓ ${titulo}`);
}

console.log('\nLos nombres de los respaldos');
const n = Paquete.nombrar([
  { fecha: '2026-11-03', cual: 'compra', folio: 4, documento: 'factura', total: 119000, nombre: 'IMG_2231.JPG', tipo: 'image/jpeg' },
  { fecha: '2026-11-03', cual: 'compra', folio: 4, documento: 'factura', total: 119000, nombre: 'otra foto.jpg', tipo: 'image/jpeg' },
  { fecha: '2026-11-05', cual: 'venta', folio: 12, documento: 'boleta', total: 5950, nombre: 'boleta', tipo: 'application/pdf' },
  { fecha: '2026-11-06', cual: 'compra', folio: 7, documento: null, total: 4990.4, nombre: 'x.png', tipo: 'image/png' },
]);
revisar('Fecha, qué es, folio, documento y monto', n[0].ruta, 'respaldos/2026-11-03 gasto 4 factura 119000.jpg');
revisar('Dos papeles del mismo gasto no se pisan', n[1].ruta, 'respaldos/2026-11-03 gasto 4 factura 119000 (2).jpg');
revisar('Sin extensión, la saca del tipo', n[2].ruta, 'respaldos/2026-11-05 venta 12 boleta 5950.pdf');
revisar('Sin documento anotado dice "sin tipo" y el monto va entero', n[3].ruta, 'respaldos/2026-11-06 gasto 7 sin tipo 4990.png');
revisar('Lo prohibido en un nombre se saca', Paquete.limpiar('a/b\\c:d*e?"f<g>h|i'), 'a b c d e f g h i');
revisar('Repetidos aunque cambien mayúsculas', Paquete.nombrar([
  { fecha: 'f', cual: 'compra', folio: 1, documento: 'boleta', total: 1, nombre: 'a.PDF' },
  { fecha: 'f', cual: 'compra', folio: 1, documento: 'boleta', total: 1, nombre: 'b.pdf' }]).map(x => x.ruta),
  ['respaldos/f gasto 1 boleta 1.pdf', 'respaldos/f gasto 1 boleta 1 (2).pdf']);

console.log('\nEl LEEME.txt');
const resumen = {
  detalleCompras: [
    { folio: 4, fecha: '2026-11-03', documento: 'factura', total: 119000, respaldos: 0 },
    { folio: 5, fecha: '2026-11-04', documento: 'boleta', total: 4990, respaldos: 1 },
  ],
  detalleVentas: [{ folio: 9, fecha: '2026-11-05', documento: 'factura', total: 23800, respaldos: 0 }],
};
const t = Paquete.leeme({ negocio: 'Almacén Doña Rosa', mes: 'noviembre 2026', excel: 'resumen.xlsx', resumen, respaldos: 1 });
revisar('Dice de qué negocio y mes es', t.startsWith('Almacén Doña Rosa · Paquete para el contador · noviembre 2026'), true);
revisar('Lista la factura de compra sin papel, marcada', t.includes('Gasto 4 del 2026-11-03 (factura, $119.000) <- factura: da crédito de IVA'), true);
revisar('No lista lo que sí tiene papel', t.includes('Gasto 5'), false);
revisar('Lista la factura de venta sin papel', t.includes('Venta 9 del 2026-11-05'), true);
revisar('Usa saltos de línea de Windows', t.includes('\r\n'), true);
revisar('Dice que es una estimación', t.includes('estimación'), true);
const todo = Paquete.leeme({ negocio: 'X', mes: 'm', excel: 'e.xlsx', resumen: { detalleCompras: [], detalleVentas: [] }, respaldos: 0 });
revisar('Sin faltantes lo dice', todo.includes('Todos los gastos y las facturas de venta traen su respaldo.'), true);

const conHuella = Paquete.leeme({ negocio: 'X', mes: 'm', excel: 'e.xlsx', resumen: { detalleCompras: [], detalleVentas: [] },
  respaldos: 0, huella: 'f'.repeat(64), numero: 2 });
revisar('Con huella, la trae completa y dice qué envío es',
  conHuella.includes('f'.repeat(64)) && conHuella.includes('Envío N° 2'), true);

const conPend = Paquete.leeme({ negocio: 'X', mes: 'm', excel: 'e.xlsx', resumen: { detalleCompras: [], detalleVentas: [] },
  respaldos: 0, pendientes: ['Me falta la factura del 12'] });
revisar('Lista lo que pidió el contador y sigue abierto', conPend.includes('- Me falta la factura del 12'), true);

console.log('\n--------------------------------------');
if (fallos) { console.log(`${fallos} de ${hechas} pruebas fallaron.`); process.exit(1); }
console.log(`Las ${hechas} pruebas pasaron: el paquete se entiende sin abrir la app.`);
