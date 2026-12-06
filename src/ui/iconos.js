/* ============================================================
   src/ui/iconos.js
   Los íconos propios de la app, en vez de emojis.

   Los dibujos viven todos en un solo archivo, iconos/iconos.svg,
   y acá solo se arma la etiqueta que los muestra:

     Iconos.ico('casa')   →   <svg class="ico"><use href="…#casa"></use></svg>

   Por qué así y no con los emojis de siempre:
   - Un emoji se ve distinto en cada teléfono (el de Samsung no se
     parece al de Apple), y no toma los colores de la marca.
   - Estos son líneas que toman el color del texto: marinos en una
     tarjeta, blancos en el encabezado, azules en un botón.
   - <svg><use> no ejecuta nada, así que la barrera (CSP) no se
     entera. Y el archivo va en la lista de sw.js: abre sin internet.

   Para las tablas de src/data (categorías, tipos de cuenta, técnicas,
   fechas del año) NO se cambió el dato: DE_EMOJI traduce el emoji de
   la tabla a su ícono. Si llega uno que no está en la lista, se
   muestra el emoji tal cual. Mejor un emoji que un hueco.
   ============================================================ */

const Iconos = (() => {
  const ARCHIVO = 'iconos/iconos.svg';

  // Todos los dibujos que existen en iconos.svg. Si un nombre no está
  // acá, ico() no dibuja nada: así un error de tipeo no deja un cuadro
  // vacío con un "use" roto.
  const NOMBRES = new Set([
    'bolsillo', 'inicio', 'lista', 'diana', 'ampolleta', 'tienda', 'engranaje',
    'sube', 'baja', 'mover', 'billetes', 'billetes-salen', 'tarjeta', 'banco', 'cajero',
    'alcancia', 'celular', 'maletin', 'recibo', 'etiqueta', 'tendencia', 'mas', 'calculadora',
    'calendario', 'reloj', 'arena', 'repetir',
    'alerta', 'campana', 'check', 'cerrar', 'prohibido', 'punto', 'estrella', 'chispa', 'medalla',
    'candado', 'candado-abierto', 'nube', 'salvavidas',
    'documento', 'planilla', 'portapapeles', 'clip', 'lapiz', 'basura', 'caja', 'descargar',
    'subir', 'compartir', 'guardar', 'bandeja', 'buzon', 'lupa', 'imagen', 'camara', 'ojo',
    'microfono', 'mensaje', 'instalar', 'computador', 'matraz', 'libro', 'enlace', 'puente', 'globo',
    'persona', 'personas', 'mano', 'camion',
    'casa', 'auto', 'bus', 'mochila', 'birrete', 'avion', 'regalo', 'salud', 'pastilla',
    'carrito', 'cubiertos', 'rayo', 'boleto', 'polera', 'huella', 'llave-inglesa', 'escudo',
    'playa', 'diente', 'fuegos', 'balanza', 'hormiga', 'nieve', 'sobre', 'cuaderno',
  ]);

  // El emoji de las tablas de src/data → el ícono que lo reemplaza en
  // pantalla. Las tablas siguen guardando su emoji: lo usan el Excel,
  // los textos para WhatsApp y las listas desplegables, donde un dibujo
  // no se puede mostrar.
  const DE_EMOJI = {
    // categorías de gasto
    '🛒': 'carrito', '🍔': 'cubiertos', '🚌': 'bus', '🏠': 'casa', '💡': 'rayo',
    '💊': 'pastilla', '📚': 'libro', '🎬': 'boleto', '👕': 'polera', '📱': 'celular',
    '🏦': 'banco', '🐷': 'alcancia', '🐶': 'huella', '🎁': 'regalo', '📦': 'caja',
    // categorías de ingreso
    '💼': 'maletin', '🧾': 'recibo', '🏷️': 'etiqueta', '🏷': 'etiqueta', '🏪': 'tienda',
    '🎉': 'estrella', '📈': 'tendencia', '➕': 'mas',
    // tipos de cuenta
    '🏧': 'cajero', '💳': 'tarjeta', '💵': 'billetes', '📲': 'celular',
    // técnicas de ahorro
    '⚖️': 'balanza', '⚖': 'balanza', '🛟': 'salvavidas', '✉️': 'sobre', '✉': 'sobre',
    '🐜': 'hormiga', '⏳': 'arena', '📅': 'calendario', '📓': 'cuaderno',
    '❄️': 'nieve', '❄': 'nieve', '🎯': 'diana', '🔁': 'repetir',
    // fechas del año
    '🎒': 'mochila', '🚗': 'auto', '🔧': 'llave-inglesa', '🛡️': 'escudo', '🛡': 'escudo',
    '🎆': 'fuegos', '🏖️': 'playa', '🏖': 'playa', '🦷': 'diente',
    // los accesos, avisos y estados del negocio (core/negocio.js y
    // ui/negocio.js pasan el emoji y acá se dibuja)
    '📄': 'documento', '⚠️': 'alerta', '⚠': 'alerta', '💸': 'billetes-salen',
    '🙋': 'persona', '🚚': 'camion', '👥': 'personas', '🌐': 'globo', '📊': 'planilla',
    '🌉': 'puente', '⚙️': 'engranaje', '⚙': 'engranaje', '🚫': 'prohibido', '🕓': 'reloj',
    '🧮': 'calculadora', '🔄': 'repetir',
    '📋': 'portapapeles', '✅': 'check', '📥': 'bandeja', '✏️': 'lapiz', '✏': 'lapiz', '❌': 'cerrar', '⌛': 'arena',
  };

  const esc = t => String(t ?? '').replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** La etiqueta de un ícono. `clase` suma clases, por ejemplo 'grande'. */
  function ico(nombre, clase = '') {
    if (!NOMBRES.has(nombre)) return '';
    const clases = clase ? 'ico ' + esc(clase) : 'ico';
    return `<svg class="${clases}" aria-hidden="true" focusable="false"><use href="${ARCHIVO}#${nombre}"></use></svg>`;
  }

  /** El ícono de un emoji de las tablas, o el emoji mismo (escapado) si no tiene. */
  function deEmoji(emoji, clase = '') {
    const nombre = DE_EMOJI[emoji];
    return nombre ? ico(nombre, clase) : esc(emoji);
  }

  return { ico, deEmoji, NOMBRES };
})();
