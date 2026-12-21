# Mantenimiento complementario

Complemento del plan de `docs/mantenimiento.md`, según la «Guía de pruebas y mantenimiento de
sitios web» del 2026-12-20. No cambia `mantenimiento.yml`: agrega
`.github/workflows/mantenimiento-complementario.yml` y las tareas manuales que faltaban.

**Meta:** Lighthouse en 100 en las cuatro categorías (los mínimos de `lighthouserc.json` son el piso
que no se puede bajar; se suben a medida que el sitio mejora), cero errores de accesibilidad,
cero vulnerabilidades altas, nota A o A+ en cabeceras y TLS, y respaldo comprobado.

## 1. Qué agrega el proceso automático

| Revisión | Cuándo | Qué hace |
|---|---|---|
| Accesibilidad | Cada envío a `main` | axe-core (WCAG 2.2 AA, `scripts/accesibilidad.cjs`) en cada página del sitio compilado, celular y computador |
| Buscadores | Cada envío a `main` | `lang="es"`, título, descripción, `viewport` y dirección canónica en cada página pública; `robots.txt` y `sitemap.xml` con la dirección oficial |
| Pruebas de JavaScript | Cada envío a `main` | `npm test`, si `package.json` tiene ese script |
| Dominio | Lunes | Certificado con más de 21 días, vencimiento del dominio, SPF, DMARC, CAA, DNSSEC y dirección provisional redirigida |
| Vigilancia | Todos los días | El sitio responde 200 y Supabase recibe actividad para que el plan gratis no lo pause |
| Aviso | Si algo falla | Abre una incidencia en GitHub (una sola abierta; las siguientes fallas se suman como comentario) |

## 2. Configuración (una sola vez, en PowerShell dentro de la carpeta del proyecto)

Valores de este proyecto (`SITIO_URL` ya existe desde el 3/12/2026):

```powershell
gh variable set PAGINAS_PRIVADAS --body "panel mis-solicitudes"
gh variable set SITIO_PROVISIONAL --body "https://infinitysystems.pages.dev"
gh variable set SUPABASE_URL --body "https://uxznpobdqueqeturrrmg.supabase.co"
gh variable set SUPABASE_PUBLICA --body "sb_publishable_KPDPdPve0FSTFOkhrhn1Ug_li2Ip57m"
gh workflow run "Mantenimiento complementario"
```

- `SUPABASE_PUBLICA` es la clave pública (la misma que ya va en `auth.js`); nunca la `sb_secret_`.
- `PAGINAS_PRIVADAS`: el Panel Técnico y «Mis solicitudes» no llevan descripción ni dirección
  canónica porque no deben salir en buscadores (`noindex`).
- `SITIO_PROVISIONAL`: desde el 20/12/2026 `_headers` le pone `X-Robots-Tag: noindex` a
  `infinitysystems.pages.dev` y a sus vistas previas, para que Google no las tome como copia.
- Si accesibilidad falla por errores que se están corrigiendo, se puede tolerar un número
  temporal con `gh variable set A11Y_MAX_ERRORES --body "5"` y bajarlo a 0 al terminar.

**Accesibilidad (20/12/2026):** igual que TYGUAS, se usa axe-core 4.14 directo
(`scripts/accesibilidad.cjs`, WCAG 2.2 AA completo, en celular y computador y con «reducir
movimiento» para que se revisen también las secciones que aparecen al bajar). Solo las violaciones
hacen fallar la revisión; lo que axe no puede medir solo («por revisar»: sobre todo contraste de
texto encima de videos e imágenes de fondo) se lista como aviso. Ver «Falsos positivos» en
`docs/mantenimiento.md`. Primera revisión: 11 de 11 páginas en 0 violaciones.

## 3. Registros de correo del dominio

**Este dominio sí envía correos** (Brevo: verificación de cuentas, recuperar contraseña, avisos a
clientes y técnicos). **No usar** `v=spf1 -all` ni `p=reject` sin más: bloquearían esos correos.

| Nombre | Tipo | Contenido |
|---|---|---|
| `@` | TXT | `v=spf1 include:spf.brevo.com ~all` (confirmar el valor exacto en Brevo → Remitentes, dominios e IP dedicadas → Dominios) |
| `_dmarc` | TXT | Hoy `v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com`. Subir a `p=quarantine` (manteniendo `rua`) después de 2–4 semanas de informes sin fallas de Brevo |

Se cambian en Porkbun (DNS del dominio). Si se agrega otro servicio que envíe correos con el
dominio, se suma su `include:` al mismo registro SPF (solo puede haber uno).

## 4. Tareas manuales nuevas

| Frecuencia | Tarea |
|---|---|
| Una vez | Monitor externo gratis (UptimeRobot o Better Stack) cada 5 minutos, con aviso al correo |
| Una vez | Enviar `sitemap.xml` a Google Search Console |
| Mensual | Google Search Console: páginas indexadas y errores de rastreo |
| Mensual | securityheaders.com y SSL Labs: nota A o A+ |
| Trimestral | Recorrer el sitio solo con teclado y con NVDA (lector de pantalla) |
| Trimestral | Revisar la lista de Ley 1581 (sección 5) |
| Anual | Actualizar versiones mayores (Node, librerías) |

## 5. Datos personales (Ley 1581 de 2012), si el sitio recoge datos

- [ ] Política de tratamiento de datos publicada y enlazada en cada formulario
- [ ] Casilla de autorización expresa, sin marcar por defecto
- [ ] Autorización del acudiente cuando hay menores de edad
- [ ] Solo se piden los datos necesarios
- [ ] Canal para consultar, corregir o borrar datos
- [ ] Aviso de cookies si hay analítica o publicidad con cookies
- [ ] Plan para avisar a la SIC y a los afectados si hay una filtración
