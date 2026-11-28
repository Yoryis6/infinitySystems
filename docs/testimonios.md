# Testimonios de clientes — seguimiento

Este archivo lleva el estado de los testimonios que llegan por el formulario de Google
«Tu experiencia con Infinity Systems». Lo actualiza una tarea programada cada 3 horas
(y el asistente cuando el usuario dice «revisa los testimonios»).

- **Hoja de respuestas:** «Respuestas - Testimonios Infinity Systems»
  (Google Sheets, id `1gnRPJMOplmgR2t7VuJOeAG0ccBmzPneGpX3t0mkMOYY`, pestaña
  «Respuestas de formulario 1»). Es privada: se lee con el conector de Google Sheets.
- **Columnas:** Marca temporal · Nombre completo · Ciudad · Empresa y cargo · Problema ·
  Atención · Cómo quedó · ¿Nos recomendarías? · Calificación (1–5) · Cómo aparecer ·
  Autorización.

## Reglas

1. Solo se publica si la columna «Autorización» trae el texto de autorización y
   «Cómo quieres que aparezca tu nombre» **no** es «No publicar mi testimonio».
2. El testimonio se arma **solo con las palabras del cliente**: se une lo que respondió
   y se corrige ortografía y puntuación. No se agrega nada que no haya dicho.
3. El nombre se muestra como lo eligió: completo, o nombre + inicial del apellido.
4. Quien eligió «No publicar» se cuenta, pero su nombre y respuestas **no** se copian
   aquí (datos personales; Ley 1581 de 2012).
5. Nada se publica en el sitio sin que el usuario (Diomedes) lo confirme.
6. La sección de testimonios se arma cuando haya **al menos 3** listos para publicar.

## Estado

Última revisión: 28/11/2026, 4:30 p. m. (Bogotá) · Filas revisadas en la hoja: 1

| # | Cliente | Ciudad | Calificación | Fuente | Estado |
|---|---|---|---|---|---|
| 1 | Franklin Camacho Cano | Barranquilla | 5/5 | Formulario, 28/11/2026 16:05 | ✅ Listo para publicar |
| 2 | María Cervantes | Bogotá | — | WhatsApp | ⏳ Falta su autorización por el formulario |

No publicar (solo conteo): 0

### Textos listos

**Franklin Camacho Cano — Barranquilla — 5/5**

> Tenía el computador muy lento. La atención fue excelente y todo quedó excelente
> después del servicio. Sí los recomiendo, porque tienen un buen servicio.

**María Cervantes — Bogotá** (pendiente de autorización; texto propuesto a partir de
su respuesta por WhatsApp)

> Mi computador estaba muy lento al encender y tenía un disco mecánico. La
> comunicación fue muy clara al exponer mi dificultad y me prestaron una atención
> oportuna. Muy buena explicación: saben guiar y me ayudaron mucho con el problema.
> Por supuesto lo recomendaría; son muy dedicados a solucionar y a escuchar al cliente.
