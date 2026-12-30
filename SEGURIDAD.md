# SEGURIDAD — qué protege a Mes Listo y qué falta

Primero lo honesto: **ninguna app es imposible de hackear.** Lo que sí se puede es cerrar las
puertas conocidas, poner más de un candado en cada una y tener pruebas que avisen si alguien
abre una sin querer. Eso es lo que hay acá.

```bash
node herramientas/probar-seguridad.js
```

Corre todas las revisiones. Si alguna falla, hay un candado abierto. **Córrelo antes de publicar.**

---

## Lo que te toca a ti (una sola vez, en Supabase)

Estas cosas no se pueden hacer desde el código: viven en tu panel de Supabase. Van por orden de
importancia.

### 1. Cerrar la puerta a cuentas nuevas ⭐ la más importante

Hoy **cualquiera que tenga la dirección y la llave pública de tu proyecto puede crearse una
cuenta** con su correo. No puede ver tus datos (las reglas RLS lo impiden), pero sí puede usar tu
base gratis como bodega, llenar la cola de avisos o gastarte los correos del plan gratuito.

Como el proyecto es solo tuyo:

1. Entra a la app y verifica que puedes iniciar sesión con tu correo (tu cuenta ya tiene que existir).
2. Supabase → **Authentication → Sign In / Providers** → apaga **Allow new users to sign up**.
3. Vuelve a la app, cierra sesión y entra de nuevo con tu correo. Tiene que funcionar igual.

Si más adelante quieres que otra persona use **tu** nube, la vuelves a encender un minuto, entra,
y la apagas. (Lo normal es que cada persona use su propio Supabase.)

### 2. Correr `supabase/seguridad.sql`

Supabase → **SQL Editor** → pega [`supabase/seguridad.sql`](supabase/seguridad.sql), cambia
`TU-PROYECTO` por el nombre de tu proyecto → *Run*. (El repositorio es público: por eso el archivo
no trae la dirección de nadie.)
Hace tres cosas:

- **Tope de tamaño** a tus datos (5 MB, que es 10 veces lo que ocupas), para que nadie use la base de bodega.
- **Los avisos solo pueden ir a servicios reales** (Google, Apple, Mozilla, Microsoft) y con tope por persona.
- **Crea un secreto** en la bóveda de Supabase para que solo tu tarea diaria despierte a la función de avisos.

### 3. Volver a subir la función de avisos y ponerle su secreto

La función `mandar-avisos` cambió (ahora desconfía de lo que escriben las cuentas):

1. Supabase → **Edge Functions → mandar-avisos** → reemplaza `index.ts` por el nuevo y *Deploy*.
2. En **SQL Editor**, copia el secreto:
   ```sql
   select decrypted_secret from vault.decrypted_secrets where name = 'cron_secreto';
   ```
3. **Edge Functions → Secrets** → *Add new secret* → nombre `CRON_SECRETO`, valor el que copiaste.

Mientras no hagas el paso 3, todo sigue funcionando como antes (solo que sin ese candado).

### 4. Borrar la llave privada que quedó en tu computador

El archivo `LLAVE-PRIVADA-AVISOS.txt` **sigue en la carpeta temporal** donde se generó (la ruta
está en [AVISOS.md](AVISOS.md)). Si ya la pegaste en los secretos de Supabase, bórralo. Quien
tenga ese archivo puede mandarte notificaciones haciéndose pasar por la app.

### 5. Opcional: que el código dure menos

Supabase → **Authentication → Emails / Providers → Email** → *Email OTP Expiration*. De fábrica
es una hora; con 10 minutos (600 segundos) sobra, y un código robado sirve menos tiempo. Si lo
cambias, cambia también el "Dura una hora" de la plantilla del correo.

### 6. Cuida tu correo como cuidas el banco

Se entra sin contraseña: **quien abra tu correo entra a tu nube.** Ponle verificación en dos
pasos a tu Gmail (myaccount.google.com → Seguridad → Verificación en dos pasos). Esto protege
más que cualquier cosa del código.

---

## Lo que ya protege la app (y cómo se probó)

| Puerta | Qué podía pasar | Qué se hizo |
|---|---|---|
| **Respaldo `.json` trampa** | Alguien te manda "mi respaldo para que veas cómo lo llevo". Al importarlo, un id con código escondido se ejecutaba y podía leer tus datos y tu sesión. | Todo lo que entra (respaldo, nube, teléfono) se limpia en `almacenamiento.js → quitarPeligros()`. Los íconos se escapan al dibujar. |
| **Código inyectado en general** | Cualquier texto que se colara con código podía mandar tus datos a otro sitio. | **La barrera** (`Content-Security-Policy` en `index.html`): el navegador solo corre los archivos de la app y el lector de texto, y solo conecta con Supabase. Probado: un `<img onerror>` y un envío a otro dominio quedan bloqueados. |
| **Enlace trampa** | Alguien te manda un enlace a la app con **su** sesión pegada. Lo tocas, quedas conectado a su cuenta y la app le sube tus movimientos. | Un enlace de sesión solo se acepta si este aparato pidió un código en la última hora, para el mismo correo, y sin otra sesión abierta. |
| **Borrar todo en un teléfono prestado** | El teléfono quedaba vacío pero con tu sesión abierta: el siguiente podía "traer lo de la nube" y ver tus finanzas. | Borrar todo apaga los avisos y cierra la sesión. Y al volver a entrar, la app pregunta en vez de subir el teléfono vacío encima de la nube. |
| **Respaldo adjunto disfrazado** | Alguien te manda "boleta.pdf" que por dentro es una página web con código. Al tocar *Abrir*, esa página corría **dentro de la app**: mismo origen, tus movimientos y tu sesión de la nube a la mano. | El tipo del archivo ya no se cree. `adjuntos.js → urlParaVer()` lo decide contra una lista corta de formatos que el navegador solo mira o baja, y un PDF además tiene que empezar de verdad con `%PDF`. Lo que no pasa el filtro se **baja** en vez de abrirse, y el botón lo dice. |
| **App dentro de otra página** | Un sitio trampa te muestra la app invisible y te hace tocar "Borrar todo" creyendo que tocas otra cosa. | La app no arranca dentro de un iframe. |
| **Bomba zip** | Un Excel o PDF de pocos KB que al abrirse ocupa gigas y cuelga la app. | Tope de 40 MB al descomprimir. Probado con uno de 199 KB → 200 MB: se descarta en 0,1 s. |
| **Nube sin cifrar** | Con una dirección `http://`, tu sesión viajaba legible por el wifi. | La app exige `https://` (salvo la nube de prueba en localhost). |
| **Llave secreta pegada por error** | La `service_role` en la app le abre tus datos a cualquiera. | La app la reconoce (las dos generaciones de llaves) y se niega a guardarla. |
| **Servidor de avisos** | Una cuenta cualquiera podía registrar como "teléfono" la dirección de cualquier sitio, o llenar la cola y dejar a los demás sin aviso. | La función solo manda a servicios reales, con tope por persona y textos cortados. |
| **Servidor de pruebas** | Mientras corría, cualquiera en tu wifi podía bajar la carpeta `.git` entera. | Escucha solo en tu computador (`ABIERTO=1` para probar desde el celular) y no entrega lo escondido. |
| **La memoria del teléfono se llena** | La app decía "anotado" sin haber guardado. | Si no se pudo guardar, lo dice, deja una franja roja arriba y ofrece bajar la copia, que trae también lo que no se alcanzó a guardar. |
| **Datos dañados** | La app partía de cero, encima de lo antiguo. | Lo ilegible se aparta antes de seguir, las fotos no se tocan y se puede descargar. Una copia dañada no se acepta al restaurar. |
| **Dos ventanas abiertas** | La que guardaba al último borraba lo de la otra. | La que quedó atrás se pone al día antes de anotar. |
| **Dos aparatos en la nube** | El último en subir pasaba por encima del otro. | Solo se sube si la nube sigue como este aparato la vio. Si cambió, la app muestra cuánto hay en cada lado y pregunta. |
| **Lector de texto cambiado en el CDN** | Código malo entraría por la excepción de la regla 14. | La barrera deja pasar solo la carpeta de esa versión, y el archivo principal se compara con su huella (`HUELLA` en `ui/ocr.js`). |
| **Llaves en el repositorio** | Una llave secreta subida a GitHub queda pública para siempre. | La prueba revisa todos los archivos buscando `sb_secret_`, JWT `service_role` y llaves privadas. Hoy: ninguna. |

---

## Lo que NO protege, dicho de frente

- **Un teléfono desbloqueado en manos de otro.** Tus datos viven en el navegador del teléfono sin
  cifrar. Lo que los protege es el bloqueo de pantalla del teléfono. Úsalo.
- **Un teléfono con virus o una extensión maliciosa del navegador.** Eso ve todo lo que ve la app.
- **Tu correo.** Ver el punto 6 de arriba.
- **Supabase mismo.** Tus datos en la nube no van cifrados de punta a punta: quien administre el
  proyecto (tú) puede leerlos. Ver [SUPABASE.md](SUPABASE.md).
- **El lector de texto viene de un CDN** (jsDelivr, versión fija 5.1.1). El
  archivo principal se compara con su huella, pero las piezas que ese archivo baja después (el
  motor y el idioma) no. Es la excepción consciente de la regla 14; se baja solo cuando usas el
  OCR y con permiso.
- **El tope de la memoria.** Todo lo anotado vive en `localStorage`, que suele topar en 5 MB (unas
  5.000 ventas). La app avisa cuando se llena, pero todavía no agranda ese espacio.

---

## Reglas para no abrir puertas sin querer

1. **Nunca `onclick="..."` ni `<script>` escritos dentro del HTML.** La barrera los bloquea y la
   app se rompería en silencio. Los eventos van con `addEventListener`.
2. **Todo texto que venga de datos va con `esc()` antes de entrar a un `innerHTML`.** Aunque
   "sea un id", aunque "venga de la app".
3. **Si agregas algo que venga de otro dominio**, súmalo a la barrera en `index.html` y a la lista
   de `probar-seguridad.js`. Nunca abras `connect-src` a `https:` entero.
4. **Un campo nuevo que sea del programa** (un id, un tipo, un estado) y termine en `Id`, se
   limpia solo. Si se llama distinto y va dentro de un atributo HTML, agrégalo a
   `ES_CAMPO_DE_PROGRAMA` en `almacenamiento.js`.
5. **Un archivo adjunto nunca se muestra con `URL.createObjectURL(blob)` a secas.** Va por
   `Adjuntos.urlParaVer()`, que le declara al navegador un tipo que no se ejecuta. Un `blob:`
   abierto en una pestaña corre dentro de la app, y el tipo lo puso quien mandó el archivo.
6. **La llave `service_role`, la privada de los avisos y `CRON_SECRETO` nunca entran al repositorio.**
7. **Antes de publicar:** `node herramientas/probar-seguridad.js`.
