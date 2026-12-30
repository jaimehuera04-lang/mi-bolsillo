/* ============================================================
   herramientas/probar-cuidado.js
   Que la app no pierda lo anotado: memoria llena, datos dañados, dos
   ventanas, copias malas, dos teléfonos con la misma nube, y cuándo se
   recuerda la copia.

   Uso:  node herramientas/probar-cuidado.js
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawn } = require('child_process');

const RAIZ = path.join(__dirname, '..');
let fallas = 0, total = 0;
function revisar(nombre, ok, detalle) {
  total++;
  if (ok) console.log('  OK   ', nombre);
  else { fallas++; console.log('  FALLA', nombre, detalle === undefined ? '' : `(${JSON.stringify(detalle)})`); }
}
const espera = ms => new Promise(r => setTimeout(r, ms));

/** La memoria de un teléfono. Varias ventanas pueden compartirla. */
function memoria() {
  const m = { tope: Infinity, datos: new Map() };
  const peso = () => [...m.datos].reduce((t, [k, v]) => t + k.length + v.length, 0);
  const metodos = {
    getItem: k => (m.datos.has(k) ? m.datos.get(k) : null),
    setItem: (k, v) => {
      const antes = m.datos.get(k);
      m.datos.set(k, String(v));
      if (peso() > m.tope) {
        if (antes === undefined) m.datos.delete(k); else m.datos.set(k, antes);
        throw new Error('QuotaExceededError');
      }
    },
    removeItem: k => m.datos.delete(k),
  };
  // Object.keys(localStorage) tiene que dar las llaves, como en el navegador.
  m.localStorage = new Proxy({}, {
    get: (_, k) => metodos[k],
    ownKeys: () => [...m.datos.keys()],
    getOwnPropertyDescriptor: (_, k) => (m.datos.has(k) ? { enumerable: true, configurable: true } : undefined),
  });
  return m;
}

function ventana(m) {
  const nada = () => {};
  const barridos = [];
  const c = vm.createContext({
    console: { ...console, error: nada }, Intl, Date, Math, JSON, setTimeout, clearTimeout, fetch, atob, URLSearchParams,
    localStorage: m.localStorage, location: { hash: '', pathname: '/' }, navigator: {},
    window: { addEventListener: nada }, document: { addEventListener: nada, hidden: false },
    Adjuntos: { limpiar: (ids, o) => barridos.push([ids.size, o]), asignarMovimiento: nada, borrarTodo: nada },
    CONFIG_NUBE: { url: 'http://localhost:5179', llavePublica: 'x' },
  });
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  for (const [, a] of html.matchAll(/<script\s+(?:defer\s+)?src="(src\/(?:data|core|storage)\/[^"]+|src\/datos[^"]*)"/g)) {
    if (a.endsWith('adjuntos.js')) continue;
    vm.runInContext(fs.readFileSync(path.join(RAIZ, a), 'utf8'), c, { filename: a });
  }
  const v = vm.runInContext('({ Datos, DatosNegocio, Almacenamiento, Nube, Respaldo, Esquema })', c);
  v.barridos = barridos;
  v.Datos.cargar();
  return v;
}
const gasto = (v, nota) => v.Datos.agregarMovimiento({
  tipo: 'gasto', monto: 1000, categoria: 'comida', nota, cuentaOrigen: v.Datos.cuentasActivas()[0].id });
const escrito = m => m.datos.get('mi-bolsillo') || '';
const rechaza = f => { try { f(); return ''; } catch (e) { return e.message; } };

(async () => {
  console.log('\n1. Memoria llena');
  {
    const m = memoria(), v = ventana(m);
    gasto(v, 'antes');
    m.tope = 0;
    gasto(v, 'no-cabe');
    revisar('se sabe que no se guardó', v.Almacenamiento.problema() === 'espacio' && v.Almacenamiento.fallos() > 0);
    revisar('lo que ya estaba escrito sigue entero', escrito(m).includes('antes'));
    revisar('la copia lleva también lo que no cupo', v.Datos.exportar().includes('no-cabe'));
    const f = v.Almacenamiento.fallos();
    v.Datos.marcarRespaldo();
    revisar('descargar la copia no cuenta como otra falla', v.Almacenamiento.fallos() === f);
    m.tope = Infinity;
    gasto(v, 'cabe');
    revisar('al haber espacio se guarda todo y el aviso se va',
      !v.Almacenamiento.problema() && escrito(m).includes('no-cabe'));
  }

  console.log('\n2. Datos que no se pueden leer');
  {
    const m = memoria();
    gasto(ventana(m), 'lo-antiguo');
    m.datos.set('mi-bolsillo', escrito(m).slice(0, -20));
    const v = ventana(m);
    gasto(v, 'lo-nuevo');
    revisar('lo antiguo queda apartado aunque se anote encima', v.Almacenamiento.textoDanado().includes('lo-antiguo'));
    revisar('lo nuevo sí se guarda', escrito(m).includes('lo-nuevo'));
    revisar('no se barren las fotos', v.barridos.length === 0);
    revisar('ni al abrir de nuevo', ventana(m).barridos.length === 0);
    v.Almacenamiento.olvidarDanados();
    revisar('se puede soltar cuando ya no hace falta', !v.Almacenamiento.hayDanados());
    const sano = ventana(m);
    revisar('sin daño se barre, pero nada del último día',
      sano.barridos.length === 1 && sano.barridos[0][1].masViejosQue === 86400000);

    const m2 = memoria();
    gasto(ventana(m2), 'lo-antiguo');
    const roto = escrito(m2).slice(0, -20);
    m2.datos.set('mi-bolsillo', roto);
    m2.tope = roto.length + 200;
    const v2 = ventana(m2);
    gasto(v2, 'x');
    revisar('si no cabe la copia, no se escribe nada', escrito(m2) === roto && v2.Almacenamiento.problema() === 'danado');
  }

  console.log('\n3. Dos ventanas');
  {
    const m = memoria(), a = ventana(m), b = ventana(m);
    gasto(a, 'desde-a');
    gasto(b, 'desde-b');
    revisar('la atrasada no pisa a la otra', escrito(m).includes('desde-a') && !escrito(m).includes('desde-b'));
    let perdido = null;
    b.Almacenamiento.alPonerseAlDia(p => { perdido = p; });
    await espera(5);
    revisar('se pone al día y avisa que lo último no quedó', perdido === true && b.Datos.exportar().includes('desde-a'));
    gasto(b, 'otra-vez');
    revisar('y después anota bien', escrito(m).includes('desde-a') && escrito(m).includes('otra-vez'));
    a.Almacenamiento.ponerseAlDia();
    gasto(a, 'final');
    revisar('la primera también', ['desde-a', 'otra-vez', 'final'].every(x => escrito(m).includes(x)));

    a.DatosNegocio.encender({ nombre: 'N' });
    b.DatosNegocio.registrarRetiro({ monto: 500, concepto: 'r', cuentaDestino: b.Datos.cuentasActivas()[0].id });
    await espera(5);
    const e = JSON.parse(escrito(m));
    revisar('un retiro en la atrasada no queda a medias',
      e.negocio.retiros.length === 0 && !e.movimientos.some(x => x.tipo === 'ingreso'));
  }

  console.log('\n4. Copias que no sirven');
  {
    const m = memoria(), v = ventana(m);
    gasto(v, 'lo-mio');
    v.DatosNegocio.encender({ nombre: 'N' });
    const p = v.DatosNegocio.agregarProducto({ nombre: 'Pan', precio: 100, costo: 50, stockInicial: 5 });
    v.DatosNegocio.registrarVenta({ documento: 'boleta', medioPago: 'efectivo',
      lineas: [{ productoId: p.id, nombre: 'Pan', precio: 100, costo: 50, cantidad: 1 }] });
    const buena = v.Datos.exportar();
    const antes = escrito(m);
    const con = f => { const e = JSON.parse(buena); f(e); return JSON.stringify(e); };
    const malas = {
      'un vacío en metas': e => { e.metas = [null]; },
      'un vacío en cuentas': e => { e.cuentas = [null]; },
      'compromisos que no son lista': e => { e.compromisos = { a: 1 }; },
      'un vacío en ventas': e => { e.negocio.ventas = [null]; },
      'una venta con líneas vacías': e => { e.negocio.ventas[0].lineas = [null]; },
      'un negocio que es texto': e => { e.negocio = 'x'; },
    };
    for (const [nombre, f] of Object.entries(malas)) {
      revisar('rechaza ' + nombre, /dañada/.test(rechaza(() => v.Datos.importar(con(f)))));
    }
    revisar('y lo que había sigue igual', escrito(m) === antes && v.Datos.exportar().includes('lo-mio'));
    v.Datos.importar(buena);
    revisar('una buena entra completa', v.DatosNegocio.todo().ventas.length === 1);
    v.Datos.importar(con(e => { e.presupuestos = { comida: '1"><b>', ocio: 5000 }; }));
    revisar('un tope con código queda en número', JSON.stringify(v.Datos.obtener().presupuestos).search(/[<>]/) < 0
      && v.Datos.obtener().presupuestos.ocio === 5000);
    m.tope = 0;
    revisar('si no cabe, se queda con lo que había',
      /No pudimos guardar/.test(rechaza(() => v.Datos.importar(con(e => { e.movimientos = []; }))))
      && v.Datos.exportar().includes('lo-mio'));

    const m2 = memoria();
    m2.datos.set('mi-bolsillo', con(e => { e.metas = [null]; delete e.negocio.ventas; }));
    revisar('un teléfono que ya quedó así vuelve a abrir', ventana(m2).Datos.exportar().includes('lo-mio'));
  }

  console.log('\n5. Dos teléfonos con la misma nube');
  const nube = spawn('node', [path.join(__dirname, 'nube-de-prueba.js')],
    { env: { ...process.env, PUERTO_NUBE: '5179' }, stdio: 'ignore' });
  try {
    await espera(600);
    const ma = memoria(), mb = memoria(), a = ventana(ma);
    await a.Nube.crearCuenta('a@b.cl', '123456');
    gasto(a, 'uno');
    revisar('la primera subida entra', await a.Nube.subirAhora());

    const b = ventana(mb);
    await b.Nube.entrar('a@b.cl', '123456');
    b.DatosNegocio.encender({ nombre: 'N' });
    b.DatosNegocio.agregarProducto({ nombre: 'Pan', precio: 100, costo: 50 });
    revisar('un teléfono con solo cosas del negocio no cuenta como vacío', b.Nube.cuantoHay(b.Datos.obtener()) > 0);
    revisar('sin conocer la nube no la pisa', (await b.Nube.subirAhora()) === false);
    const traer = async v => { const r = await v.Nube.bajar(); v.Datos.importar(JSON.stringify(r.datos)); v.Nube.marcarTraido(r); };
    await traer(b);
    revisar('recién traído no hay nada que hacer', (await b.Nube.revisarAlAbrir()).accion === 'nada');

    gasto(b, 'desde-b');
    revisar('el segundo sube', await b.Nube.subirAhora());
    gasto(a, 'desde-a');
    let avisado = false;
    a.Nube.siHayConflicto(() => { avisado = true; });
    revisar('el primero, atrasado, no pisa', (await a.Nube.subirAhora()) === false);
    await espera(5);
    const alla = JSON.stringify((await a.Nube.bajar()).datos);
    revisar('lo del segundo sigue en la nube y se pregunta', avisado && alla.includes('desde-b') && !alla.includes('desde-a'));
    revisar('al abrir también se pregunta', (await a.Nube.revisarAlAbrir()).accion === 'conflicto');
    revisar('elegir lo de acá sí reemplaza', await a.Nube.subirAhora({ forzar: true })
      && JSON.stringify((await a.Nube.bajar()).datos).includes('desde-a'));

    // La subida llegó pero la respuesta se perdió: queda la marca antigua.
    const marcaVieja = ma.datos.get('mi-bolsillo:sincronizado');
    gasto(a, 'tres'); await a.Nube.subirAhora();
    ma.datos.set('mi-bolsillo:subiendo', ma.datos.get('mi-bolsillo:sincronizado'));
    ma.datos.set('mi-bolsillo:sincronizado', marcaVieja);
    gasto(a, 'cuatro');
    revisar('una respuesta perdida no inventa un conflicto', await a.Nube.subirAhora());

    ma.datos.set('mi-bolsillo', '{roto');
    const danado = ventana(ma);
    revisar('un teléfono dañado baja la nube, no la vacía', (await danado.Nube.revisarAlAbrir()).accion === 'bajar');
  } finally { nube.kill(); }

  console.log('\n6. Cuándo se recuerda la copia');
  {
    const { toca } = ventana(memoria()).Respaldo;
    const base = { hayDatos: true, creado: '2026-01-01', ultima: '', descartado: '', hoy: '2026-12-30' };
    revisar('nunca se ha hecho', toca(base) && toca(base).diasDesdeLaUltima === null);
    revisar('sin datos, silencio', toca({ ...base, hayDatos: false }) === null);
    revisar('la primera semana, silencio', toca({ ...base, creado: '2026-12-26' }) === null);
    revisar('hace 29 días, silencio', toca({ ...base, ultima: '2026-12-01' }) === null);
    revisar('hace 30 días, sí', (toca({ ...base, ultima: '2026-11-30' }) || {}).diasDesdeLaUltima === 30);
    revisar('"Ahora no" vale una semana', toca({ ...base, descartado: '2026-12-24' }) === null
      && toca({ ...base, descartado: '2026-12-23' }) !== null);
    revisar('una fecha futura no lo calla', toca({ ...base, descartado: '2027-05-01' }) !== null);
  }

  console.log(fallas ? `\n${fallas} de ${total} pruebas fallaron.`
    : `\nLas ${total} pruebas pasaron: lo anotado no se pierde en silencio.`);
  process.exit(fallas ? 1 : 0);
})();
