# Decisión 001: sitio estático con Supabase para cuentas, solicitudes y paneles

- **Estado:** aceptada (vigente desde noviembre de 2026; reescrita el 5/12/2026 para que coincida con el proyecto real).
- **Contexto:** Infinity Systems necesita un sitio público para captar clientes y, detrás, cuentas de clientes, un panel para técnicos aliados por ciudad y un administrador, sin mantener un servidor propio.
- **Decisión:**
  - El sitio sigue siendo **HTML estático** (páginas exportadas de Wix más páginas propias como `panel.html` y `mis-solicitudes.html`), publicado en Cloudflare Pages. **No** se usa Next.js, React ni Tailwind salvo decisión explícita del usuario.
  - **Supabase** guarda las cuentas, las solicitudes y los paneles. Los permisos se controlan en la base con RLS: `private.is_staff()` y `private.is_admin()` sobre la tabla `staff` (roles `tecnico` y `admin`).
  - Las solicitudes viven en `support_requests` (número `#INF-0001`), con el flujo `pendiente → asignado → aceptada → en_camino → en_sitio → en_proceso → solucionado → cerrado`. Todo cambio del técnico pasa por la función `support_action`.
- **Consecuencias:**
  - Cada técnico solo ve y cambia los servicios asignados a él; el cliente solo ve los suyos; el administrador ve todo.
  - El navegador usa solo la clave pública de Supabase; la seguridad real está en RLS y se prueba con `supabase/tests/permisos.sql`.
  - El detalle completo y actualizado está en `CLAUDE.md` (sección 2).
