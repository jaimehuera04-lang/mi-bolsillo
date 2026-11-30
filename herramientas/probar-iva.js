/* ============================================================
   herramientas/probar-iva.js

   Revisa las cuentas del IVA del negocio (src/core/iva.js): cómo
   se separa un total en neto e IVA, qué documentos llevan IVA y
   cuáles no, el crédito de las facturas de compra y el resumen del
   mes que va al contador. Corre en Node, sin navegador.

   Uso:
     node herramientas/probar-iva.js

   Termina con error si alguna prueba no calza.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');

const contexto = vm.createContext({ console, Math, JSON, Number, Object, Array });
for (const archivo of ['src/core/negocio.js', 'src/core/iva.js']) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, archivo), 'utf8'), contexto, { filename: archivo });
}
const { Iva } = vm.runInContext('({ Iva })', contexto);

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

/* ---------------- Separar un total ---------------- */
console.log('\nSepara el total en neto e IVA');

revisar('$1.190 son $1.000 de neto y $190 de IVA', Iva.separar(1190), { neto: 1000, iva: 190 });
revisar('$1.000 son $840 de neto y $160 de IVA', Iva.separar(1000), { neto: 840, iva: 160 });
revisar('$11.900 son $10.000 y $1.900', Iva.separar(11900), { neto: 10000, iva: 1900 });
revisar('Un peso no inventa IVA', Iva.separar(1), { neto: 1, iva: 0 });
revisar('Cero es cero', Iva.separar(0), { neto: 0, iva: 0 });
revisar('Un total negativo no da IVA negativo', Iva.separar(-500), { neto: 0, iva: 0 });
revisar('Un texto con número se lee como número', Iva.separar('2380'), { neto: 2000, iva: 380 });

// La propiedad que importa: neto + IVA = total, para CUALQUIER total.
let descuadres = 0, noEnteros = 0;
for (let t = 1; t <= 200000; t++) {
  const { neto, iva } = Iva.separar(t);
  if (neto + iva !== t) descuadres++;
  if (!Number.isInteger(neto) || !Number.isInteger(iva)) noEnteros++;
}
revisar('De $1 a $200.000, neto + IVA da siempre el total exacto', descuadres, 0);
revisar('Y siempre en pesos enteros', noEnteros, 0);

/* ---------------- El IVA de una compra ---------------- */
console.log('\nEl IVA de una factura de compra');

revisar('Sin IVA escrito, se calcula', Iva.ivaDeCompra({ monto: 1190, ivaFactura: null }), 190);
revisar('Si la factura dice otro IVA, manda la factura', Iva.ivaDeCompra({ monto: 2380, ivaFactura: 381 }), 381);
revisar('Un IVA escrito mayor que el total se topa en el total', Iva.ivaDeCompra({ monto: 1000, ivaFactura: 5000 }), 1000);
revisar('Un IVA escrito negativo queda en cero', Iva.ivaDeCompra({ monto: 1000, ivaFactura: -3 }), 0);
revisar('Un campo vacío se trata como "calcúlalo"', Iva.ivaDeCompra({ monto: 1190, ivaFactura: '' }), 190);

/* ---------------- Tipos de documento ---------------- */
console.log('\nLos tipos de documento');

revisar('Boleta es boleta', Iva.tipoDe('boleta'), 'boleta');
revisar('Lo que no se anotó queda como "sin tipo", no se adivina', Iva.tipoDe(undefined), 'sin_tipo');
revisar('Un valor raro también queda "sin tipo"', Iva.tipoDe('<script>'), 'sin_tipo');

/* ---------------- El resumen del mes ---------------- */
console.log('\nEl resumen del mes para el contador');

// Una venta de un solo ítem, para que el total sea el que se lee.
const venta = (id, fecha, total, documento, extra = {}) => ({
  id, folio: Number(id.slice(1)), fecha, documento,
  lineas: [{ cantidad: 1, precio: total }], descuento: 0, estado: 'pagada', ...extra,
});

function negocioDePrueba(ajustes = {}) {
  return {
    ajustes,
    ventas: [
      venta('v1', '2026-10-03', 11900, 'boleta'),
      venta('v2', '2026-10-05', 5950, 'factura'),
      venta('v3', '2026-10-06', 3000, 'sin_documento'),
      venta('v4', '2026-10-07', 2000, undefined),               // de antes: sin tipo
      venta('v5', '2026-10-08', 9999, 'boleta', { estado: 'anulada' }),
      venta('v6', '2026-10-09', 2380, 'boleta', { estado: 'fiada', pagado: 0 }),
      venta('v7', '2026-09-30', 50000, 'boleta'),               // otro mes
      // Una venta con descuento: el IVA sale del total ya descontado.
      { id: 'v8', folio: 8, fecha: '2026-10-10', documento: 'boleta', estado: 'pagada',
        lineas: [{ cantidad: 2, precio: 1000 }], descuento: 810 },
    ],
    compras: [
      { id: 'c1', folio: 1, fecha: '2026-10-02', documento: 'factura', monto: 1190, ivaFactura: null, categoria: 'mercaderia' },
      { id: 'c2', folio: 2, fecha: '2026-10-04', documento: 'factura', monto: 2380, ivaFactura: 381, categoria: 'mercaderia' },
      { id: 'c3', folio: 3, fecha: '2026-10-05', documento: 'boleta', monto: 5000, categoria: 'servicios' },
      { id: 'c4', folio: 4, fecha: '2026-10-06', documento: 'sin_documento', monto: 300000, categoria: 'sueldos' },
      { id: 'c5', folio: 5, fecha: '2026-10-07', monto: 4000, categoria: 'otro' },   // de antes
      { id: 'c6', folio: 6, fecha: '2026-11-01', documento: 'factura', monto: 99999, categoria: 'mercaderia' },
    ],
  };
}

const r = Iva.resumenDelMes(negocioDePrueba(), '2026-10');

// Boletas: 11.900 + 2.380 (fiada, igual cuenta) + 1.190 (2.000 − 810).
revisar('Boletas del mes: cantidad, total, neto e IVA',
  r.ventas.boleta, { cantidad: 3, total: 15470, neto: 13000, iva: 2470 });
revisar('Una venta fiada lleva IVA igual: el documento ya se emitió', r.detalleVentas.find(v => v.id === 'v6').iva, 380);
revisar('El descuento se resta antes de sacar el IVA', r.detalleVentas.find(v => v.id === 'v8').total, 1190);
revisar('Facturas de venta', r.ventas.factura, { cantidad: 1, total: 5950, neto: 5000, iva: 950 });
revisar('Sin documento: se informa el total, sin IVA calculado',
  r.ventas.sin_documento, { cantidad: 1, total: 3000, neto: 0, iva: 0 });
revisar('Sin tipo anotado: aparte, sin IVA calculado',
  r.ventas.sin_tipo, { cantidad: 1, total: 2000, neto: 0, iva: 0 });
revisar('La anulada no suma, pero se cuenta', r.anuladas, 1);
revisar('Lo de otro mes no entra', r.detalleVentas.some(v => v.id === 'v7'), false);

revisar('Facturas de compra: el IVA escrito manda',
  r.compras.factura, { cantidad: 2, total: 3570, neto: 2999, iva: 571 });
revisar('Una boleta de compra no da crédito', r.compras.boleta, { cantidad: 1, total: 5000, neto: 0, iva: 0 });
revisar('Una compra sin documento tampoco', r.compras.sin_documento.iva, 0);
revisar('La compra de antes queda sin tipo', r.compras.sin_tipo.cantidad, 1);
revisar('La compra de noviembre no entra en octubre', r.detalleCompras.some(c => c.id === 'c6'), false);

revisar('Débito = IVA de boletas + facturas', r.debito, 2470 + 950);
revisar('Crédito = IVA de facturas de compra', r.credito, 571);
revisar('Se estima pagar débito − crédito', r.aPagar, 3420 - 571);
revisar('Sin remanente cuando hay que pagar', r.remanente, 0);
revisar('Ventas netas (base del PPM)', r.ventasNetas, 13000 + 5000);
revisar('Avisa cuántas ventas fueron sin documento', r.sinDocumento, 1);
revisar('Y cuántas cosas no tienen tipo anotado', r.sinTipo, 2);
revisar('El detalle va ordenado por fecha',
  r.detalleVentas.map(v => v.id), ['v1', 'v2', 'v3', 'v4', 'v6', 'v8']);

// Todos los números del resumen son pesos enteros.
const numeros = [];
const juntar = o => Object.values(o).forEach(x => typeof x === 'number' ? numeros.push(x) : (x && typeof x === 'object' && juntar(x)));
juntar(r);
revisar('Todo el resumen va en pesos enteros', numeros.every(Number.isInteger), true);

/* ---------------- Remanente ---------------- */
console.log('\nCuando se compró más de lo que se vendió');

const flojo = {
  ajustes: {},
  ventas: [venta('v1', '2026-10-03', 1190, 'boleta')],
  compras: [{ id: 'c1', folio: 1, fecha: '2026-10-02', documento: 'factura', monto: 119000 }],
};
const r2 = Iva.resumenDelMes(flojo, '2026-10');
revisar('No hay nada que pagar', r2.aPagar, 0);
revisar('El crédito que sobra queda como remanente', r2.remanente, 19000 - 190);

/* ---------------- Negocio exento ---------------- */
console.log('\nUn negocio exento de IVA');

const r3 = Iva.resumenDelMes(negocioDePrueba({ exentoIva: true }), '2026-10');
revisar('El resumen sabe que es exento', r3.exento, true);
revisar('Nada lleva débito', r3.debito, 0);
revisar('Nada da crédito', r3.credito, 0);
revisar('Ni a pagar ni remanente', [r3.aPagar, r3.remanente], [0, 0]);
revisar('Las ventas con documento cuentan completas', r3.ventasNetas, 15470 + 5950);

/* ---------------- Gastos anulados (regla 19) ---------------- */
console.log('\nUn gasto anulado no da crédito');

const conAnulada = negocioDePrueba();
conAnulada.compras.push({ id: 'c9', folio: 9, fecha: '2026-10-08', documento: 'factura', monto: 119000,
  ivaFactura: null, estado: 'anulada' });
const r5 = Iva.resumenDelMes(conAnulada, '2026-10');
revisar('El crédito queda igual que sin el gasto anulado', r5.credito, 571);
revisar('No aparece en el detalle de compras', r5.detalleCompras.some(c => c.id === 'c9'), false);
revisar('Pero se cuenta aparte', r5.comprasAnuladas, 1);
revisar('Un gasto "vigente" cuenta normal',
  Iva.resumenDelMes({ ventas: [], compras: [{ id: 'x', fecha: '2026-10-01', documento: 'factura', monto: 1190, estado: 'vigente' }] }, '2026-10').credito, 190);

/* ---------------- Lo que no tiene su papel (G3) ---------------- */
console.log('\nLo que no tiene su respaldo');

const conPapeles = negocioDePrueba();
conPapeles.compras[0].adjuntos = [{ id: 'a1', nombre: 'f.pdf' }];   // c1: factura con papel
conPapeles.ventas[0].adjuntos = [{ id: 'a2', nombre: 'b.jpg' }];    // v1 con papel
const r6 = Iva.resumenDelMes(conPapeles, '2026-10');
revisar('Cuenta las facturas de compra sin papel (c2)', r6.sinRespaldo.comprasConFactura, 1);
revisar('Cuenta todos los gastos sin papel', r6.sinRespaldo.compras, 4);
revisar('Cuenta las ventas sin papel (la anulada no)', r6.sinRespaldo.ventas, 5);
revisar('El detalle dice cuántos respaldos tiene cada uno',
  r6.detalleCompras.find(c => c.id === 'c1').respaldos, 1);

/* ---------------- Casos vacíos ---------------- */
console.log('\nSin nada anotado');

const r4 = Iva.resumenDelMes({ ventas: [], compras: [] }, '2026-10');
revisar('Un mes vacío da cero', [r4.debito, r4.credito, r4.aPagar], [0, 0, 0]);
revisar('No revienta con un negocio que no existe', Iva.resumenDelMes(null, '2026-10').debito, 0);

console.log('\n--------------------------------------');
if (fallos) {
  console.log(`${fallos} de ${hechas} pruebas fallaron.`);
  process.exit(1);
}
console.log(`Las ${hechas} pruebas pasaron: el IVA cuadra peso a peso.`);
