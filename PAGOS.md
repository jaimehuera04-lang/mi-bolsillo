# PAGOS — la suscripción mensual del área Negocio

Los emprendedores pagan una mensualidad para **anotar** en la pestaña Negocio. Se cobra sola cada
mes con **Mercado Pago**. Lo personal (el sueldo libre) sigue gratis.

**Hoy está apagado.** Mientras `CONFIG_PAGOS` esté vacío en `src/config-nube.js`, no se cobra nada
y la app funciona igual que siempre. Se puede publicar así sin apuro.

---

## Qué pasa si alguien no paga

| Sigue pudiendo | Se pausa |
|---|---|
| Ver todo su registro | Ventas nuevas |
| Corregir, anular, adjuntar respaldos | Gastos y compras nuevas |
| Mandarle el mes al contador | Cotizaciones nuevas |
| Bajar sus planillas y su copia | Productos, insumos y fichas nuevas |

**El registro nunca se tranca.** Si alguien tuviera que pagar para ver sus propias ventas, el
cuaderno dejaría de ser suyo, y es lo contrario de lo que promete la app.

Nadie se corta de golpe: si el cobro del mes falla, hay **5 días** para que Mercado Pago lo
reintente. Quien cancela usa todo hasta el último día que pagó.

---

## Antes de encenderlo

- **Fusiona el PR #4** ("Que Mandar al contador no quede escondido"). Sin ese arreglo, la pregunta
  *¿Cancelar la suscripción?* queda detrás de la hoja y no se puede tocar.
- **Saca la app de GitHub Pages.** GitHub [no permite usarlo](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
  para operar un negocio en línea ni para vender software como servicio, y con la suscripción
  encendida la app calza en eso. Tiene que vivir en otro alojamiento antes de cobrar.
  **Ojo con el traslado:** los datos de cada persona están amarrados a la dirección actual. En la
  dirección nueva la app parte vacía, así que cada uno tiene que bajar su copia en la antigua y
  cargarla en la nueva. Las fotos y PDF adjuntos **no van en esa copia** (regla 12): hay que
  resolver cómo se llevan antes de mover a nadie.
- **Avísales a los que ya usan el Negocio.** Al encender el cobro, la app les pide entrar con su
  correo antes de seguir anotando, y ahí parte su prueba.
- Tu cuenta de Mercado Pago tiene que ser la del negocio que cobra, con **inicio de actividades**.
- Por cada cobro te toca emitir la boleta o factura: la app no emite documentos (regla 20).

---

## Encenderlo, paso a paso

### 1. Un Supabase solo para esto

Crea un **proyecto nuevo** en [supabase.com](https://supabase.com), por ejemplo `suscripciones`,
en São Paulo. **No uses el de tus datos personales**: en ese conviene cerrar las cuentas nuevas
(ver [SEGURIDAD.md](SEGURIDAD.md)) y en este tienen que estar abiertas, porque cada cliente crea
la suya.

En **SQL Editor** pega [`supabase/suscripciones.sql`](supabase/suscripciones.sql) entero → *Run*.

### 2. Que los correos con el código lleguen

El correo que trae Supabase de fábrica **solo les escribe a las personas de tu equipo** y manda 2
por hora. Para clientes hay que poner uno propio en **Authentication → Emails → SMTP Settings**.
Sirven Resend o Brevo; los dos piden comprobar que el dominio o el correo del remitente es tuyo.

Después, en **Authentication → Emails**, cambia **dos** plantillas, *Confirm signup* (la que recibe
quien entra por primera vez) y *Magic Link* (todas las siguientes), para que manden el código:

```html
<h2>Tu código para entrar</h2>
<p style="font-size:28px; letter-spacing:6px"><strong>{{ .Token }}</strong></p>
<p>Si no lo pediste tú, ignora este correo.</p>
```

### 3. La aplicación en Mercado Pago

En [mercadopago.cl/developers](https://www.mercadopago.cl/developers) → **Tus integraciones** →
*Crear aplicación*, con el producto **Suscripciones**. De ahí salen dos datos secretos:

- El **Access Token** de producción.
- La **clave secreta** de los avisos. En **Webhooks → Configurar notificaciones**, modo productivo,
  pon esta dirección con la de tu proyecto y marca **Planes y suscripciones**. Al guardar, muestra
  la clave:
  ```
  https://TU-PROYECTO.supabase.co/functions/v1/suscripcion/aviso
  ```

### 4. La función y sus secretos

Supabase → **Edge Functions** → *Deploy a new function*, llamada `suscripcion`, con los dos
archivos de [`supabase/functions/suscripcion/`](supabase/functions/suscripcion/). **Apaga *Verify
JWT***: Mercado Pago llama sin cuenta, y la función revisa sola quién es cada uno.

En **Edge Functions → Secrets**:

| Nombre | Valor |
|---|---|
| `MP_ACCESS_TOKEN` | el Access Token de producción |
| `MP_CLAVE_AVISOS` | la clave secreta de los avisos |
| `PRECIO_MENSUAL` | el precio en pesos, sin puntos. Por ejemplo `5000` |
| `DIAS_DE_PRUEBA` | los días gratis al partir. `0` si no hay prueba |
| `VOLVER_A` | la dirección donde quede publicada la app, terminada en `/?ir=negocio` |
| `NOMBRE_COBRO` | opcional: lo que ve el cliente en Mercado Pago (máximo 60 letras) |

Los dos primeros **los pegas tú y no van en ningún otro lado**: ni en el código, ni en un chat. Con
el Access Token se puede mover la plata de tu cuenta.

### 5. Probarlo antes que nadie

Primero con las credenciales y cuentas **de prueba** de Mercado Pago: mismo recorrido, sin plata de
verdad. La app se apunta al servidor cambiando `CONFIG_PAGOS` solo en tu computador. Prueba tres
cosas: suscribirte, ver que quede *al día*, y cancelar.

### 6. Encender

Pega la dirección y la llave **pública** (`sb_publishable_…` o `anon`) en `CONFIG_PAGOS`, sube
`VERSION` en `sw.js` y publica. Desde ahí rige para todos. **Para apagarlo**, deja los dos valores
vacíos y publica de nuevo; las suscripciones ya hechas se cancelan aparte, en Mercado Pago.

---

## Cambiar el precio

Cambia `PRECIO_MENSUAL`. Vale para los que se suscriban desde ese momento. **Los que ya pagan
siguen con su precio**: subirle el cobro a alguien sin avisarle no lo hace la app.

Para regalar el uso (por ejemplo, a los clientes de la asesoría) hay una línea lista al final de
[`supabase/suscripciones.sql`](supabase/suscripciones.sql).

---

## Google Play

Google exige su propio sistema de cobro para vender funciones dentro de una app de la tienda, y no
deja mandar a la gente a pagar por fuera
([política](https://support.google.com/googleplay/android-developer/answer/9858738)). Las
excepciones nuevas de 2026 parten por Estados Unidos, Europa y el Reino Unido, no por Chile.

Por eso la app abierta **desde Google Play** muestra cómo va la suscripción pero **sin precio ni
botón de pago**. La persona se suscribe desde la web y le sirve en las dos. Antes de publicar hay
que volver a leer la política: es una regla de ellos y cambia.

---

## Cómo funciona por dentro

```
core/suscripcion.js               ¿puede anotar hoy? Puro: fechas adentro, respuesta afuera.
storage/suscripcion.js            habla con el servidor y recuerda lo último que dijo.
ui/suscripcion.js                 la hoja y el aviso en la pestaña Negocio.
functions/suscripcion/cobro.js    crea, cancela y le pregunta a Mercado Pago qué se pagó.
functions/suscripcion/index.ts    la puerta: quién eres y si el aviso viene firmado.
```

- **"Pagado hasta" solo lo mueve un cobro aprobado**, preguntado directo a Mercado Pago. Si un
  aviso se pierde, la fecha se corrige sola la próxima vez que se abre la app.
- **Nunca dos cobros a la vez**: antes de crear una suscripción se cancela la anterior, y si no se
  puede, no se crea.
- **Nadie pierde días**: suscribirse durante la prueba deja el primer cobro para cuando termina.
- **Sin internet** la app usa lo último que supo.

### Lo que el servidor sabe

El correo, las fechas y el número de suscripción. **Nada del negocio**: por eso esta cuenta va
aparte de la nube de [SUPABASE.md](SUPABASE.md). Las tarjetas las ve solo Mercado Pago.

### Lo que NO protege

La app vive entera en el teléfono, así que alguien que sepa programar puede saltarse la pausa en
el suyo. No puede ver datos de otros ni dejar una suscripción pagada en el servidor. Cerrar eso
del todo obligaría a llevarse las ventas de cada cliente a un servidor, y no vale la pena.

```bash
node herramientas/probar-cobro.js
```
