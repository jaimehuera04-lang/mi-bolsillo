/* ============================================================
   src/ui/cuidado.js
   Lo que la app dice cuando los datos corren peligro.

   Cuatro cosas, de la más urgente a la menos:
     1. No se está guardando. Va arriba de todo y no se puede cerrar.
     2. Otra ventana de la app cambió los datos.
     3. Había datos que no se pudieron leer y quedaron apartados.
     4. Hace mucho que no se descarga una copia.

   Acá solo se muestra. Quien detecta es storage/almacenamiento.js, y
   cuándo recordar la copia lo decide core/respaldo.js.
   ============================================================ */

const UiCuidado = (() => {
  'use strict';

  const $$$ = id => document.getElementById(id);
  const LLAVE_DESCARTADO = 'mi-bolsillo:recordar-copia';

  const TEXTOS = {
    espacio: {
      titulo: 'No se está guardando lo que anotas',
      detalle: 'La memoria de la app está llena o el navegador no deja escribir. Si cierras ahora, se pierde '
        + 'lo último. Descarga tu copia: trae todo, también lo que no se alcanzó a guardar.',
      boton: 'Descargar mi copia', accion: 'copia',
    },
    danado: {
      titulo: 'No pudimos leer tus datos',
      detalle: 'No los borramos ni los vamos a tocar, y por eso no se guarda nada de lo que anotes. '
        + 'Descarga ese archivo y guárdalo antes de seguir.',
      boton: 'Descargar el archivo', accion: 'danado',
    },
    ventana: {
      titulo: 'Esta ventana quedó atrasada',
      detalle: 'Mes Listo está abierta en otra ventana con una versión distinta. Vuelve a abrir esta para seguir anotando.',
      boton: 'Abrir de nuevo', accion: 'recargar',
    },
  };

  /* Cuántas veces falló el guardado y cuántas ya se contaron: así el
     mensajito no dice "Gasto anotado" cuando no quedó anotado. */
  let contados = 0;

  /** Lo que tiene que decir el mensajito: lo pedido, o que no se guardó. */
  function mensajeHonesto(texto) {
    const fallos = Almacenamiento.fallos();
    if (fallos === contados) return texto;
    contados = fallos;
    return Almacenamiento.problema() === 'ventana'
      ? 'No se guardó: hay cambios de otra ventana'
      : 'No se guardó. Mira el aviso de arriba';
  }

  function dibujarFranja() {
    const caja = $$$('avisoGuardado');
    const t = TEXTOS[Almacenamiento.problema()];
    caja.hidden = !t;
    caja.innerHTML = t ? `<strong>${t.titulo}</strong>${t.detalle}
      <button type="button" class="boton secundario chico" data-cuidado="${t.accion}">${t.boton}</button>` : '';
  }

  /* ---------------- Las tarjetas de Inicio ---------------- */

  function descartado() {
    try { return localStorage.getItem(LLAVE_DESCARTADO) || ''; } catch (_) { return ''; }
  }

  function dibujar() {
    const caja = $$$('avisoCuidado');
    if (Almacenamiento.problema()) { caja.innerHTML = ''; return; }   // ya lo dice la franja

    if (Almacenamiento.hayDanados()) {
      caja.innerHTML = `
        <section class="tarjeta">
          <h2>Hay datos anteriores que no pudimos leer</h2>
          <p class="ayuda">El archivo se dañó y la app partió de cero. No lo borramos, y tus fotos siguen
            en este teléfono. Si tienes una copia, restáurala desde Ajustes. Si no, descarga el archivo
            dañado: quizás se pueda rescatar.</p>
          <div class="fila-botones" style="margin-top:12px">
            <button class="boton" data-cuidado="danado">Descargar el archivo</button>
            <button class="boton fantasma" data-cuidado="olvidar">Ya no lo necesito</button>
          </div>
        </section>`;
      return;
    }

    const e = Datos.obtener();
    const toca = Respaldo.toca({
      hayDatos: Nube.cuantoHay(e) > 0,
      creado: e.meta.creado, ultima: e.meta.ultimoRespaldo,
      descartado: descartado(), hoy: Fechas.hoyISO(),
    });
    // Con la nube al día ya hay otra copia de lo anotado.
    if (!toca || Nube.haySesion()) { caja.innerHTML = ''; return; }
    caja.innerHTML = `
      <section class="tarjeta">
        <h2>Guarda una copia de lo tuyo</h2>
        <p class="ayuda">${toca.diasDesdeLaUltima === null
          ? 'Todavía no has descargado ninguna.' : `La última es de hace ${toca.diasDesdeLaUltima} días.`}
          Lo que anotas vive solo en este aparato: si se pierde o se echa a perder, la copia es lo que te
          lo devuelve.</p>
        <div class="fila-botones" style="margin-top:12px">
          <button class="boton" data-cuidado="copia">Descargar mi copia</button>
          <button class="boton fantasma" data-cuidado="despues">Ahora no</button>
        </div>
      </section>`;
  }

  async function alTocar(ev) {
    const b = ev.target.closest('[data-cuidado]');
    if (!b) return;
    const que = b.dataset.cuidado;
    if (que === 'copia') { await window.App.descargarCopia(); return dibujar(); }
    if (que === 'recargar') return location.reload();
    if (que === 'danado') {
      window.App.descargar(new Blob([Almacenamiento.textoDanado()], { type: 'text/plain' }),
        `mes-listo-danado-${Fechas.hoyISO()}.txt`);
      // Si no se pudo apartar, no hay cómo seguir hasta soltarlo.
      if (Almacenamiento.problema() === 'danado') return olvidar();
      return;
    }
    if (que === 'olvidar') return olvidar();
    if (que === 'despues') {
      try { localStorage.setItem(LLAVE_DESCARTADO, Fechas.hoyISO()); } catch (_) { /* vuelve la próxima vez */ }
      dibujar();
    }
  }

  async function olvidar() {
    const seguro = await Dialogos.confirmar({
      titulo: '¿Borrar los datos que no se pudieron leer?',
      texto: 'Hazlo solo si ya tienes el archivo guardado o restauraste una copia. '
        + 'También se van las fotos que eran solo de esos datos. No se puede deshacer.',
      aceptar: 'Borrar', cancelar: 'Dejarlos', peligro: true,
    });
    if (!seguro) return;
    Almacenamiento.olvidarDanados();
    dibujar();
  }

  /* ---------------- Dos ventanas ---------------- */

  function vigilarVentanas() {
    Almacenamiento.alPonerseAlDia(perdido => {
      window.App.alCambiarLosDatos();
      if (perdido) {
        contados = Almacenamiento.fallos();
        Dialogos.avisar({
          titulo: 'Eso último no se guardó',
          texto: 'Mes Listo estaba abierta en otra ventana y ahí anotaste algo antes. Ya quedaste al día: '
            + 'vuelve a anotar lo último en esta.',
        });
      }
    });
    // 'storage' avisa cuando escribe OTRA ventana. Una que estaba dormida
    // puede no recibirlo, así que también se mira al volver a ella.
    window.addEventListener('storage', e => {
      if (e.key === null || e.key === Almacenamiento.LLAVE_SELLO) Almacenamiento.ponerseAlDia();
    });
    window.addEventListener('focus', () => Almacenamiento.ponerseAlDia());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) Almacenamiento.ponerseAlDia(); });
  }

  /** Le pide al navegador que no borre los datos por falta de espacio o de uso. */
  function pedirGuardadoPermanente() {
    if (!Datos.estaRegistrado() || !navigator.storage || !navigator.storage.persist) return;
    navigator.storage.persisted()
      .then(ya => ya || navigator.storage.persist())
      .catch(() => { /* si no quiere, queda el recordatorio de la copia */ });
  }

  function iniciar() {
    document.addEventListener('click', alTocar);
    Almacenamiento.alHaberProblema(dibujarFranja);
    dibujarFranja();
    vigilarVentanas();
    pedirGuardadoPermanente();
  }

  return { iniciar, dibujar, mensajeHonesto };
})();
