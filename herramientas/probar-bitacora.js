/* ============================================================
   herramientas/probar-bitacora.js

   Revisa la bitácora del negocio (src/core/bitacora.js): que solo
   crezca, que guarde solo lo que cambió, y que se pueda leer por
   registro y por mes. Corre en Node, sin navegador.

   Uso:
     node herramientas/probar-bitacora.js

   Termina con error si alguna prueba no calza.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');

const contexto = vm.createContext({ console, Math, JSON, Number, Object, Array, String, Set, Error });
vm.runInContext(fs.readFileSync(path.join(RAIZ, 'src/core/bitacora.js'), 'utf8'), contexto, { filename: 'bitacora.js' });
const { Bitacora } = vm.runInContext('({ Bitacora })', contexto);

let fallos = 0;
let hechas = 0;

function revisar(titulo, obtenido, esperado) {
  hechas++;
  const iguales = JSON.stringify(obtenido) === JSON.stringify(esperado);
  if (!iguales) {
    fallos++;
    console.log(`  ✗ ${titulo}`);
    console.log(`      esperaba: ${JSON.stringify(esperado)}`);
    console.log(`      obtuvo:   ${JSON.stringify(obtenido)}`);
  } else {
    console.log(`  ✓ ${titulo}`);
  }
}

const lanza = fn => { try { fn(); return false; } catch (e) { return true; } };

/* ---------------- Lo que cambió ---------------- */
console.log('\nGuarda solo lo que cambió');

const d1 = Bitacora.diferencias(
  { documento: null, monto: 119000, descripcion: 'Pedido' },
  { documento: 'factura', monto: 119000, descripcion: 'Pedido' });
revisar('Un solo campo distinto deja un solo campo', d1, { antes: { documento: null }, despues: { documento: 'factura' } });
revisar('Si nada cambió, no hay cambios', Bitacora.hayCambios(Bitacora.diferencias({ a: 1 }, { a: 1 })), false);
revisar('Un campo nuevo cuenta como cambio (antes: null)',
  Bitacora.diferencias({}, { estado: 'anulada' }), { antes: { estado: null }, despues: { estado: 'anulada' } });
revisar('Con lista de campos, mira solo esos',
  Bitacora.diferencias({ a: 1, b: 1 }, { a: 2, b: 2 }, ['a']), { antes: { a: 1 }, despues: { a: 2 } });
revisar('Compara listas por contenido, no por referencia',
  Bitacora.hayCambios(Bitacora.diferencias({ l: [1, 2] }, { l: [1, 2] })), false);

/* ---------------- Armar una entrada ---------------- */
console.log('\nArmar una entrada');

const e1 = Bitacora.entrada({
  id: 'b1', momento: '2026-11-03T10:00:00.000Z', tipo: 'compra', registroId: 'c1',
  accion: 'anular', antes: { estado: 'vigente' }, despues: { estado: 'anulada' },
  motivo: '  Me equivoqué de monto  ', resumen: { folio: 4, total: 119000 },
});
revisar('Guarda el motivo sin espacios de sobra', e1.motivo, 'Me equivoqué de monto');
revisar('Guarda antes y después', [e1.antes, e1.despues], [{ estado: 'vigente' }, { estado: 'anulada' }]);
revisar('Un motivo larguísimo se corta en 200', Bitacora.entrada({
  id: 'x', momento: '2026-11-03T10:00:00Z', tipo: 'venta', registroId: 'v', accion: 'anular',
  motivo: 'a'.repeat(500) }).motivo.length, 200);
revisar('Sin motivo queda vacío al leerla, no "undefined"', Bitacora.leer(Bitacora.entrada({
  id: 'x', momento: '2026-11-03T10:00:00Z', tipo: 'venta', registroId: 'v', accion: 'crear' })).motivo, '');
revisar('Lo vacío no se guarda: una entrada simple es corta',
  Object.keys(Bitacora.entrada({ id: 'x', momento: 'm', tipo: 'venta', registroId: 'v', accion: 'crear' })), ['id', 'momento', 'tipo', 'registroId', 'accion']);
revisar('Un tipo que no existe se rechaza', lanza(() => Bitacora.entrada({
  id: 'x', momento: 'm', tipo: 'producto', registroId: 'p', accion: 'crear' })), true);
revisar('Una acción que no existe se rechaza', lanza(() => Bitacora.entrada({
  id: 'x', momento: 'm', tipo: 'venta', registroId: 'v', accion: 'borrar' })), true);
revisar('Sin registro no hay entrada', lanza(() => Bitacora.entrada({
  id: 'x', momento: 'm', tipo: 'venta', accion: 'crear' })), true);
revisar('"Borrar" no es una acción de la bitácora', 'borrar' in Bitacora.ACCIONES, false);

/* ---------------- Solo crece ---------------- */
console.log('\nLa bitácora solo crece');

const vacia = [];
const b1 = Bitacora.agregar(vacia, e1);
revisar('Agregar devuelve una lista con la entrada al final', b1.length, 1);
revisar('Y no toca la lista original', vacia.length, 0);
const e2 = Bitacora.entrada({ id: 'b2', momento: '2026-11-05T09:00:00Z', tipo: 'venta', registroId: 'v1', accion: 'crear', resumen: { folio: 1 } });
const b2 = Bitacora.agregar(b1, e2);
revisar('La segunda va después de la primera', b2.map(e => e.id), ['b1', 'b2']);
revisar('b2 es b1 con algo agregado', Bitacora.soloCrecio(b1, b2), true);
revisar('Una bitácora con una entrada menos NO solo creció', Bitacora.soloCrecio(b2, b1), false);
const editada = JSON.parse(JSON.stringify(b2)); editada[0].motivo = 'otro motivo';
revisar('Una bitácora con una entrada editada NO solo creció', Bitacora.soloCrecio(b2, editada), false);
const sinLaPrimera = [b2[1]];
revisar('Sacarle una entrada del medio se nota', Bitacora.soloCrecio(b2, sinLaPrimera), false);
revisar('No hay función para editar ni para sacar',
  ['editar', 'quitar', 'borrar', 'vaciar', 'reemplazar'].some(f => typeof Bitacora[f] === 'function'), false);
revisar('Agregar a algo que no es lista parte de cero', Bitacora.agregar(null, e1).length, 1);

/* ---------------- Leerla ---------------- */
console.log('\nLeerla por registro y por mes');

const e3 = Bitacora.entrada({ id: 'b3', momento: '2026-11-04T12:00:00Z', tipo: 'compra', registroId: 'c1', accion: 'documento',
  antes: { documento: null }, despues: { documento: 'factura' } });
const e4 = Bitacora.entrada({ id: 'b4', momento: '2026-10-30T12:00:00Z', tipo: 'compra', registroId: 'c1', accion: 'crear' });
const todo = [e1, e2, e3, e4];
revisar('El historial de un registro va del primero al último',
  Bitacora.historialDe(todo, 'c1').map(e => e.id), ['b4', 'b1', 'b3']);
revisar('El mes trae solo lo de ese mes, lo más nuevo arriba',
  Bitacora.delMes(todo, '2026-11').map(e => e.id), ['b2', 'b3', 'b1']);
revisar('Un mes sin nada da una lista vacía', Bitacora.delMes(todo, '2025-01'), []);
revisar('No revienta con una bitácora que no existe', Bitacora.historialDe(undefined, 'c1'), []);

console.log('\n--------------------------------------');
if (fallos) {
  console.log(`${fallos} de ${hechas} pruebas fallaron.`);
  process.exit(1);
}
console.log(`Las ${hechas} pruebas pasaron: la bitácora solo crece y se puede leer.`);
