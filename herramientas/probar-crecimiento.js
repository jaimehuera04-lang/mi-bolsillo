/* ============================================================
   herramientas/probar-crecimiento.js

   Revisa el resumen de crecimiento (src/core/crecimiento.js):
   que la ganancia no descuente dos veces la mercadería, que un
   mes a medias no se compare con uno entero, y que cada
   sugerencia salga de un número que calza a mano.

   Uso:
     node herramientas/probar-crecimiento.js

   Termina con error si alguna prueba no calza.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');
const contexto = vm.createContext({ console, Math, JSON, Number, Object, Array, String, Date, Set, Boolean });
for (const archivo of ['negocio', 'iva', 'costeo', 'crecimiento']) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, `src/core/${archivo}.js`), 'utf8'), contexto, { filename: archivo });
}
const Crecimiento = vm.runInContext('Crecimiento', contexto);

let fallos = 0, hechas = 0;
function revisar(titulo, obtenido, esperado) {
  hechas++;
  if (JSON.stringify(obtenido) === JSON.stringify(esperado)) return console.log(`  ✓ ${titulo}`);
  fallos++;
  console.log(`  ✗ ${titulo}\n      esperaba: ${JSON.stringify(esperado)}\n      obtuvo:   ${JSON.stringify(obtenido)}`);
}

/* ---------------- Piezas para armar un negocio ---------------- */
let n = 0;
const venta = (fecha, lineas, mas) => ({ id: `v${++n}`, fecha, estado: 'pagada', documento: 'sin_documento', descuento: 0,
  lineas: lineas.map(([p, cantidad, precio, costo]) => ({ productoId: p, nombre: p, cantidad, precio, costo })), ...mas });
const gasto = (fecha, monto, mas) => ({ id: `c${++n}`, fecha, monto, estado: 'vigente', documento: 'boleta',
  descripcion: '', lineas: [], ...mas });
const producto = (id, precio, costo, mas) => ({ id, nombre: id, precio, costo, activo: true, variantes: [], ...mas });
const negocio = mas => ({ ajustes: {}, productos: [], insumos: [], ventas: [], compras: [], stock: [], ...mas });
const tipos = r => r.sugerencias.map(s => s.tipo);

/* ---------------------------------------------------------------- */
console.log('\nLa ganancia del mes');

const base = negocio({
  productos: [producto('Pan', 1190, 400)],
  ventas: [venta('2026-11-05', [['Pan', 100, 1190, 400]], { documento: 'boleta' }),
           venta('2026-11-06', [['Pan', 50, 1190, 400]], { estado: 'anulada' })],
  compras: [
    gasto('2026-11-02', 80000, { categoria: 'mercaderia' }),
    gasto('2026-11-03', 20000, { claseCosto: 'administracion', descripcion: 'Arriendo' }),
    gasto('2026-11-04', 5000, { categoria: 'otro', descripcion: 'Algo' }),
    gasto('2026-11-04', 9000, { claseCosto: 'administracion', estado: 'anulada' }),
  ],
});
const g = Crecimiento.gananciaDelMes(base, '2026-11');
revisar('$119.000 con boleta son $100.000 sin IVA', [g.vendido, g.iva, g.ventasNetas], [119000, 19000, 100000]);
revisar('Dejó $60.000: 60 % de margen', [g.costo, g.deja, g.dejaPorMil], [40000, 60000, 600]);
revisar('La mercadería comprada no es gasto del mes; el gasto sin tipo sí', g.gastos, 25000);
revisar('Ganancia: $35.000', g.ganancia, 35000);
const conMas = { ...base, compras: [...base.compras, gasto('2026-11-20', 500000, { categoria: 'mercaderia' })] };
revisar('Llenar la bodega no cambia la ganancia', Crecimiento.gananciaDelMes(conMas, '2026-11').ganancia, 35000);
revisar('Exento: no se saca IVA', Crecimiento.gananciaDelMes({ ...base, ajustes: { exentoIva: true } }, '2026-11').ventasNetas, 119000);

/* ---------------------------------------------------------------- */
console.log('\nMes contra mes');

const dos = negocio({
  productos: [producto('Pan', 1000, 400)],
  ventas: [venta('2026-11-05', [['Pan', 100, 1000, 400]]), venta('2026-11-25', [['Pan', 300, 1000, 400]]),
           venta('2026-12-04', [['Pan', 120, 1000, 400]])],
});
let r = Crecimiento.resumen(dos, '2026-12', '2026-12-10');
revisar('El día 10 se compara con noviembre hasta el día 10', [r.enCurso, r.ventas.antes, r.ventas.pct], [true, 100000, 20]);
revisar('El título lo dice', r.titular, 'Vas vendiendo 20 % más que a esta altura de noviembre');
revisar('Y el cierre de noviembre va completo', r.cierreAnterior.ventasNetas, 400000);
r = Crecimiento.resumen(dos, '2026-12', '2027-01-03');
revisar('Con el mes cerrado, contra noviembre entero', [r.enCurso, r.ventas.antes, r.titular],
  [false, 400000, 'Vendiste 70 % menos que en noviembre']);
revisar('El último día del mes ya cuenta como cerrado', Crecimiento.resumen(dos, '2026-12', '2026-12-31').enCurso, false);
r = Crecimiento.resumen(dos, '2026-11', '2026-12-10');
revisar('Sin mes anterior no inventa un porcentaje', [r.hayAnterior, r.ventas.pct, r.titular],
  [false, null, 'Vendiste $400.000 sin IVA']);
r = Crecimiento.resumen(negocio(), '2026-12', '2026-12-10');
revisar('Un negocio vacío no revienta ni sugiere nada', [r.titular, r.sugerencias, r.ranking],
  ['Este mes todavía no tiene ventas anotadas', [], []]);
revisar('Enero se compara con diciembre del año anterior',
  Crecimiento.resumen(dos, '2027-01', '2027-01-10').nombreAnterior, 'diciembre');
revisar('El 30 de marzo contra febrero, que tiene 28 días', Crecimiento.resumen(negocio({
  ventas: [venta('2027-02-28', [['x', 1, 1000, 1]]), venta('2027-03-02', [['x', 1, 1000, 1]])],
}), '2027-03', '2027-03-30').ventas.antes, 1000);
revisar('Mucho más del triple se dice en pesos', Crecimiento.resumen(negocio({
  ventas: [venta('2026-11-02', [['x', 1, 1000, 1]]), venta('2026-12-02', [['x', 90, 1000, 1]])],
}), '2026-12', '2026-12-10').titular, 'Vas vendiendo $89.000 más que a esta altura de noviembre');

/* ---------------------------------------------------------------- */
console.log('\nQué deja más');

const rank = negocio({
  productos: [producto('Bebida', 1000, 900), producto('Torta', 10000, 4000), producto('Vela', 500, 0),
              producto('Despacho', 2000, 0, { controlaStock: false })],
  ventas: [venta('2026-12-02', [['Bebida', 50, 1000, 900], ['Torta', 3, 10000, 4000], ['Vela', 10, 500, 0], ['Despacho', 2, 2000, 0]])],
});
r = Crecimiento.resumen(rank, '2026-12', '2026-12-10');
revisar('Va por lo que deja, no por lo que se vende', r.ranking.map(p => [p.nombre, p.deja]),
  [['Torta', 18000], ['Bebida', 5000], ['Despacho', 4000]]);
revisar('Lo vendido sin costo queda aparte; un servicio no', r.sinCosto.map(p => p.nombre), ['Vela']);
revisar('Y pedir ese costo es lo primero', [r.sugerencias[0].tipo, r.sugerencias[0].productoId], ['sin_costo', 'Vela']);
rank.productos[2].costo = 200;
revisar('Si ya anotó el costo, no se lo pide de nuevo',
  tipos(Crecimiento.resumen(rank, '2026-12', '2026-12-10')).includes('sin_costo'), false);
const conDescuento = Crecimiento.productosDelMes(negocio({
  ventas: [venta('2026-12-02', [['a', 1, 6000, 1000], ['b', 1, 4000, 1000]], { descuento: 1000 })],
}), '2026-12');
revisar('El descuento se reparte entre los productos', conDescuento.map(p => p.neto), [5400, 3600]);

/* ---------------------------------------------------------------- */
console.log('\nQué conviene mejorar');

// Bebida deja 10 % y se vende harto. 5 % de 1.000 = 50; por 50 unidades, 2.500.
r = Crecimiento.resumen(rank, '2026-12', '2026-12-10');
let s = r.sugerencias.find(x => x.tipo === 'deja_poco');
revisar('Se vende harto y deja poco: $50 más por 50 unidades son $2.500', [s.productoId, s.impacto], ['Bebida', 2500]);
s = r.sugerencias.find(x => x.tipo === 'mostrar_mas');
revisar('Deja harto y se vende poco: la torta, $6.000 cada una', [s.productoId, s.impacto], ['Torta', 30000]);
rank.productos[0].precio = 1100;
revisar('Si ya subió el precio, no se lo repite',
  tipos(Crecimiento.resumen(rank, '2026-12', '2026-12-10')).includes('deja_poco'), false);

rank.productos[0].precio = 1000;
rank.productos[0].precioMayor = 900;
rank.ventas.push(venta('2026-12-03', [['Bebida', 20, 900, 850]]));
rank.ventas[rank.ventas.length - 1].lineas[0].mayor = true;
revisar('Vender por mayor no se confunde con haber subido el precio',
  tipos(Crecimiento.resumen(rank, '2026-12', '2026-12-10')).includes('deja_poco'), true);

const pierde = negocio({ productos: [producto('Queso', 1190, 1200)],
  ventas: [venta('2026-12-02', [['Queso', 10, 1190, 1200]], { documento: 'boleta' })] });
r = Crecimiento.resumen(pierde, '2026-12', '2026-12-10');
s = r.sugerencias[0];
revisar('Bajo el costo: pierde $2.000, y desde $1.430 (1.200 + IVA) deja de perder',
  [s.tipo, s.impacto, s.detalle.includes('$1.430')], ['bajo_costo', 2000, true]);

// Aporte $6.000 en 10 ventas = $600 por venta; faltan $4.000 → 7 ventas.
const corto = negocio({ productos: [producto('Pan', 1000, 400)],
  ventas: Array.from({ length: 10 }, () => venta('2026-11-05', [['Pan', 1, 1000, 400]])),
  compras: [gasto('2026-11-01', 10000, { claseCosto: 'administracion', descripcion: 'Arriendo' })] });
s = Crecimiento.resumen(corto, '2026-11', '2026-12-10').sugerencias[0];
revisar('No cubre los gastos: faltan $4.000, 7 ventas más', [s.tipo, s.impacto, s.detalle.startsWith('Con unas 7 ventas más')],
  ['cubrir_gastos', 4000, true]);

const cae = negocio({ productos: [producto('Pan', 1000, 400), producto('Café', 5000, 2000)],
  stock: [{ productoId: 'Pan', cantidad: 0 }, { productoId: 'Café', cantidad: 20 }],
  ventas: [venta('2026-11-05', [['Pan', 30, 1000, 400], ['Café', 5, 5000, 2000]]),
           venta('2026-12-05', [['Pan', 10, 1000, 400], ['Café', 5, 5000, 2000]])] });
s = Crecimiento.resumen(cae, '2026-12', '2026-12-10').sugerencias[0];
revisar('Un producto que cae: 20 panes menos son $12.000, y avisa que no queda',
  [s.tipo, s.productoId, s.impacto, s.detalle.includes('reponerlo')], ['cayo', 'Pan', 12000, true]);

const luz = negocio({ productos: [producto('Pan', 1000, 400)],
  ventas: [venta('2026-11-05', [['Pan', 200, 1000, 400]]), venta('2026-12-05', [['Pan', 200, 1000, 400]])],
  compras: [gasto('2026-11-09', 30000, { claseCosto: 'cif_otro', descripcion: 'Luz' }),
            gasto('2026-12-09', 42000, { claseCosto: 'cif_otro', descripcion: 'luz' })] });
r = Crecimiento.resumen(luz, '2026-12', '2027-01-05');
revisar('Un gasto que subió, con el mes cerrado', r.sugerencias.map(x => [x.tipo, x.impacto]), [['gasto_subio', 12000]]);
revisar('Con el mes corriendo no se dice', tipos(Crecimiento.resumen(luz, '2026-12', '2026-12-10')), []);

/* ---------------------------------------------------------------- */
console.log('\nEn general');

const nadie = JSON.stringify(rank);
r = Crecimiento.resumen(rank, '2026-12', '2026-12-10');
revisar('No toca los datos del negocio', JSON.stringify(rank) === nadie, true);
revisar('Nunca más de tres sugerencias', r.sugerencias.length <= 3, true);
revisar('El historial parte en el primer mes con ventas',
  Crecimiento.historial(dos, '2026-12', 6).map(m => [m.periodo, m.ganancia]), [['2026-11', 240000], ['2026-12', 72000]]);
const malos = [];
const mirar = (o, k) => {
  if (typeof o === 'number') { if (k !== 'unidades' && !Number.isInteger(o)) malos.push(k); }
  else if (o && typeof o === 'object') Object.entries(o).forEach(([c, v]) => mirar(v, c));
};
[base, dos, rank, pierde, corto, cae, luz].forEach(x => mirar(Crecimiento.resumen(x, '2026-12', '2026-12-10')));
revisar('Ningún monto tiene decimales', malos, []);

console.log('--------------------------------------');
if (fallos) { console.log(`${fallos} de ${hechas} pruebas fallaron.`); process.exit(1); }
console.log(`Las ${hechas} pruebas pasaron: el resumen compara parejo y no inventa.`);
