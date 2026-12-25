# Ficha de posicionamiento: Infinity Systems

Resumen de `CLAUDE.md` para la skill `seo`. Si algo no coincide, manda `CLAUDE.md`; corrige esta ficha.

- **Etapa:** publicado
- **Dirección oficial:** https://www.infinitysystems.tech (el dominio sin `www` redirige aquí)
- **Público:** hogares, profesionales independientes, emprendedores y pequeñas y medianas empresas en Colombia
- **Acción principal:** por definir con el usuario; hoy, el formulario «Solicitud de soporte de TI»
- **Zona e idioma:** Colombia, español. Solo hay un idioma: `hreflang` no aplica
- **Páginas privadas (nunca en buscadores):** `/panel` y `/mis-solicitudes`
- **Compilar y revisar:** `bash scripts/build-site.sh`, salida `dist`
- **Datos disponibles:** Search Console: por confirmar con el usuario.

## Límites propios de este proyecto
- Las páginas se exportan de Wix: no se editan a mano. Se cambian `scripts/wix_export.py`, `textos_sitio.py` o el archivo de ajustes que corresponda y se vuelve a generar.
- `404.html` no se modifica (decisión del usuario, 28/11/2026).
- No migrar a Next.js, React ni Tailwind.
- Revisar siempre `dist/`, no los `.html` de la raíz: al compilar, `scripts/seo.py` quita el `.html` de canónicas, enlaces y mapa del sitio, y `textos_sitio.py` cambia textos. Que la raíz tenga `.html` no es un error.
- Cifras publicadas: solo las reales de `CIFRAS` en `textos_sitio.py`.
- Trabaja con técnicos independientes por ciudad: no declarar sedes que no existen.
- Las noticias se actualizan solas cada día: no sirven como contenido original.

## Por dónde empezar
- `/seo datos-estructurados`: hecho el 25/12/2026 (`Organization` y `WebSite` en Inicio, desde `datos_estructurados` en `textos_sitio.py`; ver `docs/seo/bitacora.md`).
- `/seo diagnostico` cuando haya datos de Search Console.
