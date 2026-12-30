# PLAY STORE — subir Mes Listo a Google Play

Mes Listo ya es una app web instalable. Para que aparezca en Google Play se envuelve en una
**TWA** (*Trusted Web Activity*): un APK chiquito que abre la misma app publicada, a pantalla
completa y sin barra de dirección. No se reescribe nada: cada publicación de la app actualiza
también la de Play, sin subir versión a la tienda.

**Nada de esto está subido ni encendido.** Todo apunta a `app.meslisto.cl`, que todavía no existe:
primero va el traslado (ver [TRASLADO.md](TRASLADO.md)), y Play va después.

---

## Por qué app.meslisto.cl y no github.io

- En Android, una TWA guarda los datos **en Chrome, separados por dirección**. Si Play saliera en
  github.io y después la app se mudara, cada persona tendría que trasladar sus datos otra vez.
- El **nombre del paquete no se puede cambiar nunca** después de la primera subida. El propuesto es
  `cl.meslisto.app`, que calza con el dominio.
- Con el cobro encendido la app no puede quedarse en GitHub Pages (sus condiciones no permiten
  vender software). Ver [TRASLADO.md](TRASLADO.md).

Si al final no compras `meslisto.cl`, **no subas nada a Play** hasta decidir la dirección
definitiva: hay que cambiar `android/twa-manifest.json` y `android/assetlinks.json`.

---

## Lo que ya quedó listo en el repositorio

| Archivo | Para qué |
|---|---|
| `android/twa-manifest.json` | La receta de la TWA para Bubblewrap: paquete `cl.meslisto.app`, dirección `app.meslisto.cl`, colores, íconos, atajos, Android 16 (API 36). Validada con `@bubblewrap/core` 1.28.1. |
| `android/assetlinks.json` | El archivo que quita la barra de dirección, con las huellas por llenar. |
| `android/.gitignore` | La llave de firma y los APK nunca entran al repositorio. |
| `play-store/privacidad-borrador.html` | La política de privacidad con la suscripción. **Borrador sin revisión legal.** |
| `play-store/seguridad-de-los-datos.md` | Respuestas al formulario *Seguridad de los datos* y al resto de *Contenido de la app*, con el cobro encendido. |
| `play-store/ficha.md` | Textos de la ficha de la tienda, listos para pegar. |
| `play-store/grafico-destacado-1024x500.png` | El gráfico destacado que pide la ficha. |

`android/` y `play-store/` no se publican en Cloudflare (están en `.assetsignore`).

---

## El archivo `assetlinks.json`

Android confía en que la app y la página son del mismo dueño cuando la página publica este
archivo en una dirección fija:

```
https://app.meslisto.cl/.well-known/assetlinks.json
```

Como `app.meslisto.cl` se publica desde la raíz de este repositorio, basta con copiarlo:
`android/assetlinks.json` → `.well-known/assetlinks.json`. Cloudflare sube también las carpetas
que empiezan con punto (revisado en el código de `wrangler` 4.177). **Cópialo recién cuando tengas
las huellas**, no antes.

El archivo lleva dos huellas:

- La de **tu llave de subida**, la que creas tú con PWABuilder o Bubblewrap. Sirve para probar el
  APK en tu teléfono.
- La de la **llave de firma de Google Play**. Se ve recién con la cuenta pagada, en *Play Console →
  Prueba y lanzamiento → Configuración → Integridad de la app → Firma de apps*. Sin ella, la app
  bajada de Play muestra la barra de dirección arriba.

Para comprobar que Google lo lee bien:
`https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://app.meslisto.cl&relation=delegate_permission/common.handle_all_urls`

---

## Armar el APK (gratis, sin cuenta de Play)

Funciona recién cuando `app.meslisto.cl` esté publicada.

### Camino A — PWABuilder (el más fácil, todo en el navegador)

1. Entra a <https://www.pwabuilder.com> y pega `https://app.meslisto.cl/`.
2. *Package for stores → Android → Generate package*. En opciones:
   - *Package ID:* `cl.meslisto.app`
   - *App name* y *Launcher name:* `Mes Listo`
   - *Version:* `1.0.0` · *Version code:* `1`
   - *Signing key:* **Create new**. Anota la contraseña.
3. Baja el `.zip`. Adentro vienen el `.aab` (para Play), un `.apk` (para tu teléfono), la llave
   `signing.keystore`, `signing-key-info.txt` y un `assetlinks.json` con tu huella.

### Camino B — Bubblewrap (desde la terminal, reproducible)

Necesitas Node. Bubblewrap baja solo el JDK y el SDK de Android la primera vez.

```bash
npm i -g @bubblewrap/cli
mkdir meslisto-android && cd meslisto-android
cp ../mi-bolsillo/android/twa-manifest.json .
bubblewrap update      # arma el proyecto Android desde twa-manifest.json
bubblewrap build       # si no hay llave, te ofrece crear meslisto.keystore
bubblewrap fingerprint generateAssetLinks   # escribe assetlinks.json con tu huella
```

Trabaja **fuera** del repositorio, o confía en `android/.gitignore`.

### La llave: guárdala como la clave del banco

La llave (`.keystore`) y su contraseña firman cada versión. **Nunca** al repositorio (regla 9).
Guárdalas en dos lugares, por ejemplo tu Drive y un pendrive.

### Probar en un teléfono Android, todavía gratis

1. Pasa el `.apk` al teléfono y ábrelo (Android pide permitir *instalar apps desconocidas*).
2. Sin `assetlinks.json` publicado abre con una barra de dirección arriba. Es normal.
3. Publica el `assetlinks.json` con tu huella, espera unos minutos, borra los datos de Chrome y
   vuelve a abrir: debería verse a pantalla completa.
4. Revisa: el botón atrás cierra capas antes de salir, compartir el paquete del mes abre el menú
   del teléfono, la copia se descarga, abre sin internet y **no aparece ni precio ni pago**.

---

## Lo que te toca a ti

**Antes de Play (sin pagar):**

- [ ] Comprar `meslisto.cl` y publicar la app en `app.meslisto.cl` (pasos 1 y 2 de TRASLADO.md).
- [ ] Revisar con el abogado la privacidad (`play-store/privacidad-borrador.html`), completar los
      corchetes y publicarla en `https://meslisto.cl/privacidad`.
- [ ] Publicar una página para pedir el borrado de la cuenta (sugerido:
      `https://meslisto.cl/borrar-cuenta`).
- [ ] Conseguir un teléfono **Android** (10 o más, sin root) donde iniciar sesión: Google lo exige
      para cuentas personales, y además sirve para probar.
- [ ] Armar el APK (Camino A o B), guardar la llave en dos lugares y probarlo.
- [ ] Sacar **2 a 8 pantallazos** del teléfono (vertical, 1080×1920) con datos de mentira, sin
      precio ni pago a la vista.
- [ ] Juntar **12 personas con Android** (mejor 14 o 15) para la prueba cerrada.

**Lo que falta en el código antes de mandar a revisión:**

- [ ] Borrar la cuenta desde la app (PR 6). Google lo exige cuando hay cuentas.
- [ ] Poner `paquetePlay: 'cl.meslisto.app'` en `CONFIG_PAGOS` (PR 6 trae el nombre antiguo).
- [ ] Una cuenta de prueba que un revisor de Google pueda usar sin recibir el código por correo.

**Cuando pagues los US$25:**

- [ ] Crear la cuenta de Play Console (personal: verificación de identidad y teléfono Android).
- [ ] Crear la app, activar *Firma de apps de Google Play* y subir el `.aab` a **Prueba cerrada**.
- [ ] Sumar la huella de la llave de Google a `.well-known/assetlinks.json` (quedan las dos).
- [ ] Llenar *Contenido de la app* con `play-store/seguridad-de-los-datos.md`.
- [ ] Pegar la ficha con `play-store/ficha.md`, el ícono `iconos/icono-512.png`, el gráfico
      destacado y los pantallazos.

## La prueba cerrada de 12 personas por 14 días

Las cuentas **personales** nuevas no pueden publicar al tiro. Primero corren una **prueba cerrada
con al menos 12 personas que la acepten y la mantengan instalada 14 días seguidos**. Después se
pide el acceso a producción con un cuestionario, y la revisión puede tardar unos días más.

- Las 12 necesitan Android y cuenta de Google, aceptar la invitación y **no desinstalar** en esos
  14 días.
- Tus clientes de la asesoría son el grupo ideal: es justo para quienes está hecha.
- Que la usen de verdad y te cuenten qué les costó: Google pregunta qué cambiaste con eso.

## Requisitos de Google que ya cumple

- **Android 16 (API 36):** obligatorio para apps nuevas desde el 31 de agosto de 2026. Bubblewrap
  1.28 ya lo genera. Cuando Google suba el número, se corre `bubblewrap update && bubblewrap build`
  y se sube una versión nueva (subiendo `appVersionCode`).
- **Sin pago dentro de la app de Play:** el PR 6 esconde precio y pago cuando la app se abre desde
  Play. Detalle en `play-store/seguridad-de-los-datos.md`, sección *Pagos*.
