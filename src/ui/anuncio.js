/* ============================================================
   src/ui/anuncio.js
   El anuncio del área Negocio en la pantalla de Inicio.

   Es propio: no hay publicidad de terceros ni se mide a nadie. A
   quién le toca lo decide core/suscripcion.js (anuncioDe); acá solo
   se dibuja y se atiende.

   Sale únicamente con el cobro encendido: ofrecer un pago que todavía
   no funciona sería peor que no decir nada. Y desde Google Play va sin
   precio, por lo mismo que la hoja de suscripción (PAGOS.md).
   ============================================================ */

const UiAnuncio = (() => {
  'use strict';

  const LLAVE = 'mi-bolsillo:anuncio-negocio';
  const S = SuscripcionNube;
  const esc = t => window.App.esc(t);

  let conectado = false;
  let pidiendoPrecio = false;

  function descartado() {
    try { return localStorage.getItem(LLAVE); } catch (_) { return null; }
  }

  function cual() {
    // En la dirección antigua lo único que importa es llevarse los datos.
    if (!document.getElementById('avisoTraslado').hidden) return null;
    const tipo = Suscripcion.anuncioDe({
      fase: S.estado().fase,
      negocioActivo: DatosNegocio.estaActivo(),
      descartado: descartado(),
      hoy: Fechas.hoyISO(),
    });
    // Desde Google Play no se puede pagar: invitar a hacerlo no lleva a nada.
    return tipo === 'suscribir' && S.desdeGooglePlay() ? null : tipo;
  }

  /** Lo que cuesta, dicho antes de tocar nada. Vacío si no se sabe. */
  function precio(tipo) {
    const p = S.precio();
    if (!p || !p.precio || S.desdeGooglePlay()) return '';
    const mes = `${Dinero.formatear(p.precio)} al mes`;
    if (tipo === 'suscribir' || !p.diasDePrueba) return `${mes}. Cancelas cuando quieras.`;
    return `${p.diasDePrueba} ${p.diasDePrueba === 1 ? 'día' : 'días'} de prueba sin poner tarjeta. `
      + `Después, ${mes} solo si te suscribes.`;
  }

  const TEXTOS = {
    probar: {
      titulo: '¿Vendes algo? Lleva tu negocio acá',
      detalle: 'Anota ventas y gastos, mira cuánto ganaste de verdad y mándale el mes ordenado a tu contador.',
      boton: 'Probar el Negocio',
    },
    avisar: {
      titulo: 'Tu negocio pasa a funcionar con suscripción',
      detalle: () => `Antes del ${Fechas.fechaLegible(S.desde())} sigues anotando igual, sin hacer nada. `
        + 'Desde ese día entras con tu correo para anotar cosas nuevas. Lo que ya anotaste queda siempre contigo.',
      boton: 'Ver cómo funciona',
    },
    entrar: {
      titulo: 'Sigue anotando en tu negocio',
      detalle: 'El área Negocio ahora funciona con suscripción. Todo lo que anotaste sigue ahí; '
        + 'para sumar ventas y gastos nuevos, entra con tu correo.',
      enPlay: 'Todo lo que anotaste sigue ahí. Para sumar ventas y gastos nuevos, entra con tu correo.',
      boton: 'Entrar con mi correo',
    },
    suscribir: {
      titulo: 'Vuelve a anotar en tu negocio',
      detalle: 'Lo que ya anotaste sigue ahí y se lo puedes mandar a tu contador. '
        + 'Con la suscripción sumas ventas y gastos nuevos.',
      boton: 'Ver la suscripción',
    },
  };

  function dibujar() {
    if (!conectado) { conectado = true; document.addEventListener('click', alTocar); }
    const caja = document.getElementById('anuncioNegocio');
    const tipo = cual();
    if (!tipo) { caja.innerHTML = ''; return; }

    const t = TEXTOS[tipo];
    const cuesta = precio(tipo);
    const detalle = S.desdeGooglePlay() && t.enPlay ? t.enPlay
      : typeof t.detalle === 'function' ? t.detalle() : t.detalle;
    caja.innerHTML = `
      <section class="tarjeta" aria-label="Anuncio del área Negocio">
        <h2>${Iconos.ico('tienda')} ${esc(t.titulo)}</h2>
        <p class="ayuda">${esc(detalle)}</p>
        ${cuesta ? `<p style="margin:8px 0 0"><strong>${esc(cuesta)}</strong></p>` : ''}
        <div class="fila-botones" style="margin-top:12px">
          <button class="boton" data-anuncio="${tipo}">${esc(t.boton)}</button>
          <button class="boton fantasma" data-anuncio="despues">Ahora no</button>
        </div>
      </section>`;

    // El precio vive en el servidor. Se pide una vez por apertura; si no
    // hay internet, el anuncio sale igual sin la cifra.
    if (!pidiendoPrecio && !S.desdeGooglePlay()) {
      pidiendoPrecio = true;
      const antes = JSON.stringify(S.precio());
      S.traerPrecio().then(() => { if (JSON.stringify(S.precio()) !== antes) dibujar(); }).catch(() => {});
    }
  }

  async function alTocar(ev) {
    const b = ev.target.closest('[data-anuncio]');
    if (!b) return;
    if (b.dataset.anuncio === 'despues') {
      try { localStorage.setItem(LLAVE, Fechas.hoyISO()); } catch (_) { /* vuelve la próxima vez */ }
      document.getElementById('anuncioNegocio').innerHTML = '';
      return window.App.avisar('Listo. Si lo necesitas, está en Ajustes.');
    }

    if (!DatosNegocio.estaActivo()) {
      const nombre = await Dialogos.pedirTexto({
        titulo: '¿Cómo se llama tu negocio?',
        texto: 'La plata del negocio se lleva aparte de la tuya.',
        etiqueta: 'Nombre', placeholder: 'Almacén Doña Rosa', aceptar: 'Seguir', largo: 60,
      });
      if (!nombre) return;
      DatosNegocio.encender({ nombre });
      window.App.acomodarPestanaNegocio();
    }
    window.App.irA('negocio');
    window.App.conElNegocio(() => UiSuscripcion.abrir());
  }

  return { dibujar };
})();
