# Plan de mantenimiento de Infinity Systems

Este documento dice qué se revisa en el sitio, cada cuánto y cómo. Lo automático lo hace
GitHub Actions con `.github/workflows/mantenimiento.yml`; lo manual se anota en la bitácora del final.

## 1. Ficha del sitio

| Parte | Dónde está |
|---|---|
| Dominio | www.infinitysystems.tech, registrado en Porkbun (renovación automática activada) |
| Código | github.com/Yoryis6/infinitySystems (privado). Rama `main` = producción |
| Publicación | Cloudflare Pages: `bash scripts/build-site.sh` → carpeta `dist` |
| Base de datos y cuentas | Supabase, proyecto `infinitySystems` (ref `uxznpobdqueqeturrrmg`) |
| Correos | FormSubmit (formularios) y Brevo (correos de Supabase y avisos) |
| Responsable | Diomedes Padilla |

## 2. Reglas

1. Nunca editar directo en `main` para cambios grandes: rama nueva → solicitud de cambio → revisión → unir.
2. Cada commit dice en español qué cambió y por qué.
3. Antes de una migración en Supabase, ejecutar el respaldo a mano (sección 5).
4. Claves solo en los secretos de Supabase, Brevo y GitHub. En el HTML solo la clave pública («anon»).
5. Toda tabla nueva lleva RLS y se agrega su prueba en `supabase/tests/permisos.sql`.
6. Si se agrega un servicio externo, se suma a la CSP de `_headers`.
7. Si una publicación falla, se vuelve a la anterior en Cloudflare Pages (Deployments → la anterior → Rollback).
8. Todo cambio respeta `AGENTS.md`.

## 3. Qué hace el proceso automático

| Revisión | Cuándo | Qué hace |
|---|---|---|
| HTML y enlaces | Cada envío a `main` | Compila el sitio, valida `panel.html` y `mis-solicitudes.html` (estricto), informa sobre las páginas de Wix y busca enlaces rotos |
| Pruebas de Python | Cada envío | Ejecuta `tests/` |
| Código (sombrero blanco) | Cada envío | Semgrep: OWASP Top 10, JavaScript, Python y secretos |
| Claves filtradas | Cada envío | Gitleaks revisa todo el historial |
| Librerías | Cada envío | Retire.js revisa `public/` (supabase-js, interact…) |
| Rendimiento | Lunes | Lighthouse en 5 páginas, 3 veces cada una. Mínimo 90 velocidad y 95 en lo demás |
| Cabeceras (sombrero gris) | Lunes | CSP, HSTS, marcos, `no-store` y `noindex` del panel, security.txt, redirecciones a https://www |
| TLS | Lunes | Informe del cifrado (no bloquea) |
| Intrusión pasiva | Lunes | OWASP ZAP observa el sitio sin atacarlo |
| Permisos (sombrero negro) | Lunes | Ejecuta `supabase/tests/permisos.sql` contra la base real; se deshace solo |
| Respaldo | Lunes | Esquema y datos de Supabase, cifrados, guardados 30 días |
| Intrusión activa | Solo a mano | OWASP ZAP ataca el sitio (llena formularios con datos de prueba) |
| Auditoría | Siempre | Resumen de todo; si algo falla en lunes o a mano, abre una incidencia |

## 4. Configuración (una sola vez)

En PowerShell, dentro de la carpeta del proyecto:

```powershell
winget install --id GitHub.cli -e
gh auth login
gh variable set SITIO_URL --body "https://www.infinitysystems.tech"
gh secret set SUPABASE_DB_URL
gh secret set RESPALDO_CLAVE
```

- `SUPABASE_DB_URL`: en Supabase → botón **Connect** → cadena **Session pooler** (no la directa:
  los servidores de GitHub no tienen IPv6). Reemplaza `[YOUR-PASSWORD]` por la contraseña de la base.
- `RESPALDO_CLAVE`: una frase larga inventada por ti. Guárdala en tu gestor de contraseñas:
  sin ella no se pueden abrir los respaldos.

## 5. Comandos del día a día

```powershell
# Ejecutar todo ahora (incluye sitio en vivo, permisos y respaldo)
gh workflow run "Mantenimiento automatico"

# Ataque simulado completo (mensual, en horas de poco tráfico)
gh workflow run "Mantenimiento automatico" -f escaneo_activo=true

# Ver las últimas ejecuciones y abrir la más reciente
gh run list --workflow "Mantenimiento automatico" --limit 5
gh run view --web

# Ver incidencias abiertas por la auditoría
gh issue list

# Descargar y abrir un respaldo (pide la RESPALDO_CLAVE)
gh run download --name respaldo-NUMERO
gpg -d respaldo.tar.gz.gpg > respaldo.tar.gz
tar -xzf respaldo.tar.gz
```

Después de un ataque simulado, borra en Supabase los registros de prueba que haya creado ZAP.

## 6. Tareas manuales

| Frecuencia | Tarea |
|---|---|
| Semanal | Revisar incidencias abiertas por la auditoría y corregirlas |
| Semanal | Revisar solicitudes de soporte, candidatos y testimonios nuevos |
| Mensual | Ataque simulado completo (sección 5) y limpieza de datos de prueba |
| Mensual | Supabase → Advisors → Security y Performance (avisos esperados en `docs/pruebas-seguridad.md`) |
| Mensual | Unir las solicitudes de cambio de Dependabot |
| Mensual | Descargar un respaldo y guardarlo fuera de GitHub (disco externo o nube personal) |
| Mensual | Autenticación en dos pasos activa en GitHub, Cloudflare, Supabase, Porkbun, Brevo y correo |
| Trimestral | Pruebas manuales en el navegador de `docs/pruebas-seguridad.md` (las 14) |
| Trimestral | Restaurar un respaldo en un proyecto de prueba de Supabase para confirmar que sirve |
| Trimestral | Revisar colaboradores del repositorio y miembros de cada cuenta; cambiar contraseñas críticas |
| Trimestral | Revisar registros de autenticación de Supabase en busca de actividad rara |
| Anual | Confirmar renovación del dominio en Porkbun |
| Anual | Cambiar la fecha `Expires` de `.well-known/security.txt` (vence el 1/12/2027) |
| Anual | Revisar política de privacidad y tratamiento de datos (Ley 1581 de 2012) |

## 7. Bitácora

| Fecha | Tarea | Resultado | Acción tomada |
|---|---|---|---|
| | | | |
