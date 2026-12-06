---
name: publicar
description: Lista de verificación antes de enviar cambios a main, que Cloudflare Pages publica solo en www.infinitysystems.tech.
---

# Antes de publicar en www.infinitysystems.tech

Cada envío a `main` se publica solo, así que revisa esto antes:

1. **Al día con el repositorio:** `git pull --rebase` (el asistente también sube cambios).
2. **Compilación limpia:** `bash scripts/build-site.sh` sin errores ni avisos nuevos («Aviso: no se pudieron aplicar los textos propios» indica que Wix cambió un texto que busca `textos_sitio.py`).
3. **Pruebas:** `python -m unittest discover -s tests`.
4. **Base de datos (si hubo migración):** aplicada en Supabase, con su prueba en `supabase/tests/permisos.sql`, y sin avisos nuevos en el asesor de seguridad.
5. **Pruebas a mano en el sitio publicado:**
   - Enviar una solicitud desde Soporte sin cuenta y con cuenta (debe salir el número `#INF-…`).
   - En el Panel Técnico, como técnico, cambiar el estado de un servicio; como administrador, ver Supervisión.
   - En «Mis solicitudes», ver el reloj y el avance en vivo.
   - Revisar Inicio en el celular.
6. **Después de publicar:** revisar en GitHub que `mantenimiento.yml` terminó en verde.
7. **Nunca** subir `.env`, claves ni contraseñas (Gitleaks las detecta y falla la revisión).
