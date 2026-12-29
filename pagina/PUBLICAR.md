# Publicar meslisto.cl

La página se publica en Cloudflare, gratis. La app sigue en su dirección de GitHub Pages.
**No pongas el dominio en GitHub Pages de este repositorio:** movería la app de dirección y quienes
ya la usan dejarían de ver sus datos.

1. **Comprar el dominio.** En https://www.nic.cl/ crea tu cuenta e inscribe `meslisto.cl` a tu
   nombre o al de tu empresa. Cuesta $9.990 al año.
2. **Agregar el dominio a Cloudflare.** Crea una cuenta en https://dash.cloudflare.com/, agrega
   `meslisto.cl` con el plan Free y copia los dos servidores de nombre que te muestra.
3. **Conectarlos en NIC Chile.** En https://clientes.nic.cl/ abre el dominio, busca *Configuración
   Técnica → Servidores DNS*, agrega los dos y guarda. Puede tardar hasta 48 horas.
4. **Publicar la página.** En Cloudflare: *Workers & Pages → Create application → GitHub*, elige
   `mi-bolsillo` y usa: nombre `meslisto`, directorio raíz `pagina`, comando de build vacío y comando
   de deploy `npx wrangler deploy`.
5. **Unir los dos.** En el proyecto: *Settings → Domains & Routes → Add → Custom Domain*, agrega
   `meslisto.cl` y después `www.meslisto.cl`.

Desde ahí, cada cambio que se fusione a `main` dentro de `pagina/` se publica solo.
