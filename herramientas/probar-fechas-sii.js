/* ============================================================
   herramientas/probar-fechas-sii.js
   Revisa las fechas del SII (src/core/fechas-sii.js): el
   vencimiento del F29 con fines de semana y feriados.

   Uso:  node herramientas/probar-fechas-sii.js
   ============================================================ */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const contexto = vm.createContext({ console, Math, JSON, Number, Object, Array, String, Date });
for (const a of ['src/data/feriados.js', 'src/core/fechas-sii.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', a), 'utf8'), contexto, { filename: a });
}
const { FechasSii, Feriados } = vm.runInContext('({ FechasSii, Feriados })', contexto);
const F = Feriados.LISTA;

let fallos = 0, hechas = 0;
function revisar(titulo, obtenido, esperado) {
  hechas++;
  if (JSON.stringify(obtenido) !== JSON.stringify(esperado)) {
    fallos++;
    console.log(`  ✗ ${titulo}\n      esperaba: ${JSON.stringify(esperado)}\n      obtuvo:   ${JSON.stringify(obtenido)}`);
  } else console.log(`  ✓ ${titulo}`);
}

console.log('\nEl vencimiento del F29');
revisar('Noviembre 2026 vence el 20 de diciembre... que es domingo: pasa al lunes 21',
  FechasSii.vencimientoF29('2026-11', 20, F), '2026-12-21');
revisar('Octubre 2026 vence el viernes 20 de noviembre', FechasSii.vencimientoF29('2026-10', 20, F), '2026-11-20');
revisar('Con el día 12: octubre 2026 vence el jueves 12 de noviembre', FechasSii.vencimientoF29('2026-10', 12, F), '2026-11-12');
revisar('Diciembre pasa al año siguiente (20 de enero 2027, miércoles)', FechasSii.vencimientoF29('2026-12', 20, F), '2027-01-20');
revisar('Agosto 2026 → 20 de septiembre es domingo; el 21 es lunes hábil',
  FechasSii.vencimientoF29('2026-08', 20, F), '2026-09-21');
revisar('Agosto 2027 → 20 de septiembre 2027 es lunes, hábil', FechasSii.vencimientoF29('2027-08', 20, F), '2027-09-20');
revisar('Un feriado pegado a un fin de semana se salta entero (18 y 19 de sept 2026 + domingo 20)',
  FechasSii.siguienteHabil('2026-09-18', F), '2026-09-21');
revisar('Un día hábil se queda igual', FechasSii.siguienteHabil('2026-11-20', F), '2026-11-20');
revisar('Cualquier día que no sea 12 se toma como 20', FechasSii.vencimientoF29('2026-10', 15, F), '2026-11-20');

console.log('\nQué mes vence y cuánto falta');
revisar('En diciembre se declara noviembre', FechasSii.periodoQueVence('2026-12-03'), '2026-11');
revisar('En enero se declara diciembre del año anterior', FechasSii.periodoQueVence('2027-01-05'), '2026-12');
revisar('Días hasta el vencimiento', FechasSii.diasEntre('2026-11-30', '2026-12-21'), 21);
revisar('Negativo si ya pasó', FechasSii.diasEntre('2026-12-22', '2026-12-21'), -1);
revisar('El recordatorio va tres días antes', FechasSii.recordatorio('2026-12-21'), '2026-12-18');
revisar('El recordatorio cruza de mes si hace falta', FechasSii.recordatorio('2027-01-02'), '2026-12-30');
revisar('La renta se recuerda en marzo y abril', [FechasSii.esTiempoDeRenta('2027-03-10'), FechasSii.esTiempoDeRenta('2027-04-30'), FechasSii.esTiempoDeRenta('2027-05-01')], [true, true, false]);

console.log('\nLa tabla de feriados');
revisar('Cubre hasta 2027', Feriados.ULTIMO_ANIO, 2027);
revisar('Todas las fechas están bien escritas', F.every(f => /^\d{4}-\d{2}-\d{2}$/.test(f)), true);

console.log('\n--------------------------------------');
if (fallos) { console.log(`${fallos} de ${hechas} pruebas fallaron.`); process.exit(1); }
console.log(`Las ${hechas} pruebas pasaron: el F29 vence el día hábil que corresponde.`);
