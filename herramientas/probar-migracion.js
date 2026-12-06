/* ============================================================
   herramientas/probar-migracion.js

   Corre la migración del esquema 1 al 2 y revisa que NO se haya
   perdido ni movido un peso. Se ejecuta en Node, sin navegador,
   porque el motor de /src/core son funciones puras.

   Uso:
     node herramientas/probar-migracion.js
        -> prueba con datos de ejemplo

     node herramientas/probar-migracion.js mi-bolsillo-2026-08-24.json
        -> prueba con TU respaldo de verdad (el que descargas
           desde Ajustes). No lo modifica: solo lo lee.

   Si algo no calza, lo dice y termina con error.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');

/* Cargamos los archivos del navegador en un contexto compartido,
   en el mismo orden que index.html. */
const contexto = vm.createContext({ console, Intl, Date, Math, JSON });
for (const archivo of [
  'src/data/categorias.js',
  'src/core/fechas.js',
  'src/core/dinero.js',
  'src/core/calculos.js',
  'src/storage/esquema.js',
  'src/storage/migraciones.js',
]) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, archivo), 'utf8'), contexto, { filename: archivo });
}
// Los archivos declaran sus modulos con const, así que no quedan colgando del
// objeto global: hay que pedirlos con una expresion dentro del mismo contexto.
const { Migraciones, Calculos, Esquema } =
  vm.runInContext('({ Migraciones, Calculos, Esquema })', contexto);

/* ------------------------------------------------------------
   Un estado del esquema 1, como el que hay hoy en el celular.
   ------------------------------------------------------------ */
function datosDeEjemploV1() {
  return {
    version: 1,
    movimientos: [
      { id: 'a1', tipo: 'ingreso', monto: 750000, categoria: 'sueldo',      nota: 'Sueldo',    fecha: '2026-08-01', creado: '2026-08-01T12:00:00.000Z' },
      { id: 'a2', tipo: 'gasto',   monto: 320000, categoria: 'vivienda',    nota: 'Arriendo',  fecha: '2026-08-02', creado: '2026-08-02T12:00:00.000Z' },
      { id: 'a3', tipo: 'gasto',   monto: 92000,  categoria: 'comida',      nota: 'Feria',     fecha: '2026-08-04', creado: '2026-08-04T12:00:00.000Z' },
      { id: 'a4', tipo: 'gasto',   monto: 8900,   categoria: 'restaurante', nota: 'Almuerzo',  fecha: '2026-08-06', creado: '2026-08-06T12:00:00.000Z' },
      { id: 'a5', tipo: 'gasto',   monto: 6500,   categoria: 'restaurante', nota: 'Cafe',      fecha: '2026-08-07', creado: '2026-08-07T12:00:00.000Z' },
      { id: 'a6', tipo: 'ingreso', monto: 60000,  categoria: 'extra',       nota: 'Pololito',  fecha: '2026-08-14', creado: '2026-08-14T12:00:00.000Z' },
      { id: 'a7', tipo: 'gasto',   monto: 45000,  categoria: 'deuda',       nota: 'Cuota CMR', fecha: '2026-07-20', creado: '2026-07-20T12:00:00.000Z' },
      { id: 'a8', tipo: 'gasto',   monto: 12000,  categoria: 'transporte',  nota: 'Bip',       fecha: '2026-07-05', creado: '2026-07-05T12:00:00.000Z' },
    ],
    metas: [
      { id: 'm1', nombre: 'Fondo de emergencia', objetivo: 900000, ahorrado: 180000, emoji: '🛟', fechaLimite: '2027-03-01', creada: '2026-08-01' },
    ],
    presupuestos: { comida: 130000, restaurante: 40000 },
    ajustes: {
      correo: 'alguien@ejemplo.com', registrado: true, nombre: 'Alguien',
      moneda: 'CLP', ingresoEsperado: 750000, tutorialVisto: true,
    },
  };
}

/* ------------------------------------------------------------
   Totales calculados A MANO sobre el esquema 1, para tener con
   que comparar sin usar el mismo código que estamos probando.
   ------------------------------------------------------------ */
function totalesV1(viejo) {
  const porMes = {};
  for (const m of viejo.movimientos || []) {
    const mes = m.fecha.slice(0, 7);
    porMes[mes] = porMes[mes] || { ingresos: 0, gastos: 0, cantidad: 0 };
    if (m.tipo === 'ingreso') porMes[mes].ingresos += Math.round(m.monto);
    else porMes[mes].gastos += Math.round(m.monto);
    porMes[mes].cantidad++;
  }
  return porMes;
}

/* ------------------------------------------------------------ */
let fallas = 0;
function revisar(titulo, condicion, detalle) {
  const marca = condicion ? '  OK  ' : ' FALLA';
  console.log(`${marca}  ${titulo}${detalle ? `  (${detalle})` : ''}`);
  if (!condicion) fallas++;
}

function main() {
  const archivo = process.argv[2];
  const viejo = archivo
    ? JSON.parse(fs.readFileSync(archivo, 'utf8'))
    : datosDeEjemploV1();

  console.log(archivo
    ? `\nProbando la migración con tu respaldo: ${archivo}\n`
    : '\nProbando la migración con datos de ejemplo\n');

  const antes = totalesV1(viejo);
  const r = Migraciones.aplicar(viejo);
  const nuevo = r.estado;

  console.log(`Esquema ${r.desde} -> ${r.hasta}\n`);

  /* --- 1. Nada se perdio --- */
  revisar('Todos los movimientos siguen ahí',
    nuevo.movimientos.length === (viejo.movimientos || []).length,
    `${(viejo.movimientos || []).length} antes, ${nuevo.movimientos.length} después`);

  revisar('Todas las metas siguen ahí',
    nuevo.metas.length === (viejo.metas || []).length,
    `${(viejo.metas || []).length} antes, ${nuevo.metas.length} después`);

  revisar('Los topes siguen iguales',
    JSON.stringify(nuevo.presupuestos) === JSON.stringify(viejo.presupuestos || {}));

  /* --- 2. Los números de cada mes no se movieron --- */
  let mesesOk = true;
  const detalles = [];
  for (const [mes, t] of Object.entries(antes)) {
    const [anio, m] = mes.split('-').map(Number);
    const rr = Calculos.resumenDelMes(nuevo, anio, m - 1);
    if (rr.ingresos !== t.ingresos || rr.gastos !== t.gastos || rr.cantidad !== t.cantidad) {
      mesesOk = false;
      detalles.push(`${mes}: antes ${t.ingresos}/${t.gastos}, ahora ${rr.ingresos}/${rr.gastos}`);
    }
  }
  revisar('Ingresos y gastos de cada mes dan lo mismo', mesesOk,
    detalles.join(' | ') || `${Object.keys(antes).length} meses revisados`);

  /* --- 3. Ningún movimiento quedó sin cuenta --- */
  const huerfanos = nuevo.movimientos.filter(m =>
    (m.tipo === 'gasto'   && !m.cuentaOrigen) ||
    (m.tipo === 'ingreso' && !m.cuentaDestino));
  revisar('Cada movimiento quedó apuntando a una cuenta',
    huerfanos.length === 0, `${huerfanos.length} sueltos`);

  /* --- 4. Las metas conservan sus montos --- */
  const metasOk = (viejo.metas || []).every((vieja, i) => {
    const n = nuevo.metas[i];
    return n && n.montoObjetivo === Math.round(vieja.objetivo)
             && n.montoActual === Math.round(vieja.ahorrado);
  });
  revisar('Las metas conservan objetivo y ahorrado', metasOk);

  /* --- 5. El esquema quedó marcado ---
     Se compara contra la constante y no contra un número escrito a mano:
     cada vez que suba el esquema, esta prueba tiene que seguir sirviendo
     sin que haya que acordarse de venir a editarla. */
  revisar(`El objeto quedó marcado como esquema ${Esquema.VERSION_ESQUEMA}`,
    nuevo.meta.schemaVersion === Esquema.VERSION_ESQUEMA, `es ${nuevo.meta.schemaVersion}`);

  /* --- 5b. Esquema 3: todos traen su lista de respaldos --- */
  revisar('Cada movimiento tiene su lista de respaldos',
    nuevo.movimientos.every(m => Array.isArray(m.adjuntos)),
    `${nuevo.movimientos.filter(m => !Array.isArray(m.adjuntos)).length} sin lista`);

  /* --- 6. El registro y el nombre siguen ahí --- */
  const a = (viejo.ajustes || {});
  revisar('El correo y el nombre se conservan',
    nuevo.ajustes.correo === (a.correo || '') && nuevo.ajustes.nombre === (a.nombre || ''));

  /* --- 6b. Esquema 6 y 7: los cajones nuevos del perfil ---
     Que existan importa: la pantalla los lee sin preguntar, y un
     undefined ahí se ve como un campo roto la primera vez que alguien
     abre Ajustes con un respaldo viejo. */
  revisar('El perfil existe con sus tres respuestas',
    nuevo.ajustes.perfil && typeof nuevo.ajustes.perfil.tieneAuto === 'boolean'
    && typeof nuevo.ajustes.perfil.casaPropia === 'boolean'
    && typeof nuevo.ajustes.perfil.hijosEnColegio === 'number');

  revisar('La ficha de la foto existe (vacía es válido)',
    'foto' in nuevo.ajustes);

  revisar('A qué se dedica existe y nace vacío',
    nuevo.ajustes.dedicoA === '', `es ${JSON.stringify(nuevo.ajustes.dedicoA)}`);

  /* El paso 6 -> 7 por separado.

     Contra el objeto de esquema 1 no se puede probar: migrate_1_a_2
     reconstruye "ajustes" campo por campo a propósito, para normalizar
     la forma vieja, y un respaldo de esquema 1 jamás pudo traer un
     dedicoA. Probarlo así no habría demostrado nada. */
  const seis = {
    meta: { schemaVersion: 6 },
    ajustes: { nombre: 'Jaime', correo: 'j@ejemplo.cl', dedicoA: 'Vendo audífonos' },
  };
  revisar('El paso 6 a 7 respeta lo que ya estaba escrito',
    Migraciones.migrate_6_a_7(seis).ajustes.dedicoA === 'Vendo audífonos');

  revisar('Y no toca el resto de los ajustes',
    Migraciones.migrate_6_a_7(seis).ajustes.nombre === 'Jaime'
    && Migraciones.migrate_6_a_7(seis).ajustes.correo === 'j@ejemplo.cl');

  revisar('Un esquema 6 sin el campo lo estrena vacío',
    Migraciones.migrate_6_a_7({ meta: { schemaVersion: 6 }, ajustes: {} })
      .ajustes.dedicoA === '');

  /* --- 6c. Esquema 8: el IVA del negocio (Fase F) ---
     Un negocio de esquema 7 con ventas y compras de antes. Tienen que
     quedar "sin tipo anotado" (null), NO como boleta: la app no puede
     inventar qué documento se usó. Y ningún peso se puede mover. */
  const siete = {
    meta: { schemaVersion: 7 },
    ajustes: { nombre: 'Jaime' },
    negocio: {
      activo: true,
      ventas: [
        { id: 'v1', folio: 1, fecha: '2026-10-01', lineas: [{ cantidad: 2, precio: 1990 }], descuento: 0, estado: 'pagada', pagado: 3980 },
        { id: 'v2', folio: 2, fecha: '2026-10-02', lineas: [{ cantidad: 1, precio: 5000 }], descuento: 500, estado: 'fiada', pagado: 1000 },
      ],
      compras: [
        { id: 'c1', folio: 1, fecha: '2026-10-01', monto: 119000, categoria: 'mercaderia', lineas: [] },
      ],
      ajustes: { folioVenta: 3, folioCompra: 2, catalogo: { whatsapp: '' } },
    },
  };
  const ocho = Migraciones.migrate_7_a_8(siete);
  revisar('El paso 7 a 8 marca el esquema 8', ocho.meta.schemaVersion === 8);
  revisar('Las ventas de antes quedan sin tipo anotado (null), no inventadas',
    ocho.negocio.ventas.every(v => v.documento === null));
  revisar('Las compras de antes también, y su IVA queda para calcular',
    ocho.negocio.compras.every(c => c.documento === null && c.ivaFactura === null));
  revisar('Ningún monto de venta ni de compra cambia',
    JSON.stringify(ocho.negocio.ventas.map(v => [v.lineas, v.descuento, v.pagado, v.estado]))
      === JSON.stringify(siete.negocio.ventas.map(v => [v.lineas, v.descuento, v.pagado, v.estado]))
    && ocho.negocio.compras[0].monto === 119000);
  revisar('El documento habitual nace en boleta y el negocio no es exento',
    ocho.negocio.ajustes.documentoHabitual === 'boleta' && ocho.negocio.ajustes.exentoIva === false);
  revisar('Los ajustes que ya tenía el negocio se quedan',
    ocho.negocio.ajustes.folioVenta === 3 && ocho.negocio.ajustes.folioCompra === 2
    && ocho.negocio.ajustes.catalogo.whatsapp === '');
  revisar('El objeto de esquema 7 no se tocó (la migración no muta)',
    siete.negocio.ventas[0].documento === undefined && siete.meta.schemaVersion === 7);
  revisar('Correrla dos veces no cambia nada más',
    JSON.stringify(Migraciones.migrate_7_a_8(ocho).negocio) === JSON.stringify(ocho.negocio));
  revisar('Una venta que ya traía documento lo conserva',
    Migraciones.migrate_7_a_8({ meta: { schemaVersion: 7 }, negocio: {
      ventas: [{ id: 'x', documento: 'factura' }], compras: [], ajustes: {} } })
      .negocio.ventas[0].documento === 'factura');
  revisar('Un estado sin negocio pasa igual',
    Migraciones.migrate_7_a_8({ meta: { schemaVersion: 7 } }).meta.schemaVersion === 8);

  /* --- 6d. Esquema 9: la bitácora (Fase 11, G2) ---
     Los gastos y retiros ganan estado 'vigente' y el negocio una
     bitácora VACÍA: no se inventan entradas de lo que ya existía. */
  const nueve = Migraciones.migrate_8_a_9({
    meta: { schemaVersion: 8 },
    negocio: {
      ventas: [{ id: 'v1', estado: 'pagada', documento: 'boleta', lineas: [{ cantidad: 1, precio: 1190 }] }],
      compras: [{ id: 'c1', monto: 119000, documento: null, ivaFactura: null }],
      retiros: [{ id: 'r1', monto: 50000, movimientoId: 'm9' }],
      ajustes: { documentoHabitual: 'boleta' },
    },
  });
  revisar('El paso 8 a 9 marca el esquema 9', nueve.meta.schemaVersion === 9);
  revisar('La bitácora nace vacía: no se inventan entradas', JSON.stringify(nueve.negocio.bitacora) === '[]');
  revisar('Los gastos y retiros quedan vigentes',
    nueve.negocio.compras[0].estado === 'vigente' && nueve.negocio.retiros[0].estado === 'vigente');
  revisar('Ningún monto ni referencia cambia',
    nueve.negocio.compras[0].monto === 119000 && nueve.negocio.retiros[0].monto === 50000
    && nueve.negocio.retiros[0].movimientoId === 'm9');
  revisar('Las ventas no se tocan (ya tenían su estado)', nueve.negocio.ventas[0].estado === 'pagada');
  revisar('Una bitácora que ya venía se conserva entera',
    Migraciones.migrate_8_a_9({ meta: { schemaVersion: 8 }, negocio: { compras: [], retiros: [],
      bitacora: [{ id: 'b1', tipo: 'venta' }] } }).negocio.bitacora.length === 1);
  revisar('Un gasto ya anulado no vuelve a vigente',
    Migraciones.migrate_8_a_9({ meta: { schemaVersion: 8 }, negocio: { compras: [{ id: 'c', estado: 'anulada' }], retiros: [] } })
      .negocio.compras[0].estado === 'anulada');

  /* --- 6e. Esquema 10: los envíos al contador (G4) --- */
  const diez = Migraciones.migrate_9_a_10({ meta: { schemaVersion: 9 }, negocio: { ventas: [], compras: [], retiros: [], bitacora: [{ id: 'b' }] } });
  revisar('El paso 9 a 10 marca el esquema 10 y nace sin envíos',
    diez.meta.schemaVersion === 10 && JSON.stringify(diez.negocio.envios) === '[]');
  revisar('Y no toca la bitácora', diez.negocio.bitacora.length === 1);
  revisar('Envíos que ya venían se conservan',
    Migraciones.migrate_9_a_10({ meta: { schemaVersion: 9 }, negocio: { envios: [{ periodo: '2026-11' }] } }).negocio.envios.length === 1);

  /* --- 6f. Esquema 11: pendientes y día del F29 (G5) --- */
  const once = Migraciones.migrate_10_a_11({ meta: { schemaVersion: 10 }, negocio: { envios: [{ id: 'e' }], ajustes: { documentoHabitual: 'factura' } } });
  revisar('El paso 10 a 11 marca el esquema 11, sin pendientes y con el F29 el día 20',
    once.meta.schemaVersion === 11 && JSON.stringify(once.negocio.pendientes) === '[]' && once.negocio.ajustes.diaF29 === 20);
  revisar('No toca los envíos ni los otros ajustes',
    once.negocio.envios.length === 1 && once.negocio.ajustes.documentoHabitual === 'factura');
  revisar('Un día 12 que ya venía se conserva; uno raro vuelve a 20',
    Migraciones.migrate_10_a_11({ meta: { schemaVersion: 10 }, negocio: { ajustes: { diaF29: 12 } } }).negocio.ajustes.diaF29 === 12
    && Migraciones.migrate_10_a_11({ meta: { schemaVersion: 10 }, negocio: { ajustes: { diaF29: 99 } } }).negocio.ajustes.diaF29 === 20);

  /* --- 6g. Esquema 12: el costeo (Fase 10) ---
     Un negocio de esquema 11 con un producto sin receta, una venta ya
     cerrada con su costo fotografiado, un gasto viejo sin clase y un
     empleado. Todo eso tiene que salir IGUAL: solo se suman los insumos
     y tres ajustes. */
  const negocio11 = {
    activo: true,
    productos: [{ id: 'p1', nombre: 'Polera', precio: 9990, costo: 4000, unidad: 'unidad', controlaStock: true }],
    empleados: [{ id: 'e1', nombre: 'Pedro', rol: 'Cocina', sueldo: 520000, activo: true }],
    ventas: [{ id: 'v1', folio: 1, fecha: '2026-11-03', estado: 'pagada', documento: 'boleta', pagado: 9990,
               lineas: [{ productoId: 'p1', nombre: 'Polera', cantidad: 1, precio: 9990, costo: 4000 }] }],
    compras: [{ id: 'c1', folio: 1, fecha: '2026-11-02', monto: 200000, categoria: 'Arriendo', documento: null,
                ivaFactura: null, estado: 'vigente', lineas: [] }],
    stock: [{ productoId: 'p1', cantidad: 10, motivo: 'compra', fecha: '2026-11-01' }],
    bitacora: [{ id: 'b1', accion: 'crear' }], envios: [], pendientes: [],
    ajustes: { folioVenta: 2, documentoHabitual: 'boleta', exentoIva: false, diaF29: 20 },
  };
  const antes12 = JSON.stringify(negocio11);
  const doce = Migraciones.migrate_11_a_12({ meta: { schemaVersion: 11 }, negocio: negocio11 });
  revisar('El paso 11 a 12 marca el esquema 12 y nace sin insumos',
    doce.meta.schemaVersion === 12 && JSON.stringify(doce.negocio.insumos) === '[]');
  revisar('Los ajustes del costeo nacen con su valor de fábrica (60 %, por unidades, sin descontar)',
    doce.negocio.ajustes.margenObjetivo === 60 && doce.negocio.ajustes.baseCif === 'unidades'
    && doce.negocio.ajustes.descontarInsumos === false);
  const sinLoNuevo = JSON.parse(JSON.stringify(doce.negocio));
  delete sinLoNuevo.insumos;
  ['margenObjetivo', 'baseCif', 'descontarInsumos'].forEach(k => delete sinLoNuevo.ajustes[k]);
  revisar('Productos, ventas, gastos, empleados, stock y bitácora salen idénticos',
    JSON.stringify(sinLoNuevo) === antes12, 'algo del negocio cambió');
  revisar('El objeto de esquema 11 no se tocó (la migración no muta)', JSON.stringify(negocio11) === antes12);
  revisar('Un margen objetivo que ya venía se respeta; uno raro vuelve a 60',
    Migraciones.migrate_11_a_12({ meta: { schemaVersion: 11 }, negocio: { ajustes: { margenObjetivo: 45 } } }).negocio.ajustes.margenObjetivo === 45
    && Migraciones.migrate_11_a_12({ meta: { schemaVersion: 11 }, negocio: { ajustes: { margenObjetivo: 140 } } }).negocio.ajustes.margenObjetivo === 60);
  revisar('Sin negocio, no inventa uno',
    Migraciones.migrate_11_a_12({ meta: { schemaVersion: 11 } }).negocio === undefined);

  /* --- 7. Regla 7: una transferencia no mueve el patrimonio --- */
  const cuentaA = nuevo.cuentas[0];
  const cuentaB = {
    id: 'cuenta-prueba', nombre: 'Efectivo', tipo: 'efectivo',
    saldoInicial: 50000, icono: '💵', activa: true, fechaCreacion: '2026-08-01',
  };
  const conDosCuentas = { ...nuevo, cuentas: [...nuevo.cuentas, cuentaB] };

  const patrimonioAntes = Calculos.patrimonio(conDosCuentas);
  const agosto = Calculos.resumenDelMes(conDosCuentas, 2026, 7);

  const conTransferencia = {
    ...conDosCuentas,
    movimientos: [...conDosCuentas.movimientos, {
      id: 'transfer-prueba', tipo: 'transferencia', monto: 30000, fecha: '2026-08-20',
      categoria: null, cuentaOrigen: cuentaA.id, cuentaDestino: cuentaB.id,
      nota: 'Saque plata del cajero', creado: '2026-08-20T12:00:00.000Z',
    }],
  };
  const patrimonioDespues = Calculos.patrimonio(conTransferencia);
  const agostoDespues = Calculos.resumenDelMes(conTransferencia, 2026, 7);

  revisar('Una transferencia deja el patrimonio igual',
    patrimonioAntes === patrimonioDespues,
    `${patrimonioAntes} vs ${patrimonioDespues}`);

  revisar('Una transferencia no aparece como ingreso ni como gasto',
    agosto.ingresos === agostoDespues.ingresos && agosto.gastos === agostoDespues.gastos,
    `${agostoDespues.ingresos} / ${agostoDespues.gastos}`);

  revisar('La plata si se movio de una cuenta a la otra',
    Calculos.saldoDeCuenta(conTransferencia, cuentaB.id)
      - Calculos.saldoDeCuenta(conDosCuentas, cuentaB.id) === 30000);

  /* --- 8. Regla 8: comprar con tarjeta y pagar la tarjeta no se cuenta dos veces --- */
  const tarjeta = {
    id: 'tarjeta-prueba', nombre: 'CMR', tipo: 'credito',
    saldoInicial: 0, icono: '💳', activa: true, fechaCreacion: '2026-08-01',
  };
  const conTarjeta = {
    ...conDosCuentas,
    cuentas: [...conDosCuentas.cuentas, tarjeta],
    movimientos: [...conDosCuentas.movimientos,
      { id: 'compra', tipo: 'gasto', monto: 78000, fecha: '2026-08-09', categoria: 'ropa',
        cuentaOrigen: tarjeta.id, cuentaDestino: null, nota: 'Zapatillas', creado: '2026-08-09T12:00:00.000Z' },
      { id: 'pago', tipo: 'transferencia', monto: 78000, fecha: '2026-08-15', categoria: null,
        cuentaOrigen: cuentaA.id, cuentaDestino: tarjeta.id, nota: 'Pago CMR', creado: '2026-08-15T12:00:00.000Z' },
    ],
  };
  const conTarjetaAgosto = Calculos.resumenDelMes(conTarjeta, 2026, 7);
  revisar('Comprar con tarjeta y pagarla suma el gasto una sola vez',
    conTarjetaAgosto.gastos === agosto.gastos + 78000,
    `${agosto.gastos} + 78000 = ${conTarjetaAgosto.gastos}`);
  revisar('La tarjeta queda saldada después de pagarla',
    Calculos.saldoDeCuenta(conTarjeta, tarjeta.id) === 0);

  /* ------------------------------------------------------------ */
  console.log('');
  if (fallas) {
    console.log(`${fallas} ${fallas === 1 ? 'revision fallo' : 'revisiones fallaron'}. NO migres con estos datos.\n`);
    process.exit(1);
  }
  console.log('Todo cuadra: la migración no perdio ni movio un peso.\n');
}

main();
