/* ============================================================
   herramientas/probar-cobro.js

   Revisa la suscripción del Negocio sin mover un peso: la regla de
   quién puede anotar (src/core/suscripcion.js) y lo que hace el
   servidor (supabase/functions/suscripcion/cobro.js) contra un
   Mercado Pago de mentira.

   Uso:  node herramientas/probar-cobro.js
   ============================================================ */

import fs from 'node:fs';
import vm from 'node:vm';
import { createHmac } from 'node:crypto';
import { crearCobro, firmaValida, sumarUnMes, sumarDias, hoyEnChile } from '../supabase/functions/suscripcion/cobro.js';

let fallos = 0, hechas = 0;
function revisar(titulo, obtenido, esperado) {
  hechas++;
  if (JSON.stringify(obtenido) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`  ✗ ${titulo}\n      esperaba: ${JSON.stringify(esperado)}\n      obtuvo:   ${JSON.stringify(obtenido)}`);
  } else console.log(`  ✓ ${titulo}`);
}
const falla = async promesa => { try { await promesa; return null; } catch (e) { return e.message; } };

/* ---------------- 1. ¿Puede anotar? ---------------- */
const ctx = vm.createContext({ Date, Math });
vm.runInContext(fs.readFileSync(new URL('../src/core/suscripcion.js', import.meta.url), 'utf8'), ctx);
const Suscripcion = vm.runInContext('Suscripcion', ctx);
const como = (ficha, hoy, encendido = true, desde = '2026-12-01') => {
  const e = Suscripcion.estadoDe({ encendido, ficha, hoy, desde });
  return [e.fase, e.puedeAnotar];
};

console.log('\n¿Puede anotar?');
revisar('Sin cobro configurado, todo sigue gratis', como(null, '2027-01-10', false), ['sin-cobro', true]);
revisar('Con cobro y sin cuenta, primero entra', como(null, '2027-01-10'), ['sin-cuenta', false]);
revisar('El último día de prueba todavía sirve', como({ pruebaHasta: '2027-01-10' }, '2027-01-10'), ['prueba', true]);
revisar('Al día siguiente ya no', como({ pruebaHasta: '2027-01-10' }, '2027-01-11'), ['vencida', false]);
const paga = { pruebaHasta: '2026-12-01', pagadoHasta: '2027-02-10', estado: 'authorized', autorizadaDesde: '2027-01-10' };
revisar('Pagado: al día', como(paga, '2027-02-10'), ['al-dia', true]);
revisar('Cobro atrasado: 5 días de gracia', como(paga, '2027-02-15'), ['gracia', true]);
revisar('Pasada la gracia, se pausa', como(paga, '2027-02-16'), ['vencida', false]);
revisar('Cancelada, usa hasta lo pagado', como({ ...paga, estado: 'cancelled' }, '2027-02-10'), ['al-dia', true]);
revisar('Cancelada no tiene gracia', como({ ...paga, estado: 'cancelled' }, '2027-02-11'), ['vencida', false]);
revisar('Tarjeta puesta y cobro por confirmar', como({ pruebaHasta: '2026-12-01', estado: 'authorized', autorizadaDesde: '2027-01-10' }, '2027-01-13'), ['confirmando', true]);
revisar('Si nunca se confirma, no queda gratis', como({ pruebaHasta: '2026-12-01', estado: 'authorized', autorizadaDesde: '2027-01-10' }, '2027-01-14'), ['vencida', false]);
revisar('Suscrito en la prueba: espera el cobro', como({ pruebaHasta: '2027-01-30', estado: 'authorized', autorizadaDesde: '2027-01-10' }, '2027-01-31'), ['gracia', true]);
revisar('Fechas con basura no abren nada', como({ pruebaHasta: 'siempre', pagadoHasta: '9999' }, '2027-01-14'), ['vencida', false]);
revisar('Antes del día anunciado, sin cuenta se sigue anotando', como(null, '2027-01-31', true, '2027-02-01'), ['aviso', true]);
revisar('Ese día ya se pide la cuenta', como(null, '2027-02-01', true, '2027-02-01'), ['sin-cuenta', false]);
revisar('Quien entró temprano y gastó su prueba no queda peor', como({ pruebaHasta: '2027-01-10' }, '2027-01-20', true, '2027-02-01'), ['aviso', true]);

console.log('\nEl anuncio en Inicio');
const anuncio = (fase, negocioActivo, descartado) =>
  Suscripcion.anuncioDe({ fase, negocioActivo, descartado, hoy: '2027-01-31' });
revisar('Quien no usa el Negocio ve la invitación a probar', anuncio('sin-cuenta', false), 'probar');
revisar('Quien ya lo usaba, la de entrar', anuncio('sin-cuenta', true), 'entrar');
revisar('Antes de la fecha, a quien lo usa se le avisa y al resto se le invita',
  [anuncio('aviso', true), anuncio('aviso', false)], ['avisar', 'probar']);
revisar('A quien se le acabó, la de suscribirse', anuncio('vencida', true), 'suscribir');
revisar('Con el cobro apagado no hay anuncio', anuncio('sin-cobro', false), null);
revisar('Quien prueba o paga no lo ve',
  ['prueba', 'al-dia', 'confirmando', 'gracia'].map(f => anuncio(f, true)), [null, null, null, null]);
revisar('"Ahora no" lo calla 30 días', [anuncio('sin-cuenta', false, '2027-01-02'), anuncio('sin-cuenta', false, '2027-01-01')], [null, 'probar']);
revisar('Una fecha futura no lo esconde para siempre', anuncio('sin-cuenta', false, '2099-01-01'), 'probar');

/* ---------------- 2. Fechas ---------------- */
console.log('\nFechas');
revisar('Un mes después del 31 de enero', sumarUnMes('2027-01-31'), '2027-02-28');
revisar('Un mes después en diciembre', sumarUnMes('2026-12-15'), '2027-01-15');
revisar('Sumar días cruza el año', sumarDias('2026-12-30', 3), '2027-01-02');
revisar('A la 1 AM en Londres en Chile sigue siendo ayer', hoyEnChile(new Date('2027-01-10T01:00:00Z')), '2027-01-09');

/* ---------------- 3. La firma del aviso ---------------- */
console.log('\nEl aviso de Mercado Pago');
const clave = 'clave-de-prueba';
const v1 = createHmac('sha256', clave).update('id:abc123;request-id:req-1;ts:1704908010;').digest('hex');
const aviso = { firma: `ts=1704908010,v1=${v1}`, pedido: 'req-1', id: 'ABC123', clave };
revisar('Firmado por ellos, pasa', await firmaValida(aviso), true);
revisar('Con otro número, no pasa', await firmaValida({ ...aviso, id: 'otro' }), false);
revisar('Sin firma, no pasa', await firmaValida({ ...aviso, firma: null }), false);
revisar('Sin clave configurada, no pasa nada', await firmaValida({ ...aviso, clave: '' }), false);

/* ---------------- 4. El cobro ---------------- */
const YO = '11111111-2222-3333-4444-555555555555';

function montar({ hoy = '2027-01-10', diasDePrueba = 0, precio = 5000 } = {}) {
  const filas = new Map(), subs = new Map(), cobros = [], pedidos = [];
  const reloj = { hoy }, red = { caida: false };
  const db = {
    leer: async id => filas.get(id) || null,
    crear: async (id, f) => { if (!filas.has(id)) filas.set(id, f); return filas.get(id); },
    borrar: async id => { filas.delete(id); },
    guardar: async (id, c) => { filas.set(id, { ...filas.get(id), ...c }); return filas.get(id); },
  };
  const ok = (datos, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(datos) });
  const pedir = async (url, o) => {
    if (red.caida) throw new TypeError('sin red');
    const u = new URL(url), cuerpo = o.body && JSON.parse(o.body);
    pedidos.push([o.method, u.pathname]);
    if (u.pathname === '/preapproval') {
      const id = 'sub' + (subs.size + 1);
      subs.set(id, { id, ...cuerpo, init_point: 'https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=' + id });
      return ok(subs.get(id), 201);
    }
    if (u.pathname === '/authorized_payments/search') {
      const suyos = cobros.filter(c => c.preapproval_id === u.searchParams.get('preapproval_id'));
      const desde = Number(u.searchParams.get('offset')), cuantos = Number(u.searchParams.get('limit'));
      if (cuantos > 15) return ok({ message: 'limit' }, 400);   // su tope real
      return ok({ paging: { total: suyos.length }, results: suyos.slice(desde, desde + cuantos) });
    }
    if (u.pathname.startsWith('/authorized_payments/')) return ok(cobros.find(c => c.id === u.pathname.split('/')[2]));
    if (u.pathname.startsWith('/v1/payments/')) return ok(cobros.find(c => String(c.payment.id) === u.pathname.split('/')[3]).real);
    const sub = subs.get(u.pathname.split('/')[2]);
    if (!sub) return ok({ message: 'not found' }, 404);
    if (o.method === 'PUT') Object.assign(sub, cuerpo);
    return ok(sub);
  };
  const cobro = crearCobro({
    db, pedir, hoy: () => reloj.hoy,
    conf: { token: 't', precio, diasDePrueba, volverA: 'https://app.cl/?ir=negocio', nombre: 'Negocio' },
  });
  const cobrar = (sub, dia, status = 'approved') => {
    const c = { id: 'c' + (cobros.length + 1), preapproval_id: sub, status: 'processed', debit_date: dia + 'T10:00:00.000-04:00', payment: { id: 900 + cobros.length, status } };
    c.real = { status, transaction_amount: precio, transaction_amount_refunded: 0 };
    cobros.push(c);
    return c.id;
  };
  return { cobro, filas, subs, cobros, cobrar, pedidos, reloj, red };
}

console.error = () => {};   // los errores de mentira no ensucian la salida

console.log('\nEl cobro');
{
  const m = montar({ diasDePrueba: 30 });
  revisar('La prueba parte al entrar y dura 30 días contando hoy', (await m.cobro.estado(YO)).pruebaHasta, '2027-02-08');
  m.reloj.hoy = '2027-01-20';
  revisar('Volver a entrar no la reinicia', (await m.cobro.estado(YO)).pruebaHasta, '2027-02-08');
  await m.cobro.iniciar(YO, 'yo@mio.cl');
  const s = m.subs.get('sub1');
  revisar('Suscribirse en la prueba cobra recién cuando termina', s.auto_recurring.start_date.slice(0, 10), '2027-02-09');
  revisar('Es mensual, en pesos y por el precio del servidor',
    [s.auto_recurring.frequency, s.auto_recurring.frequency_type, s.auto_recurring.currency_id, s.auto_recurring.transaction_amount],
    [1, 'months', 'CLP', 5000]);
}
{
  const m = montar();
  const a = await m.cobro.iniciar(YO, ' Yo@Mio.cl ');
  revisar('Sin prueba, no manda fecha: cobra al tiro', m.subs.get('sub1').auto_recurring.start_date, undefined);
  const b = await m.cobro.iniciar(YO, 'yo@mio.cl');
  revisar('Volver atrás y tocar de nuevo reutiliza el mismo enlace', [a.url === b.url, m.subs.size], [true, 1]);
  await m.cobro.iniciar(YO, 'otro@mio.cl');
  revisar('Con otro correo, la anterior queda cancelada', [m.subs.get('sub1').status, m.subs.size], ['cancelled', 2]);

  m.subs.get('sub2').status = 'authorized';
  let e = await m.cobro.estado(YO);
  revisar('Poner la tarjeta no es haber pagado', [e.estado, e.pagadoHasta, e.autorizadaDesde], ['authorized', null, '2027-01-10']);
  revisar('Con una andando no se crea otra', [await falla(m.cobro.iniciar(YO, 'yo@mio.cl')), m.subs.size],
    ['Tu suscripción ya está andando. No hace falta pagar de nuevo.', 2]);

  m.cobrar('sub2', '2027-01-10', 'rejected');
  revisar('Un cobro "processed" pero rechazado no cuenta', (await m.cobro.estado(YO)).pagadoHasta, null);
  const id = m.cobrar('sub2', '2027-01-11');
  revisar('El aviso del cobro aprobado mueve la fecha',
    [await m.cobro.aviso({ tipo: 'subscription_authorized_payment', id }), m.filas.get(YO).pagado_hasta], [{ hecho: true }, '2027-02-11']);
  await m.cobro.aviso({ tipo: 'subscription_authorized_payment', id });
  revisar('El mismo aviso dos veces no regala un mes', m.filas.get(YO).pagado_hasta, '2027-02-11');
  revisar('Un aviso de la suscripción vieja no toca la actual',
    [await m.cobro.aviso({ tipo: 'subscription_preapproval', id: 'sub1' }), m.filas.get(YO).estado], [{ hecho: false }, 'authorized']);
  revisar('Un aviso de otra cosa se ignora', await m.cobro.aviso({ tipo: 'payment', id: '9' }), { hecho: false });

  m.red.caida = true;
  revisar('Con Mercado Pago caído se responde lo último que se supo', (await m.cobro.estado(YO)).pagadoHasta, '2027-02-11');
  revisar('Y cancelar dice que no se pudo, no que sí', Boolean(await falla(m.cobro.cancelar(YO))), true);
  m.red.caida = false;

  e = await m.cobro.cancelar(YO);
  revisar('Cancelar corta el cobro y respeta lo pagado', [m.subs.get('sub2').status, e.estado, e.pagadoHasta], ['cancelled', 'cancelled', '2027-02-11']);
  m.reloj.hoy = '2027-01-20';
  await m.cobro.iniciar(YO, 'yo@mio.cl');
  revisar('Volver a suscribirse no cobra dos veces los mismos días', m.subs.get('sub3').auto_recurring.start_date.slice(0, 10), '2027-02-12');
}
{
  const m = montar();
  await m.cobro.iniciar(YO, 'yo@mio.cl');
  m.subs.get('sub1').status = 'authorized';
  for (let i = 0, d = '2027-01-10'; i < 30; i++, d = sumarUnMes(d)) m.cobrar('sub1', d);
  revisar('Con 30 meses pagados lee todas las páginas', (await m.cobro.estado(YO)).pagadoHasta, '2029-07-10');
  revisar('Un correo que no es correo no llega a Mercado Pago', await falla(montar().cobro.iniciar(YO, 'hola')), 'Revisa el correo de tu cuenta de Mercado Pago.');
}

console.log('\nDevolver y borrar');
{
  const m = montar();
  await m.cobro.iniciar(YO, 'yo@mio.cl');
  m.subs.get('sub1').status = 'authorized';
  m.cobrar('sub1', '2027-01-10');
  m.cobrar('sub1', '2027-02-10');
  revisar('Con dos meses pagados, vale el último', (await m.cobro.estado(YO)).pagadoHasta, '2027-03-10');
  const ultimo = m.cobros[1].real;
  ultimo.transaction_amount_refunded = 1000;
  revisar('Una devolución parcial no corta nada', (await m.cobro.estado(YO)).pagadoHasta, '2027-03-10');
  Object.assign(ultimo, { status: 'refunded', transaction_amount_refunded: 5000 });
  revisar('Devolver el último mes corta ese mes y respeta el anterior', (await m.cobro.estado(YO)).pagadoHasta, '2027-02-10');
  m.cobros[0].payment.status = 'charged_back';
  revisar('Si se devolvió todo, no queda nada pagado', (await m.cobro.estado(YO)).pagadoHasta, null);
  revisar('Preguntar de nuevo no lo revive', (await m.cobro.estado(YO)).pagadoHasta, null);
}
{
  const m = montar();
  await m.cobro.iniciar(YO, 'yo@mio.cl');
  m.subs.get('sub1').status = 'authorized';
  m.red.caida = true;
  revisar('Si no se pudo cancelar el cobro, la cuenta no se borra',
    [Boolean(await falla(m.cobro.borrar(YO))), m.filas.has(YO)], [true, true]);
  m.red.caida = false;
  revisar('Borrar cancela el cobro y elimina la ficha',
    [await m.cobro.borrar(YO), m.subs.get('sub1').status, m.filas.has(YO)], [{ borrada: true }, 'cancelled', false]);
  revisar('Un aviso que llega después no la revive',
    [await m.cobro.aviso({ tipo: 'subscription_preapproval', id: 'sub1' }), m.filas.has(YO)], [{ hecho: false }, false]);
  revisar('Repetirlo no falla', await m.cobro.borrar(YO), { borrada: true });
}

/* ---------------- 5. Los candados ---------------- */
console.log('\nLos candados');
{
  const leer = a => fs.readFileSync(new URL('../' + a, import.meta.url), 'utf8');
  const sql = leer('supabase/suscripciones.sql').replace(/--.*$/gm, '');
  revisar('La tabla tiene RLS y ninguna regla que la abra',
    [/enable row level security/.test(sql), /create policy/i.test(sql), /revoke all .* anon, authenticated/.test(sql)], [true, false, true]);
  const funcion = leer('supabase/functions/suscripcion/index.ts');
  revisar('La firma se revisa antes de creer un aviso',
    funcion.indexOf('if (!valida)') > 0 && funcion.indexOf('if (!valida)') < funcion.indexOf('cobro.aviso('), true);
  revisar('Borrar la cuenta exige haber entrado',
    funcion.indexOf('if (!usuarioId)') > 0 && funcion.indexOf('if (!usuarioId)') < funcion.indexOf('cobro.borrar('), true);
  revisar('Primero la ficha y después la cuenta, o la base lo rechaza',
    funcion.indexOf('.delete().eq(') < funcion.indexOf('deleteUser('), true);

  // Encender la mitad deja la app sin cobro o sin poder pedir códigos.
  const CONFIG = vm.runInNewContext(leer('src/config-nube.js') + ';CONFIG_PAGOS');
  const datos = [CONFIG.url, CONFIG.llavePublica, CONFIG.contacto, CONFIG.desde].filter(Boolean).length;
  revisar('El cobro está entero encendido o entero apagado', [0, 4].includes(datos), true);
  const abiertas = ['index.html', 'borrar-cuenta.html'].filter(a => {
    const csp = leer(a).match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
    return ['script-src', 'frame-src'].every(d => new RegExp(d + ' [^;]*challenges\\.cloudflare\\.com').test(csp));
  });
  revisar('La protección contra robots y la barrera van juntas', abiertas.length, CONFIG.llaveRobots ? 2 : 0);
  const todo = ['src/config-nube.js', 'src/storage/suscripcion.js', 'supabase/functions/suscripcion/index.ts', 'PAGOS.md'].map(leer).join('\n');
  revisar('No hay llaves de Mercado Pago en el repositorio', /(APP_USR|TEST)-\d{6,}/.test(todo), false);
}

console.log('\n--------------------------------------');
if (fallos) { console.log(`${fallos} de ${hechas} pruebas fallaron.`); process.exit(1); }
console.log(`Las ${hechas} pruebas pasaron: nadie paga dos veces y nadie paga sin que se note.`);
