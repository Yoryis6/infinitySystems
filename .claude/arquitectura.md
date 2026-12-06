# Arquitectura del sistema — Infinity Systems

Resumen corto para orientarse. La fuente completa y obligatoria es `CLAUDE.md` (y su copia `AGENTS.md`); si algo de aquí no coincide, manda `CLAUDE.md`.

## Qué es
Sitio corporativo de una empresa colombiana de servicios tecnológicos (www.infinitysystems.tech), con cuentas de clientes, solicitudes de soporte, Panel Técnico para técnicos aliados (independientes, por ciudad) y administradores.

## Cómo está hecho
- **HTML estático**, sin Next.js, React, Tailwind ni `package.json` (no se migra salvo decisión explícita del usuario).
- Páginas exportadas de Wix (`index`, `nosotros`, `soluciones`, `noticias`, `soporte`, `politicas`) con `scripts/wix_export.py`: **no se editan a mano**.
- Páginas generadas por script: `trabaja-con-nosotros.html` (`scripts/build_trabaja.py`) y `testimonios.html` (`scripts/build_testimonios.py`).
- Páginas propias: `panel.html` (Panel Técnico) y `mis-solicitudes.html` (panel del cliente).
- Código propio en `public/js/` (`infinity.js`, `auth.js`, `panel.js`, `cliente.js`, `reloj.js`, `graficas.js`, `interactions.js`) y estilos en `public/css/` (`site-overrides.css`, `panel.css`, `cliente.css`, `trabaja.css`, `testimonios.css`, `auth.css`).
- Textos propios sobre las páginas de Wix: `scripts/textos_sitio.py` (se aplican sobre `dist/` al publicar).

## Publicación
`bash scripts/build-site.sh` arma `dist/`; Cloudflare Pages publica solo cada envío a `main`. GitHub Actions: `update-news.yml` (noticias diarias) y `mantenimiento.yml` (revisiones automáticas).

## Datos (Supabase)
- Tablas principales: `support_requests` (solicitudes, número `#INF-0001`), `support_status_history`, `support_pauses`, `support_replies`, `support_client_notes`, `support_ratings`, `support_sla_policies`, `staff` (técnicos y administradores), `job_applications`, `tech_alerts`.
- Estados: `pendiente` → `asignado` → `aceptada` → `en_camino` → `en_sitio` → `en_proceso` → `solucionado` → `cerrado`.
- Seguridad: RLS en todas las tablas (`private.is_staff()`, `private.is_admin()`); cambios del técnico solo con `support_action`.
- Funciones del servidor: `supabase/functions/notify-client` y `notify-tech` (correos con Brevo).
- Migraciones en `supabase/migrations/`; pruebas de permisos en `supabase/tests/permisos.sql`.
