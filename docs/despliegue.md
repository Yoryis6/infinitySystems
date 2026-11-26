# Publicar www.infinitysystems.tech

El sitio se publica con **Cloudflare Pages** (gratis, funciona con el repositorio privado) y el dominio sigue registrado en **Porkbun**. Estos pasos se hacen una sola vez; después, cada commit en `main` se publica solo.

## 1. Crear el proyecto en Cloudflare Pages

1. Crea una cuenta gratuita en https://dash.cloudflare.com.
2. Ve a **Workers & Pages → Create → Pages → Connect to Git**.
3. Autoriza a Cloudflare en GitHub y elige el repositorio `Yoryis6/infinitySystems` (puede seguir privado).
4. Configura el build:
   - **Production branch:** `main`
   - **Framework preset:** None
   - **Build command:** `bash scripts/build-site.sh`
   - **Build output directory:** `dist`
5. Pulsa **Save and Deploy**. En uno o dos minutos el sitio queda en una dirección del tipo `https://infinitysystems.pages.dev` (Cloudflare te muestra la exacta). Revísalo ahí antes de conectar el dominio.

## 2. Conectar el dominio

1. En el proyecto de Cloudflare Pages: **Custom domains → Set up a custom domain** y escribe `www.infinitysystems.tech`.
2. Cloudflare te pedirá un registro **CNAME**. Créalo en Porkbun:
   - Entra a https://porkbun.com → **Domain Management** → `infinitysystems.tech` → **DNS**.
   - Agrega un registro: **Type** `CNAME`, **Host** `www`, **Answer** la dirección `*.pages.dev` de tu proyecto (por ejemplo `infinitysystems.pages.dev`), **TTL** 600.
3. Para que `infinitysystems.tech` (sin www) también funcione, en Porkbun usa **URL Forwarding** del dominio raíz hacia `https://www.infinitysystems.tech`, tipo permanente (301) e incluyendo la ruta.
4. Vuelve a Cloudflare y espera a que el dominio diga **Active** (normalmente minutos; a veces hasta unas horas). Cloudflare emite el certificado HTTPS automáticamente.

> Alternativa: mover los DNS del dominio a Cloudflare (cambiando los nameservers en Porkbun por los que te indique Cloudflare). Así Cloudflare gestiona también el dominio raíz, pero implica más pasos.

## 3. Activar los formularios (FormSubmit)

Los formularios "Lista de correo" y "Solicitud de soporte de TI" envían a `diomedesjpp@hotmail.com` a través de FormSubmit.

1. Con el sitio ya publicado en el dominio, envía el formulario de la lista de correo una vez con un correo tuyo.
2. FormSubmit manda un correo de activación a `diomedesjpp@hotmail.com` (revisa también la carpeta de correo no deseado). Pulsa **Activate Form**.
3. A partir de ahí, cada envío llega a tu bandeja.

## 4. Comprobar

- https://www.infinitysystems.tech carga con el video de fondo.
- Los enlaces del menú llevan a las páginas del sitio, no a Wix.
- En el móvil, el menú de hamburguesa abre y cierra.
- Un envío de prueba de cada formulario llega al correo.
