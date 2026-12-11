# Contenido de la app — respuestas para Play Console

*Play Console → Política y programas → Contenido de la app.* Estas respuestas valen para la app
**tal como está en el repositorio hoy**: la nube (`src/config-nube.js`) viene apagada, sin
analítica, sin publicidad y sin servidor propio. Si eso cambia, revisa la última sección.

## Seguridad de los datos

Google llama **"recopilar"** a mandar datos fuera del teléfono hacia el desarrollador o un
tercero, y excluye lo que la persona manda a propósito, sabiendo a quién (por ejemplo, compartir
un archivo con el menú de compartir del teléfono).

| Pregunta | Respuesta | Por qué |
|---|---|---|
| ¿Tu app recopila o comparte alguno de los tipos de datos del usuario requeridos? | **No** | Todo se guarda en el teléfono (almacenamiento de Chrome e IndexedDB). No hay servidor del desarrollador. |
| (Si la pregunta aparece) ¿Todos los datos se cifran en tránsito? | Sí | Todo lo que sale va por HTTPS. |
| (Si la pregunta aparece) ¿Los usuarios pueden pedir que se borren sus datos? | Sí | *Ajustes → Borrar todos mis datos*. |

Los casos que podrían parecer recopilación, y por qué no lo son:

- **El paquete del mes al contador:** lo arma y lo manda la persona, por el menú de compartir,
  viendo antes qué va adentro. Es una transferencia iniciada por el usuario: Google la excluye.
- **El correo de la primera pantalla:** se queda en el teléfono; no viaja a ningún lado.
- **La nube opcional (Supabase):** viene apagada. Si una persona la enciende, sube sus datos a
  **su propio** proyecto, no al tuyo.
- **El dictado por voz:** lo hace el servicio de voz del propio teléfono (Chrome / Google), no
  código de la app, y la app avisa antes. La política de privacidad lo cuenta igual, para no
  esconder nada.
- **El lector de pantallazos:** baja una librería desde jsDelivr; la imagen se lee en el
  teléfono y no sale.

Esta es la lectura más razonable de las reglas de Google para esta app, pero la declaración la
firmas tú. Si un revisor pregunta por la voz, la respuesta honesta es la de arriba.

## El resto de *Contenido de la app*

| Sección | Respuesta |
|---|---|
| Política de privacidad | `https://jaimehuera04-lang.github.io/mi-bolsillo/privacidad.html` |
| Acceso a la app | **Toda la funcionalidad está disponible sin acceso especial.** (La primera pantalla pide un correo, pero sirve cualquiera y no se verifica. Si quieres, agrega la nota: *"Escriba cualquier correo, por ejemplo prueba@ejemplo.cl, y toque Entrar".*) |
| Anuncios | **No**, la app no contiene anuncios. |
| Clasificación del contenido | Cuestionario IARC, categoría **Utilidad, productividad, comunicación u otra**. Todo **No** (sin violencia, sexo, lenguaje, drogas, apuestas, compras digitales ni contenido de otros usuarios). Debería salir *Apto para todo público*. |
| Público objetivo | **18 años o más.** No está dirigida a niños. |
| App de noticias | No. |
| Apps de salud | No. |
| Funciones financieras | Marca la opción más cercana a **gestión de finanzas / contabilidad sin servicios financieros**. No presta, no paga, no invierte ni guarda plata de nadie. Si no hay una opción así, *"Mi app no ofrece funciones financieras"* y explica que es un registro contable. |
| Apps gubernamentales | No. |
| Identificación gubernamental | No. |
| Borrado de cuenta | **No aplica**: la app no crea cuentas. |
| Permisos de ubicación en segundo plano, SMS, llamadas, etc. | No usa ninguno. |

## Si algún día enciendes TU nube para tus clientes

Si pones la dirección de tu propio Supabase en `src/config-nube.js` para que tus clientes
sincronicen con **tu** proyecto, la app pasa a recopilar datos y hay que cambiar todo esto:

- *Seguridad de los datos* → **Sí** recopila: **Correo electrónico** (cuenta), **Información
  financiera → Otra información financiera** (ventas, compras, gastos) y, si se suben, **Fotos y
  archivos**. Propósito: *Funcionalidad de la app*. Cifrado en tránsito: Sí. No se comparte con
  terceros.
- **Borrado de cuenta**: Google exige poder borrar la cuenta desde la app **y** desde una página
  web. Hoy la app no tiene ninguna de las dos.
- Actualizar `privacidad.html`.

Hasta entonces, lo de arriba vale.
