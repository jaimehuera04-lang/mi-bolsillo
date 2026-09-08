# AVISOS — las notificaciones al celular

La app te avisa **cuando viene un mes apretado**, con meses de anticipación y diciéndote cuánto
guardar para llegar cubierto. Es lo único que manda: nada de *"no has anotado nada hoy"*.

---

## Lo primero, que no es negociable

**Una página web no puede despertar un teléfono apagado por sí sola.** No existe forma de dejar
programada una notificación para mañana si la app está cerrada: esa API no existe en iPhone y en
Android está a medias. Por eso hace falta un servidor que las mande, y por eso esto necesita tu
Supabase encendido.

**En iPhone, además, la app tiene que estar instalada en la pantalla de inicio.** Abierta como
pestaña de Safari las notificaciones web no llegan nunca. La app lo comprueba y te lo dice antes
de pedirte permiso, para no prometer algo que no va a pasar.

---

## Cómo se instala — cuatro pasos, una sola vez

### 1. Genera tus dos llaves

```bash
node herramientas/generar-llaves-aviso.js
```

Salen dos y van a lugares **distintos**:

| Llave | Dónde va | ¿Se puede ver? |
|---|---|---|
| **Pública** | `src/config-nube.js`, en `llaveAvisos` | Sí. Sola no sirve, igual que la llave `anon`. |
| **Privada** | Solo en los secretos de Supabase | **Nunca.** Con ella cualquiera te manda notificaciones haciéndose pasar por la app. |

La privada no entra al repositorio, no se manda por chat y no se guarda en ningún archivo del
proyecto. Si alguna vez se te escapa: vuelve a correr el programa y cambia las dos.

### 2. Crea las tablas

En Supabase → **SQL Editor** → pega entero [`supabase/avisos.sql`](supabase/avisos.sql) y córrelo.

Antes de correrlo, en la parte de abajo del archivo, reemplaza `TU-PROYECTO` y `TU-LLAVE-ANON`
por los tuyos: son los mismos dos valores que ya pusiste en la app.

Correrlo dos veces no rompe nada.

### 3. Sube la función

En Supabase → **Edge Functions** → *Deploy a new function*, con el contenido de
[`supabase/functions/mandar-avisos/`](supabase/functions/mandar-avisos/) (son dos archivos:
`index.ts` y `push.js`).

O desde tu computador, si tienes la CLI:

```bash
supabase functions deploy mandar-avisos
```

Después, en **Edge Functions → Secrets**, agrega:

| Nombre | Valor |
|---|---|
| `VAPID_PRIVADA` | la llave privada del paso 1 |
| `VAPID_PUBLICA` | la llave pública del paso 1 |
| `VAPID_CONTACTO` | `mailto:tu@correo.cl` |

El contacto es para que Apple o Google puedan escribirte si algo va mal con los envíos. No lo
usan para nada más.

### 4. Enciéndelas en la app

*Ajustes → Avisos al celular → Encender los avisos.*

Si algo falta, la pantalla te dice **qué** falta y **qué hacer**, en vez de un interruptor que se
puede encender y después no hace nada.

---

## Cómo funciona por dentro

```
core/avisos.js      decide QUÉ avisar y CUÁNDO. Puro, 28 pruebas.
storage/avisos.js   pide permiso, se suscribe y deja los avisos escritos en tu Supabase.
la función          lee los que ya les llegó la fecha y los manda. No sabe sumar.
sw.js               los muestra cuando llegan.
```

### La decisión importante

**El aviso lo calcula tu teléfono, no el servidor.** La tentación era que el servidor mirara tus
datos y decidiera, pero eso significaría escribir el motor del sueldo libre **dos veces**: una en
`core/sueldo.js` y otra en el servidor. Dos copias de una misma cuenta siempre terminan dando
resultados distintos, y ahí ya no sabes a cuál creerle.

Así que la app calcula el aviso completo —el texto incluido— y lo deja programado con su fecha.
El servidor es tonto a propósito: reparte sobres cerrados que no puede leer.

### Cuándo avisa

Dos momentos por cada mes apretado, y ni uno más:

- **3 meses antes** → *"Marzo viene apretado. Te faltarían $223.980. Si guardas $74.660 al mes
  desde ahora, llegas cubierto."*
- **1 mes antes** → *"Marzo es el mes que viene. Te faltarían $223.980. Mira qué puedes mover
  antes de que llegue."*

Nunca dos el mismo día. Nunca uno con fecha pasada. Y si arreglas el mes, **el aviso se cancela**:
esa buena noticia no se manda a las nueve de la mañana.

### Qué NO se manda

Nada de recordatorios de uso, rachas ni *"llevas 5 días sin anotar"*. Un aviso que no se puede
accionar es una molestia con permiso, y una app que avisa todos los días termina silenciada —y
ahí ya no avisa nunca, ni siquiera cuando importa.

---

## Privacidad

- Tus datos **no salen** para esto. El servidor recibe el aviso ya escrito y no ve tus
  movimientos, tus montos ni tus cuentas.
- El mensaje viaja **cifrado** (RFC 8291): ni Apple ni Google pueden leerlo, solo reparten el
  sobre. Se comprueba en `node herramientas/probar-envio-aviso.js`, que cierra un sobre y lo abre
  haciendo de teléfono.
- Las tablas tienen RLS: cada persona solo ve lo suyo.
- Se apagan cuando quieras, y al apagarlas se borra la suscripción de la tabla.

---

## Si algo no llega

| Síntoma | Qué pasa |
|---|---|
| El botón dice "todavía no se puede" | Te dice el motivo debajo. Casi siempre es la nube apagada o el iPhone sin instalar. |
| Encendí y no llega nada | Prueba *Mandarme una de prueba*. Si esa llega, el teléfono está bien y el problema es el servidor. |
| La de prueba llega, las de verdad no | Mira los registros de la función en Supabase. Suele ser un secreto mal puesto. |
| Llegaban y dejaron de llegar | El navegador rota las suscripciones cada tanto. Apágalas y enciéndelas de nuevo. |
| No tengo meses apretados | Entonces no hay nada que avisar, y eso es una buena noticia. La tarjeta lo dice. |

Para ver qué tienes programado ahora mismo: *Ajustes → Avisos al celular*, que lista los avisos
con su fecha. No es una caja negra.
