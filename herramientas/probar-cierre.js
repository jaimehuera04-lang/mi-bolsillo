/* ============================================================
   herramientas/probar-cierre.js
   Revisa el cierre de mes (src/core/cierre.js): que la huella
   cambie cuando cambia algo con plata y NO cambie cuando no, y que
   se sepa qué cambió después de mandar un mes. Corre en Node, con
   el mismo SHA-256 que usa el navegador (crypto.subtle).

   Uso:  node herramientas/probar-cierre.js
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = vm.createContext({ console, Math, JSON, Number, Object, Array, String, Set, TextEncoder, Uint8Array });
for (const a of ['src/core/negocio.js', 'src/core/cierre.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', a), 'utf8'), contexto, { filename: a });
}
const { Cierre } = vm.runInContext('({ Cierre })', contexto);
const subtle = globalThis.crypto.subtle;

let fallos = 0, hechas = 0;
function revisar(titulo, obtenido, esperado) {
  hechas++;
  if (JSON.stringify(obtenido) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`  ✗ ${titulo}\n      esperaba: ${JSON.stringify(esperado)}\n      obtuvo:   ${JSON.stringify(obtenido)}`);
  } else console.log(`  ✓ ${titulo}`);
}

const base = () => ({
  ventas: [
    { id: 'v2', folio: 2, fecha: '2026-11-05', documento: 'factura', lineas: [{ cantidad: 1, precio: 5950 }], descuento: 0, pagado: 5950, estado: 'pagada' },
    { id: 'v1', folio: 1, fecha: '2026-11-03', documento: 'boleta', lineas: [{ cantidad: 2, precio: 1000 }], descuento: 0, pagado: 2000, estado: 'pagada', adjuntos: [{ id: 'a' }] },
    { id: 'v9', folio: 9, fecha: '2026-10-30', documento: 'boleta', lineas: [{ cantidad: 1, precio: 999 }], descuento: 0, pagado: 999, estado: 'pagada' },
  ],
  compras: [{ id: 'c1', folio: 1, fecha: '2026-11-04', documento: 'factura', monto: 119000, ivaFactura: null, estado: 'vigente' }],
  retiros: [{ id: 'r1', fecha: '2026-11-06', monto: 50000, estado: 'vigente' }],
  bitacora: [],
});

(async () => {
  const h = async n => Cierre.huellaDe(Cierre.contenidoDelMes(n, '2026-11'), subtle);

  console.log('\nLa huella');
  const h0 = await h(base());
  revisar('Es un SHA-256 en hexadecimal (64 caracteres)', /^[0-9a-f]{64}$/.test(h0), true);
  revisar('La misma información da la misma huella', await h(base()), h0);

  const desordenado = base(); desordenado.ventas.reverse();
  revisar('El orden en que se anotaron no la cambia', await h(desordenado), h0);
  const llaves = base(); llaves.compras[0] = { estado: 'vigente', ivaFactura: null, monto: 119000, documento: 'factura', fecha: '2026-11-04', folio: 1, id: 'c1' };
  revisar('El orden de las llaves tampoco', await h(llaves), h0);
  const otroMes = base(); otroMes.ventas[2].lineas[0].precio = 1;
  revisar('Lo de otro mes no la toca', await h(otroMes), h0);

  const unPeso = base(); unPeso.compras[0].monto = 119001;
  revisar('Un peso distinto la cambia', (await h(unPeso)) !== h0, true);
  const doc = base(); doc.ventas[0].documento = 'boleta';
  revisar('Un documento distinto la cambia', (await h(doc)) !== h0, true);
  const anul = base(); anul.compras[0].estado = 'anulada';
  revisar('Anular un gasto la cambia', (await h(anul)) !== h0, true);
  const papel = base(); papel.compras[0].adjuntos = [{ id: 'x' }];
  revisar('Adjuntar un respaldo la cambia', (await h(papel)) !== h0, true);
  const nueva = base(); nueva.ventas.push({ id: 'v3', folio: 3, fecha: '2026-11-07', documento: 'boleta', lineas: [{ cantidad: 1, precio: 10 }], descuento: 0 });
  revisar('Una venta nueva del mes la cambia', (await h(nueva)) !== h0, true);
  const desc = base(); desc.ventas[0].descuento = 100;
  revisar('Un descuento la cambia (cambia el total)', (await h(desc)) !== h0, true);
  const nota = base(); nota.compras[0].nota = 'algo';
  revisar('Una nota (sin plata) no la cambia', await h(nota), h0);

  revisar('La huella corta son 4 grupos de 4', Cierre.huellaCorta('3f9ab21c7d004e5512'), '3F9A B21C 7D00 4E55');

  console.log('\nLo que cambió después de mandar');
  const n = base();
  const envio = { periodo: '2026-11', momento: '2026-12-03T10:20:00.000Z' };
  n.bitacora = [
    { id: 'b1', momento: '2026-11-04T09:00:00.000Z', tipo: 'compra', registroId: 'c1', accion: 'crear' },
    { id: 'b2', momento: '2026-12-04T09:00:00.000Z', tipo: 'compra', registroId: 'c1', accion: 'anular', motivo: 'error' },
    { id: 'b3', momento: '2026-12-05T09:00:00.000Z', tipo: 'venta', registroId: 'v9', accion: 'documento' },
  ];
  revisar('Solo lo posterior al envío y de registros del mes', Cierre.cambiosDesde(n, envio).map(e => e.id), ['b2']);
  revisar('Sin envío no hay cambios que mostrar', Cierre.cambiosDesde(n, null), []);
  revisar('El último envío de un mes es el más reciente',
    Cierre.ultimoEnvio([{ periodo: '2026-11', numero: 1 }, { periodo: '2026-10', numero: 1 }, { periodo: '2026-11', numero: 2 }], '2026-11').numero, 2);
  revisar('Un mes nunca mandado no tiene envío', Cierre.ultimoEnvio([], '2026-11'), null);

  console.log('\n--------------------------------------');
  if (fallos) { console.log(`${fallos} de ${hechas} pruebas fallaron.`); process.exit(1); }
  console.log(`Las ${hechas} pruebas pasaron: la huella cambia cuando cambia la plata, y solo entonces.`);
})();
