/* ============================================================
   herramientas/probar-avisos.js

   Revisa QUÉ avisa la app y CUÁNDO. Es lo que más importa acertar
   de todo el sistema de notificaciones: mandar de más termina en
   que la persona las silencie, y ahí ya no avisa nunca. Mandar de
   menos, o tarde, es no avisar.

   Corre en Node, sin navegador y sin servidor.

   Uso:
     node herramientas/probar-avisos.js
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const RAIZ = path.join(__dirname, '..');
const contexto = vm.createContext({ console, Math, JSON, Number, RegExp, Object, Array, String, Boolean, Date, Intl, Map, Set });
for (const archivo of ['src/core/sueldo.js', 'src/core/avisos.js']) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, archivo), 'utf8'), contexto, { filename: archivo });
}
const { Avisos, Sueldo } = vm.runInContext('({ Avisos, Sueldo })', contexto);

const HOY = '2026-09-07';

let fallos = 0, hechas = 0;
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

/* ------------------------------------------------------------
   La misma persona chilena de las otras pruebas: sueldo, dividendo,
   isapre, y marzo con la matrícula y el permiso.
   ------------------------------------------------------------ */
function personaConMarzoMalo() {
  return {
    meta: { schemaVersion: 6 },
    cuentas: [], movimientos: [], metas: [], simulaciones: [],
    ingresosPrevistos: [
      { id: 'i1', nombre: 'Sueldo', monto: 750000, frecuencia: 'mensual', diaDelMes: 30, activo: true },
    ],
    compromisos: [
      { id: 'f1', tipo: 'fijo', nombre: 'Dividendo', monto: 320000, frecuencia: 'mensual', diaDelMes: 5, activo: true },
      { id: 'f2', tipo: 'fijo', nombre: 'Isapre', monto: 95000, frecuencia: 'mensual', diaDelMes: 10, activo: true },
    ],
    estacionales: [
      { id: 'e1', nombre: 'Matrícula y útiles', monto: 380000, mes: 2, dia: 1, activo: true },
      { id: 'e2', nombre: 'Permiso de circulación', monto: 145000, mes: 2, dia: 31, activo: true },
    ],
  };
}

const p = personaConMarzoMalo();

console.log('\nEl aviso de un mes apretado');

const lista = Avisos.programar(p, HOY);
revisar('Programa avisos', lista.length > 0, true);

const deMarzo = lista.filter(a => a.mesApretado === '2027-03');
revisar('Marzo tiene DOS avisos y no más', deMarzo.length, 2);
revisar('Uno a tres meses', deMarzo.some(a => a.clave.endsWith(':3m')), true);
revisar('Y otro a un mes', deMarzo.some(a => a.clave.endsWith(':1m')), true);

const tresMeses = deMarzo.find(a => a.clave.endsWith(':3m'));
const unMes = deMarzo.find(a => a.clave.endsWith(':1m'));

revisar('El de tres meses sale el 1 de diciembre', tresMeses.fecha, '2026-12-01');
revisar('El de un mes sale el 1 de febrero', unMes.fecha, '2027-02-01');

console.log('\nLo que dice');

revisar('El título nombra el mes', tresMeses.titulo, 'Marzo viene apretado');
revisar('El de última llamada avisa que ya es el próximo', unMes.titulo, 'Marzo es el mes que viene');
revisar('Dice cuánto falta', tresMeses.cuerpo.includes('Te faltarían'), true);
revisar('Y CUÁNTO GUARDAR, que es lo accionable', tresMeses.cuerpo.includes('al mes desde ahora'), true);
revisar('El de última llamada ya no dice "guarda al mes"',
  unMes.cuerpo.includes('al mes desde ahora'), false);
revisar('Y dice qué hacer igual', unMes.cuerpo.includes('qué puedes mover'), true);
revisar('Los montos van con puntos, como los lee una persona',
  /\$\d{1,3}\.\d{3}/.test(tresMeses.cuerpo), true);

console.log('\nNo se avisa de más');

revisar('Nunca dos avisos el mismo día',
  lista.length, new Set(lista.map(a => a.fecha)).size);
revisar('Ni un aviso con fecha pasada',
  lista.every(a => a.fecha >= HOY), true);
revisar('Como mucho dos por mes apretado',
  Object.values(lista.reduce((c, a) => {
    c[a.mesApretado] = (c[a.mesApretado] || 0) + 1; return c;
  }, {})).every(n => n <= 2), true);

console.log('\nA quien le cierran los doce meses no se le avisa nada');

const tranquilo = {
  ...personaConMarzoMalo(),
  estacionales: [],
  compromisos: [{ id: 'f1', tipo: 'fijo', nombre: 'Internet', monto: 25000, frecuencia: 'mensual', diaDelMes: 5, activo: true }],
};
revisar('Sin meses apretados, sin avisos', Avisos.programar(tranquilo, HOY).length, 0);

const vacio = { meta:{}, cuentas:[], movimientos:[], compromisos:[], ingresosPrevistos:[], estacionales:[], metas:[] };
revisar('Alguien recién llegado tampoco recibe nada', Avisos.programar(vacio, HOY).length, 0);

console.log('\nUn mes apretado que ya está encima');

// Parados en febrero, marzo es el mes que viene: solo alcanza el de 1 mes.
const enFebrero = Avisos.programar(p, '2027-02-15').filter(a => a.mesApretado === '2027-03');
revisar('Ya no se puede avisar con tres meses', enFebrero.length, 0);
// Y el 1 de febrero sí alcanzaba
const elPrimero = Avisos.programar(p, '2027-02-01').filter(a => a.mesApretado === '2027-03');
revisar('Pero el 1 de febrero sí sale el de última llamada', elPrimero.length, 1);
revisar('Y es el de un mes', elPrimero[0].clave.endsWith(':1m'), true);

console.log('\nLa diferencia con lo que ya estaba programado');

const antes = Avisos.programar(p, HOY);
revisar('Sin cambios, no hay nada nuevo que mandar',
  Avisos.diferencia(antes, antes).nuevos.length, 0);

// La persona anota una cuota nueva: marzo empeora
const peor = personaConMarzoMalo();
peor.compromisos.push({ id: 'c1', tipo: 'cuota', nombre: 'Notebook 1/6', monto: 80000,
                        fecha: '2027-03-05', activo: true, estado: 'pendiente' });
const ahora = Avisos.programar(peor, HOY);
const d = Avisos.diferencia(antes, ahora);
revisar('Mismo aviso, otro número: se marca como cambiado', d.cambiados.length > 0, true);
revisar('Y no como nuevo, para no mandarlo dos veces', d.nuevos.length, 0);

// La persona arregla marzo: el aviso sobra
const arreglado = { ...personaConMarzoMalo(), estacionales: [] };
const yaNo = Avisos.diferencia(antes, Avisos.programar(arreglado, HOY));
revisar('Si arregla el mes, el aviso se cancela', yaNo.sobran.length > 0, true);
revisar('Y no se manda ninguna buena noticia a las nueve de la mañana',
  yaNo.nuevos.length, 0);

console.log('\nLa clave es estable');

revisar('La misma situación da las mismas claves',
  Avisos.programar(p, HOY).map(a => a.clave),
  Avisos.programar(personaConMarzoMalo(), HOY).map(a => a.clave));
revisar('Y dice de qué mes y de cuándo es',
  tresMeses.clave, 'apretado:2027-03:3m');

/* ---------------- El F29 (Fase 11, G5) ---------------- */
console.log('\nEl recordatorio del F29');

const ctxF29 = vm.createContext({ console, Intl, Date, Math, JSON, Number, RegExp, Object, Array, String, Set, Map });
for (const archivo of ['src/data/feriados.js', 'src/core/fechas-sii.js', 'src/core/avisos.js']) {
  vm.runInContext(fs.readFileSync(path.join(RAIZ, archivo), 'utf8'), ctxF29, { filename: archivo });
}
const AvisosF29 = vm.runInContext('Avisos', ctxF29);
const conNegocio = envios => ({ negocio: { activo: true, ajustes: { diaF29: 20 }, envios } });

const f29 = AvisosF29.programar(conNegocio([]), '2026-12-01').filter(a => a.clave.startsWith('f29:'));
revisar('Un recordatorio por mes pendiente: noviembre y diciembre', f29.map(a => a.clave), ['f29:2026-11', 'f29:2026-12']);
revisar('Tres días antes del vencimiento (21 dic → 18 dic)', f29[0].fecha, '2026-12-18');
revisar('Dice el día y qué hacer', f29[0].titulo + ' | ' + f29[0].cuerpo,
  'El F29 de noviembre vence el lunes | Vence el lunes 21 de diciembre. Tu contador todavía no tiene noviembre: en Negocio → Reportes está el paquete listo para mandárselo.');
revisar('Si el mes ya se mandó, no hay recordatorio',
  AvisosF29.programar(conNegocio([{ periodo: '2026-11' }]), '2026-12-01').some(a => a.clave === 'f29:2026-11'), false);
revisar('Con el negocio apagado, nada',
  AvisosF29.programar({ negocio: { activo: false, envios: [] } }, '2026-12-01').some(a => a.clave.startsWith('f29:')), false);
revisar('Un recordatorio que ya pasó no se programa',
  AvisosF29.programar(conNegocio([]), '2026-12-19').some(a => a.clave === 'f29:2026-11'), false);
revisar('Con el día 12, el recordatorio es el 9 (12 dic 2026 es sábado → lunes 14 → 11 dic)',
  AvisosF29.programar({ negocio: { activo: true, ajustes: { diaF29: 12 }, envios: [] } }, '2026-12-01')
    .find(a => a.clave === 'f29:2026-11').fecha, '2026-12-11');

console.log('\n--------------------------------------');
if (fallos) {
  console.log(`${fallos} de ${hechas} pruebas fallaron.`);
  process.exit(1);
}
console.log(`Las ${hechas} pruebas pasaron: avisa lo justo, a tiempo y con qué hacer.`);
