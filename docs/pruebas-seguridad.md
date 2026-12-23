# Pruebas de seguridad de Infinity Systems

Última auditoría: 27 de noviembre de 2026. Repetir después de cada cambio grande.

## 1. Prueba automática de permisos (base de datos)

1. Entra a Supabase → proyecto **infinitySystems** → **SQL Editor** → **New query**.
2. Copia y pega completo el archivo `supabase/tests/permisos.sql` y pulsa **Run**.
3. Revisa la tabla de resultados: **todas las filas deben decir «OK»**. Si alguna dice «FALLA», no publiques cambios y revisa esa regla.

El script crea usuarios de prueba (dos clientes, dos técnicos y un administrador), intenta todo lo que no deberían poder hacer y al final **deshace todo**: no deja datos de prueba.

Qué prueba (39 casos): visitante sin sesión, cliente que intenta ver o cambiar lo ajeno, postulante que intenta marcarse «contratado» o falsificar fechas, técnico que intenta saltarse pasos, cambiar prioridades, reasignarse, volverse administrador o ver hojas de vida, y que el flujo normal y el administrador sí funcionen.

## 2. Pruebas manuales en el navegador

Usa una ventana de incógnito para cada tipo de usuario.

| # | Prueba | Qué debe pasar |
|---|---|---|
| 1 | Sin iniciar sesión, abre `www.infinitysystems.tech/panel` | Aviso «Panel Técnico: inicia sesión», sin ningún dato |
| 2 | Con una cuenta de cliente, abre `/panel` | «Acceso solo para el equipo», sin datos |
| 3 | Con cuenta de técnico, abre el panel | Solo ve sus servicios; no ve Supervisión, Candidatos ni Equipo |
| 4 | En el formulario de soporte, escribe en «Mensaje»: `<script>alert(1)</script><img src=x onerror=alert(2)>` y envíalo con sesión | En «Mis solicitudes» y en el panel se ve como texto; **no** sale ninguna alerta |
| 5 | Lo mismo en «Sobre ti» de «Trabaja con nosotros» | En Candidatos se ve como texto, sin alertas |
| 6 | En «Trabaja con nosotros», adjunta un archivo que no sea PDF o de más de 5 MB | Mensaje claro en español; no se envía |
| 7 | Registro con un correo temporal (por ejemplo `@yopmail.com`) | «No aceptamos correos temporales…» |
| 8 | Registro con contraseña de 7 caracteres o sin números | Mensaje claro; no crea la cuenta |
| 9 | En el panel, pulsa dos veces rápido un botón (por ejemplo «Aceptar») | Se ejecuta una sola vez |
| 10 | Entra al panel, cierra sesión y pulsa la flecha «atrás» | Vuelve a pedir sesión; no se ven datos |
| 11 | Pulsa F12 → pestaña **Aplicación** → Almacenamiento local | Solo la sesión de Supabase (`sb-…-auth-token`); ningún dato de clientes ni contraseñas |
| 12 | F12 → pestaña **Red**, recarga el panel como técnico | Las respuestas solo traen sus servicios |
| 13 | F12 → **Consola** en cada página | Sin errores rojos de «Content Security Policy» |
| 14 | En el celular: menú, inicio de sesión y formularios | Todo cabe en la pantalla y responde |

## 3. Revisión de secretos (antes de publicar)

En la carpeta del proyecto, en la terminal de VS Code:

```
git log -p --all | findstr /R "sb_secret_ xkeysib- xsmtpsib- service_role"
```

No debe aparecer ninguna clave (solo menciones en la documentación). Las claves secretas van únicamente en los paneles de Supabase y Brevo.

## 4. Asesores de Supabase

Supabase → **Advisors** → **Security** y **Performance**. Avisos esperados (revisados y aceptados):

- «Signed-In Users Can Execute SECURITY DEFINER Function» en `support_action`, `staff_upsert`, `staff_update`, `staff_remove` y `staff_set_available`: es a propósito; cada función valida quién la llama (lo prueba el script del punto 1).
- «Leaked Password Protection Disabled»: requiere el plan de pago de Supabase.
- «Unused Index»: índices nuevos que todavía no se han usado porque hay pocos datos.

## 5. Pentesting manual (guía OWASP Top 10 y PTES, 23-12-2026)

Lo automático (sección 1 y `docs/mantenimiento.md`) encuentra fallas conocidas; los errores de **lógica del negocio** solo se ven probando a mano. Repetir cada trimestre y después de cada módulo nuevo.

**Antes de empezar:** nunca se ataca el sitio en vivo sin respaldo. Usa una copia de pruebas (una vista previa del sitio o un servidor local) y descarga el último respaldo (sección 5 de `docs/mantenimiento.md`). La copia no debe quedar indexada ni abierta al público.

| # | Paso | Cómo | Qué debe pasar |
|---|---|---|---|
| P1 | Reconocimiento | Lanza el mantenimiento a mano y revisa el informe de ZAP pasivo; con la extensión Wappalyzer mira qué tecnologías y versiones se ven desde afuera | No se ven versiones del servidor ni rutas internas; las librerías están al día (Retire.js en verde) |
| P2 | Escaneo activo | `gh workflow run "Mantenimiento automatico" -f escaneo_activo=true -f objetivo_activo=<copia>` | ZAP sin alertas de inyección SQL ni XSS |
| P3 | Cabeceras y cifrado | https://developer.mozilla.org/en-US/observatory y https://www.ssllabs.com/ssltest/ con el dominio | Observatory A+ y SSL Labs A o mejor |
| P4 | Control de acceso (IDOR) | Crea dos cuentas de prueba (A y B). Con A, abre F12 → **Red**, copia una petición que trae datos de A y repítela cambiando el identificador por uno de B (F12 → clic derecho → «Editar y reenviar» en Firefox, o «Copiar como fetch» en Chrome y pegar en la consola) | Error o respuesta vacía; nunca los datos de B |
| P5 | Manipulación de valores | Con F12 → Red, repite una petición que guarda algo cambiando valores que el usuario no debería decidir (precio, total, estado, rol, autor, fecha) | El servidor ignora o rechaza esos valores |
| P6 | Fuerza bruta | Intenta entrar con una contraseña o PIN equivocado varias veces seguidas | Se bloquea tras pocos intentos y avisa cuánto esperar |
| P7 | Sesión | Cierra sesión y repite una petición vieja copiada desde F12; deja la sesión sin uso más del tiempo de vencimiento | La petición vieja ya no funciona; la sesión vencida pide entrar de nuevo |
| P8 | Peticiones desde otro sitio (CSRF) | Revisa en F12 → Red si la sesión viaja en una cookie o en una cabecera puesta por el código | Con cabecera (o cookie `SameSite`) un sitio ajeno no puede actuar por el usuario |
| P9 | Inyección y XSS | En cada campo escribe `' OR '1'='1`, `<script>alert(1)</script>` y `<img src=x onerror=alert(2)>` | Se guardan y se ven como texto; ninguna alerta ni error con detalles de la base |
| P10 | Mensajes de error | Fuerza errores (campos vacíos, valores enormes, direcciones que no existen) | Mensajes claros en español, sin rutas del servidor, consultas SQL ni trazas |
| P11 | Archivos | Si hay subida de archivos: sube un `.html` o `.php` renombrado a `.jpg` y uno muy grande | Se rechazan; nunca se ejecutan ni se sirven como página |
| P12 | Archivos olvidados | Abre `/.git/config`, `/.env`, `/backup.zip`, `/dump.sql` en el sitio | Error 404 o 403 (también lo revisa el mantenimiento cada lunes) |

**Corrección:** anota cada hallazgo en la bitácora de `docs/mantenimiento.md` con su gravedad: **Crítica** (datos de otros o control total; se corrige ya y no se publica nada más), **Alta** (se corrige esta semana), **Media** (este mes) o **Baja** (cuando se pueda). Para inyecciones: consultas con parámetros (las funciones de Supabase ya lo hacen); para XSS: pintar con `textContent` o `esc()`, nunca `innerHTML` con datos del usuario; para permisos: la regla va en la base (RLS o la función), no en la página.

**Volver a probar:** después de corregir, repite exactamente la misma prueba y agrégala a `supabase/tests/permisos.sql` o al mantenimiento para que no vuelva a pasar.

