#!/usr/bin/env bash
# Prepara la carpeta dist/ que publica Cloudflare Pages (o Netlify).
# Solo copia lo que forma parte del sitio: páginas, public/ y archivos de configuración web.
# Configuración en Cloudflare Pages: Build command = "bash scripts/build-site.sh", Output = "dist".
set -euo pipefail

cd "$(dirname "$0")/.."

# «Trabaja con nosotros» se arma a partir de politicas.html (mismo encabezado y pie).
# Si no hay Python, se usa la versión ya guardada en el repositorio.
if command -v python3 >/dev/null 2>&1; then
  python3 scripts/build_trabaja.py || echo "Aviso: no se pudo regenerar trabaja-con-nosotros.html; se usa la guardada."
  python3 scripts/build_testimonios.py || echo "Aviso: no se pudo regenerar testimonios.html; se usa la guardada."
fi

rm -rf dist
mkdir -p dist

cp index.html nosotros.html soluciones.html noticias.html soporte.html politicas.html trabaja-con-nosotros.html testimonios.html panel.html mis-solicitudes.html 404.html dist/
cp _headers _redirects robots.txt sitemap.xml dist/

# Contacto para reportar fallas de seguridad (www.infinitysystems.tech/.well-known/security.txt).
cp -R .well-known dist/.well-known

# Textos y botones propios sobre las páginas de Wix (ver scripts/textos_sitio.py).
if command -v python3 >/dev/null 2>&1; then
  python3 scripts/textos_sitio.py dist || echo "Aviso: no se pudieron aplicar los textos propios."
fi
cp -R public dist/public
python3 scripts/seo.py dist

# Canonicas, mapa del sitio y enlaces con la direccion corta (ver scripts/seo.py).
python3 scripts/seo.py dist

# Huella de versión en estilos y scripts propios (ver scripts/versionar.py).
if command -v python3 >/dev/null 2>&1; then
  python3 scripts/versionar.py dist || echo "Aviso: no se pudieron poner las huellas de versión."
fi

# Páginas de Wix más livianas (ver scripts/optimizar/optimizar.mjs): quita de cada página el
# CSS de Wix que no usa y comprime su HTML. Trabaja solo sobre dist/. Si no hay Node o falla
# la instalación, se publica igual, sin optimizar.
if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1; then
  if npm ci --prefix scripts/optimizar --no-audit --no-fund --silent; then
    node scripts/optimizar/optimizar.mjs dist || echo "Aviso: no se pudieron optimizar las páginas; se publican sin optimizar."
  else
    echo "Aviso: no se pudieron instalar las herramientas de optimización; se publica sin optimizar."
  fi
else
  echo "Aviso: no hay Node; las páginas se publican sin optimizar."
fi

# Ningún archivo puede pasar de 25 MiB en Cloudflare Pages.
too_big=$(find dist -type f -size +24M -print)
if [ -n "$too_big" ]; then
  echo "Archivos demasiado grandes para Cloudflare Pages:" >&2
  echo "$too_big" >&2
  exit 1
fi

echo "Sitio listo en dist/ ($(find dist -type f | wc -l) archivos, $(du -sh dist | cut -f1))"
