# Runbook Operativo — Infinity Systems

## 1. Diagnóstico rápido si fallan los formularios o el login
1. Verificar estado del proyecto en el panel de **Supabase** (que no esté pausado por inactividad).
2. Revisar en las variables de entorno que `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` coincidan con el proyecto activo.
3. Abrir la consola del navegador (`F12` → pestaña **Console** y **Network**) y revisar si las peticiones a Supabase devuelven `401` (sesión expirada) o `403` (bloqueo por política RLS).

## 2. Despliegue de cambios
1. Ejecutar `npm run build` en la terminal de VS Code (`Ctrl + ñ`).
2. Confirmar que no existan errores de compilación.
3. Subir cambios al repositorio (`git add .`, `git commit -m "..."`, `git push`) para disparar el despliegue automático.