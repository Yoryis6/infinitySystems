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
