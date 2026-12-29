/* ============================================================
   herramientas/probar-datos-costeo.js

   Prueba la puerta del costeo (src/datos-costeo.js) de punta a
   punta, con el almacenamiento de verdad (un localStorage de
   mentira en memoria): insumos con sus compras, la receta del
   completo, los gastos con plantilla, los que se repiten y el
   equipo. Es el criterio de la Fase 2 de ESPEC-COSTEO.md: la ficha
   que se arma desde las pantallas tiene que calzar con la Fase 1.

   Uso:
     node herramientas/probar-datos-costeo.js

   Termina con error si alguna prueba no calza.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');

const memoria = {};
const localStorage = {
  getItem: k => (k in memoria ? memoria[k] : null),
  setItem: (k, v) => { memoria[k] = String(v); },
  removeItem: k => { delete memoria[k]; },
};

const contexto = vm.createContext({
  console, Intl, Date, Math, JSON, Number, RegExp, Object, Array, String, Boolean,
  Set, Map, isNaN, parseInt, parseFloat, localStorage,
});

const ARCHIVOS = [
  'src/data/categorias.js', 'src/data/tecnicas.js', 'src/data/estacionales.js',
  'src/core/fechas.js', 'src/core/dinero.js', 'src/core/calculos.js', 'src/core/sugerencias.js',
  'src/core/negocio.js', 'src/core/bitacora.js', 'src/core/sueldo.js',
  'src/storage/esquema.js', 'src/storage/migraciones.js', 'src/storage/almacenamiento.js',
  'src/datos.js', 'src/datos-negocio.js',
  'src/core/iva.js', 'src/core/costeo.js', 'src/datos-costeo.js',
];
for (const archivo of ARCHIVOS) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, archivo), 'utf8'), contexto, { filename: archivo });
}
const { Datos, DatosNegocio, DatosCosteo, Costeo, Fechas } =
  vm.runInContext('({ Datos, DatosNegocio, DatosCosteo, Costeo, Fechas })', contexto);

let fallos = 0;
let hechas = 0;

function revisar(titulo, obtenido, esperado) {
  hechas++;
  if (JSON.stringify(obtenido) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`  ✗ ${titulo}`);
    console.log(`      esperaba: ${JSON.stringify(esperado)}`);
    console.log(`      obtuvo:   ${JSON.stringify(obtenido)}`);
  } else {
    console.log(`  ✓ ${titulo}`);
  }
}

function revisarQueSeQueje(titulo, fn) {
  hechas++;
  try {
    fn();
    fallos++;
    console.log(`  ✗ ${titulo}`);
    console.log('      esperaba un error y no hubo ninguno');
  } catch (e) {
    console.log(`  ✓ ${titulo}  ("${e.message}")`);
  }
}

/* Las fechas van ancladas a hoy: el CIF estimado mira el mes anterior. */
const hoy = Fechas.hoyISO();
const periodo = hoy.slice(0, 7);
const anterior = Costeo.periodoAnterior(periodo, 1);
const siguiente = Costeo.periodoAnterior(periodo, -1);

Datos.cargar();
DatosNegocio.encender({ nombre: 'Carro de completos', rubro: 'Comida' });

/* ---------------------------------------------------------------- */
console.log('\nInsumos y sus compras');

const pan = DatosCosteo.agregarInsumo({ nombre: 'Pan de completo', unidad: 'unidad', clase: 'mpd' });
const vienesa = DatosCosteo.agregarInsumo({ nombre: 'Vienesa', unidad: 'unidad', clase: 'mpd' });
const palta = DatosCosteo.agregarInsumo({ nombre: 'Palta', unidad: 'g', clase: 'mpd' });
const tomate = DatosCosteo.agregarInsumo({ nombre: 'Tomate', unidad: 'g', clase: 'mpd' });
const mayo = DatosCosteo.agregarInsumo({ nombre: 'Mayo', unidad: 'g', clase: 'mpi' });

revisarQueSeQueje('No deja dos insumos con el mismo nombre', () =>
  DatosCosteo.agregarInsumo({ nombre: 'palta', unidad: 'g' }));
revisarQueSeQueje('Sin unidad no se crea', () => DatosCosteo.agregarInsumo({ nombre: 'Sal', unidad: 'kilo' }));

// Con factura: el total trae IVA y se costea al neto.
const factura = (insumo, cantidad, unidadCompra, neto) => DatosCosteo.comprarInsumos({
  lineas: [{ insumoId: insumo.id, cantidad, unidadCompra, total: Math.round(neto * 1.19) }],
  documento: 'factura', fecha: `${anterior}-01`,
});
const cPan = factura(pan, 50, 'unidad', 9000);
factura(vienesa, 20, 'unidad', 5200);
factura(palta, 2, 'kg', 9000);
factura(tomate, 5, 'kg', 9000);

revisar('La compra es un gasto del negocio con folio y bitácora',
  [cPan.folio, cPan.monto, cPan.categoria, DatosNegocio.historialDe(cPan.id).length], [1, 10710, 'insumos', 1]);
revisar('Costos de uso: $180, $260, $4,5/g y $1,8/g',
  [pan, vienesa, palta, tomate].map(i => DatosCosteo.costoDe(i.id).costoMili), [180000, 260000, 4500, 1800]);
revisar('Entraron a la bodega en unidad de uso (2 kg → 2.000 g)', DatosCosteo.stockDe(palta.id), 2000);
revisar('Y no ensucian las existencias de los productos', Object.keys(vm.runInContext('Negocio', contexto).existencias(DatosNegocio.todo())), []);
revisar('El historial muestra lo que salió cada gramo', DatosCosteo.historialDePrecios(palta.id).map(x => x.costoMili), [4500]);
revisarQueSeQueje('No se cambia la unidad de un insumo con compras', () =>
  DatosCosteo.editarInsumo(palta.id, { unidad: 'ml' }));

/* ---------------------------------------------------------------- */
console.log('\nLa receta del completo');

const completo = DatosNegocio.agregarProducto({ nombre: 'Completo italiano', precio: 2500, costo: 0, controlaStock: false });
const receta = {
  mpd: [
    { insumoId: pan.id, cantidad: 1 }, { insumoId: vienesa.id, cantidad: 1 },
    { insumoId: palta.id, cantidad: 60 }, { insumoId: tomate.id, cantidad: 40 },
  ],
  mod: { modo: 'por_unidad', valor: 150 },
  mermaPct: 3,
};
revisarQueSeQueje('Un insumo dos veces en la receta se avisa', () => DatosCosteo.guardarReceta(completo.id,
  { ...receta, mpd: [...receta.mpd, { insumoId: pan.id, cantidad: 1 }] }));
revisarQueSeQueje('Una merma de 80 % no se acepta', () => DatosCosteo.guardarReceta(completo.id, { ...receta, mermaPct: 80 }));
revisarQueSeQueje('Por tiempo sin decir quién, no', () => DatosCosteo.guardarReceta(completo.id,
  { ...receta, mod: { modo: 'por_minuto', valor: 1.5 } }));
DatosCosteo.guardarReceta(completo.id, receta);

let f = DatosCosteo.fichaDe(completo.id);
revisar('Sin un mes anterior, el CIF estimado es $0: costo $955 (805 + 150)',
  [f.mpd, f.mod, f.cif, f.costoUnitario], [805, 150, 0, 955]);
revisar('Y el contexto lo dice', DatosCosteo.contexto().cifHayHistoria, false);
revisar('Con su primera receta y sin nada en bodega, deja de contar stock',
  DatosNegocio.productoPorId(completo.id).controlaStock, false);
revisar('El costo del producto queda igual al de la receta: $955',
  DatosNegocio.productoPorId(completo.id).costo, 955);

const ventaConReceta = DatosNegocio.registrarVenta({ lineas: [{ productoId: completo.id, cantidad: 2 }] });
revisar('Al venderlo se fotografía el costo de la receta, con su desglose',
  { costo: ventaConReceta.lineas[0].costo, costeo: ventaConReceta.lineas[0].costeo },
  { costo: 955, costeo: { mpd: 805, mod: 150 } });
revisar('Aunque la línea venga del carrito sin costo, no queda en $0',
  DatosNegocio.registrarVenta({ lineas: [{ productoId: completo.id, cantidad: 1, costo: undefined }] }).lineas[0].costo, 955);
DatosNegocio.ventas().slice().forEach(v => DatosNegocio.anularVenta(v.id, 'Prueba del costo de la receta'));
revisarQueSeQueje('Un insumo que usa una receta no se borra', () => DatosCosteo.borrarInsumo(palta.id));

/* El mes anterior del caso: 600 completos y $126.000 de CIF. Se cargan
   directo al cajón, como si se hubieran vendido de a uno. */
const n = DatosNegocio.todo();
for (let i = 0; i < 600; i++) {
  n.ventas.push({ id: `v${i}`, folio: i + 1, fecha: `${anterior}-15`, estado: 'pagada', documento: 'boleta',
    pagado: 2500, lineas: [{ productoId: completo.id, nombre: 'Completo italiano', cantidad: 1, precio: 2500, ...f.foto }] });
}
DatosCosteo.anotarGasto({ descripcion: 'Mayo, mostaza, sal', monto: 45000, fecha: `${anterior}-10`, claseCosto: 'mpi', comportamiento: 'variable' });
DatosCosteo.anotarGasto({ descripcion: 'Gas', monto: 35700, documento: 'factura', fecha: `${anterior}-10`, claseCosto: 'cif_otro', comportamiento: 'variable' });
DatosCosteo.anotarGasto({ descripcion: 'Luz', monto: 15000, documento: 'boleta', fecha: `${anterior}-10`, claseCosto: 'cif_otro', comportamiento: 'fijo' });
DatosCosteo.anotarGasto({ descripcion: 'Ayudante', monto: 36000, fecha: `${anterior}-10`, claseCosto: 'moi' });
DatosCosteo.anotarGasto({ descripcion: 'Repartidor', monto: 250000, fecha: `${anterior}-10`, claseCosto: 'distribucion' });
DatosCosteo.anotarGasto({ descripcion: 'Bencina', monto: 60000, documento: 'boleta', fecha: `${anterior}-10`, claseCosto: 'distribucion', comportamiento: 'variable' });
const arriendo = DatosCosteo.anotarGasto({ descripcion: 'Arriendo', monto: 200000, fecha: `${anterior}-05`, claseCosto: 'administracion', repite: true });
DatosCosteo.anotarGasto({ descripcion: 'Contador', monto: 59500, documento: 'factura', fecha: `${anterior}-10`, claseCosto: 'administracion' });
DatosCosteo.anotarGasto({ descripcion: 'Patente e internet', monto: 30000, fecha: `${anterior}-10`, claseCosto: 'administracion' });

f = DatosCosteo.fichaDe(completo.id);
revisar('Con el mes anterior, la ficha calza con la Fase 1: $1.165, margen $936 (44,6 %)',
  [f.cif, f.costoUnitario, f.margen, f.margenPorMil, f.semaforo, f.precioSugerido], [210, 1165, 936, 446, 'amarillo', 3466]);
const er = Costeo.estadoDeResultados(DatosNegocio.todo(), anterior);
revisar('Y el mes anterior da −$28.400, como en la espec', [er.margenBruto, er.resultadoOperacional], [561600, -28400]);
revisar('La base de equilibrio sale de ese mes: fijos $581.000, $225 variables por unidad',
  DatosCosteo.baseDeEquilibrio(), { periodo: anterior, fijos: 581000, variablePorUnidad: 225 });
revisar('La alternativa: la palta pesa 23,2 %; con 50 g el margen sube a 46,7 %',
  (a => [a.nombre, a.pesoPorMil, a.nuevaCantidad, a.nuevoMargenPorMil])(DatosCosteo.alternativaDe(completo.id)),
  ['Palta', 232, 50, 467]);

/* ---------------------------------------------------------------- */
console.log('\nLos gastos que se repiten');

const por = DatosCosteo.recurrentesPorConfirmar(periodo);
revisar('El arriendo del mes pasado aparece para confirmar este mes, el día 5',
  por.map(x => [x.origen.descripcion, x.fecha]), [['Arriendo', `${periodo}-05`]]);
revisar('No se anota solo: este mes todavía no hay arriendo',
  DatosNegocio.comprasDelMes(...periodo.split('-').map((x, i) => (i ? Number(x) - 1 : Number(x)))).length, 0);
const confirmado = DatosCosteo.confirmarRecurrente(arriendo.id, periodo, { monto: 210000 });
revisar('Al confirmarlo queda anotado, con el monto corregido y su cadena',
  [confirmado.monto, confirmado.claseCosto, confirmado.recurrenteDe, confirmado.fecha], [210000, 'administracion', arriendo.id, `${periodo}-05`]);
revisar('Ya no se propone dos veces el mismo mes', DatosCosteo.recurrentesPorConfirmar(periodo).length, 0);
revisarQueSeQueje('Confirmarlo otra vez se avisa', () => DatosCosteo.confirmarRecurrente(arriendo.id, periodo));
revisar('El mes siguiente lo propone de nuevo', DatosCosteo.recurrentesPorConfirmar(siguiente).length, 1);
DatosCosteo.dejarDeRepetir(confirmado.id);
revisar('"Ya no se repite" lo saca desde el mes siguiente', DatosCosteo.recurrentesPorConfirmar(siguiente).length, 0);
revisar('Y queda en la bitácora', DatosNegocio.historialDe(confirmado.id).map(e => e.accion), ['crear', 'clasificar']);

/* ---------------------------------------------------------------- */
console.log('\nGastos sin tipo');

const viejo = DatosNegocio.registrarCompra({ descripcion: 'Arriendo bodega', monto: 80000, categoria: 'arriendo', fecha: hoy });
revisar('Un gasto anotado como antes queda sin tipo, y se informa', DatosCosteo.sinClasificar(periodo).map(c => c.id), [viejo.id]);
revisar('El motor lo informa y no lo suma a ningún lado',
  Costeo.gastosDelMes(DatosNegocio.todo(), periodo).sinClasificar, { cantidad: 1, monto: 80000 });
DatosNegocio.cambiarCosteoDeCompra(viejo.id, { claseCosto: 'administracion', comportamiento: 'fijo' });
revisar('Al clasificarlo deja de estar sin tipo', DatosCosteo.sinClasificar(periodo).length, 0);
revisar('La bitácora guarda cómo era', (e => [e.accion, e.antes.claseCosto, e.despues.claseCosto])(DatosNegocio.historialDe(viejo.id).pop()),
  ['clasificar', null, 'administracion']);
revisarQueSeQueje('Un gasto sin tipo elegido no se anota', () => DatosCosteo.anotarGasto({ descripcion: 'x', monto: 1000 }));

/* ---------------------------------------------------------------- */
console.log('\nAnular una compra de insumos');

const cara = DatosCosteo.comprarInsumos({ lineas: [{ insumoId: palta.id, cantidad: 1, unidadCompra: 'kg', total: 9000 }],
  documento: 'boleta', fecha: hoy });
revisar('Sin factura se costea al total, y se promedia: (2 kg a $4,5 + 1 kg a $9) = $6/g', DatosCosteo.costoDe(palta.id).costoMili, 6000);
revisar('Entró 1 kg más a la bodega', DatosCosteo.stockDe(palta.id), 3000);
DatosNegocio.anularCompra(cara.id, 'Me equivoqué de monto');
revisar('Anulada, el costo vuelve al de antes', DatosCosteo.costoDe(palta.id).costoMili, 4500);
revisar('Y el kilo vuelve a salir de la bodega', DatosCosteo.stockDe(palta.id), 2000);

/* ---------------------------------------------------------------- */
console.log('\nEl equipo');

const pedro = DatosNegocio.agregarFicha('empleados', {
  nombre: 'Pedro', rol: 'Arma los completos', sueldo: 520000, rolCosto: 'mod', pago: 'mensual', horasSemana: 40, diasSemana: 5,
}, 'a la persona');
revisar('La ficha guarda su papel y su jornada', [pedro.rolCosto, pedro.pago, pedro.horasSemana, pedro.diasSemana], ['mod', 'mensual', 40, 5]);
revisar('Su minuto cuesta $50', DatosCosteo.equipo().find(e => e.id === pedro.id).costoMinutoMili, 50000);
DatosCosteo.guardarReceta(completo.id, { ...receta, mod: { modo: 'por_minuto', valor: 3, trabajadorId: pedro.id } });
revisar('Por tiempo: 3 minutos de Pedro son $150, igual que antes', DatosCosteo.fichaDe(completo.id).mod, 150);
DatosNegocio.editarFicha('empleados', pedro.id, { pago: 'cualquier cosa', rolCosto: 'jefe' });
revisar('Un pago o papel raro no se guarda tal cual', [DatosNegocio.fichaPorId('empleados', pedro.id).pago,
  DatosNegocio.fichaPorId('empleados', pedro.id).rolCosto], ['mensual', null]);

/* ---------------------------------------------------------------- */
console.log('\nAjustes');

DatosNegocio.guardarAjustes({ margenObjetivo: 40 });
revisar('Con objetivo 40 %, el completo pasa a verde', DatosCosteo.fichaDe(completo.id).semaforo, 'verde');
revisarQueSeQueje('Un margen objetivo de 100 % no se acepta', () => DatosNegocio.guardarAjustes({ margenObjetivo: 100 }));

/* ---------------------------------------------------------------- */
console.log('\nSobrevive a guardar y volver a abrir');

const antes = JSON.stringify(DatosCosteo.fichaDe(completo.id));
Datos.cargar();
revisar('La ficha es la misma después de recargar', JSON.stringify(DatosCosteo.fichaDe(completo.id)), antes);
revisar('El esquema es el 12', Datos.obtener().meta.schemaVersion, 12);

/* ---------------------------------------------------------------- */
console.log('\nMercadería anotada desde Gastos');

const inventarioAntes = Costeo.gastosDelMes(DatosNegocio.todo(), periodo).inventario;
const gastoAntes = Costeo.gastosDelMes(DatosNegocio.todo(), periodo).administracion;
const poleras = DatosCosteo.anotarGasto({ descripcion: 'Poleras para revender', monto: 50000, fecha: hoy, claseCosto: 'inventario' });
revisar('Queda como compra de mercadería', [poleras.categoria, poleras.claseCosto], ['mercaderia', 'inventario']);
revisar('Va a bodega, no al gasto del mes',
  Costeo.gastosDelMes(DatosNegocio.todo(), periodo).inventario - inventarioAntes, 50000);
revisar('No toca los gastos de administración', Costeo.gastosDelMes(DatosNegocio.todo(), periodo).administracion, gastoAntes);
revisar('Y no queda sin tipo', DatosCosteo.sinClasificar(periodo).some(c => c.id === poleras.id), false);

console.log(`\n${fallos ? `${fallos} de ${hechas} pruebas fallaron.` : `Las ${hechas} pruebas pasaron: la ficha de las pantallas calza con el motor.`}`);
if (fallos) process.exit(1);
