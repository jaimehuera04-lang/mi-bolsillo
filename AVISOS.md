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

## Lo que YA está hecho

- ✅ **Las llaves están generadas.** La pública ya quedó puesta en `src/config-nube.js` y
  publicada. La privada está en un archivo en tu computador, ver más abajo.
- ✅ **El SQL sale listo desde la app**, con la dirección de tu proyecto puesta y sin ninguna
  llave adentro. Si lo copias del repositorio, cambia `TU-PROYECTO` por el tuyo.
- ✅ **La app entera**: pide permiso, se suscribe, mantiene la cola al día y muestra los avisos.

---

## Lo que falta — tres pasos en tu Supabase

Intenté dejarlos hechos y llegué hasta la puerta: **tu sesión de Supabase había expirado**.
Iniciar sesión por ti no lo hago, aunque el gestor de contraseñas ya tenga el campo lleno.

### 1. Crear las tablas

**Desde el teléfono, sin buscar nada:** *Ajustes → Avisos al celular → Encender*. Como las
tablas todavía no existen, la app abre una hoja con el SQL adentro, un botón para copiarlo y
otro que te lleva al editor de SQL **de tu proyecto**. Pegas, *Run*, y listo.

Esa hoja no tiene el SQL escrito adentro: lo baja de [`supabase/avisos.sql`](supabase/avisos.sql),
el archivo de verdad. Si mañana cambia, la hoja cambia sola.

Desde el computador es lo mismo a mano: Supabase → **SQL Editor** → pegas ese archivo entero →
*Run*. **No hay nada que reemplazar**: ya viene con tu proyecto.

Tiene que decir *Success. No rows returned*. Correrlo dos veces no rompe nada.

### 2. Subir la función

Supabase → **Edge Functions** → *Deploy a new function*, llamada `mandar-avisos`, con los dos
archivos de [`supabase/functions/mandar-avisos/`](supabase/functions/mandar-avisos/):
`index.ts` y `push.js`.

**Apaga la verificación de token** (*Verify JWT* → off). La tarea diaria la llama sin llave, a
propósito: la función no recibe datos de nadie, solo reparte lo que ya está en la cola.

Si prefieres la terminal:

```bash
supabase functions deploy mandar-avisos --no-verify-jwt
```

### 3. Los tres secretos

Supabase → **Edge Functions → Secrets** → *Add new secret*:

| Nombre | Valor |
|---|---|
| `VAPID_PRIVADA` | la línea que está en el archivo `LLAVE-PRIVADA-AVISOS.txt` de tu escritorio temporal |
| `VAPID_PUBLICA` | `BP6P4DBI-eAyGjUrAsA41TSGsUU6y8xXkwpUP7AyqtqeCRfFWnEdmWonNYSk7IqVGIUavfOJiH0bRNJpF2CXkwE` |
| `VAPID_CONTACTO` | `mailto:jaime.huera04@gmail.com` |

**La privada la pegas tú.** Escribir una llave privada en un formulario es de lo poco que no
hago, y es una buena regla: es la única credencial que, si se filtra, deja que cualquiera te
mande notificaciones haciéndose pasar por tu app.

Está en:

```
C:\Users\jaime\AppData\Local\Temp\claude\C--Users-jaime-OneDrive-Escritorio-CLAUDE\81463e82-45e3-469d-a383-0b5884ffaf98\scratchpad\LLAVE-PRIVADA-AVISOS.txt
```

**Cuando la hayas pegado, borra ese archivo.**

Y un cuarto secreto, `CRON_SECRETO`, para que solo tu tarea diaria pueda despertar a la función.
Se crea corriendo [`supabase/seguridad.sql`](supabase/seguridad.sql); los pasos están en
[SEGURIDAD.md](SEGURIDAD.md).

### 4. Y ya

En la app: *Ajustes → Avisos al celular → Encender los avisos*. En el iPhone, antes, instálala
en la pantalla de inicio (Compartir → *Agregar a inicio*) y ábrela desde ese ícono.

---

## Si quieres cambiar las llaves

```bash
node herramientas/generar-llaves-aviso.js
```

La pública va en `src/config-nube.js` → `llaveAvisos`, la privada al secreto. Las dos juntas o
ninguna: si cambias una sola, dejan de entenderse y no llega nada.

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

## El recordatorio del F29 (Fase 11, G5)

Además del mes apretado, la app avisa una vez por mes que **vence el F29**: tres días antes del
vencimiento (día 20 o 12 del mes siguiente, corrido al día hábil), y **solo si ese mes todavía no
se le mandó al contador**. Si se manda después, al recalcular el aviso sale de la cola. Con la
pestaña Negocio apagada no hay recordatorio. Lo calcula `core/avisos.js` en el teléfono, como
todos los demás (regla 16); el servidor no cambió.
