#!/usr/bin/env bash
# Prepara la carpeta dist/ que publica Cloudflare Pages (o Netlify).
# Solo copia lo que forma parte del sitio: páginas, public/ y archivos de configuración web.
# Configuración en Cloudflare Pages: Build command = "bash scripts/build-site.sh", Output = "dist".
set -euo pipefail

cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist

cp index.html nosotros.html soluciones.html noticias.html soporte.html politicas.html panel.html 404.html dist/
cp _headers robots.txt sitemap.xml dist/
cp -R public dist/public

# Ningún archivo puede pasar de 25 MiB en Cloudflare Pages.
too_big=$(find dist -type f -size +24M -print)
if [ -n "$too_big" ]; then
  echo "Archivos demasiado grandes para Cloudflare Pages:" >&2
  echo "$too_big" >&2
  exit 1
fi

echo "Sitio listo en dist/ ($(find dist -type f | wc -l) archivos, $(du -sh dist | cut -f1))"
