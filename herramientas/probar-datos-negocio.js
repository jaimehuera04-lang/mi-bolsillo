/* ============================================================
   herramientas/probar-datos-negocio.js

   Prueba la puerta de datos del negocio de punta a punta, con el
   almacenamiento de verdad (un localStorage de mentira en memoria)
   y con datos.js al lado, porque lo que más importa revisar acá es
   EL PUENTE: que un retiro cree su ingreso personal, y que borrarlo
   se lleve los dos.

   Uso:
     node herramientas/probar-datos-negocio.js

   Termina con error si alguna prueba no calza.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');

/* Un localStorage en memoria: lo mismo que hace el navegador, sin navegador. */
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
  'src/data/categorias.js',
  'src/data/tecnicas.js',
  'src/data/estacionales.js',
  'src/core/fechas.js',
  'src/core/dinero.js',
  'src/core/calculos.js',
  'src/core/sugerencias.js',
  'src/core/negocio.js',
  'src/core/bitacora.js',
  'src/core/sueldo.js',
  'src/storage/esquema.js',
  'src/storage/migraciones.js',
  'src/storage/almacenamiento.js',
  'src/datos.js',
  'src/datos-negocio.js',
];
for (const archivo of ARCHIVOS) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, archivo), 'utf8'), contexto, { filename: archivo });
}
const { Datos, DatosNegocio, Negocio } =
  vm.runInContext('({ Datos, DatosNegocio, Negocio })', contexto);

/* ------------------------------------------------------------ */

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

/** Revisa que algo REVIENTE, y que reviente con un mensaje entendible. */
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

/* ------------------------------------------------------------ */

Datos.cargar();

console.log('\nEncender el negocio');

revisar('Nace apagado', DatosNegocio.estaActivo(), false);
revisarQueSeQueje('Sin nombre no se enciende', () => DatosNegocio.encender({ nombre: '  ' }));
DatosNegocio.encender({ nombre: 'Almacén Doña Rosa', rubro: 'Almacén de barrio' });
revisar('Se encendió', DatosNegocio.estaActivo(), true);
revisar('Y guardó el nombre', DatosNegocio.perfil().nombre, 'Almacén Doña Rosa');

console.log('\nProductos y variantes');

const bebida = DatosNegocio.agregarProducto({
  nombre: 'Bebida 1,5 L', precio: 1990, costo: 1200, stockInicial: 24, stockMinimo: 6,
});
revisar('El stock inicial entró al libro, no a un campo suelto',
  DatosNegocio.stockDe(bebida.id, null), 24);
revisar('Y el libro tiene una sola entrada', DatosNegocio.todo().stock.length, 1);

const polera = DatosNegocio.agregarProducto({
  nombre: 'Polera', precio: 8990, costo: 4000, stockMinimo: 3,
});
const talla_s = DatosNegocio.agregarVariante(polera.id, { nombre: 'S', stockInicial: 5 });
const talla_m = DatosNegocio.agregarVariante(polera.id, { nombre: 'M', stockInicial: 2 });
revisar('Una variante hereda el precio del producto', talla_s.precio, 8990);
revisar('El stock del producto con tallas es la suma',
  DatosNegocio.stockTotalDe(DatosNegocio.productoPorId(polera.id)), 7);

const gas = DatosNegocio.agregarProducto({
  nombre: 'Recarga de gas', precio: 24000, costo: 19000, controlaStock: false,
});
revisarQueSeQueje('Un servicio no acepta movimientos de stock',
  () => DatosNegocio.moverStock({ productoId: gas.id, cantidad: 5 }));

console.log('\nEl inventario que uno cuenta a mano');

DatosNegocio.fijarStock({ productoId: bebida.id, hay: 22 });
revisar('Contar y encontrar 22 deja 22', DatosNegocio.stockDe(bebida.id, null), 22);
revisar('Y anotó la diferencia, no el número final',
  DatosNegocio.todo().stock.filter(m => m.motivo === 'conteo')[0].cantidad, -2);

console.log('\nUna venta');

const cliente = DatosNegocio.agregarFicha('clientes', { nombre: 'Doña Marta', telefono: '+56912345678' }, 'al cliente');
const camila  = DatosNegocio.agregarFicha('empleados', { nombre: 'Camila', rol: 'Vendedora' }, 'a la persona');

const venta = DatosNegocio.registrarVenta({
  clienteId: cliente.id,
  empleadoId: camila.id,
  lineas: [{ productoId: bebida.id, cantidad: 3 }],
  medioPago: 'efectivo',
  estado: 'pagada',
});
revisar('El folio parte en 1', venta.folio, 1);
revisar('El precio lo saca del producto', venta.lineas[0].precio, 1990);
revisar('El total cuadra', DatosNegocio.totalDe(venta), 5970);
revisar('Una venta pagada queda pagada completa', venta.pagado, 5970);
revisar('Y descontó de la bodega', DatosNegocio.stockDe(bebida.id, null), 19);

const conDescuento = DatosNegocio.registrarVenta({
  lineas: [{ productoId: gas.id, cantidad: 1 }],
  descuento: 1000, estado: 'fiada', pagado: 5000,
});
revisar('El folio siguió al 2', conDescuento.folio, 2);
revisar('El descuento se resta', DatosNegocio.totalDe(conDescuento), 23000);
revisar('Y queda debiendo la diferencia', DatosNegocio.saldoPendienteDe(conDescuento), 18000);

revisarQueSeQueje('Una venta sin productos no se registra',
  () => DatosNegocio.registrarVenta({ lineas: [] }));

console.log('\nEl precio de ayer no cambia si subo el de hoy');

DatosNegocio.editarProducto(bebida.id, { precio: 2490 });
revisar('La venta de ayer conserva su precio', DatosNegocio.ventaPorId(venta.id).lineas[0].precio, 1990);
revisar('Y su total tampoco se mueve', DatosNegocio.totalDe(DatosNegocio.ventaPorId(venta.id)), 5970);

console.log('\nAbonar y anular');

DatosNegocio.abonarAVenta(conDescuento.id, 10000);
revisar('El abono baja la deuda', DatosNegocio.saldoPendienteDe(DatosNegocio.ventaPorId(conDescuento.id)), 8000);
DatosNegocio.abonarAVenta(conDescuento.id, 99999);
revisar('Pagar de más no deja saldo negativo', DatosNegocio.ventaPorId(conDescuento.id).pagado, 23000);
revisar('Y la deja pagada', DatosNegocio.ventaPorId(conDescuento.id).estado, 'pagada');

revisarQueSeQueje('Anular una venta sin motivo no se puede',
  () => DatosNegocio.anularVenta(venta.id));
revisar('Y la venta sigue igual', DatosNegocio.ventaPorId(venta.id).estado !== 'anulada', true);
DatosNegocio.anularVenta(venta.id, 'El cliente la devolvió');
revisar('Anular devuelve la mercadería a la bodega', DatosNegocio.stockDe(bebida.id, null), 22);
revisar('La venta guarda su motivo', DatosNegocio.ventaPorId(venta.id).motivoAnulacion, 'El cliente la devolvió');
revisar('La venta anulada sigue a la vista', DatosNegocio.ventaPorId(venta.id).estado, 'anulada');
revisar('Pero ya no suma al mes', DatosNegocio.resumenDelMes(
  new Date().getFullYear(), new Date().getMonth()).cuantasVentas, 1);

console.log('\nReponer con una compra');

const prov = DatosNegocio.agregarFicha('proveedores', { nombre: 'Distribuidora Sur' }, 'al proveedor');
const compra = DatosNegocio.registrarCompra({
  proveedorId: prov.id,
  descripcion: 'Pedido semanal',
  lineas: [{ productoId: bebida.id, cantidad: 12, costo: 1300 }],
});
revisar('La compra entró a la bodega', DatosNegocio.stockDe(bebida.id, null), 34);
revisar('El monto salió de las líneas', compra.monto, 12 * 1300);
revisar('Y el costo de hoy se actualizó', DatosNegocio.productoPorId(bebida.id).costo, 1300);

revisar('Un gasto ya no se puede borrar: no existe la función', typeof DatosNegocio.borrarCompra, 'undefined');
DatosNegocio.anularCompra(compra.id, 'Llegó otro pedido, este no');
revisar('Anular la compra devuelve lo que había entrado', DatosNegocio.stockDe(bebida.id, null), 22);
revisar('La compra anulada sigue a la vista, marcada',
  [DatosNegocio.compraPorId(compra.id).estado, DatosNegocio.compraPorId(compra.id).monto], ['anulada', 12 * 1300]);
revisar('Y ya no suma en los gastos del mes', DatosNegocio.resumenDelMes(
  new Date().getFullYear(), new Date().getMonth()).gastado, 0);
DatosNegocio.anularCompra(compra.id, 'otra vez');
revisar('Anularla dos veces no devuelve la mercadería dos veces', DatosNegocio.stockDe(bebida.id, null), 22);

console.log('\nCotizaciones');

const q = DatosNegocio.guardarCotizacion({
  clienteId: cliente.id,
  lineas: [{ productoId: polera.id, varianteId: talla_m.id, cantidad: 10 }],
  estado: 'enviada',
});
revisar('Se totaliza igual que una venta', DatosNegocio.totalDe(q), 89900);
revisar('Cotizar NO descuenta stock', DatosNegocio.stockDe(polera.id, talla_m.id), 2);
revisar('Trae fecha de vencimiento sola', Boolean(q.validaHasta), true);

const ventaDeQ = DatosNegocio.convertirEnVenta(q.id);
revisar('Aceptarla la convierte en venta', ventaDeQ.folio, 3);
// Vender más de lo que tienes está PERMITIDO a propósito: en un
// negocio de verdad primero se vende y después se cuadra la bodega.
// Bloquearlo obligaría a mentirle a la app justo cuando hay un cliente
// esperando. Lo que sí hace la app es avisarte (ver alertas y la
// pantalla de vender).
revisar('Ahí sí descuenta stock, y deja el negativo a la vista',
  DatosNegocio.stockDe(polera.id, talla_m.id), -8);
revisar('Y la cotización queda aceptada', DatosNegocio.cotizacionPorId(q.id).estado, 'aceptada');
revisarQueSeQueje('No se puede convertir dos veces', () => DatosNegocio.convertirEnVenta(q.id));

console.log('\nEL PUENTE: pagarme a mí mismo');

const cuenta = Datos.cuentasActivas()[0];
const movimientosAntes = Datos.obtener().movimientos.length;
const sueldoLibreAntes = Datos.resumenDelMes(new Date().getFullYear(), new Date().getMonth()).ingresos;

revisarQueSeQueje('Un retiro sin cuenta de destino no pasa',
  () => DatosNegocio.registrarRetiro({ monto: 30000 }));

const retiro = DatosNegocio.registrarRetiro({
  monto: 30000, concepto: 'Mi sueldo de este mes', cuentaDestino: cuenta.id,
});
revisar('El retiro creó UN movimiento personal',
  Datos.obtener().movimientos.length, movimientosAntes + 1);

const ingreso = Datos.obtener().movimientos.find(m => m.id === retiro.movimientoId);
revisar('Que es un ingreso', ingreso.tipo, 'ingreso');
revisar('De categoría negocio', ingreso.categoria, 'negocio');
revisar('Por el mismo monto', ingreso.monto, 30000);
revisar('A la cuenta que elegí', ingreso.cuentaDestino, cuenta.id);
revisar('Y recién ahí sube mi ingreso personal del mes',
  Datos.resumenDelMes(new Date().getFullYear(), new Date().getMonth()).ingresos,
  sueldoLibreAntes + 30000);

revisar('La venta del negocio NO entró a mis movimientos personales',
  Datos.obtener().movimientos.filter(m => m.monto === 5970).length, 0);

revisar('Un retiro ya no se puede borrar: no existe la función', typeof DatosNegocio.borrarRetiro, 'undefined');
DatosNegocio.anularRetiro(retiro.id, 'Me equivoqué de cuenta');
revisar('Anular el retiro se lleva su ingreso personal',
  Datos.obtener().movimientos.length, movimientosAntes);
revisar('Pero el retiro sigue en el negocio, anulado y con su motivo',
  [DatosNegocio.retiros().find(r => r.id === retiro.id).estado,
   DatosNegocio.retiros().find(r => r.id === retiro.id).motivoAnulacion], ['anulada', 'Me equivoqué de cuenta']);
revisar('Y ya no suma en lo que te pasaste este mes', DatosNegocio.resumenDelMes(
  new Date().getFullYear(), new Date().getMonth()).retirado, 0);
revisar('Sin dejar un ingreso huérfano inflando el mes',
  Datos.resumenDelMes(new Date().getFullYear(), new Date().getMonth()).ingresos,
  sueldoLibreAntes);

console.log('\nBorrar sin romper la historia');

revisarQueSeQueje('Un producto ya vendido no se borra',
  () => DatosNegocio.borrarProducto(bebida.id));
DatosNegocio.archivarProducto(bebida.id);
revisar('Archivado desaparece de la lista', DatosNegocio.productos().some(p => p.id === bebida.id), false);
revisar('Pero sigue estando para las ventas viejas', Boolean(DatosNegocio.productoPorId(bebida.id)), true);

const sinVender = DatosNegocio.agregarProducto({ nombre: 'Prueba', precio: 100, costo: 50 });
DatosNegocio.borrarProducto(sinVender.id);
revisar('Uno que nunca se vendió sí se borra', DatosNegocio.productoPorId(sinVender.id), null);

const ventasDelCliente = DatosNegocio.todo().ventas.filter(v => v.clienteId === cliente.id).length;
DatosNegocio.borrarFicha('clientes', cliente.id);
revisar('Borrar un cliente no borra sus ventas',
  DatosNegocio.todo().ventas.length >= ventasDelCliente, true);
revisar('Solo las suelta', DatosNegocio.todo().ventas.every(v => v.clienteId !== cliente.id), true);

console.log('\nApagar no es borrar');

const cuantosProductos = DatosNegocio.productos(true).length;
DatosNegocio.apagar();
revisar('Queda apagado', DatosNegocio.estaActivo(), false);
revisar('Y no perdió ni un producto', DatosNegocio.productos(true).length, cuantosProductos);

console.log('\nLos respaldos del negocio no son huérfanos');

DatosNegocio.encender({ nombre: 'Almacén Doña Rosa' });
const conFoto = DatosNegocio.agregarProducto({
  nombre: 'Con foto', precio: 100, costo: 50,
  fotos: [{ id: 'foto-1', nombre: 'polera.jpg', tipo: 'image/jpeg', tamano: 1234 }],
});
revisar('La foto de un producto cuenta como respaldo vivo',
  Datos.idsDeAdjuntosVivos().has('foto-1'), true);

/* ------------------------------------------------------------
   El documento de cada venta y compra (IVA, esquema 8).
   La app no emite nada: solo anota qué papel se usó.
   ------------------------------------------------------------ */
console.log('\nEl documento de cada venta y compra');

const movimientosAntesDelIva = Datos.obtener().movimientos.length;
const prodIva = DatosNegocio.agregarProducto({ nombre: 'Queso', precio: 1190, costo: 700 });

revisar('Un negocio nuevo trae boleta como documento habitual',
  DatosNegocio.ajustes().documentoHabitual, 'boleta');
revisar('Y no es exento de fábrica', DatosNegocio.ajustes().exentoIva, false);

const vSinDecir = DatosNegocio.registrarVenta({ lineas: [{ productoId: prodIva.id, cantidad: 1, precio: 1190 }] });
revisar('Una venta sin documento elegido toma el habitual', vSinDecir.documento, 'boleta');

const vFactura = DatosNegocio.registrarVenta({ documento: 'factura', lineas: [{ productoId: prodIva.id, cantidad: 1, precio: 1190 }] });
revisar('Una venta con factura queda con factura', vFactura.documento, 'factura');

const vRara = DatosNegocio.registrarVenta({ documento: 'cualquier-cosa', lineas: [{ productoId: prodIva.id, cantidad: 1, precio: 1190 }] });
revisar('Un documento inválido no se guarda: cae al habitual', vRara.documento, 'boleta');

DatosNegocio.guardarAjustes({ documentoHabitual: 'sin_documento' });
revisar('El habitual se puede cambiar', DatosNegocio.ajustes().documentoHabitual, 'sin_documento');
const vHabitual = DatosNegocio.registrarVenta({ lineas: [{ productoId: prodIva.id, cantidad: 1, precio: 1190 }] });
revisar('Y la siguiente venta lo usa', vHabitual.documento, 'sin_documento');
DatosNegocio.guardarAjustes({ documentoHabitual: 'nada-que-ver' });
revisar('Un habitual inválido no se guarda', DatosNegocio.ajustes().documentoHabitual, 'sin_documento');
DatosNegocio.guardarAjustes({ documentoHabitual: 'boleta', exentoIva: true });
revisar('El negocio se puede marcar exento', DatosNegocio.ajustes().exentoIva, true);
DatosNegocio.guardarAjustes({ exentoIva: false });

const cFactura = DatosNegocio.registrarCompra({ documento: 'factura', monto: 2380, ivaFactura: 381 });
revisar('Una factura de compra guarda el IVA que dice el papel', [cFactura.documento, cFactura.ivaFactura], ['factura', 381]);

const cSinIva = DatosNegocio.registrarCompra({ documento: 'factura', monto: 1190, ivaFactura: '' });
revisar('Sin IVA escrito, queda null para que se calcule', cSinIva.ivaFactura, null);

const cBoleta = DatosNegocio.registrarCompra({ documento: 'boleta', monto: 5000, ivaFactura: 798 });
revisar('Una boleta de compra no guarda IVA aunque se lo manden', cBoleta.ivaFactura, null);

let errorIva = '';
try { DatosNegocio.registrarCompra({ documento: 'factura', monto: 1000, ivaFactura: 5000 }); }
catch (e) { errorIva = e.message; }
revisar('Un IVA mayor que el total se rechaza con una explicación',
  /mayor que el total/.test(errorIva), true);

const cotIva = DatosNegocio.guardarCotizacion({ lineas: [{ productoId: prodIva.id, cantidad: 1, precio: 1190 }] });
const deCot = DatosNegocio.convertirEnVenta(cotIva.id, { documento: 'factura' });
revisar('Una cotización que se vuelve venta respeta el documento elegido', deCot.documento, 'factura');

// Corregir una venta "de antes" (sin tipo anotado).
const vieja = DatosNegocio.registrarVenta({ lineas: [{ productoId: prodIva.id, cantidad: 1, precio: 1190 }] });
vieja.documento = null;   // como la dejó la migración 7 → 8
const totalAntes = Negocio.totalDe(vieja);
DatosNegocio.cambiarDocumento('venta', vieja.id, 'factura');
revisar('A una venta de antes se le puede poner su documento', vieja.documento, 'factura');
revisar('Y su total no cambia', Negocio.totalDe(vieja), totalAntes);
DatosNegocio.cambiarDocumento('compra', cFactura.id, 'boleta');
revisar('Una compra que deja de ser factura pierde el IVA escrito', [cFactura.documento, cFactura.ivaFactura], ['boleta', null]);
let errorDoc = '';
try { DatosNegocio.cambiarDocumento('venta', vieja.id, '<script>'); } catch (e) { errorDoc = e.message; }
revisar('Un documento inválido al corregir se rechaza', errorDoc !== '', true);

revisar('Regla 13: nada de esto creó movimientos personales',
  Datos.obtener().movimientos.length, movimientosAntesDelIva);

/* ------------------------------------------------------------
   La bitácora (regla 19): todo lo de arriba quedó anotado.
   ------------------------------------------------------------ */
console.log('\nLa bitácora lo anotó todo');

const bit = DatosNegocio.bitacora();
const de = (tipo, accion) => bit.filter(e => e.tipo === tipo && e.accion === accion);

revisar('Cada venta registrada dejó su "se anotó"',
  de('venta', 'crear').length, DatosNegocio.ventas().length);
revisar('Cada gasto registrado dejó su "se anotó"',
  de('compra', 'crear').length, DatosNegocio.compras().length);
revisar('El abono quedó con su antes y después',
  de('venta', 'abonar')[0] && Object.keys(de('venta', 'abonar')[0].antes).includes('pagado'), true);

const anulV = de('venta', 'anular');
revisar('La venta anulada quedó con su motivo', anulV.length === 1 && anulV[0].motivo === 'El cliente la devolvió', true);
const anulC = de('compra', 'anular');
revisar('Anular el gasto dos veces dejó UNA sola entrada', anulC.length, 1);
revisar('Y con su motivo y su estado de antes',
  [anulC[0].motivo, anulC[0].antes.estado, anulC[0].despues.estado],
  ['Llegó otro pedido, este no', 'vigente', 'anulada']);
revisar('El retiro dejó su creación y su anulación',
  [de('retiro', 'crear').length, de('retiro', 'anular').length], [1, 1]);

const docs = de('venta', 'documento').concat(de('compra', 'documento'));
revisar('Cambiar el documento dejó lo de antes y lo de después',
  docs.some(e => e.antes.documento === null && e.despues.documento === 'factura'), true);
const antesDeRepetir = DatosNegocio.bitacora().length;
DatosNegocio.cambiarDocumento('venta', vieja.id, 'factura');
revisar('Elegir el mismo documento que ya tenía no anota nada', DatosNegocio.bitacora().length, antesDeRepetir);

const antesDelConteo = DatosNegocio.bitacora();
DatosNegocio.fijarStock({ productoId: prodIva.id, hay: 7 });
const conteo = DatosNegocio.bitacora().at(-1);
revisar('Contar la bodega deja cuánto había y cuánto quedó',
  [conteo.tipo, conteo.accion, conteo.despues.existencias], ['stock', 'conteo', 7]);
revisar('Entre una y otra cosa, la bitácora solo creció',
  vm.runInContext('Bitacora', contexto).soloCrecio(antesDelConteo, DatosNegocio.bitacora()), true);

const copia = DatosNegocio.bitacora();
copia.length = 0;
revisar('Vaciar la copia que entrega la puerta no vacía la bitácora', DatosNegocio.bitacora().length > 0, true);
revisar('Ninguna entrada dice "borrar"', DatosNegocio.bitacora().some(e => e.accion === 'borrar'), false);

/* ------------------------------------------------------------
   Adjuntar el papel después (G3).
   ------------------------------------------------------------ */
console.log('\nAdjuntar el respaldo después');

const gastoSinPapel = DatosNegocio.registrarCompra({ descripcion: 'Arriendo', documento: 'factura', monto: 300000 });
revisar('Un gasto nuevo sin papel no tiene respaldos', gastoSinPapel.adjuntos.length, 0);
DatosNegocio.adjuntar('compra', gastoSinPapel.id, [{ id: 'adj-1', nombre: 'factura arriendo.pdf', tipo: 'application/pdf', tamano: 100 }]);
revisar('Después se le puede colgar su factura', DatosNegocio.compraPorId(gastoSinPapel.id).adjuntos.length, 1);
const entAdj = DatosNegocio.bitacora().at(-1);
revisar('Y queda en la bitácora con el nombre del archivo, no el archivo',
  [entAdj.accion, entAdj.resumen.archivos], ['adjuntar', ['factura arriendo.pdf']]);
revisar('Adjuntar no cambia el monto', DatosNegocio.compraPorId(gastoSinPapel.id).monto, 300000);
DatosNegocio.anularCompra(gastoSinPapel.id, 'Era del mes pasado');
DatosNegocio.adjuntar('compra', gastoSinPapel.id, [{ id: 'adj-2', nombre: 'nota.jpg', tipo: 'image/jpeg', tamano: 50 }]);
revisar('A un gasto anulado también se le puede adjuntar (el papel es registro)',
  DatosNegocio.compraPorId(gastoSinPapel.id).adjuntos.length, 2);
const antesVacio = DatosNegocio.bitacora().length;
DatosNegocio.adjuntar('compra', gastoSinPapel.id, []);
revisar('Adjuntar nada no anota nada', DatosNegocio.bitacora().length, antesVacio);
revisarQueSeQueje('Adjuntar a algo que no existe se rechaza',
  () => DatosNegocio.adjuntar('compra', 'no-existe', [{ id: 'adj-3', nombre: 'x' }]));
console.log('\nEl envío del mes al contador');
const H = 'a'.repeat(64);
const e1 = DatosNegocio.registrarEnvio({ periodo: '2026-11', huella: H, ventas: 3, compras: 2 });
revisar('Queda con su mes, su huella y su número', [e1.periodo, e1.huella, e1.numero], ['2026-11', H, 1]);
const e2 = DatosNegocio.registrarEnvio({ periodo: '2026-11', huella: 'b'.repeat(64), ventas: 3, compras: 2 });
revisar('Mandar la corrección es el envío 2, sin borrar el 1', [e2.numero, DatosNegocio.envios().length], [2, 2]);
revisarQueSeQueje('Una huella que no es SHA-256 se rechaza',
  () => DatosNegocio.registrarEnvio({ periodo: '2026-11', huella: 'abc' }));
revisarQueSeQueje('Un mes que no se entiende se rechaza',
  () => DatosNegocio.registrarEnvio({ periodo: 'noviembre', huella: H }));
const copiaEnvios = DatosNegocio.envios(); copiaEnvios.length = 0;
revisar('Vaciar la copia no borra los envíos', DatosNegocio.envios().length, 2);
console.log('\nLos pendientes del contador');
const gastoPedido = DatosNegocio.registrarCompra({ descripcion: 'Luz', documento: 'factura', monto: 45000 });
const p1 = DatosNegocio.anotarPendiente({ texto: 'Me falta la factura de la luz', cual: 'compra', registroId: gastoPedido.id });
const p2 = DatosNegocio.anotarPendiente({ texto: 'Mandar la cartola de noviembre' });
revisar('Un pendiente nace abierto', [p1.estado, p2.estado], ['abierto', 'abierto']);
revisarQueSeQueje('Sin texto no hay pendiente', () => DatosNegocio.anotarPendiente({ texto: '  ' }));
revisarQueSeQueje('Amarrado a algo que no existe se rechaza',
  () => DatosNegocio.anotarPendiente({ texto: 'x', cual: 'compra', registroId: 'no-existe' }));
DatosNegocio.adjuntar('compra', gastoPedido.id, [{ id: 'adj-luz', nombre: 'luz.pdf', tipo: 'application/pdf' }]);
const p1d = DatosNegocio.pendientes().find(p => p.id === p1.id);
revisar('Al adjuntar el papel, el pendiente amarrado se cierra solo', [p1d.estado, p1d.comoSeResolvio], ['resuelto', 'papel']);
revisar('El que no está amarrado sigue abierto', DatosNegocio.pendientes().find(p => p.id === p2.id).estado, 'abierto');
DatosNegocio.resolverPendiente(p2.id);
revisar('Y se cierra a mano', DatosNegocio.pendientes().find(p => p.id === p2.id).comoSeResolvio, 'a mano');
revisar('Los resueltos no se borran', DatosNegocio.pendientes().length >= 2, true);
DatosNegocio.guardarAjustes({ diaF29: 12 });
revisar('El día del F29 se puede cambiar a 12', DatosNegocio.ajustes().diaF29, 12);
DatosNegocio.guardarAjustes({ diaF29: 7 });
revisar('Un día que no es 12 vuelve a 20', DatosNegocio.ajustes().diaF29, 20);

console.log('\nPrecio al detalle y por mayor');

const harina = DatosNegocio.agregarProducto({
  nombre: 'Harina 1 kg', precio: 1500, precioMayor: 1200, costo: 900, stockInicial: 50,
});
revisar('El producto guarda su precio por mayor', harina.precioMayor, 1200);
revisar('Sin precio por mayor queda en 0', bebida.precioMayor, 0);
revisar('Al detalle, el precio de siempre', DatosNegocio.precioDe(harina, null, false), 1500);
revisar('Por mayor, el precio por mayor', DatosNegocio.precioDe(harina, null, true), 1200);
const bebidaHoy = DatosNegocio.productoPorId(bebida.id);
revisar('Sin precio por mayor, pedir mayor da el de detalle',
  DatosNegocio.precioDe(bebidaHoy, null, true), bebidaHoy.precio);

const ventaMayor = DatosNegocio.registrarVenta({
  lineas: [
    { productoId: harina.id, cantidad: 10, mayor: true },
    { productoId: harina.id, cantidad: 2 },
    { productoId: bebida.id, cantidad: 1, mayor: true },
  ],
  medioPago: 'efectivo', estado: 'pagada',
});
revisar('La línea por mayor se cobra a 1.200', ventaMayor.lineas[0].precio, 1200);
revisar('Y queda marcada por mayor para el contador', ventaMayor.lineas[0].mayor, true);
revisar('La del detalle se cobra a 1.500 y no lleva marca',
  [ventaMayor.lineas[1].precio, ventaMayor.lineas[1].mayor], [1500, undefined]);
revisar('Un producto sin precio por mayor se vende al detalle aunque se pida mayor',
  [ventaMayor.lineas[2].precio, ventaMayor.lineas[2].mayor], [bebidaHoy.precio, undefined]);
revisar('El total suma bien', DatosNegocio.totalDe(ventaMayor), 10 * 1200 + 2 * 1500 + bebidaHoy.precio);

DatosNegocio.editarProducto(harina.id, { precioMayor: 1100 });
revisar('Cambiar el precio por mayor no toca la venta de ayer',
  DatosNegocio.ventaPorId(ventaMayor.id).lineas[0].precio, 1200);

const saco = DatosNegocio.agregarVariante(harina.id, { nombre: 'Saco 25 kg', precio: 30000 });
revisar('La variante hereda el precio por mayor del producto', saco.precioMayor, 1100);
DatosNegocio.editarVariante(harina.id, saco.id, { precioMayor: 26000 });
revisar('Y puede tener el suyo', DatosNegocio.precioMayorDe(DatosNegocio.productoPorId(harina.id), saco), 26000);

const polerita = DatosNegocio.agregarProducto({
  nombre: 'Polera básica', precio: 5000, precioMayor: 3500, mayorDesde: 10, costo: 2500, stockInicial: 40,
});
revisar('Guarda desde cuántas va el precio por mayor', polerita.mayorDesde, 10);
revisar('Con 9 todavía no llega', DatosNegocio.llegaAMayor(polerita, null, 9), false);
revisar('Con 10 ya llega', DatosNegocio.llegaAMayor(polerita, null, 10), true);
revisar('Sin mínimo, nunca llega solo', DatosNegocio.llegaAMayor(DatosNegocio.productoPorId(harina.id), null, 500), false);
const ventaPoleras = DatosNegocio.registrarVenta({
  lineas: [{ productoId: polerita.id, cantidad: 10 }, { productoId: polerita.id, cantidad: 3 }],
  medioPago: 'efectivo', estado: 'pagada',
});
revisar('10 poleras sin elegir nada salen a 3.500 cada una',
  [ventaPoleras.lineas[0].precio, ventaPoleras.lineas[0].mayor], [3500, true]);
revisar('3 poleras salen a 5.000', ventaPoleras.lineas[1].precio, 5000);
const forzada = DatosNegocio.registrarVenta({
  lineas: [{ productoId: polerita.id, cantidad: 12, mayor: false }],
  medioPago: 'efectivo', estado: 'pagada',
});
revisar('Si se eligió al detalle a mano, se respeta aunque lleve 12', forzada.lineas[0].precio, 5000);

revisar('Los respaldos de un gasto cuentan como vivos (no los barre el arranque)',
  Datos.idsDeAdjuntosVivos().has('adj-1'), true);

/* ------------------------------------------------------------ */

console.log('\n--------------------------------------');
if (fallos) {
  console.log(`${fallos} de ${hechas} pruebas fallaron.`);
  process.exit(1);
}
console.log(`Las ${hechas} pruebas pasaron: el negocio guarda bien y el puente aguanta.`);
