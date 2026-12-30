/* ============================================================
   src/ui/suscripcion.js
   La pantalla de la suscripción del Negocio y el aviso de cómo va.

   Tres reglas de cómo se muestra (VOZ.md):
     - Siempre dice primero lo que la persona SÍ puede seguir
       haciendo: ver, corregir y mandarle el mes al contador.
     - El precio y el día del primer cobro se ven ANTES de salir a
       Mercado Pago.
     - Cancelar está en la misma pantalla que suscribirse y cuesta lo
       mismo: un toque y una confirmación.

   Las cuentas de fechas viven en core/suscripcion.js y el servidor en
   storage/suscripcion.js. Acá solo se dibuja.
   ============================================================ */

const UiSuscripcion = (() => {
  'use strict';

  const $$$ = id => document.getElementById(id);
  const esc = t => window.App.esc(t);
  const dinero = m => Dinero.formatear(m);
  const S = SuscripcionNube;

  /* Lo que está pasando en la hoja. No se guarda: es un momento. */
  const vista = { correo: '', esperaCodigo: false, ocupado: false, mensaje: '', saliAPagar: false };
  let ultimaRevision = 0;

  const permite = () => S.estado().puedeAnotar;

  function dia(iso) {
    const f = Fechas.aFecha(iso);
    const anio = f.getFullYear() === new Date().getFullYear() ? '' : ` de ${f.getFullYear()}`;
    return `${f.getDate()} de ${Fechas.NOMBRES_MES[f.getMonth()]}${anio}`;
  }
  function diaSiguiente(iso) {
    const f = Fechas.aFecha(iso);
    f.setDate(f.getDate() + 1);
    return dia(Fechas.aISO(f.getFullYear(), f.getMonth(), f.getDate()));
  }
  const quedan = n => (n === 0 ? 'Hoy es el último día' : n === 1 ? 'Queda 1 día' : `Quedan ${n} días`);

  const LO_QUE_SIGUE = 'Todo lo que anotaste sigue acá: puedes verlo, corregirlo y mandárselo a tu contador.';

  /** { titulo, detalle } de cómo va, para la tarjeta y para la hoja. */
  function resumen() {
    const e = S.estado();
    const play = S.desdeGooglePlay();
    switch (e.fase) {
      case 'aviso': return {
        titulo: `Desde el ${dia(S.desde())} el Negocio funciona con suscripción`,
        detalle: 'Antes de ese día sigues anotando igual, sin hacer nada. Después entras con tu correo '
          + 'para anotar ventas y gastos nuevos. Lo que ya anotaste siempre lo puedes ver, corregir y mandar a tu contador.' };
      case 'sin-cuenta': return {
        titulo: 'Entra con tu correo para anotar en tu negocio',
        detalle: LO_QUE_SIGUE };
      case 'prueba': return {
        titulo: `Estás probando el Negocio hasta el ${dia(e.hasta)}`,
        detalle: e.seRenueva
          ? `Ya quedaste suscrito. El primer cobro es el ${diaSiguiente(e.hasta)}.`
          : `${quedan(e.dias)} de prueba.${play ? '' : ' Si te suscribes ahora, se cobra recién cuando termine.'}` };
      case 'al-dia': return {
        titulo: `Tu suscripción está al día hasta el ${dia(e.hasta)}`,
        detalle: e.seRenueva ? 'Se renueva sola cada mes.'
          : 'No se va a renovar. Hasta ese día usas todo igual que siempre.' };
      case 'confirmando': return {
        titulo: 'Estamos esperando que se confirme tu primer pago',
        detalle: 'Mientras tanto puedes anotar todo con normalidad.' };
      case 'gracia': return {
        titulo: 'El cobro de este mes todavía no pasa',
        detalle: `Mercado Pago lo sigue intentando y tú puedes seguir anotando hasta el ${
          dia(sumar(e.hasta, Suscripcion.DIAS_DE_GRACIA))}.${
          play ? '' : ' Si cambiaste de tarjeta, puedes ponerla en tu cuenta de Mercado Pago.'}` };
      case 'vencida': return {
        titulo: e.hasta ? `Tu acceso llegó hasta el ${dia(e.hasta)}` : 'Tu suscripción no está activa',
        detalle: `${LO_QUE_SIGUE}${play ? '' : ' Para anotar ventas y gastos nuevos, suscríbete.'}` };
      default: return null;
    }
  }

  function sumar(iso, dias) {
    const f = Fechas.aFecha(iso);
    f.setDate(f.getDate() + dias);
    return Fechas.aISO(f.getFullYear(), f.getMonth(), f.getDate());
  }

  /* ---------------- El aviso en la pestaña Negocio ---------------- */

  /** Al día no dice nada: el silencio es una función (VOZ, regla 4). */
  function tarjeta() {
    const e = S.estado();
    const callado = ['sin-cobro', 'al-dia'].includes(e.fase)
      || (e.fase === 'prueba' && (e.seRenueva || e.dias > 5));
    if (callado) return '';
    const r = resumen();
    return `
      <div class="tarjeta">
        <h3>${esc(r.titulo)}</h3>
        <p class="ayuda">${esc(r.detalle)}</p>
        <button class="boton secundario" data-sus="abrir" style="margin-top:10px">${
          !S.haySesion() ? 'Entrar' : 'Ver mi suscripción'}</button>
      </div>`;
  }

  /** La línea dentro de Ajustes, siempre a mano para poder cancelar. */
  const enAjustes = () => (S.encendida()
    ? '<button class="boton secundario" data-sus="abrir" style="margin-top:10px">Mi suscripción</button>' : '');

  /* ---------------- La hoja ---------------- */

  function abrir() {
    vista.mensaje = '';
    vista.esperaCodigo = false;
    const caja = $$$('negocioForm');
    caja.dataset.tipo = 'suscripcion';
    pintar();
    caja.closest('.hoja').scrollTop = 0;
    window.App.abrirHoja('telonNegocioForm');
    refrescarTodo();
  }

  const aLaVista = () => $$$('negocioForm').dataset.tipo === 'suscripcion'
    && $$$('telonNegocioForm').classList.contains('abierto');

  /** Pregunta el precio y el estado, y redibuja sin borrar lo escrito. */
  async function refrescarTodo() {
    const pedidos = [];
    if (!S.desdeGooglePlay()) pedidos.push(S.traerPrecio());
    if (S.haySesion() && !S.sesionVencida()) pedidos.push(S.actualizar());
    const antes = JSON.stringify([S.precio(), S.ficha()]);
    const r = await Promise.allSettled(pedidos);
    const fallo = r.find(x => x.status === 'rejected');
    if (fallo && aLaVista() && !vista.ocupado) vista.mensaje = fallo.reason.message;
    if (fallo || JSON.stringify([S.precio(), S.ficha()]) !== antes) redibujar();
  }

  function redibujar() {
    if (aLaVista()) pintar();
    window.App.refrescarNegocio();
  }

  function pintar() {
    const caja = $$$('negocioForm');
    const escrito = {};
    caja.querySelectorAll('input[id^="sus"]').forEach(i => { escrito[i.id] = i.value; });
    const foco = document.activeElement && document.activeElement.id;

    const r = resumen();
    const entrar = !S.haySesion() || S.sesionVencida();
    caja.innerHTML = `
      <div class="tarjeta-titulo">
        <h2>Suscripción del Negocio</h2>
        <button class="boton fantasma chico" data-cerrar-negocio="telonNegocioForm">Cerrar</button>
      </div>
      ${r ? `<h3>${esc(r.titulo)}</h3><p class="ayuda">${esc(r.detalle)}</p>` : ''}
      ${entrar ? paraEntrar() : paraPagar()}
      <p class="ayuda" id="susMensaje" role="status">${esc(vista.mensaje)}</p>`;

    for (const [id, valor] of Object.entries(escrito)) if ($$$(id)) $$$(id).value = valor;
    if (foco && foco.startsWith('sus') && $$$(foco)) $$$(foco).focus();
    if (vista.ocupado) caja.querySelectorAll('[data-sus], [type=submit]').forEach(b => { b.disabled = true; });
  }

  function paraEntrar() {
    const p = S.precio();
    const oferta = p && !S.desdeGooglePlay() && !S.sesionVencida() ? `
      <p class="ayuda">${p.diasDePrueba > 0
        ? `Tienes ${p.diasDePrueba} ${p.diasDePrueba === 1 ? 'día' : 'días'} de prueba sin poner tarjeta. Después son ${esc(dinero(p.precio))} al mes, solo si decides suscribirte.`
        : `Son ${esc(dinero(p.precio))} al mes, y cancelas cuando quieras.`}</p>` : '';

    return oferta + (vista.esperaCodigo ? `
      <form id="formSusCodigo">
        <label for="susCodigo">Escribe el código que mandamos a ${esc(vista.correo)}</label>
        <input type="text" id="susCodigo" inputmode="numeric" autocomplete="one-time-code" maxlength="10">
        <button type="submit" class="boton" style="margin-top:12px">Entrar</button>
        <button type="button" class="boton fantasma" data-sus="otro-correo">Usar otro correo</button>
      </form>` : `
      <form id="formSusCorreo">
        <label for="susCorreo">Tu correo</label>
        <input type="email" id="susCorreo" autocomplete="email" value="${esc(correoSugerido())}" placeholder="tu@correo.cl">
        <button type="submit" class="boton" style="margin-top:12px">Mándame el código</button>
      </form>
      <p class="ayuda">Guardamos tu correo y hasta cuándo está pagado. Tus ventas, gastos y clientes no pasan por ahí.</p>`);
  }

  /* El derecho a retracto. Los 10 días hábiles los decidió Jaime el
     2026-12-29. Tiene que decir lo mismo que la cláusula 7 de los
     términos: si cambia uno, cambia el otro. */
  const retracto = () => `
    <p class="ayuda"><strong>Derecho a retracto.</strong> Si te arrepientes dentro de los 10 días hábiles
      desde que te suscribes o desde el primer cobro, lo que pase después, te devolvemos todo lo que pagaste
      y se pausa anotar cosas nuevas. Pídelo a ${esc(S.contacto())}.</p>`;

  const correoSugerido = () => S.correo() || Datos.obtener().ajustes.correo || '';

  function paraPagar() {
    const e = S.estado();
    const f = S.ficha() || {};
    const p = S.precio();
    const play = S.desdeGooglePlay();
    let cuerpo = '';

    if (e.seRenueva) {
      cuerpo = `
        ${f.monto && !play ? `<p class="ayuda">Pagas ${esc(dinero(f.monto))} al mes con Mercado Pago (${esc(f.correoPago || '')}).</p>` : ''}
        ${e.puedeAnotar && e.fase !== 'gracia' ? '' : '<button class="boton" data-sus="revisar">Revisar mi pago</button>'}
        <button class="boton fantasma" data-sus="cancelar">Cancelar la suscripción</button>
        ${retracto()}`;
    } else if (!play && p && p.precio > 0) {
      const hayDias = e.hasta && e.dias >= 0;
      cuerpo = `
        <form id="formSusPagar">
          <label for="susPago">El correo de tu cuenta de Mercado Pago</label>
          <input type="email" id="susPago" autocomplete="email" value="${esc(f.correoPago || S.correo())}">
          <p class="ayuda">Tiene que ser el mismo con que entras a Mercado Pago. Si es otro, el pago se rechaza.</p>
          <button type="submit" class="boton" style="margin-top:12px">Suscribirme por ${esc(dinero(p.precio))} al mes</button>
        </form>
        <p class="ayuda">${hayDias ? `El primer cobro es el ${esc(diaSiguiente(e.hasta))}.` : 'El primer cobro es hoy.'}
          Se renueva cada mes y la cancelas acá mismo cuando quieras.</p>
        ${retracto()}
        ${f.estado === 'pending' ? '<button class="boton secundario" data-sus="revisar">Ya pagué, revisar</button>' : ''}`;
    }
    return cuerpo + `
      <p class="ayuda" style="margin-top:14px">Entraste como ${esc(S.correo())}.
        <button class="enlace" data-sus="salir">Usar otra cuenta</button>
        <button class="enlace" data-sus="borrar">Borrar mi cuenta</button></p>`;
  }

  /* ---------------- Lo que se toca ---------------- */

  /** Hace algo que demora, sin dejar tocar dos veces, y cuenta cómo salió. */
  async function hacer(mensaje, tarea) {
    if (vista.ocupado) return;
    vista.ocupado = true;
    vista.mensaje = mensaje;
    pintar();
    try { vista.mensaje = (await tarea()) || ''; }
    catch (error) { vista.mensaje = error.message; }
    vista.ocupado = false;
    redibujar();
  }

  const revisar = () => hacer('Revisando con Mercado Pago…', async () => {
    await S.actualizar();
    return S.estado().seRenueva ? 'Listo, ya está actualizado.'
      : 'Todavía no aparece el pago. A veces demora unos minutos.';
  });

  async function alTocar(ev) {
    const t = ev.target.closest('[data-sus]');
    if (!t) return;
    const que = t.dataset.sus;
    if (que === 'abrir')   return abrir();
    if (que === 'revisar') return revisar();
    if (que === 'otro-correo') { vista.esperaCodigo = false; vista.mensaje = ''; return pintar(); }
    if (que === 'salir') {
      S.salir();
      vista.mensaje = '';
      redibujar();
      return S.desdeGooglePlay() ? undefined : refrescarTodo();
    }
    if (que === 'borrar') {
      const e = S.estado();
      const pagados = e.fase === 'al-dia' ? ` Pierdes los días que te quedan pagados, hasta el ${dia(e.hasta)}.` : '';
      const seguro = await Dialogos.confirmar({
        titulo: '¿Borrar tu cuenta?',
        texto: `Se cancela la suscripción y borramos tu correo y tus fechas de pago.${pagados} Esto no se puede deshacer. `
          + 'Lo que anotaste sigue en este teléfono.',
        aceptar: 'Borrar mi cuenta', cancelar: 'Volver', peligro: true,
      });
      if (!seguro) return;
      return hacer('Borrando…', async () => { await S.borrar(); return 'Tu cuenta quedó borrada y no se te va a cobrar más.'; });
    }
    if (que === 'cancelar') {
      const e = S.estado();
      const seguro = await Dialogos.confirmar({
        titulo: '¿Cancelar la suscripción?',
        texto: (e.hasta && e.dias >= 0
          ? `No se te cobra más y sigues usando todo hasta el ${dia(e.hasta)}. ` : 'No se te cobra más. ') + LO_QUE_SIGUE,
        aceptar: 'Cancelar suscripción', cancelar: 'Volver',
      });
      if (!seguro) return;
      return hacer('Cancelando…', async () => { await S.cancelar(); return 'Cancelada. No se te va a cobrar más.'; });
    }
  }

  function alEnviar(ev) {
    const cual = ev.target.id;
    if (!['formSusCorreo', 'formSusCodigo', 'formSusPagar'].includes(cual)) return;
    ev.preventDefault();

    if (cual === 'formSusCorreo') {
      const correo = $$$('susCorreo').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { vista.mensaje = 'Revisa tu correo.'; return pintar(); }
      vista.correo = correo;
      return hacer('Mandando el código…', async () => { 
        const robot = await Robots.comprobar($$$('negocioForm').closest('.hoja'));
        await S.mandarCodigo(correo, { robot });
        vista.esperaCodigo = true;
      });
    }
    if (cual === 'formSusCodigo') {
      const codigo = $$$('susCodigo').value;
      return hacer('Entrando…', async () => {
        await S.entrar(vista.correo, codigo);
        vista.esperaCodigo = false;
      });
    }
    const correoPago = $$$('susPago').value;
    return hacer('Abriendo Mercado Pago…', async () => {
      const destino = await S.suscribir(correoPago);
      vista.saliAPagar = true;
      // En la app instalada se abre encima; al cerrarla se vuelve acá.
      window.location.assign(destino);
      return 'Cuando termines de pagar, vuelve acá.';
    });
  }

  /* ---------------- Mantenerse al día solo ---------------- */

  /** Pregunta en silencio. Si no hay internet, sirve lo último que se supo. */
  async function revisarEnSilencio() {
    if (!S.encendida() || !S.haySesion() || S.sesionVencida() || vista.ocupado) return;
    const pagando = vista.saliAPagar || (S.ficha() && S.ficha().estado === 'pending');
    const espera = pagando ? 5000 : S.estado().fase === 'al-dia' ? 12 * 3600e3 : 10 * 60e3;
    if (Date.now() - ultimaRevision < espera) return;
    ultimaRevision = Date.now();
    const antes = JSON.stringify(S.ficha());
    try { await S.actualizar(); } catch (_) { return; }
    vista.saliAPagar = false;
    if (JSON.stringify(S.ficha()) !== antes) { vista.mensaje = ''; redibujar(); }
  }

  function conectar() {
    document.addEventListener('click', alTocar);
    document.addEventListener('submit', alEnviar);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) revisarEnSilencio(); });
    revisarEnSilencio();
  }

  return { permite, tarjeta, enAjustes, abrir, conectar };
})();
