# TRASLADO — pasar la app a app.meslisto.cl

**Todavía no se mueve a nadie.** El código está listo y apagado: mientras `CONFIG_TRASLADO.hacia`
esté vacío en `src/config-nube.js`, ningún usuario ve el aviso.

## Por qué hay que moverla

- GitHub Pages [no permite](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
  vender software como servicio. Antes de encender el cobro, la app tiene que vivir en otro lado.
- El navegador guarda los datos **por dirección**. En la nueva la app parte vacía, así que cada
  persona lleva los suyos con la copia completa.

## Cómo viajan los datos

*Ajustes → Descargar* baja un `.zip` con todo lo anotado **y las fotos y archivos** (si no hay
ninguno, baja el `.json` de siempre). *Ajustes → Restaurar* acepta los dos.

- Antes de cambiar algo, la app revisa que la copia venga entera. Si falta una foto, no toca nada.
- Si ya hay datos en el teléfono, pregunta antes de reemplazarlos.
- No viajan la conexión a la nube propia, los avisos ni los permisos: se activan de nuevo.

## Pasos, en orden

1. **Dominio en Cloudflare.** Comprar meslisto.cl y conectarlo (pasos en `pagina/PUBLICAR.md`,
   que llega con el PR 5).
2. **Publicar la app en paralelo.** En Cloudflare: *Workers & Pages → Create application → GitHub*,
   repositorio `mi-bolsillo`, nombre `meslisto-app`, directorio raíz `/`, build vacío y comando de
   deploy `npx wrangler deploy`. Después, *Settings → Domains & Routes → Custom Domain*:
   `app.meslisto.cl`. La app antigua sigue igual.
3. **Probarlo tú primero.** Descarga tu copia en la antigua, restáurala en la nueva y compara
   ventas, gastos y fotos. Haz la prueba en un iPhone y en un Android.
4. **Encender el aviso.** Poner `hacia: 'https://app.meslisto.cl/'`, subir `VERSION` en `sw.js` y
   publicar. La app antigua muestra los pasos en Inicio; la nueva no muestra nada.
5. **Acompañar a cada persona.** Avisarles por WhatsApp y confirmar que llegaron todos.
6. **Recién ahí encender el cobro.** La dirección antigua se deja publicada con el aviso un buen
   tiempo: apagarla no borra los datos, pero deja a quien no se cambió sin cómo sacarlos.

**Ojo con el iPhone:** la app instalada y Safari guardan los datos por separado. Primero se instala
la nueva y la copia se restaura **desde su ícono**, no en Safari.

## Volver atrás

Vaciar `hacia`, subir `VERSION` y publicar. Restaurar en la nueva no borra nada de la antigua. Lo que
alguien haya anotado después del cambio queda solo en la nueva.

## Qué se probó

`node herramientas/probar-copia.js` revisa la copia y sus daños. El recorrido completo entre dos
direcciones se hizo en Chromium, con la nueva servida por `wrangler dev`, también sin internet.
**Falta** probar en teléfonos de verdad y en Cloudflare publicado.
