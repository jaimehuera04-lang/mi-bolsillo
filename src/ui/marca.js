/* ============================================================
   src/ui/marca.js
   La marca detrás de la app: Jaime Huera · Asesoría contable.

   Acá vive, en UN solo lugar, lo que hace falta para que alguien
   pueda escribirle a Jaime por WhatsApp desde la app: el menú y
   Ajustes lo leen de aquí.

   El enlace es el "enlace corto" de WhatsApp Business
   (https://wa.me/message/...), que NO muestra el número. Se eligió
   así porque este repositorio es público: un número escrito acá
   quedaría a la vista de cualquiera y de los robots que juntan
   números para mandar spam.

   El mensaje que aparece ya escrito al abrir el chat se configura
   en la propia app de WhatsApp Business, junto con el enlace. La
   app NO le agrega nada: ni el nombre de la persona, ni sus montos,
   ni nada de sus datos. Así un toque en el botón no manda nada que
   la persona no haya escrito ella misma.

   Mientras ENLACE_WHATSAPP esté vacío, los botones no aparecen.
   ============================================================ */

const Marca = (() => {
  const NOMBRE = 'Jaime Huera';
  const RUBRO = 'Asesoría contable';

  // Pegar acá el enlace corto de WhatsApp Business, entre las comillas.
  const ENLACE_WHATSAPP = '';

  // Solo se acepta un enlace de WhatsApp, y sin nada agregado después
  // (ni "?text=", ni datos). Si alguien pega otra cosa por error, el
  // botón simplemente no aparece: mejor eso que un botón que lleve a
  // cualquier parte.
  function enlaceValido(enlace) {
    return /^https:\/\/wa\.me\/[A-Za-z0-9/_-]+$/.test(enlace);
  }

  /** Muestra u oculta los botones y les pone su dirección. */
  function conectar() {
    const hay = enlaceValido(ENLACE_WHATSAPP);
    document.querySelectorAll('[data-asesoria]').forEach(el => { el.hidden = !hay; });
    if (!hay) return;
    document.querySelectorAll('a[data-whatsapp-asesoria]').forEach(a => {
      a.href = ENLACE_WHATSAPP;
      a.target = '_blank';
      // La app no queda "detrás" esperando al chat, y WhatsApp no se
      // entera de desde qué página llegó la persona.
      a.rel = 'noopener noreferrer';
    });
  }

  // Este archivo se carga al final del <body>, cuando la página ya
  // está armada, así que se puede conectar al tiro.
  conectar();

  return { NOMBRE, RUBRO, ENLACE_WHATSAPP, enlaceValido, conectar };
})();
