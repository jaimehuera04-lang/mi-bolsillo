/* ============================================================
   herramientas/probar-costeo.js

   Revisa el motor de costeo (src/core/costeo.js) con el caso
   obligatorio de ESPEC-COSTEO.md §6: el carro de completos.
   Corre en Node, sin navegador.

   Uso:
     node herramientas/probar-costeo.js

   Termina con error si alguna prueba no calza.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');

const contexto = vm.createContext({ console, Math, JSON, Number, Object, Array, String, Date });
for (const archivo of ['src/core/negocio.js', 'src/core/iva.js', 'src/core/costeo.js']) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, archivo), 'utf8'), contexto, { filename: archivo });
}
const { Costeo, Iva } = vm.runInContext('({ Costeo, Iva })', contexto);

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

/* ================================================================
   Piezas sueltas
   ================================================================ */
console.log('\nUnidades');
revisar('2 kg son 2.000 g', Costeo.convertir(2, 'kg', 'g'), 2000);
revisar('1,5 L son 1.500 ml', Costeo.convertir(1.5, 'L', 'ml'), 1500);
revisar('Una docena son 12 unidades', Costeo.convertir(1, 'docena', 'unidad'), 12);
revisar('"u" se entiende como unidad', Costeo.convertir(50, 'u', 'unidad'), 50);
revisar('Kilos a mililitros no se puede', Costeo.convertir(1, 'kg', 'ml'), null);

console.log('\nRepartir sin perder un peso');
revisar('100 en tres partes iguales', Costeo.repartir(100, [1, 1, 1]), [34, 33, 33]);
revisar('Proporcional', Costeo.repartir(1000, [1, 3]), [250, 750]);
let descuadres = 0;
for (let t = 0; t < 3000; t += 7) {
  const p = Costeo.repartir(t, [3, 7, 11, 0, 2]);
  if (p.reduce((a, b) => a + b, 0) !== t) descuadres++;
}
revisar('La suma de lo repartido es siempre el total', descuadres, 0);

console.log('\nPrecio con IVA ↔ neto');
revisar('$2.500 con IVA son $2.101 netos', Costeo.netoDePrecio(2500, false), 2101);
revisar('Exento: el precio es el neto', Costeo.netoDePrecio(2500, true), 2500);
let inversos = 0;
for (let n = 1; n < 50000; n += 13) {
  const p = Costeo.precioParaNeto(n, false);
  if (Iva.separar(p).neto < n || (p > 1 && Iva.separar(p - 1).neto >= n)) inversos++;
}
revisar('precioParaNeto da el precio más bajo que llega al neto', inversos, 0);

console.log('\nPromedio ponderado (PPP)');
revisar('Una compra: 2 kg de palta a $9.000 → $4,5/g', Costeo.ppp([{ tipo: 'compra', cantidad: 2000, valorMili: 9000000 }]).costoMili, 4500);
revisar('Mezcla lo que quedaba con lo nuevo', Costeo.ppp([
  { tipo: 'compra', cantidad: 2000, valorMili: 9000000 },
  { tipo: 'uso', cantidad: -1000 },
  { tipo: 'compra', cantidad: 1000, valorMili: 6000000 },
]).costoMili, 5250);
revisar('Usar no cambia el costo, solo el stock', Costeo.ppp([
  { tipo: 'compra', cantidad: 2000, valorMili: 9000000 },
  { tipo: 'uso', cantidad: 500 },
]), { stock: 1500, valorMili: 6750000, costoMili: 4500 });
revisar('Con la bodega en cero, la compra nueva parte de nuevo', Costeo.ppp([
  { tipo: 'compra', cantidad: 1000, valorMili: 4000000 },
  { tipo: 'uso', cantidad: 1000 },
  { tipo: 'compra', cantidad: 1000, valorMili: 6000000 },
]).costoMili, 6000);

console.log('\nMano de obra');
revisar('Sueldo de $520.000 por 40 h/semana → $50 el minuto', Costeo.costoPorMinutoMili({ pago: 'mensual', monto: 520000, horasSemana: 40 }), 50000);
revisar('1,5 min a $50 el minuto → $75', Costeo.costoMod({ mod: { modo: 'por_minuto', valor: 1.5, trabajadorId: 't' } },
  [{ id: 't', pago: 'mensual', monto: 520000, horasSemana: 40 }]), 75000);
revisar('$30.000 al día, 8 h × 5 días → $62,5 el minuto', Costeo.costoPorMinutoMili({ pago: 'por_dia', monto: 30000, horasSemana: 40, diasSemana: 5 }), 62500);
revisar('Por unidad: $150 cada uno', Costeo.costoMod({ mod: { modo: 'por_unidad', valor: 150 } }, []), 150000);
revisar('Por unidad sin valor en la receta: el de su ficha', Costeo.costoMod({ mod: { modo: 'por_unidad', trabajadorId: 'p' } },
  [{ id: 'p', pago: 'por_unidad', monto: 120 }]), 120000);

console.log('\nSemáforo (objetivo 60 %)');
revisar('60 % es verde', Costeo.semaforo(600, 60), 'verde');
revisar('44,6 % es amarillo', Costeo.semaforo(446, 60), 'amarillo');
revisar('29,9 % es rojo', Costeo.semaforo(299, 60), 'rojo');
revisar('Negativo es rojo', Costeo.semaforo(-50, 60), 'rojo');

/* ================================================================
   El carro de completos (ESPEC-COSTEO.md §6)
   Compras con factura, negocio afecto a IVA. Los montos de la
   espec son NETOS: acá se anotan como vienen en la factura (con
   IVA) para probar que el motor costea al neto.
   ================================================================ */
console.log('\nEl carro de completos: insumos');

const conIva = neto => ({ monto: neto + Math.round(neto * 19 / 100), ivaFactura: Math.round(neto * 19 / 100) });
const compraInsumo = (id, insumoId, cantidad, unidadCompra, neto) => ({
  id, fecha: '2026-10-01', documento: 'factura', estado: 'vigente', ...conIva(neto),
  lineas: [{ insumoId, cantidad, unidadCompra, precio: 1 }],
});
const gasto = (id, descripcion, claseCosto, comportamiento, neto, documento) => ({
  id, fecha: '2026-10-15', descripcion, claseCosto, comportamiento, estado: 'vigente',
  documento: documento || 'sin_documento',
  ...(documento === 'factura' ? conIva(neto) : { monto: neto, ivaFactura: null }),
  lineas: [],
});

const negocio = {
  ajustes: { exentoIva: false, descontarInsumos: false, baseCif: 'unidades', margenObjetivo: 60 },
  insumos: [
    { id: 'pan',     nombre: 'Pan de completo', unidad: 'unidad', clase: 'mpd' },
    { id: 'vienesa', nombre: 'Vienesa',         unidad: 'unidad', clase: 'mpd' },
    { id: 'palta',   nombre: 'Palta',           unidad: 'g',      clase: 'mpd' },
    { id: 'tomate',  nombre: 'Tomate',          unidad: 'g',      clase: 'mpd' },
  ],
  trabajadores: [],
  productos: [{
    id: 'completo', nombre: 'Completo italiano', precio: 2500, activo: true,
    receta: {
      mpd: [
        { insumoId: 'pan', cantidad: 1 },
        { insumoId: 'vienesa', cantidad: 1 },
        { insumoId: 'palta', cantidad: 60 },
        { insumoId: 'tomate', cantidad: 40 },
      ],
      mod: { modo: 'por_unidad', valor: 150 },
      mermaPct: 3,
    },
  }],
  compras: [
    compraInsumo('c-pan', 'pan', 50, 'unidad', 9000),
    compraInsumo('c-vie', 'vienesa', 20, 'u', 5200),
    compraInsumo('c-pal', 'palta', 2, 'kg', 9000),
    compraInsumo('c-tom', 'tomate', 5, 'kg', 9000),
    // CIF: $126.000
    gasto('g-mpi',  'Mayo, mostaza, sal', 'mpi',      'variable', 45000),
    gasto('g-gas',  'Gas',                'cif_otro', 'variable', 30000, 'factura'),
    gasto('g-luz',  'Luz',                'cif_otro', 'fijo',     15000, 'boleta'),
    gasto('g-moi',  'Ayudante de cocina', 'moi',      'fijo',     36000),
    // Distribución: $310.000
    gasto('g-rep',  'Repartidor',         'distribucion', 'fijo',     250000),
    gasto('g-ben',  'Bencina',            'distribucion', 'variable',  60000, 'boleta'),
    // Administración: $280.000
    gasto('g-arr',  'Arriendo',           'administracion', 'fijo', 200000),
    gasto('g-con',  'Contador',           'administracion', 'fijo',  50000, 'factura'),
    gasto('g-pat',  'Patente e internet', 'administracion', 'fijo',  30000),
  ],
  ventas: [],
  stock: [],
};

const hasta = '2026-10-31';
const costos = {};
negocio.insumos.forEach(i => { costos[i.id] = Costeo.costoDeInsumo(negocio, i, hasta).costoMili; });
revisar('Costo de uso en milipesos: pan $180, vienesa $260, palta $4,5/g, tomate $1,8/g',
  costos, { pan: 180000, vienesa: 260000, palta: 4500, tomate: 1800 });

console.log('\nLa ficha de costo del completo (con el CIF de 210 como dice la espec)');
const ficha0 = Costeo.fichaDeCosto(negocio.productos[0], {
  insumos: negocio.insumos, costosMili: costos, trabajadores: [], exento: false,
  margenObjetivo: 60, cifUnidadMili: 210000,
});
revisar('Precio neto $2.101', ficha0.neto, 2101);
revisar('Líneas: $180, $260, $270, $72', ficha0.lineas.map(l => l.pesos), [180, 260, 270, 72]);
revisar('Merma 3 %: $23', ficha0.mermaPesos, 23);
revisar('Materia prima directa con merma: $805', ficha0.mpd, 805);
revisar('Mano de obra directa: $150', ficha0.mod, 150);
revisar('Costos indirectos: $210', ficha0.cif, 210);
revisar('Costo unitario: $1.165', ficha0.costoUnitario, 1165);
revisar('Margen: $936', ficha0.margen, 936);
revisar('Margen: 44,6 %', ficha0.margenPorMil, 446);
revisar('Semáforo amarillo', ficha0.semaforo, 'amarillo');
revisar('Para 60 % de margen, $3.466 con IVA', ficha0.precioSugerido, 3466);
revisar('Al vender se fotografía lo directo: $955 (805 + 150)', ficha0.foto, { costo: 955, costeo: { mpd: 805, mod: 150 } });

console.log('\nEl mes: 600 completos, cada uno una boleta');
for (let i = 0; i < 600; i++) {
  negocio.ventas.push({
    id: `v${i}`, fecha: `2026-10-${String(1 + (i % 30)).padStart(2, '0')}`,
    documento: 'boleta', estado: 'pagada', pagado: 2500,
    lineas: [{ productoId: 'completo', nombre: 'Completo italiano', cantidad: 1, precio: 2500, ...ficha0.foto }],
  });
}
// Una venta anulada y una de otro mes no cuentan.
negocio.ventas.push({ id: 'anulada', fecha: '2026-10-10', documento: 'boleta', estado: 'anulada',
  lineas: [{ productoId: 'completo', cantidad: 5, precio: 2500, costo: 955 }] });
negocio.ventas.push({ id: 'nov', fecha: '2026-11-01', documento: 'boleta', estado: 'pagada',
  lineas: [{ productoId: 'completo', cantidad: 1, precio: 2500, costo: 955 }] });

const er = Costeo.estadoDeResultados(negocio, '2026-10');
revisar('Ventas netas: $1.260.600', er.ventasNetas, 1260600);
revisar('CIF real del mes: $126.000', er.cif, 126000);
revisar('Costo de ventas: $699.000', er.costoVentas, 699000);
revisar('Margen bruto: $561.600', er.margenBruto, 561600);
revisar('Distribución $310.000 y administración $280.000',
  [er.distribucion, er.administracion], [310000, 280000]);
revisar('Resultado operacional: −$28.400', er.resultadoOperacional, -28400);
revisar('Sin gastos financieros, el resultado del mes es el mismo', er.resultado, -28400);
revisar('Las compras de insumos directos van a bodega, no al resultado', er.gastos.inventario, 32200);
revisar('Nada quedó sin clasificar', er.gastos.sinClasificar, { cantidad: 0, monto: 0 });

console.log('\nCIF estimado para la ficha de noviembre (sale de octubre)');
const est = Costeo.cifEstimado(negocio, '2026-11');
revisar('$126.000 ÷ 600 = $210 por unidad', [est.hayHistoria, est.cifUnidadMili], [true, 210000]);
revisar('Sin historia: $0, y lo dice', Costeo.cifEstimado(negocio, '2026-09').hayHistoria, false);
const ficha = Costeo.fichaDeCosto(negocio.productos[0], {
  insumos: negocio.insumos, costosMili: costos, exento: false, margenObjetivo: 60, ...est,
});
revisar('La ficha con el CIF estimado calza: $1.165', ficha.costoUnitario, 1165);

console.log('\nCosteo variable y punto de equilibrio');
const cv = Costeo.costeoVariable(er);
revisar('Costos fijos: $581.000', cv.fijos, 581000);
revisar('Costos variables: $708.000 (lo directo + mayo, gas y bencina)', cv.variables, 708000);
revisar('Margen de contribución: $552.600', cv.mcTotal, 552600);
revisar('El costeo variable da el mismo resultado: −$28.400', cv.resultado, -28400);
revisar('Punto de equilibrio: 631 completos', cv.puntoEquilibrioUnidades, 631);
revisar('Faltan 31', cv.faltan, 31);
revisar('Punto de equilibrio en ventas netas: $1.325.387', cv.puntoEquilibrioPesos, 1325387);
// Comprobación a mano: 631 × $921 de MC = $581.151 ≥ $581.000, y 630 × $921 = $580.230 no alcanza.
revisar('631 alcanzan y 630 no', [631 * 921 >= 581000, 630 * 921 >= 581000], [true, false]);

console.log('\nLa conclusión del mes');
revisar('Dice lo que pasó y las dos salidas, calculadas',
  Costeo.conclusionDelMes(er, cv, { exento: false }),
  'Este mes perdiste $28.400. El margen de los completos cubre la cocina, pero no alcanza para el reparto y el arriendo. Con 31 completos más al mes, o subiendo el precio a $2.557, quedas en cero.');
// $2.557 con IVA son $2.149 netos: 48 más por completo × 600 = $28.800 ≥ $28.400.
revisar('$2.557 son $2.149 netos, y $2.556 no alcanza', [Costeo.netoDePrecio(2557), Costeo.netoDePrecio(2556)], [2149, 2148]);

console.log('\nSimular precio');
const sim = Costeo.simularPrecio(ficha, 3000, { exento: false, costoVariableUnidad: 1180, costosFijos: 581000 });
revisar('A $3.000: neto $2.521, margen $1.356 (53,8 %)', [sim.neto, sim.margen, sim.margenPorMil], [2521, 1356, 538]);
revisar('…y el punto de equilibrio baja a 434', sim.puntoEquilibrio, 434);

console.log('\nIngeniería de menú y ranking');
const menu = Costeo.ingenieriaDeMenu(er, negocio.productos);
revisar('Con un solo producto, es estrella', menu.productos.map(p => p.cuadrante), ['estrella']);
const erFalso = { productos: [
  { productoId: 'a', nombre: 'Completo',    unidades: 600, margen: 600 * 900 },
  { productoId: 'b', nombre: 'Papas fritas', unidades: 400, margen: 400 * 300 },
  { productoId: 'c', nombre: 'Churrasco',   unidades: 50,  margen: 50 * 1500 },
  { productoId: 'd', nombre: 'Jugo',        unidades: 40,  margen: 40 * 200 },
] };
const menu4 = Costeo.ingenieriaDeMenu(erFalso, []);
revisar('Corte de popularidad: 70 % del promedio (1.090 ÷ 4 × 0,7)', menu4.corteUnidades, 190.75);
revisar('Estrella, caballo, rompecabezas y perro',
  menu4.productos.map(p => p.cuadrante), ['estrella', 'caballo', 'rompecabezas', 'perro']);
revisar('Un producto a la venta que no se vendió es perro',
  Costeo.ingenieriaDeMenu(er, negocio.productos.concat([{ id: 'x', nombre: 'Vegano', activo: true }])).productos[1].cuadrante, 'perro');
revisar('El ranking va por margen total', Costeo.rankingPorMargen(erFalso).map(p => p.productoId), ['a', 'b', 'c', 'd']);

console.log('\nEn qué se va la plata');
revisar('MPD, MOD, CIF, distribución y administración',
  er.enQueSeVa, [
    { clave: 'mpd', monto: 483000 }, { clave: 'mod', monto: 90000 }, { clave: 'cif', monto: 126000 },
    { clave: 'distribucion', monto: 310000 }, { clave: 'administracion', monto: 280000 },
  ]);

/* ================================================================
   Casos de borde
   ================================================================ */
console.log('\nCasos de borde');
const sinRegla = Costeo.gastosDelMes({ compras: [
  { id: 'x', fecha: '2026-10-05', monto: 50000, categoria: 'otros', estado: 'vigente' },
  { id: 'y', fecha: '2026-10-05', monto: 80000, categoria: 'mercaderia', estado: 'vigente' },
  { id: 'z', fecha: '2026-10-05', monto: 90000, claseCosto: 'administracion', estado: 'anulada' },
] }, '2026-10');
revisar('Un gasto viejo sin clase se informa, no se adivina', sinRegla.sinClasificar, { cantidad: 1, monto: 50000 });
revisar('La mercadería va a bodega', sinRegla.inventario, 80000);
revisar('Un gasto anulado no cuenta', sinRegla.administracion, 0);

revisar('Con boleta, la compra se costea al total (el IVA no se recupera)',
  Costeo.netoDeCompra({ monto: 11900, documento: 'boleta' }, false), 11900);
revisar('Con factura, al neto', Costeo.netoDeCompra({ monto: 11900, documento: 'factura', ivaFactura: null }, false), 10000);
revisar('Negocio exento: la factura se costea al total', Costeo.netoDeCompra({ monto: 11900, documento: 'factura' }, true), 11900);

revisar('El pago a la MOD no se resta dos veces',
  Costeo.gastosDelMes({ compras: [{ id: 'm', fecha: '2026-10-30', monto: 90000, claseCosto: 'mod', estado: 'vigente' }] }, '2026-10').fijos, 0);

const manual = Costeo.fichaDeCosto({ id: 'b', nombre: 'Bebida', precio: 1190, costo: 600 }, { exento: false });
revisar('Un producto sin receta usa su costo manual (regla 6)', [manual.manual, manual.costoUnitario, manual.neto, manual.margen], [true, 600, 1000, 400]);

const conPpp = JSON.parse(JSON.stringify(negocio));
conPpp.ajustes.descontarInsumos = true;
conPpp.compras.push({ id: 'c-pal2', fecha: '2026-10-20', documento: 'sin_documento', estado: 'vigente', monto: 6000,
  lineas: [{ insumoId: 'palta', cantidad: 1, unidadCompra: 'kg', precio: 6000 }] });
conPpp.stock = [{ insumoId: 'palta', cantidad: -1000, fecha: '2026-10-10' }];
revisar('Con bodega: la palta pasa a $5,25/g (1 kg a $4,5 + 1 kg a $6)',
  Costeo.costoDeInsumo(conPpp, conPpp.insumos[2], '2026-10-31'), { costoMili: 5250, stock: 2000, compras: 2 });

const viejo = JSON.parse(JSON.stringify(negocio));
viejo.compras.push({ id: 'c-pal3', fecha: '2027-02-01', documento: 'sin_documento', estado: 'vigente', monto: 7000,
  lineas: [{ insumoId: 'palta', cantidad: 1, unidadCompra: 'kg', precio: 7000 }] });
revisar('Sin bodega, una compra de hace más de 90 días ya no pesa',
  Costeo.costoDeInsumo(viejo, viejo.insumos[2], '2027-02-15').costoMili, 7000);

const subio = Costeo.insumosQueMasSubieron(viejo, '2027-02-15');
revisar('Insumos que más subieron: la palta, +55,6 %', subio.map(x => [x.insumoId, x.variacionPorMil]), [['palta', 556]]);

revisar('Base MPD: el CIF se reparte según la materia prima', Costeo.fichaDeCosto(negocio.productos[0], {
  insumos: negocio.insumos, costosMili: costos, cifBase: 'mpd', cifTasaPorMil: 261,
}).cif, 210);

revisar('Ganancia: lo dice antes de impuestos',
  Costeo.conclusionDelMes({ cuantasVentas: 3, resultadoOperacional: 120000, productos: [] }, {}),
  'Este mes ganaste $120.000, antes de impuestos. El impuesto lo ve tu contador.');

revisar('Plurales: hamburguesas, papas, completos', ['Hamburguesa doble', 'Papas fritas', 'Completo'].map(n => Costeo.plural(n)),
  [{ palabra: 'hamburguesas', articulo: 'las' }, { palabra: 'papas', articulo: 'las' }, { palabra: 'completos', articulo: 'los' }]);

revisar('El historial termina en el mes pedido, no en el anterior',
  Costeo.historialDeResultados(negocio, '2026-10', 3).map(m => m.periodo), ['2026-08', '2026-09', '2026-10']);

/* ---------------- Montos enteros, siempre ---------------- */
const numeros = [];
const juntar = o => {
  if (typeof o === 'number') numeros.push(o);
  else if (o && typeof o === 'object') Object.entries(o).forEach(([k, v]) => {
    if (k !== 'unidades' && k !== 'corteUnidades' && k !== 'cantidad') juntar(v);
  });
};
juntar(er); juntar(cv); juntar(ficha);
revisar('Ningún monto del motor tiene decimales', numeros.filter(n => !Number.isInteger(n)), []);

console.log(`\n${hechas - fallos} de ${hechas} pruebas pasaron.`);
if (fallos) process.exit(1);
