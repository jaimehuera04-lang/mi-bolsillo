# Contenido de la app — respuestas para Play Console

*Play Console → Política y programas → Contenido de la app.*

Estas respuestas son para **Mes Listo con el cobro encendido** (PR 6: suscripción del área
Negocio con Mercado Pago y cuentas en Supabase) y alojada en `app.meslisto.cl`. Calzan con el
borrador de privacidad (`play-store/privacidad-borrador.html`), que **todavía no revisa un
abogado**: si el abogado cambia algo de lo que se guarda, cambia también esto.

Si la versión de Play sale **antes** de encender el cobro, ve la última sección.

## Seguridad de los datos

Google llama **"recopilar"** a mandar datos fuera del teléfono hacia ti o hacia un proveedor
tuyo. Lo que la persona manda a propósito, sabiendo a quién (el paquete del mes por el menú de
compartir), no cuenta. Lo que procesa un proveedor **por encargo tuyo** (Supabase, el correo,
Cloudflare) tampoco cuenta como "compartir".

### Preguntas generales

| Pregunta | Respuesta |
|---|---|
| ¿Recopila o comparte alguno de los tipos de datos requeridos? | **Sí** |
| ¿Todos los datos se cifran en tránsito? | **Sí** (todo va por HTTPS) |
| ¿Ofreces una forma de pedir que se borren los datos? | **Sí**, desde la app y desde la web (ver *Borrado de cuenta*) |

### Tipos de datos que se recopilan

| Tipo (como lo llama Google) | Qué es en Mes Listo | ¿Recopilado? | ¿Compartido? | ¿Opcional? | Propósito |
|---|---|---|---|---|---|
| Información personal → **Dirección de correo electrónico** | El correo con el que entras para el área Negocio, y el de la cuenta de Mercado Pago | Sí | No | Sí: el área personal se usa sin cuenta | Funcionalidad de la app; Administración de la cuenta |
| Información financiera → **Historial de compras** | Estado, monto, fechas y número de la suscripción | Sí | No | Sí | Administración de la cuenta |

Todo lo demás va **No**: ubicación, contactos, fotos, archivos, audio, mensajes, salud,
actividad en la app, navegación, identificadores del dispositivo, y en *Información financiera*
las ventas, gastos y datos de pago. Por qué:

- **Ventas, compras, clientes y fotos** se quedan en el teléfono. No llegan a tu servidor.
- **La tarjeta** la ve solo Mercado Pago. Además, desde Google Play no se muestra ni precio ni
  pago (ver *Pagos*), así que la app de Play ni siquiera abre Mercado Pago.
- **El paquete del mes** lo manda la persona, viendo antes qué va adentro: es una transferencia
  iniciada por ella.
- **El dictado** lo hace el servicio de voz del teléfono, no código de la app, y la app avisa
  antes. La privacidad lo cuenta igual.
- **La nube propia y sus avisos** suben datos a un proyecto de Supabase de la persona, no al tuyo.
- **La dirección IP en Cloudflare** es parte de servir la página; Google no pide declarar los
  registros normales del alojamiento.

Esta es la lectura más razonable de las reglas de Google, pero la declaración la firmas tú.

## Borrado de cuenta (obligatorio con cuentas)

Como la app crea cuentas, Google exige **las dos cosas**:

1. **Dentro de la app**, un camino fácil de encontrar para borrar la cuenta y sus datos.
   **Falta en el PR 6.** Sin eso, la app no pasa la revisión.
2. **Una dirección web** donde se pueda pedir sin tener la app instalada. Basta una página que
   explique cómo pedirlo (por ejemplo, escribiendo al correo de contacto desde el correo de la
   cuenta). Sugerencia: `https://meslisto.cl/borrar-cuenta`. En el formulario va en *Eliminación
   de datos → URL*.

Borrar la cuenta borra lo que guardas tú (correo y suscripción) y cancela el cobro. Lo anotado en
el teléfono se borra aparte, en *Ajustes → Borrar todos mis datos*.

## El resto de *Contenido de la app*

| Sección | Respuesta |
|---|---|
| Política de privacidad | `https://meslisto.cl/privacidad` (cuando el abogado la apruebe y se publique) |
| Acceso a la app | **Parte de la app requiere acceso.** El área Negocio pide entrar con un código que llega al correo, y eso un revisor de Google no lo puede recibir. Crea una cuenta de prueba con la suscripción activa y explica cómo entrar con ella. Si tu Supabase permite una contraseña fija para esa cuenta, úsala; si no, hay que resolverlo antes de mandar a revisión. |
| Anuncios | **No** contiene anuncios. |
| Clasificación del contenido | Cuestionario IARC, categoría **Utilidad, productividad, comunicación u otra**. Todo **No**. En *compras digitales*: **No**, porque desde Play no se vende nada. Debería salir *Apto para todo público*. |
| Público objetivo | **18 años o más.** |
| App de noticias | No. |
| Apps de salud | No. |
| Funciones financieras | La opción más cercana a **gestión de finanzas / contabilidad sin servicios financieros**. No presta, no paga, no invierte ni guarda plata de nadie. Si no hay una así, *"Mi app no ofrece funciones financieras"*. |
| Apps gubernamentales | No. |
| Permisos de ubicación en segundo plano, SMS, llamadas | No usa ninguno. |

## Pagos: lo que pide Google

Google Play no deja vender contenido digital dentro de la app con un cobro que no sea el suyo, ni
llevar a la persona a pagar afuera ([política de pagos](https://play.google.com/about/monetization-ads/payments)).
Sí deja que alguien que ya pagó afuera use lo que pagó.

Por eso el PR 6 esconde precio y pago cuando la app se abre desde Google Play: lo detecta con
`document.referrer`, que empieza con `android-app://` y el nombre del paquete. **Ese nombre tiene
que ser `cl.meslisto.app`** en `CONFIG_PAGOS.paquetePlay`; hoy el PR 6 trae el antiguo.

Consecuencias que conviene tener claras:

- Quien instale desde Play y termine la prueba no puede pagar ahí. La app solo le dice que entre
  con su correo. No le puedes decir "paga en meslisto.cl" dentro de la app.
- La ficha de Play tampoco debe mencionar el precio ni dónde pagar.
- Si después quisieras cobrar dentro de Play, sería con *Google Play Billing*, que se queda con
  una comisión y requiere otro trabajo.

## Si Play sale antes de encender el cobro

Con `CONFIG_PAGOS` vacío la app no crea cuentas ni manda nada a tu servidor. Entonces:

- *¿Recopila o comparte datos?* → **No**.
- *Borrado de cuenta* → no aplica.
- *Acceso a la app* → toda la funcionalidad está disponible sin acceso especial (la primera
  pantalla pide un correo, pero sirve cualquiera y no sale del teléfono).

Cuando enciendas el cobro, hay que actualizar el formulario **antes** de publicar la versión que
lo trae.
