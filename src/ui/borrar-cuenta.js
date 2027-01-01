/* ============================================================
   src/ui/borrar-cuenta.js
   Lo que se toca en borrar-cuenta.html.

   Vive fuera de la app a propósito: quien ya la desinstaló también
   tiene que poder borrar su cuenta. Entra con el mismo código por
   correo, para que nadie borre la cuenta de otra persona.
   ============================================================ */

(() => {
  'use strict';

  const S = SuscripcionNube;
  const caja = document.getElementById('caja');
  let correo = '';

  /** Arma la caja con nodos y texto, nunca con HTML: el correo lo escribe la persona. */
  function mostrar(...partes) {
    caja.replaceChildren(...partes.filter(Boolean));
    const primero = caja.querySelector('input');
    if (primero) primero.focus();
  }
  function crear(etiqueta, datos = {}, ...hijos) {
    const e = Object.assign(document.createElement(etiqueta), datos);
    e.append(...hijos);
    return e;
  }
  const parrafo = texto => crear('p', { textContent: texto });
  const ayuda = () => parrafo(`Si no te funciona, escríbenos a ${S.contacto()} desde el correo de tu cuenta y la borramos nosotros.`);

  /** Un formulario de un botón que no se puede tocar dos veces. */
  function formulario({ campo, boton, peligro, alEnviar }) {
    const b = crear('button', { type: 'submit', textContent: boton, className: peligro ? 'peligro' : '' });
    const mensaje = crear('p', { role: 'status' });
    const f = crear('form', { noValidate: true }, ...(campo || []), b, mensaje);
    f.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (b.disabled) return;
      b.disabled = true;
      mensaje.textContent = 'Un momento…';
      try { await alEnviar(); }
      catch (error) { mensaje.textContent = error.message; b.disabled = false; }
    });
    return f;
  }

  function pedirCorreo() {
    const entrada = crear('input', { type: 'email', id: 'correo', autocomplete: 'email', value: S.correo() });
    mostrar(
      parrafo('Te mandamos un código para saber que la cuenta es tuya.'),
      formulario({
        campo: [crear('label', { htmlFor: 'correo', textContent: 'El correo de tu cuenta' }), entrada],
        boton: 'Mándame el código',
        alEnviar: async () => {
          correo = entrada.value.trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) throw new Error('Revisa tu correo.');
          await S.mandarCodigo(correo, { robot: await Robots.comprobar(caja), crear: false });
          pedirCodigo();
        },
      }),
      ayuda());
  }

  function pedirCodigo() {
    const entrada = crear('input', { type: 'text', id: 'codigo', inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 10 });
    mostrar(
      formulario({
        campo: [crear('label', { htmlFor: 'codigo', textContent: `Escribe el código que mandamos a ${correo}` }), entrada],
        boton: 'Seguir',
        alEnviar: async () => { await S.entrar(correo, entrada.value); confirmar(); },
      }),
      ayuda());
  }

  function confirmar() {
    mostrar(
      parrafo(`Vas a borrar la cuenta de ${S.correo()}. No se puede deshacer.`),
      formulario({
        boton: 'Borrar mi cuenta', peligro: true,
        alEnviar: async () => {
          await S.borrar();
          mostrar(parrafo('Listo. Tu cuenta quedó borrada y no se te va a cobrar más.'));
        },
      }),
      ayuda());
  }

  if (!S.encendida()) mostrar(parrafo('Hoy Mes Listo no usa cuentas de suscripción, así que no hay ninguna que borrar.'));
  else pedirCorreo();
})();
