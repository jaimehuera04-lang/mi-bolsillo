/* ============================================================
   herramientas/probar-seguridad.js

   Revisa que los candados de la app sigan puestos. Si alguien
   (tú, yo, o un cambio apurado) los quita sin darse cuenta, esto
   lo dice y termina con error.

   Uso:  node herramientas/probar-seguridad.js

   Qué revisa, y por qué cada cosa (el detalle está en SEGURIDAD.md):
     1. Un respaldo .json manipulado no puede meter código.
     2. Un enlace con la sesión de otra persona no te conecta a su
        cuenta.
     3. La barrera del navegador (Content-Security-Policy) sigue
        puesta y no deja correr código suelto.
     4. No hay llaves secretas en el repositorio.
     5. El ayudante (sw.js) sigue sin responder la nube con copias.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');
const leer = archivo => fs.readFileSync(path.join(RAIZ, archivo), 'utf8');

const HOJA_DE_CALCULO =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

let fallas = 0, total = 0;
function revisar(nombre, ok, detalle) {
  total++;
  if (ok) console.log('  OK   ', nombre);
  else { fallas++; console.log('  FALLA', nombre, detalle !== undefined ? `  (${detalle})` : ''); }
}

/* Un localStorage de mentira, como el del navegador. */
function memoria() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    clear: () => m.clear(),
  };
}

/* ------------------------------------------------------------
   1. EL RESPALDO TRAMPA
   ------------------------------------------------------------ */
console.log('\n1. Un respaldo manipulado no mete código');
{
  const contexto = vm.createContext({ console, Intl, Date, Math, JSON, localStorage: memoria() });
  for (const archivo of [
    'src/data/categorias.js', 'src/core/fechas.js', 'src/core/dinero.js', 'src/core/calculos.js',
    'src/storage/esquema.js', 'src/storage/migraciones.js', 'src/storage/almacenamiento.js',
  ]) {
    vm.runInContext(leer(archivo), contexto, { filename: archivo });
  }
  const { Almacenamiento, Esquema } = vm.runInContext('({ Almacenamiento, Esquema })', contexto);

  const trampa = Esquema.estadoNuevo();
  const PELIGRO = /[<>"'`]/;
  trampa.cuentas = [{
    id: 'c1"><img src=x onerror=alert(1)>', nombre: 'Cuenta "rara" <b>', tipo: 'corriente" onmouseover="x',
    icono: '<svg onload=alert(1)>', saldoInicial: 0, color: 'red;background:url(//malo.cl)',
  }];
  trampa.movimientos = [{
    id: 'm1', tipo: 'gasto"><script>', monto: 1000, categoria: 'Poleras & "más"',
    nota: 'Compré "pan" <3', fecha: '2026-09-01', cuentaId: 'x\'><img>',
    adjuntos: [{ id: 'adj-1', nombre: 'boleta "1".jpg', tipo: 'image/svg+xml', tamano: 10 }],
  }];
  trampa.negocio = { productos: [{ id: 'p1" autofocus onfocus="x', nombre: 'Polera', proveedorId: '<x>',
    stockMinimo: '3" onfocus="x', descripcion: 'Algodón "peinado"' }],
    // El IVA (esquema 8): el documento y el IVA escrito de una factura.
    ventas: [{ id: 'v1', documento: 'boleta" onfocus="x' }],
    compras: [{ id: 'c1', documento: '<img src=x>', ivaFactura: '190"><script>' }],
    ajustes: { documentoHabitual: 'factura\' onclick=\'x' },
    // La bitácora (esquema 9): una entrada armada a mano en un respaldo.
    bitacora: [{ id: 'b1"><img>', tipo: 'compra" x="', registroId: 'c1\'><b>',
      accion: 'anular"><script>', momento: '2026-11-30"><img>', motivo: 'Me equivoqué "feo" <3' }],
    envios: [{ id: 'e1', periodo: '2026-11"><img>', huella: 'abc" onload="x', momento: '2026-12-01"' }],
    pendientes: [{ id: 'p1', texto: 'Falta la "factura" <12>', cual: 'compra" x="', registroId: 'c1"><b>', estado: 'abierto"', resuelto: '2026-12-01"><i>' }] };
  trampa.compromisos = [{ id: 'k1', nombre: 'Isapre', monto: '5000"><img>', hasta: '2027-01-01"', diaDelMes: '5\'' }];

  const { estado } = Almacenamiento.importar(JSON.stringify(trampa));
  const c = estado.cuentas[0], m = estado.movimientos[0];

  revisar('el id de la cuenta queda sin comillas ni < >', !PELIGRO.test(c.id), c.id);
  revisar('el ícono queda sin < > ni comillas', !PELIGRO.test(c.icono), c.icono);
  revisar('el tipo queda sin comillas', !PELIGRO.test(c.tipo), c.tipo);
  revisar('un color que no es color se borra', c.color === '', c.color);
  revisar('el tipo del movimiento queda limpio', !PELIGRO.test(m.tipo), m.tipo);
  revisar('las referencias (cuentaId) quedan limpias', !PELIGRO.test(m.cuentaId), m.cuentaId);
  revisar('lo del negocio también se limpia (anidado)',
    !PELIGRO.test(estado.negocio.productos[0].id) && !PELIGRO.test(estado.negocio.productos[0].proveedorId));

  const k = estado.compromisos[0], p = estado.negocio.productos[0];
  revisar('montos y fechas que vienen como texto quedan sin comillas',
    !PELIGRO.test(k.monto) && !PELIGRO.test(k.hasta) && !PELIGRO.test(k.diaDelMes) && !PELIGRO.test(p.stockMinimo),
    JSON.stringify([k.monto, k.hasta, k.diaDelMes, p.stockMinimo]));
  revisar('la descripción de un producto se respeta', p.descripcion === 'Algodón "peinado"');

  const n8 = estado.negocio;
  revisar('el tipo de documento de ventas y compras queda limpio',
    !PELIGRO.test(n8.ventas[0].documento) && !PELIGRO.test(n8.compras[0].documento)
    && !PELIGRO.test(n8.ajustes.documentoHabitual),
    JSON.stringify([n8.ventas[0].documento, n8.compras[0].documento, n8.ajustes.documentoHabitual]));
  revisar('el IVA escrito de una factura queda sin comillas ni < >',
    !PELIGRO.test(n8.compras[0].ivaFactura), n8.compras[0].ivaFactura);
  const b9 = n8.bitacora[0];
  revisar('una entrada de bitácora trucha queda sin comillas ni < > en sus campos del programa',
    ['id', 'tipo', 'registroId', 'accion', 'momento'].every(k => !PELIGRO.test(b9[k])),
    JSON.stringify(b9));
  const e10 = n8.envios[0];
  revisar('un envío trucho queda sin comillas ni < > (mes, huella y momento)',
    ['periodo', 'huella', 'momento'].every(k => !PELIGRO.test(e10[k])), JSON.stringify(e10));
  const p11 = n8.pendientes[0];
  revisar('un pendiente trucho queda limpio en sus campos del programa',
    ['cual', 'registroId', 'estado', 'resuelto'].every(k => !PELIGRO.test(p11[k])), JSON.stringify(p11));
  revisar('el texto del pendiente se respeta tal cual', p11.texto === 'Falta la "factura" <12>');
  revisar('el motivo que escribió la persona se respeta (lo escapa la pantalla)',
    b9.motivo === 'Me equivoqué "feo" <3', b9.motivo);

  // Lo que escribió la persona NO se toca: eso lo escapa la pantalla.
  revisar('el nombre de la cuenta se respeta tal cual', c.nombre === 'Cuenta "rara" <b>');
  revisar('la nota se respeta tal cual', m.nota === 'Compré "pan" <3');
  revisar('la categoría libre del negocio se respeta', m.categoria === 'Poleras & "más"');
  revisar('el tipo de archivo de un adjunto sigue sirviendo', m.adjuntos[0].tipo === 'image/svg+xml',
    m.adjuntos[0].tipo);

  // Un respaldo normal no cambia en nada.
  const normal = Esquema.estadoNuevo();
  normal.cuentas = [{ id: 'mf3k2abc12', nombre: 'Banco', tipo: 'corriente', icono: '🏦', saldoInicial: 5000, color: '#10a072' }];
  normal.movimientos = [{ id: 'mf3k2abc13', tipo: 'ingreso', monto: 5000, categoria: 'sueldo',
    nota: 'Sueldo', fecha: '2026-09-01', cuentaId: 'mf3k2abc12', adjuntos: [] }];
  const antes = JSON.stringify({ c: normal.cuentas, m: normal.movimientos });
  const r2 = Almacenamiento.importar(JSON.stringify(normal));
  const despues = JSON.stringify({ c: r2.estado.cuentas, m: r2.estado.movimientos });
  revisar('un respaldo normal entra idéntico', antes === despues);
}

/* ------------------------------------------------------------
   2. EL ENLACE TRAMPA
   ------------------------------------------------------------ */
console.log('\n2. Un enlace con la sesión de otro no te conecta a su cuenta');
{
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64')
    .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const jwt = email => `${b64({ alg: 'HS256' })}.${b64({ sub: 'uuid-de-alguien', email })}.firma`;

  function nuevaNube() {
    const ls = memoria();
    ls.setItem('mi-bolsillo:nube', JSON.stringify({ url: 'https://abc.supabase.co', llavePublica: 'sb_publishable_x' }));
    const loc = { hash: '', pathname: '/mi-bolsillo/' };
    const contexto = vm.createContext({
      console, Date, Math, JSON, URLSearchParams,
      atob: s => Buffer.from(s, 'base64').toString('binary'),
      localStorage: ls, location: loc,
      history: { state: null, replaceState: () => { loc.hash = ''; } },
      window: { addEventListener() {} }, document: { addEventListener() {} },
    });
    vm.runInContext(leer('src/storage/nube.js'), contexto, { filename: 'nube.js' });
    return { Nube: vm.runInContext('Nube', contexto), ls, loc };
  }

  function intento({ correoDelEnlace, esperando, conSesionPrevia }) {
    const { Nube, ls, loc } = nuevaNube();
    if (esperando) ls.setItem('mi-bolsillo:esperando-codigo', JSON.stringify(esperando));
    if (conSesionPrevia) ls.setItem('mi-bolsillo:sesion', JSON.stringify({ token: 't', usuarioId: 'yo' }));
    loc.hash = `#access_token=${jwt(correoDelEnlace)}&refresh_token=r&expires_in=3600`;
    const acepto = Nube.recogerSesionDelEnlace();
    return { acepto, hashLimpio: loc.hash === '' };
  }

  const ahora = Date.now();
  let r = intento({ correoDelEnlace: 'atacante@malo.cl' });
  revisar('sin haber pedido código, el enlace se rechaza', !r.acepto);
  revisar('y la dirección queda limpia igual', r.hashLimpio);

  r = intento({ correoDelEnlace: 'atacante@malo.cl', esperando: { correo: 'yo@mio.cl', cuando: ahora } });
  revisar('un enlace de OTRO correo se rechaza', !r.acepto);

  r = intento({ correoDelEnlace: 'yo@mio.cl', esperando: { correo: 'yo@mio.cl', cuando: ahora - 2 * 3600e3 } });
  revisar('un enlace de hace dos horas se rechaza', !r.acepto);

  r = intento({ correoDelEnlace: 'yo@mio.cl', esperando: { correo: 'yo@mio.cl', cuando: ahora }, conSesionPrevia: true });
  revisar('con una sesión ya abierta, no se reemplaza', !r.acepto);

  r = intento({ correoDelEnlace: 'yo@mio.cl', esperando: { correo: 'yo@mio.cl', cuando: ahora } });
  revisar('el enlace legítimo SÍ entra', r.acepto);
}

/* ------------------------------------------------------------
   3. LA BARRERA DEL NAVEGADOR
   ------------------------------------------------------------ */
console.log('\n3. La barrera contra código ajeno sigue puesta');
{
  const html = leer('index.html');
  const csp = (html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/) || [])[1] || '';
  const directiva = nombre => (csp.split(';').map(s => s.trim()).find(s => s.startsWith(nombre + ' ')) || '');

  revisar('index.html tiene Content-Security-Policy', Boolean(csp));
  revisar('script-src NO permite código suelto (unsafe-inline)', !/unsafe-inline/.test(directiva('script-src')));
  revisar('script-src NO permite eval', !/'unsafe-eval'/.test(directiva('script-src')));
  revisar('object-src está cerrado', /'none'/.test(directiva('object-src')));
  revisar('base-uri está cerrado', /'self'/.test(directiva('base-uri')));
  revisar('connect-src no está abierto a todo', !/(^|\s)(https:|\*)(\s|$)/.test(directiva('connect-src')),
    directiva('connect-src'));

  revisar('index.html no trae <script> escrito adentro', !/<script(?![^>]*\ssrc=)[^>]*>/i.test(html));
  const sinComentarios = html.replace(/<!--[\s\S]*?-->/g, '');
  revisar('index.html no trae onclick="..." ni parecidos', !/<[^>]+\son[a-z]+\s*=/i.test(sinComentarios));

  const ui = fs.readdirSync(path.join(RAIZ, 'src/ui')).filter(f => f.endsWith('.js'));
  const conManejadores = ui.filter(f => /<[a-z][^>`]*\son[a-z]+\s*=\s*["'`]/i.test(leer('src/ui/' + f)));
  revisar('ninguna plantilla de src/ui trae onclick="..."', conManejadores.length === 0, conManejadores.join(', '));

  const iconosSueltos = ui.filter(f => /<[^`]*>\s*\$\{c\.icono\}|value="\$\{c\.id\}">\$\{c\.icono\}/.test(leer('src/ui/' + f)));
  revisar('el ícono de las cuentas se escapa en el HTML', iconosSueltos.length === 0, iconosSueltos.join(', '));
}

/* ------------------------------------------------------------
   4. NADA SECRETO EN EL REPOSITORIO
   ------------------------------------------------------------ */
console.log('\n4. No hay llaves secretas en el repositorio');
{
  const ignorar = new Set(['.git', 'node_modules']);
  const archivos = [];
  (function recorrer(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ignorar.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) recorrer(p);
      else if (/\.(js|ts|html|json|md|sql|css|txt|env)$/i.test(e.name) || e.name.startsWith('.env')) archivos.push(p);
    }
  })(RAIZ);

  const esteArchivo = path.join(__dirname, 'probar-seguridad.js');
  const hallazgos = [];
  for (const p of archivos) {
    if (p === esteArchivo) continue;
    const t = fs.readFileSync(p, 'utf8');
    const rel = path.relative(RAIZ, p);
    if (/sb_secret_[A-Za-z0-9_-]{16,}/.test(t)) hallazgos.push(rel + ': llave sb_secret_');
    for (const token of t.match(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g) || []) {
      try {
        const cuerpo = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString());
        if (cuerpo.role === 'service_role') hallazgos.push(rel + ': JWT service_role');
      } catch (_) { /* no era un JWT */ }
    }
    if (/VAPID_PRIVADA\s*[:=]\s*['"][A-Za-z0-9_-]{40,}['"]/.test(t)) hallazgos.push(rel + ': llave privada VAPID');
    if (/LLAVE-PRIVADA|PRIVATE KEY-----/.test(path.basename(p)) || /-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(t)) {
      hallazgos.push(rel + ': llave privada');
    }
  }
  revisar('ningún archivo trae llaves secretas', hallazgos.length === 0, hallazgos.join(' | '));

  const config = leer('src/config-nube.js');
  const url = (config.match(/url:\s*'([^']*)'/) || [])[1];
  revisar('config-nube.js no apunta a localhost (se olvida tras probar)', !/localhost|127\.0\.0\.1/.test(url || ''), url);
}

/* ------------------------------------------------------------
   5. EL AYUDANTE
   ------------------------------------------------------------ */
console.log('\n5. El ayudante no responde la nube con copias guardadas');
{
  const sw = leer('sw.js');
  revisar('sw.js deja pasar lo de otros dominios', /url\.origin !== self\.location\.origin/.test(sw));
  revisar('la excepción del lector es una lista cerrada', /CASAS_DEL_LECTOR\.includes\(url\.hostname\)/.test(sw));
}

/* ------------------------------------------------------------
   6. LO DEMÁS
   ------------------------------------------------------------ */
console.log('\n6. Las otras puertas');
{
  const app = leer('src/ui/app.js');
  revisar('la app no arranca dentro de otra página (iframe)', /window\.top !== window\.self/.test(app));

  const nube = leer('src/storage/nube.js');
  revisar('la nube exige https (salvo la de prueba)', /tiene que empezar con https/.test(nube));

  const archivos = leer('src/ui/archivos.js');
  revisar('descomprimir tiene tope (bomba zip)', /TOPE_DESCOMPRIMIDO/.test(archivos)
    && !/new Response\(flujo\)\.arrayBuffer\(\)/.test(archivos));

  const servidor = leer('herramientas/servidor.js');
  revisar('el servidor de pruebas solo escucha en este computador', /'127\.0\.0\.1'/.test(servidor));
  revisar('el servidor de pruebas no entrega .git ni lo escondido', /startsWith\('\.'\)/.test(servidor));

  const borrar = (app.match(/botonBorrarTodo[\s\S]{0,2500}?Datos\.borrarTodo\(\)/) || [''])[0];
  revisar('"Borrar todo" cierra la sesión de la nube antes de borrar', /Nube\.salir\(\)/.test(borrar));
  revisar('"Borrar todo" apaga los avisos de este aparato', /AvisosNube\.apagar\(\)/.test(borrar));
  const salir = (nube.match(/async function salir\(\)[\s\S]*?\n  \}/) || [''])[0];
  revisar('cerrar sesión olvida la marca de sincronización', /removeItem\(LLAVE_MARCA\)/.test(salir));

  const funcion = leer('supabase/functions/mandar-avisos/index.ts');
  revisar('la función de avisos solo manda a servicios reales', /esServicioDeAvisos\(t\.endpoint\)/.test(funcion));
  revisar('la función de avisos pone tope por persona', /POR_PERSONA/.test(funcion));
}

/* ------------------------------------------------------------
   7. UN RESPALDO ADJUNTO NO SE PUEDE EJECUTAR

   Un `blob:` abierto en una pestaña corre DENTRO de la app: mismo
   origen, mismo localStorage, misma sesión de la nube. Y el tipo del
   archivo lo pone quien lo hizo, no nosotros: "boleta.pdf" puede ser
   por dentro una página web con código. urlParaVer no le cree al tipo.
   ------------------------------------------------------------ */
console.log('\n7. Un archivo adjunto no puede ejecutarse al abrirlo');
(async () => {
  const contexto = vm.createContext({
    console, Blob, Uint8Array, Promise, Set,
    URL: { createObjectURL: b => 'blob:falso/' + b.type, revokeObjectURL: () => {} },
  });
  vm.runInContext(leer('src/storage/adjuntos.js'), contexto, { filename: 'adjuntos.js' });
  const { Adjuntos } = vm.runInContext('({ Adjuntos })', contexto);

  revisar('urlParaVer existe', typeof Adjuntos.urlParaVer === 'function');
  if (typeof Adjuntos.urlParaVer !== 'function') return final();

  const conTipo = async (contenido, tipo) => {
    const r = await Adjuntos.urlParaVer(
      { nombre: 'x', tipo, blob: new Blob([contenido], { type: tipo }) });
    return r ? r.tipo : 'sin resultado';
  };
  const SE_BAJA = 'application/octet-stream';

  // El ataque: se llama .pdf, pero por dentro es una página web.
  revisar('una página web disfrazada de respaldo no se abre como página',
    await conTipo('<script>robar()</script>', 'text/html') === SE_BAJA);
  revisar('un SVG tampoco, que puede traer código adentro',
    await conTipo('<svg onload="robar()"></svg>', 'image/svg+xml') === SE_BAJA);
  revisar('ni nada que termine en +xml',
    await conTipo('<html/>', 'application/xhtml+xml') === SE_BAJA);
  revisar('decir "soy un PDF" no basta: hay que empezar con %PDF',
    await conTipo('<script>robar()</script>', 'application/pdf') === SE_BAJA);

  // Y los archivos de verdad tienen que seguir funcionando igual.
  revisar('un PDF de verdad se sigue abriendo',
    await conTipo('%PDF-1.7 de verdad', 'application/pdf') === 'application/pdf');
  revisar('una foto se sigue viendo',
    await conTipo('unos bytes', 'image/jpeg') === 'image/jpeg');
  revisar('una cartola .xlsx se sigue pudiendo bajar',
    await conTipo('PK', HOJA_DE_CALCULO) === HOJA_DE_CALCULO);

  // Y la pantalla tiene que usarlo, no armar la dirección por su cuenta.
  const app = leer('src/ui/app.js');
  const visor = (app.match(/async function pintarVisor\([\s\S]*?\n  \}/) || [''])[0];
  revisar('el visor usa urlParaVer y no el blob crudo',
    /Adjuntos\.urlParaVer/.test(visor) && !/createObjectURL\(registro\.blob\)/.test(visor));

  // ---- El botón de asesoría (src/ui/marca.js) ----
  // Un toque en "Escribir por WhatsApp" no puede mandar nada de la
  // persona ni llevar a otro sitio. Se carga marca.js con una página
  // de mentira y se le prueban enlaces buenos y malos.
  console.log('');
  console.log('El botón de asesoría:');
  const fuenteMarca = leer('src/ui/marca.js');
  const cajaMarca = { document: { querySelectorAll: () => [] } };
  vm.runInNewContext(fuenteMarca + ';this.Marca = Marca;', cajaMarca);
  const M = cajaMarca.Marca;
  revisar('acepta el enlace corto de WhatsApp Business',
    M.enlaceValido('https://wa.me/message/ABC123XYZ'));
  revisar('no acepta un enlace con texto agregado (?text=...)',
    !M.enlaceValido('https://wa.me/56912345678?text=gaste%20500000'));
  revisar('no acepta otro sitio que se haga pasar por WhatsApp',
    !M.enlaceValido('https://wa.me.trampa.cl/x') && !M.enlaceValido('https://otro.cl/wa.me/x'));
  revisar('no acepta http sin candado',
    !M.enlaceValido('http://wa.me/message/ABC'));
  revisar('marca.js no lee los datos de la persona',
    !/Datos\.|localStorage|Almacenamiento|Nube\./.test(fuenteMarca));
  revisar('el enlace del repo está vacío o es uno corto, nunca un número a la vista',
    M.ENLACE_WHATSAPP === '' ||
    (M.enlaceValido(M.ENLACE_WHATSAPP) && !/wa\.me\/\+?\d/.test(M.ENLACE_WHATSAPP)));

  final();
})();

function final() {
  console.log('');
  if (fallas) {
    console.log(`${fallas} de ${total} revisiones fallaron. Hay un candado abierto: ver SEGURIDAD.md.`);
    process.exit(1);
  }
  console.log(`Las ${total} revisiones pasaron: los candados siguen puestos.`);
}
