---
name: revision-codigo
description: Revisión de seguridad, reglas del proyecto y calidad antes de aprobar o publicar cambios en Infinity Systems.
---

# Revisión de código — Infinity Systems

Revisa los archivos nuevos o cambiados (`git diff` y `git status`) en este orden:

1. **Archivos que no se tocan a mano**
   - Ningún cambio directo en las páginas de Wix, en `public/css/wix-*.css`, en `trabaja-con-nosotros.html`, `testimonios.html`, `404.html` ni en `dist/`.
   - Los textos nuevos sobre páginas de Wix van en `scripts/textos_sitio.py`; el diseño, en `public/css/site-overrides.css` con el prefijo `#main_MF` y comentario que explique el porqué.
2. **Seguridad y Supabase**
   - En el navegador solo la clave pública («anon» o «publishable»); nunca `service_role` ni claves de Brevo u otros servicios.
   - Toda tabla nueva tiene RLS y su prueba en `supabase/tests/permisos.sql`.
   - Las migraciones ya aplicadas no se cambian: se crea una nueva.
   - Si se agrega un servicio externo, debe sumarse a la CSP de `_headers`.
   - En JavaScript, el texto que viene de usuarios o de la base de datos se pinta con `textContent`, nunca con `innerHTML`.
3. **Flujo de solicitudes**
   - Los estados siguen el orden de `CLAUDE.md` y los cambios del técnico pasan por `support_action`.
   - El tipo de falla solo lo cambia el cliente (`client_set_fault_type`).
4. **Interfaz**
   - Todos los textos visibles en español, sin palabras en inglés.
   - Paleta del proyecto (naranja `#FF6044` en llamadas a la acción, azul `#1E9BFF` solo en detalles).
   - Se ve bien en computador y en celular (por debajo de 1024px).
5. **Documentación**
   - `CLAUDE.md` describe el cambio y `AGENTS.md` quedó igual (ver la orden de sincronización en `CLAUDE.md`).
   - Si se creó un CSS o JS propio, está en la lista `PROPIOS` de `scripts/versionar.py`.
6. **Reporte final**
   - Primero los errores graves, luego las mejoras, cada uno con ruta del archivo y número de línea, en español sencillo.
