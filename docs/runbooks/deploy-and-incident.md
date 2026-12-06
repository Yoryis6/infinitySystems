# Guía rápida de operación — Infinity Systems

## 1. Si fallan los formularios o el inicio de sesión
1. Revisar en Supabase que el proyecto `infinitySystems` esté activo (no pausado).
2. Abrir el sitio, pulsar `F12` → pestañas **Consola** y **Red**, y repetir la acción:
   - `401`: la sesión venció; cerrar sesión y volver a entrar.
   - `403` o «row-level security»: una regla RLS lo bloquea; revisar con `supabase/tests/permisos.sql`.
   - Error de «Content Security Policy»: un servicio externo nuevo no está en la CSP de `_headers`.
3. Si FormSubmit no envía el correo, recordar que a veces tarda hasta ~45 s; con sesión, la solicitud igual queda guardada y se ve en el Panel Técnico.

## 2. Publicar cambios
1. `git pull` (el asistente también sube cambios).
2. `bash scripts/build-site.sh` y confirmar que termina sin errores ni avisos nuevos.
3. `git add -A`, `git commit -m "qué cambió y por qué"` y `git push`. Cloudflare Pages publica solo en unos 2 minutos.
4. Revisar en GitHub (pestaña Actions) que el «Mantenimiento automatico» termine en verde.

## 3. Si una publicación sale mal
En Cloudflare Pages → proyecto → Deployments → la publicación anterior → **Rollback**. Luego corregir con calma y volver a publicar.

La lista completa de revisiones está en `docs/mantenimiento.md` y en la habilidad `/publicar` de Claude Code.
