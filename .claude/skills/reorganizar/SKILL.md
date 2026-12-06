---
name: reorganizar
description: Guía para reorganizar o limpiar código de Infinity Systems sin romper el sitio, el Panel Técnico ni la publicación.
---

# Reorganizar código sin romper nada

1. **Antes de tocar código**
   - Busca quién usa la función, clase o archivo (`git grep "nombre"`): páginas, `public/js/`, `public/css/`, `scripts/` y `supabase/`.
   - No cambies nombres de columnas o tablas de Supabase, ids de Wix (`comp-…`) ni direcciones públicas (`/panel`, `/mis-solicitudes`, `/portafolio`…) sin actualizar todas sus referencias.
   - Recuerda que `scripts/textos_sitio.py` busca textos exactos: no cambies espacios ni saltos de línea en lo que busca.
2. **Durante el cambio**
   - Cambios pequeños y verificables, uno a la vez.
   - Mantén el HTML estático y JavaScript sin dependencias nuevas (sin Next.js, React, Tailwind ni `npm`).
   - Conserva las clases CSS y el diseño.
3. **Verificación**
   - `bash scripts/build-site.sh` termina sin errores.
   - `python -m unittest discover -s tests` pasa (en Windows, desde la raíz del proyecto).
   - Abre las páginas afectadas en computador y en celular y revisa la consola del navegador.
4. **Entrega**
   - Indica la ruta exacta de cada archivo, si es nuevo o modificado y qué bloque cambió, y entrega el código completo (ver sección 3 de `CLAUDE.md`).
