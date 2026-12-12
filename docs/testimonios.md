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
5. **Publicación automática** (aprobada por Diomedes el 28/11/2026): todo testimonio que
   cumpla la regla 1 se agrega a `public/data/testimonios.json` (nombre como lo eligió,
   ciudad, calificación y texto) y se publica solo al subirlo a main.
6. La sección «Lo que dicen nuestros clientes» (Inicio, dentro de «Cómo funciona») solo
   aparece cuando el archivo tiene **al menos 3** testimonios (`minimo_para_mostrar`).
7. Si un cliente pide que retiren su testimonio, se borra de `testimonios.json` y se
   marca aquí como «Retirado a pedido del cliente».

## Estado

Última revisión: 11/12/2026, 7:31 p. m. (Bogotá) · Filas revisadas en la hoja: 9

| # | Cliente | Ciudad | Calificación | Fuente | Estado |
|---|---|---|---|---|---|
| 1 | Franklin Camacho Cano | Barranquilla | 5/5 | Formulario, 28/11/2026 16:05 | ✅ Publicado en `public/data/testimonios.json` |
| 2 | María I. (eligió nombre e inicial) | Bogotá | 5/5 | Formulario, 28/11/2026 16:33 | ✅ Publicado en `public/data/testimonios.json` |
| 3 | María Cervantes | Bogotá | 5/5 (indicada por Diomedes) | WhatsApp; autorización y texto confirmados a Diomedes el 28/11/2026 | ✅ Publicado (primera de la lista) |
| 4 | Guillermo C. (eligió nombre e inicial) | Bogotá | 5/5 | Formulario, 28/11/2026 20:52 | ✅ Publicado en `public/data/testimonios.json` |
| 5 | Carlos David Soto Camacho | Medellín | 5/5 | Formulario, 28/11/2026 21:33 | ✅ Publicado en `public/data/testimonios.json` |
| 6 | Yesid Navas | Barranquilla | 5/5 | Formulario, 29/11/2026 9:00 | ✅ Publicado (aprobado por Diomedes el 29/11/2026). Se usaron solo sus frases propias: las de «problema» y «recomendación» eran copia literal del testimonio de María I. y se dejaron fuera para no repetir texto |
| 7 | Karen B. (eligió nombre e inicial) | Barranquilla | 5/5 | Formulario, 29/11/2026 18:25 | ✅ Publicado en `public/data/testimonios.json` |
| 8 | Sabina R. (eligió nombre e inicial) | Boston, MA | 5/5 | Formulario, 29/11/2026 21:58 | ✅ Publicado en `public/data/testimonios.json` |
| 9 | María B. (eligió nombre e inicial) | Bogotá | 5/5 | Formulario, 11/12/2026 18:04 | ✅ Publicado en `public/data/testimonios.json` |

Respuesta de «Luis Camacho Cano» (28/11/2026 21:38): **borrada de la hoja a pedido de Diomedes** (le pidió volver a llenar el formulario); no se publicó. Si llega una nueva, se revisa como cualquier otra.

No publicar (solo conteo): 1

### Textos listos

**María B. — Bogotá — 5/5** (en el formulario: «María E. Silva Beltrán», ciudad «Bogotá D.C», eligió «Solo nombre e inicial del apellido»)

> Daño en la fuente de poder, lentitud en el sistema, sistema operativo y Office
> desactualizados. Mucho compromiso, respuestas claras, trato respetuoso, servicio ágil,
> eficiente y efectivo. Funcionamiento y desempeño óptimo. Por supuesto que sí, teniendo
> en cuenta el alto grado de compromiso con el trabajo, la honestidad y el
> profesionalismo.

**Sabina R. — Boston, MA — 5/5** (en el formulario: «Sabina Rincon», eligió «Solo nombre e inicial del apellido»)

> Requería reseteo y actualizar el sistema operativo. Súper bien, muy profesional:
> revisó e hizo su diagnóstico, asesoró y pronta respuesta. Me quedaron funcionando mis
> portátiles muy bien. Claro que sí, se ve que tiene mucha experiencia y es muy
> profesional.

**Karen B. — Barranquilla — 5/5** (en el formulario: «karen barrioas», eligió «Solo nombre e inicial del apellido»)

> Mi PC está lento y se quedaba a la hora de pasar de una página a la otra. La atención
> fue excelente: muy atento. Quedó funcionando a la perfección. Sí, claro, los
> recomendaría por su pronta respuesta y buen servicio.

**Yesid Navas — Barranquilla — 5/5**

> Excelente servicio, muy bueno y con rápida solución. Mi equipo quedó funcionando a la
> perfección. Por supuesto los recomendaría.

**Guillermo C. — Bogotá — 5/5** (en el formulario: «Guillermo Cervantes Vargas», eligió «Solo nombre e inicial del apellido»)

> Mi PC no tenía corriente aun estando conectado. La atención fue muy oportuna: me
> atendieron en menos de 24 horas y me brindaron una solución eficaz. Quedó funcionando
> por completo, con todas las capacidades normales del equipo. Recomiendo esta empresa
> por su profesionalismo y su oportuna atención.

**Carlos David Soto Camacho — Medellín — 5/5**

> Tenía el PC lento, sin espacio y sin memoria. La atención fue excelente, inmediata y
> personalizada. El computador quedó excelente, trabajando como nuevo. Sí los
> recomiendo: excelente servicio.

**Franklin Camacho Cano — Barranquilla — 5/5**

> Tenía el computador muy lento. La atención fue excelente y todo quedó excelente
> después del servicio. Sí los recomiendo, porque tienen un buen servicio.

**María I. — Bogotá — 5/5** (en el formulario escribió «María iluminada» y eligió «Solo nombre e inicial del apellido»; el 28/11/2026 confirmó a Diomedes que quiso decir «dedicados» y el corrector le puso «delicados»: no volver a cambiarlo)

> La imagen al encender el monitor se tornaba oscura, no muy visible. La atención fue
> muy buena: explican detalladamente el daño para uno poder entender. Quedó resuelto y
> quedé satisfecha. Por supuesto los recomendaría; son muy dedicados.

**María Cervantes — Bogotá** (autorizó por WhatsApp y aprobó este texto; Diomedes lo
confirmó el 28/11/2026. Va primera en la lista porque fue el primer testimonio)

> Mi computador estaba muy lento al encender y tenía un disco mecánico. La
> comunicación fue muy clara al exponer mi dificultad y me prestaron una atención
> oportuna. Muy buena explicación: saben guiar y me ayudaron mucho con el problema.
> Por supuesto lo recomendaría; son muy dedicados a solucionar y a escuchar al cliente.

## Rotación en Inicio

Desde el 29/11/2026 Inicio muestra 3 testimonios por semana, revueltos al azar (cambia el lunes a las 00:00 de Colombia). Ninguno se repite hasta que hayan salido todos; luego empieza otra vuelta con otro orden. Todo testimonio que se publique en `public/data/testimonios.json` entra solo a la rotación; la página Testimonios muestra siempre todos.
