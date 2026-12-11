# PLAY STORE — subir Mi Bolsillo a Google Play

Mi Bolsillo ya es una app web instalable. Para que aparezca en Google Play se envuelve en una
**TWA** (*Trusted Web Activity*): un APK chiquito que abre la misma app publicada en GitHub Pages,
a pantalla completa y sin barra de dirección. No se reescribe nada: cada `git push` sigue
actualizando la app, también la de Play, sin subir versión a la tienda.

Lo que se puede hacer gratis ya está hecho o explicado acá. Lo único que cuesta plata es la
cuenta de Play Console (**US$25, un solo pago**), y eso va al final.

---

## Lo que ya quedó listo en el repositorio

| Archivo | Para qué |
|---|---|
| `manifest.json` | Nombre, descripción y categorías al día con la idea del negocio y el contador. Íconos normal y *maskable* de 512 ya estaban. |
| `android/twa-manifest.json` | La receta de la TWA para Bubblewrap: paquete, colores, íconos, atajos, Android 16 (API 36). Validada con `@bubblewrap/core` 1.28.1. |
| `android/.gitignore` | Para que la llave de firma y los APK nunca entren al repositorio. |
| `android/sitio-raiz/` | Los tres archivos del sitio raíz que van en otro repositorio (ver *El archivo assetlinks.json*). |
| `privacidad.html` | La política de privacidad, publicable en `…/mi-bolsillo/privacidad.html`. |
| `play-store/ficha.md` | Textos de la ficha de la tienda, listos para pegar. |
| `play-store/seguridad-de-los-datos.md` | Respuestas al formulario *Seguridad de los datos* y al resto de *Contenido de la app*. |
| `play-store/grafico-destacado-1024x500.png` | El gráfico destacado que pide la ficha. |

---

## Una decisión antes de publicar: la dirección

En Android, una TWA guarda los datos **en Chrome, separados por dirección**. Todo lo que anoten
tus clientes queda amarrado a `jaimehuera04-lang.github.io`.

- **Si te quedas con github.io:** gratis y funciona. El nombre del paquete propuesto es
  `io.github.jaimehuera04lang.mibolsillo`.
- **Si algún día te cambias a un dominio propio** (por ejemplo `mibolsillo.cl`, unos $10.000 al
  año en NIC Chile): los datos **no se mudan solos**. Cada persona tendría que descargar su copia
  y cargarla en la dirección nueva.

Por eso conviene decidirlo **antes** de que tus clientes empiecen a anotar en la versión de Play.
El nombre del paquete tampoco se puede cambiar nunca después de la primera subida.

---

## El archivo `assetlinks.json` (lo que quita la barra de dirección)

Para que Android confíe en que la app y la página son del mismo dueño, la página tiene que
publicar un archivo en una dirección fija:

```
https://jaimehuera04-lang.github.io/.well-known/assetlinks.json
```

Ojo: va en la **raíz del dominio**, no en `/mi-bolsillo/`. Este repositorio publica en
`/mi-bolsillo/`, así que desde acá no se puede poner ahí. La salida gratis es un segundo
repositorio que GitHub publica en la raíz:

1. En GitHub crea un repositorio **público** llamado exactamente `jaimehuera04-lang.github.io`
   (público porque GitHub Pages en repositorios privados es de pago).
2. Copia adentro lo que hay en `android/sitio-raiz/`:
   - `.well-known/assetlinks.json` — con las huellas de tus llaves (abajo).
   - `.nojekyll` — vacío. Sin él, GitHub esconde las carpetas que empiezan con punto y el archivo
     no se ve.
   - `index.html` — opcional, manda a quien entre a la raíz a `/mi-bolsillo/`.
3. En *Settings → Pages* deja que publique desde la rama `main`.
4. Revisa que abra: `https://jaimehuera04-lang.github.io/.well-known/assetlinks.json`

La app de siempre sigue en `/mi-bolsillo/`, no cambia nada.

**Las huellas.** El archivo lleva dos:

- La de **tu llave de subida**: la que creas tú (con PWABuilder o Bubblewrap). Sirve para probar
  el APK en tu teléfono desde ya.
- La de la **llave de firma de Google Play**: la ves recién con la cuenta pagada, en
  *Play Console → Prueba y lanzamiento → Configuración → Integridad de la app → Firma de apps*.
  Sin esa, la app bajada de Play muestra la barra de dirección arriba.

Para comprobar que Google lo lee bien:
`https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://jaimehuera04-lang.github.io&relation=delegate_permission/common.handle_all_urls`

---

## Armar el APK (gratis, sin cuenta de Play)

### Camino A — PWABuilder (el más fácil, todo en el navegador)

1. Entra a <https://www.pwabuilder.com> y pega `https://jaimehuera04-lang.github.io/mi-bolsillo/`.
2. *Package for stores → Android → Generate package*. En opciones:
   - *Package ID:* `io.github.jaimehuera04lang.mibolsillo`
   - *App name:* `Mi Bolsillo - el cuaderno de tu negocio` · *Launcher name:* `Mi Bolsillo`
   - *Version:* `1.0.0` · *Version code:* `1`
   - *Signing key:* **Create new**. Anota la contraseña.
3. Baja el `.zip`. Adentro vienen el `.aab` (para Play), un `.apk` (para tu teléfono), la llave
   `signing.keystore`, `signing-key-info.txt` y un `assetlinks.json` con tu huella.

### Camino B — Bubblewrap (desde la terminal, reproducible)

Necesitas Node. Bubblewrap baja solo el JDK y el SDK de Android la primera vez.

```bash
npm i -g @bubblewrap/cli
mkdir mi-bolsillo-android && cd mi-bolsillo-android
cp ../mi-bolsillo/android/twa-manifest.json .
bubblewrap update      # arma el proyecto Android desde twa-manifest.json
bubblewrap build       # si no hay llave, te ofrece crear mi-bolsillo.keystore
bubblewrap fingerprint generateAssetLinks   # escribe assetlinks.json con tu huella
```

Sale `app-release-bundle.aab` (para Play) y `app-release-signed.apk` (para tu teléfono). Trabaja
**fuera** del repositorio, o confía en `android/.gitignore`.

### La llave: guárdala como guardas la clave del banco

`signing.keystore` / `mi-bolsillo.keystore` y su contraseña son las que firman cada versión.
**Nunca** al repositorio (regla 9). Guárdalas en dos lugares, por ejemplo tu Drive y un pendrive.
Con *Firma de apps de Google Play* se puede pedir cambiarla si se pierde, pero es un trámite.

### Probar en tu teléfono, todavía gratis

1. Pasa el `.apk` al teléfono y ábrelo (Android te pide permitir *instalar apps desconocidas*).
2. Sin `assetlinks.json` publicado, abre con una barra de dirección arriba. Es normal.
3. Publica el `assetlinks.json` con tu huella (sección de arriba), espera unos minutos, borra los
   datos de Chrome y vuelve a abrir: ya debería verse a pantalla completa.
4. Revisa lo de siempre: el botón atrás cierra capas antes de salir, compartir el paquete del mes
   abre el menú del teléfono, descargar la copia funciona, y abre sin internet.

---

## Lo que te toca a ti

**Ahora, sin pagar:**

- [ ] Decidir: ¿github.io o dominio propio? (ver arriba). Si es dominio propio, avísame y se
      ajusta `twa-manifest.json` antes de seguir.
- [ ] Completar en `privacidad.html` los dos datos entre corchetes: **[NOMBRE DEL
      DESARROLLADOR]** (como saldrá en Play) y **[CORREO DE CONTACTO]**.
- [ ] Crear el repositorio `jaimehuera04-lang.github.io` con los archivos de `android/sitio-raiz/`.
- [ ] Armar el APK (Camino A o B) y guardar la llave en dos lugares.
- [ ] Poner tu huella en `assetlinks.json` y probar el APK en tu teléfono.
- [ ] Sacar **entre 2 y 8 pantallazos** del teléfono (vertical, por ejemplo 1080×1920) con datos
      de mentira: la pestaña Negocio con ventas, el paquete del mes para el contador, la bitácora,
      y el sueldo libre. Sin datos reales de clientes.
- [ ] Juntar **12 personas con Android** dispuestas a probar (abajo) y anotar sus correos de
      Gmail.

**Cuando pagues los US$25:**

- [ ] Crear la cuenta de Play Console como **persona** (o como organización, si la asesoría
      tiene RUT de empresa y número D-U-N-S: las organizaciones no tienen la prueba de 14 días).
      Google pide verificar identidad y que tienes un teléfono Android real.
- [ ] Crear la app, activar *Firma de apps de Google Play* y subir el `.aab` a **Prueba cerrada**.
- [ ] Copiar la huella de la llave de Google al `assetlinks.json` (quedan las dos).
- [ ] Llenar *Contenido de la app* con `play-store/seguridad-de-los-datos.md`.
- [ ] Pegar la ficha con `play-store/ficha.md`, el ícono `iconos/icono-512.png`, el gráfico
      destacado y los pantallazos.

## La prueba cerrada de 12 personas por 14 días

Las cuentas **personales** creadas después de noviembre de 2023 no pueden publicar al tiro.
Primero tienen que correr una **prueba cerrada con al menos 12 personas que la acepten y la
mantengan instalada 14 días seguidos**. Recién después se pide el acceso a producción, con un
cuestionario sobre cómo fue la prueba.

- Las 12 tienen que tener Android y una cuenta de Google, aceptar la invitación con el enlace de
  la prueba y **no desinstalar** en esos 14 días. Si una se sale, el conteo puede quedar corto.
- Junta 14 o 15, por si alguien falla. Tus clientes de la asesoría son el grupo ideal: es
  justo para quienes está hecha.
- Que la usen de verdad y te digan qué les costó: Google pregunta qué cambiaste con lo que te
  dijeron.

## Requisitos de Google que ya cumple

- **Android 16 (API 36):** obligatorio desde el 31 de agosto de 2026 para apps nuevas.
  Bubblewrap 1.28 ya genera con `targetSdkVersion 36`. Cada año Google sube el número: cuando
  pase, se vuelve a correr `bubblewrap update && bubblewrap build` y se sube una versión nueva
  (subiendo `appVersionCode`).
- **Política de privacidad** con dirección pública.
- **Sin cuentas en el servidor:** como la app no crea cuentas propias, no aplica el requisito de
  borrar cuenta desde la web. Si algún día se enciende *tu* Supabase para tus clientes, eso
  cambia (ver `play-store/seguridad-de-los-datos.md`).
