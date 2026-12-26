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
8. Todo cambio respeta `CLAUDE.md`.

## 3. Qué hace el proceso automático

| Revisión | Cuándo | Qué hace |
|---|---|---|
| HTML y enlaces | Cada envío a `main` | Compila el sitio, valida `panel.html` y `mis-solicitudes.html` (estricto), informa sobre las páginas de Wix y busca enlaces rotos. Rojo si dentro de lo que se publica hay respaldos, bases de datos, claves o documentos internos |
| Pruebas de Python | Cada envío | Ejecuta `tests/` |
| Código (sombrero blanco) | Cada envío | Semgrep: OWASP Top 10, JavaScript, Python y secretos |
| Claves filtradas | Cada envío | Gitleaks revisa todo el historial |
| Librerías | Cada envío | Retire.js revisa `public/` (supabase-js, interact…) |
| Rendimiento | Lunes | Lighthouse en 5 páginas, 3 veces cada una. Mínimo 80 velocidad y 95 en lo demás (velocidad bajada de 90 a 80 el 9/12/2026, aprobado por Diomedes: los estilos de Wix pesan más de 1 MB y no se editan a mano) |
| Cabeceras (sombrero gris) | Lunes | CSP, HSTS, marcos, `no-store` y `noindex` del panel, security.txt, redirecciones a https://www. Además intenta descargar respaldos, `.git`, `.env` y documentos internos (deben dar error), y pide la nota de Mozilla Observatory: rojo por debajo de A, aviso si no es A+ |
| TLS | Lunes | Informe del cifrado (no bloquea) |
| Intrusión pasiva | Lunes | OWASP ZAP observa el sitio sin atacarlo. Las advertencias quedan en el informe; solo detienen el proceso las reglas marcadas FAIL en `.zap/reglas.tsv` |
| Permisos (sombrero negro) | Lunes | Ejecuta `supabase/tests/permisos.sql` contra la base real; se deshace solo |
| Respaldo | Lunes | Esquema y datos de Supabase, cifrados, guardados 30 días |
| Intrusión activa | Solo a mano | OWASP ZAP ataca una **copia de pruebas** (entrada `objetivo_activo`, por ejemplo una vista previa del sitio); si se deja vacía ataca el sitio en vivo y avisa. Llena formularios con datos de prueba |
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
# Mejor contra una copia de pruebas (cambia la dirección por la de la vista previa):
gh workflow run "Mantenimiento automatico" -f escaneo_activo=true -f objetivo_activo=https://direccion-de-la-copia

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

## 7. Falsos positivos revisados

Una revisión estricta también marca cosas que no son problemas. Cada excepción se revisa a mano,
se anota aquí y se configura en el archivo indicado. **Nunca se agrega una excepción sin revisarla.**

| Herramienta | Qué marca | Por qué no es un problema | Dónde se excluye |
|---|---|---|---|
| Gitleaks | Archivos `Inicio _ Prueba_files/` (50 avisos) | Prueba antigua de exportación de Wix; son identificadores internos de Wix, no claves. Ya no existen, solo en el historial | `.gitleaks.toml` |
| Gitleaks | `sb_publishable_…` en `auth.js`, `panel.js` y `cliente.js` | Es la clave **pública** de Supabase, hecha para el navegador. La clave secreta sí se sigue detectando | `.gitleaks.toml` |
| Semgrep | «missing-integrity» en `<link rel="canonical">` | La etiqueta canonical no carga ningún archivo; además la CSP solo permite scripts propios | `mantenimiento.yml` |
| Semgrep | «dynamic-urllib» en `update_news.py` | Solo abre las direcciones fijas de `SOURCES`; nadie de afuera las elige | `mantenimiento.yml` |
| Semgrep | `scripts/wix_export.py` | Herramienta que solo corre en el PC; no se publica | `mantenimiento.yml` |
| Lychee | `https://www.sic.gov.co/` | El sitio del Gobierno tiene la cadena de certificados incompleta; el enlace es correcto | `mantenimiento.yml` |
| axe-core 4.14 (`scripts/accesibilidad.cjs`) | Avisos «por revisar» (`incomplete`): contraste de texto sobre videos e imágenes de fondo, `label-content-name-mismatch` y el enlace «Infinity Systems» del pie (`link-in-text-block`) | axe no puede calcular el contraste encima de un video o una imagen y pide revisarlo a mano; Lighthouse (que mide sobre la página dibujada) da 99–100 en accesibilidad. Solo cuentan como error las violaciones (hoy 0 en 11 páginas, celular y computador, WCAG 2.2 AA). Antes se usaba pa11y-ci, que convertía estos avisos en errores. Se revisan a mano cada trimestre (teclado y NVDA) | `scripts/accesibilidad.cjs` (los lista como «por revisar») |
| Semgrep | `puppeteer-goto-injection` en `scripts/accesibilidad.cjs` | La regla marca todo `goto` con una dirección que no esté escrita fija. El script solo corre en GitHub contra el servidor local de la prueba y antes de abrir cada dirección la compara con una lista cerrada (`http://localhost:8099/<página>.html`); cualquier otra la rechaza | Comentario `nosemgrep` en esa única línea (copiado de TYGUAS, 20/12/2026) |
| CSP / OWASP ZAP | `style-src 'unsafe-inline'` en las páginas públicas | Las páginas exportadas de Wix traen ~60 estilos escritos en el HTML (`style="…"`) y sin ese permiso se desarman; no se pueden editar a mano. Los scripts siguen prohibidos fuera del sitio (`script-src 'self'`), que es lo que frena la inyección de código. El Panel Técnico y «Mis solicitudes» llevan una segunda CSP con `style-src 'self'` | `_headers` |
| OWASP ZAP | «Cross-Origin-Embedder-Policy Header Missing» (COEP) | COEP `require-corp` bloquearía todo recurso de otro dominio sin `Cross-Origin-Resource-Policy`, incluidas las conexiones a Supabase; el sitio no usa funciones que lo necesiten | No se agrega (aviso de ZAP, no bloquea) |

## 8. Primera auditoría (3/12/2026)

Corregido el mismo día:
- Acciones de GitHub fijadas por su huella (SHA) en vez de etiquetas (`@v4`): evita que un tercero cambie el código de una acción sin que nos demos cuenta. Dependabot espera 7 días antes de proponer versiones nuevas.
- `tests/test_update_news.py`: la prueba usaba un titular en inglés que desde el 29/11 ya no tiene tema y se descarta. Se cambió por uno en español y se agregó una prueba de ese descarte.
- `supabase/tests/permisos.sql`: la prueba «Cliente no ve los tiempos objetivo» quedó vieja desde el 28/11 (el cliente los lee para su reloj, a propósito). Ahora comprueba que sí los lee; que no los cambie lo sigue probando otra prueba.
- Informe TLS: la imagen de Docker ya no existía; ahora se descarga testssl.sh 3.2.3.

Pendiente (para trabajar paso a paso):
- ~~Rendimiento por debajo de 90 y SEO de Inicio 92~~: corregido el 9/12/2026 (ver bitácora).
- Advertencias de ZAP para revisar: comodín `https:` en `img-src` de la CSP, falta de `Cross-Origin-Embedder-Policy` y `Access-Control-Allow-Origin` en las páginas.
- Páginas de Wix con HTML inválido (ID duplicados, `<div>` dentro de `<button>`): informe sin bloquear, porque esas páginas no se editan a mano.

## 9. Bitácora

| Fecha | Tarea | Resultado | Acción tomada |
|---|---|---|---|
| 3/12/2026 | Primera ejecución completa | 8 revisiones con fallos | Corregidos los fallos del proceso y las pruebas viejas; quedan rendimiento y advertencias de ZAP (sección 8) |
| 8/12/2026 | Revisión semanal | Falló solo Lighthouse: SEO de Inicio 92 (botón «Más información»); velocidad Soporte 70, Portafolio 86, Nosotros 87 | 9/12/2026: botón → «Conoce quiénes somos»; precarga de fuentes y nota de Soporte en el HTML (quitaban un salto de 57 px y del formulario); video 720p en celular; video y Supabase se bajan después de cargar la página; mínimo de velocidad 80. Medido con compresión: Soporte 94, Portafolio 92, Nosotros 91, Inicio 87–90, SEO 100 |
| 20/12/2026 | Infinity igualado a TYGUAS (pedido del usuario) y revisiones completas a mano | **Todo en verde:** permisos.sql 39 de 39, revisión rápida de la base sin tablas sin RLS ni permisos peligrosos para visitantes, respaldo cifrado, Lighthouse sobre los mínimos, cabeceras, TLS y ZAP sin fallas (9 avisos que no bloquean). Accesibilidad con axe-core 4.14: 0 violaciones en 11 páginas. Dominio: SPF de Brevo agregado; quedan avisos de DMARC `p=none`, sin CAA y sin DNSSEC | Acciones de GitHub al día (checkout 7, setup-node 7, setup-python 7, upload-artifact 7, Gitleaks 3), `npm audit` del paso de optimización, revisión rápida de RLS, revisor de accesibilidad de TYGUAS, COOP `same-origin`, `img-src` solo del propio sitio, CSP estricta en Panel y «Mis solicitudes» y Permissions-Policy sin `interest-cohort`. Google y Microsoft activos para iniciar sesión |
| 20/12/2026 | Registros CAA en Porkbun (los seis de la guía de Cloudflare Pages: `letsencrypt.org`, `pki.goog; cansignhttpexchanges=yes` y `ssl.com`, con `issue` e `issuewild`) | Responden en Google y Cloudflare DNS; el certificado actual es de Google Trust Services (`pki.goog`) | Ninguna. El aviso «sin registro CAA» queda resuelto; siguen DMARC `p=none` (subir a mediados de enero de 2027) y DNSSEC |
| 20/12/2026 | Flujos unificados con la plantilla | Permisos por trabajo (solo «auditoria» y «aviso» crean incidencias), herramientas en versión fija (Semgrep 1.189.0, Retire 6.1.2, html-validate 11.29.0, Supabase CLI 3.6.0, http-server 14.1.1), setup-node 7.2.0 en el complementario, la revisión del dominio omite direcciones provisionales y la de buscadores salta las páginas con `noindex` | Ninguna |
| | | | |
