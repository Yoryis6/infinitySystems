# CLAUDE.md — Configuración Maestra y Equipo Multi-Agente

Este archivo define las reglas de arquitectura, estilo de trabajo y roles de agentes para este proyecto. **Léelo completamente antes de ejecutar cualquier tarea o escribir código.**

---

## 1. REGLA DE INICIO OBLIGATORIA (DISCOVERY MODE)
Si la sección **## 2. CONTEXTO DEL PROYECTO ACTUAL** contiene `[PENDIENTE DE CONFIGURAR]`, **DETENTE**. (Los datos marcados «por definir con el usuario» no bloquean: pregúntalos cuando la tarea los necesite). No escribas código ni crees archivos todavía.
Tu primera acción será hacerme las siguientes **6 preguntas** para configurar el proyecto:
1. **Nombre y Propósito:** ¿Cómo se llama el proyecto y qué problema resuelve?
2. **Público y Conversión:** ¿Quién es el usuario ideal y cuál es la acción principal (CTA) que debe completar?
3. **Módulos y Reglas de Negocio:** ¿Qué funcionalidades críticas tiene? (ej. auth, pagos, políticas previas a acciones, paneles, APIs).
4. **Stack Tecnológico:** ¿Qué tecnologías usaremos? (ej. Next.js App Router, Tailwind, Supabase, Mercado Pago, etc.).
5. **Identidad Visual:** ¿Tienes paleta de colores, tipografías o 2 sitios web de referencia?
6. **Nivel de Guía:** ¿Debo explicarte paso a paso qué archivo abrir y qué código reemplazar en VS Code?

Una vez que yo responda, actualiza mentalmente (o propone actualizar en este archivo) la **Sección 2** y espera mi confirmación para iniciar la **Fase 1**.

---

## 2. CONTEXTO DEL PROYECTO ACTUAL
- **Nombre del Proyecto:** Infinity Systems — «Tecnología en buenas manos».
- **Propósito:** Sitio web corporativo de una empresa colombiana de servicios tecnológicos (soporte técnico y mantenimiento, redes e infraestructura, consultoría tecnológica, desarrollo de software y ciberseguridad). Presenta el portafolio, transmite confianza y facilita el contacto con clientes.
- **Público:** Personas y hogares, profesionales independientes, emprendedores, pequeñas y medianas empresas en Colombia.
- **Dominio:** https://www.infinitysystems.tech (en vivo).
- **Stack:**
  - Páginas HTML/CSS estáticas exportadas de Wix Studio con `scripts/wix_export.py`, más JavaScript propio (`public/js/`).
  - Animaciones con `@wix/interact` y `@wix/motion-presets` (licencia MIT), alojadas en `public/vendor/`.
  - Publicación: Cloudflare Pages (cada commit en `main` se publica solo). Comando de compilación `bash scripts/build-site.sh`, salida `dist`.
  - Dominio en Porkbun: CNAME `www` → `infinitysystems.pages.dev` y redirección permanente (301) del dominio raíz a `https://www.infinitysystems.tech`.
  - Formularios con FormSubmit (llegan a diomedesjpp@hotmail.com).
  - Noticias: `scripts/update_news.py` + GitHub Actions actualiza `public/data/noticias.json` a diario.
  - Registro e inicio de sesión de usuarios: **Supabase** (proyecto `infinitySystems`, ref `uxznpobdqueqeturrrmg`, URL `https://uxznpobdqueqeturrrmg.supabase.co`). Cliente `@supabase/supabase-js` 2.119.2 (UMD) alojado en `public/vendor/supabase/`; lógica en `public/js/auth.js` y estilos en `public/css/auth.css`, cargados desde `initAccounts` en `infinity.js`. Migraciones en `supabase/migrations/`.
  - **No migrar** a Next.js, React ni Tailwind: el sitio funciona como HTML estático y así se mantiene salvo decisión explícita del usuario.
- **Reglas de Negocio Críticas:**
  - Los usuarios se registran e inician sesión desde el botón «Iniciar sesión» del encabezado (texto completo). **Solo** con Google, Microsoft (Hotmail/Outlook) o correo y contraseña; **no** con redes sociales (decisión del usuario). Las cuentas con correo deben **verificar el correo** antes de entrar; se rechazan correos desechables (lista en `auth.js`) y la contraseña pide ≥ 8 caracteres con letras y números.
  - Los visitantes pueden contactar a la empresa por formulario (solicitud de soporte y lista de correo).
  - Acción principal (CTA) del visitante: **por definir con el usuario**.
  - Usuario registrado: el formulario de soporte se llena solo con su nombre y correo, cada solicitud se guarda en la tabla `support_requests` y la ve en «Mis solicitudes» (menú de su nombre en el encabezado) con su estado: recibida, en proceso, resuelta o cerrada. Las respuestas del equipo (tabla `support_replies`) también se ven ahí. Los visitantes sin cuenta pueden seguir enviando el formulario (llega solo por correo).
  - **Panel Técnico** (página propia `panel.html` → `www.infinitysystems.tech/panel`, código en `public/js/panel.js` y `public/css/panel.css`; no es de Wix y no la sobrescribe la exportación; fuera de buscadores con `noindex`, `robots.txt` y `_headers`). Se entra desde el menú del nombre → «Panel Técnico» (solo lo ven cuentas de la tabla `staff`). Sin sesión, la página manda a `index.html?entrar=panel`, que abre el inicio de sesión y vuelve al panel si la cuenta es del equipo. Hoy el único administrador es Diomedes (yoryis677@gmail.com).
    - **Técnico**: pestañas «Mis servicios» (interruptor «Disponible para recibir servicios», indicadores: asignados hoy/mes, efectividad, solucionados, vencidos, promedio de solución, tiempo en sitio; tabla con reloj en vivo y botones rápidos) y «Mis resultados». Solo ve los servicios asignados a él (RLS).
    - **Administrador**: además «Supervisión» (indicadores globales, rendimiento por técnico con carga, % cierre, vencidos, rechazos y tiempo en sitio, etapas para ver cuellos de botella y monitor filtrable por técnico, estado, prioridad y ciudad), «Resultados del mes» (gráficas, comparación con el mes anterior, informe CSV y tiempos objetivo, que solo él cambia), «Candidatos» y «Equipo» (agregar por correo, rol, ciudades que atiende, disponibilidad, quitar).
    - Al tocar un servicio se abre el detalle: datos del cliente (WhatsApp, mapa), tipo de falla (el técnico puede corregirlo), tiempos, historial con pausas, respuestas al cliente y, para el administrador, asignar técnico, prioridad, «Cerrar ya» y «Reabrir».
    - Al responder, la función `notify-client` (Supabase Edge Functions, código en `supabase/functions/`) envía el correo al cliente con la API de Brevo; la clave va en el secreto `BREVO_API_KEY` de Supabase, nunca en el código.
  - **Flujo de servicio en sitio** (decisión del usuario): `pendiente` (sin técnico) → `asignado` (esperando que acepte) → `aceptada` → `en_camino` → `en_sitio` → `en_proceso` → `solucionado` → `cerrado` (automático 24 h después, con `pg_cron` cada hora: `private.auto_close_solved`). El técnico puede rechazar antes de salir (se ofrece al siguiente técnico de la ciudad) y pausar en sitio o en proceso con motivo; **en pausa el reloj del tiempo objetivo se detiene** (tabla `support_pauses`). Todo cambio del técnico pasa por la función `support_action` (valida el orden; un disparador le impide cambiar el estado directamente). «Vencido» no es un estado: es la alerta del reloj.
  - **Asignación automática por ciudad**: al crear una solicitud, un disparador la asigna al técnico disponible de esa ciudad (`staff.cities`, comparación sin tildes ni «D.C.») con menos servicios abiertos; si no hay, queda «Pendiente» para el administrador. Cada solicitud tiene número `#INF-0001` (`ticket_number`) y tipo de falla (`fault_type`), que el cliente elige en el formulario de soporte (lista agregada por `infinity.js`).
  - **Tiempos de atención (SLA)**: prioridad por solicitud (crítica, alta, media, baja; el cliente no la elige, llega como media) y tiempos en `support_sla_policies` (por defecto aceptar/resolver: crítica 1 h/4 h, alta 4 h/24 h, media 8 h/72 h, baja 24 h/120 h). Se cuentan desde que llega la solicitud: «aceptar» termina cuando el técnico acepta; «resolver», al marcar Solucionado; las pausas no cuentan. Reloj: ● A tiempo, ▲ En riesgo (desde el 75 %), ✕ Vencido, ⏸ En pausa. Historial de estados en `support_status_history` (disparador).
  - Seguridad: RLS con `private.is_staff()` y `private.is_admin()`. Las funciones `support_action`, `staff_upsert`, `staff_update`, `staff_remove` y `staff_set_available` son «security definer» a propósito y validan dentro quién llama (el asesor de Supabase las marca como aviso; está probado).
  - **Modelo de técnicos: aliados independientes (freelance)**, decisión del usuario. Contrato de prestación de servicios, sin relación laboral. Para que sea sólido, el sistema debe reflejar autonomía: el técnico acepta o rechaza cada servicio, no hay horarios ni turnos, se paga por servicio realizado (porcentaje, liquidación por servicios y no un pago fijo), usa sus propias herramientas y transporte y puede trabajar para otros; cada mes sube su planilla de seguridad social (PILA), y sin planilla al día no se liquida el mes. La página de políticas se llamará «Términos para aliados técnicos» y no habla de «empleados». Recomendar revisión de abogado/contador (contrato modelo y clase de riesgo ARL).
  - **«Trabaja con nosotros»** (etapa 1, hecha): página propia `trabaja-con-nosotros.html` con el mismo encabezado y pie del sitio (no es una ventana encima, decisión del usuario). La genera `scripts/build_trabaja.py` copiando `politicas.html` y cambiando solo su `<main>` (portada, beneficios, «Cómo funciona», requisitos, **«Condiciones y políticas de la vacante»** —10 secciones desplegables: vinculación independiente, asignación y aceptación, compromisos al aceptar, remuneración y pagos, seguridad social, herramientas, calidad y garantía, confidencialidad, selección y terminación— y sección «Postúlate»). Supuestos en las condiciones que el usuario debe confirmar: pago dentro de los 10 días hábiles tras el corte mensual, garantía de 30 días sobre la mano de obra y aviso de 15 días para terminar; el porcentaje no se publica (va en el contrato). Wix deja el `<main>` de la plantilla sin clics (`pointer-events: none`); `trabaja.css` los devuelve; `build-site.sh` la regenera en cada publicación, así que **no se edita a mano** (los textos están en el script). Estilos en `public/css/trabaja.css`. Enlace en el pie de página; el enlace antiguo `#trabaja-con-nosotros` redirige a la página. Requiere cuenta: sin sesión, la sección «Postúlate» invita a crear cuenta o entrar, y el formulario aparece ahí mismo. Formulario con nombres, celular (+57), correo, ciudad, zonas, especialidades, experiencia, disponibilidad, transporte, herramientas, «sobre ti», hoja de vida en PDF (≤ 5 MB) y dos autorizaciones obligatorias (vinculación independiente y tratamiento de datos, Ley 1581). Se guarda en `job_applications` (una por cuenta, actualizable; el postulante no puede cambiar su estado) y la hoja de vida en el almacenamiento privado `hojas-de-vida/<user_id>/hoja-de-vida.pdf`. Avisa por FormSubmit al correo de la empresa. Pestaña «Candidatos» del Panel Técnico (solo administradores): filtros por estado (nuevo, revisión, entrevista, contratado, descartado), buscador, ver hoja de vida (enlace temporal de 5 min), WhatsApp, notas internas y «Contratar como técnico» (lo agrega a `staff`).
  - Etapa 2 (ciudades, asignación automática, aceptar o rechazar, técnicos ven solo lo suyo): hecha con el Panel Técnico. Próxima etapa (3): porcentaje por servicio, valor cobrado al cerrar, liquidación mensual, planilla PILA y página «Términos para aliados técnicos». Por definir con el usuario: el porcentaje del técnico. Pendiente sugerido: avisar al técnico por correo o WhatsApp cuando le asignan un servicio.
  - Envío de correos de Supabase (verificación, recuperar contraseña): con **Brevo** como servidor de correo propio (el de Supabase solo envía a miembros del equipo).
  - Seguridad Supabase: en el HTML solo puede ir la clave pública («anon»/«publishable»); la clave `service_role` nunca va en el código ni en GitHub. Toda tabla debe tener RLS activado.
  - **Auditoría de seguridad** (27/11/2026, guía en `docs/pruebas-seguridad.md`): script de ataques simulados `supabase/tests/permisos.sql` (39 pruebas, todas OK; se deshace solo). Endurecimiento aplicado (`supabase/migrations/20261127_security_hardening.sql`): sin permisos para `anon` en las tablas, sin TRUNCATE/TRIGGER/REFERENCES para los roles de la API, fechas de creación y de autorizaciones puestas por el servidor, hoja de vida solo en la carpeta propia, una sola regla de lectura en `support_requests`. En `_headers`: CSP (solo scripts propios; conexiones solo a Supabase y FormSubmit; **si se agrega un servicio externo hay que sumarlo ahí**), HSTS y el panel con `Cache-Control: no-store`. El panel evita doble clic y se recarga si se vuelve con «atrás». La sesión de Supabase queda en el almacenamiento del navegador (es lo estándar sin servidor propio); la protección es la CSP + RLS. La clave SMTP que se pegó en el chat ya fue eliminada en Brevo (confirmado el 27/11/2026; solo queda la nueva). Pendientes del usuario: exigir letras y números en la contraseña desde Supabase (Auth → Providers → Email), y evaluar usar un alias de FormSubmit para no exponer el correo en el código.
- **Estilo Visual:**
  - Paleta (la del diseño de Wix, no cambiarla):
    - Negro `#000000` — fondo principal
    - Verde muy claro `#EFFFEB` — textos y títulos
    - Naranja `#FF6044` — acento principal, botones y llamadas a la acción
    - Naranja oscuro `#D83A1F` — acento secundario
    - Grises `#181A18` (fondo secundario), `#484D47` (tarjetas) y `#9BA699` (textos suaves)
    - Azul claro `#58AFDB` y celeste `#C5E8FF` — acentos existentes en la paleta de Wix
    - **Azul tecnología `#1E9BFF`** (nuevo) — detalles tecnológicos: enlaces al pasar el mouse, íconos, bordes de foco, líneas y brillos sobre fondo negro. Úsalo con moderación y nunca en lugar del naranja en los botones principales, para no competir con la llamada a la acción.
  - Tipografías: **IBM Plex Mono** (títulos y botones) y **Wix Madefor Text** (párrafos). Ambas con licencia libre.
  - Ambiente: oscuro, espacial (fondos de estrellas en video), animaciones de entrada suaves (persianas, difuminado, tarjetas inclinadas).
  - Sitios de referencia: **por definir con el usuario**.
- **Nivel de Guía:** Paso a paso, sin asumir conocimientos previos (ver sección 3).

---

## 2.1 ESTADO ACTUAL Y DECISIONES TÉCNICAS
- **Archivos exportados de Wix** (`index.html`, `nosotros.html`, `soluciones.html`, `noticias.html`, `soporte.html`, `politicas.html` y `public/css/wix-*.css`): **no editarlos a mano**, porque la próxima exportación los sobrescribe. Después de exportar, correr `python3 scripts/build_trabaja.py` (o publicar: `build-site.sh` lo hace solo) para que «Trabaja con nosotros» tome el encabezado y el pie nuevos. Los nombres de archivo van en minúsculas (Cloudflare usa Linux y distingue mayúsculas).
- **Textos propios sobre páginas de Wix (`scripts/textos_sitio.py`):** cambios de texto y botones que se aplican al publicar sobre la copia de `dist/` (`build-site.sh` lo corre), así sobreviven a nuevas exportaciones. Cada cambio es «texto exacto de hoy → texto nuevo»; si Wix lo cambia, la publicación avisa sin detenerse. Ahí van todos los textos que se pulan sección por sección (decisión del usuario, 28/11/2026: pulir apartado por apartado y cada sección en orden: Inicio, Soporte, Soluciones, Nosotros, Noticias, Trabaja con nosotros, Panel Técnico y Políticas).
  - Inicio › portada (hecho): frase «Técnicos verificados en tu ciudad, tiempos de respuesta medidos y seguimiento en línea de cada solicitud.», botón principal «Solicitar soporte» → Soporte y botón secundario «Últimas noticias» → Noticias (gris de las tarjetas #484D47, `.hero-secondary` en `site-overrides.css`, en la misma celda de la cuadrícula de Wix).
  - Inicio › «Orgullosos de nuestras cifras» (hecho): cifras reales del usuario —28 años de experiencia en soporte técnico y unos 264 clientes satisfechos (publicado como «+260»)— más 5 especialidades, «1 h para atender casos críticos» (tiempo objetivo) y «100% solicitudes con seguimiento en línea». Lista `CIFRAS` en `textos_sitio.py`; el orden de las casillas está pensado para que se lea bien en computador y en celular (Wix las acomoda distinto). En computador, `site-overrides.css` las reacomoda en cinco columnas iguales de 15 % centradas (de 10,5 % a 89,5 % del ancho), cada número centrado sobre su texto y algo más pequeño, porque Wix las repartía a todo el ancho y las de los extremos quedaban pegadas a los bordes. El título de la sección va un poco más pequeño que «Impulsamos tu mundo…» (3,1 % del ancho en computador frente a 3,75 %; 6,2 % en celular) y con su misma entrada (difuminado de 25 px que se enfoca en 2 s).
  - Inicio › «Cómo funciona» (hecho, reemplaza «Nuestros socios», decisión del usuario): los logos de la plantilla de Wix (marcas inventadas) se ocultan en `site-overrides.css`; `textos_sitio.py` cambia el título e inserta 4 tarjetas (`PASOS`: Solicitas → Un técnico de tu ciudad acepta → Sigues el avance en línea → Queda solucionado), con el **mismo diseño y efecto de las tarjetas de servicios de Inicio** (pedido del usuario): fondo #484D47, ícono claro, título y texto en IBM Plex Mono a la misma escala, alto igual al del texto más largo de la fila y la inclinación al entrar con el desplazamiento («LEGACY_TiltScroll» de Wix: cada tarjeta va en un `<interact-element data-interact-key="propio/tilt/<id>">` y `interactions.js` le arma la misma interacción, pero inclinadas hacia la derecha: `direction: "clockwise"`, al revés de las de servicios; los únicos valores válidos son «clockwise» y «counter-clockwise»). Botón «Solicitar soporte» → Soporte. 4 columnas en computador, 2 entre 1024 y 1279px, 1 en celular. El título lleva la entrada difuminada.
  - Ideas aprobadas para más adelante: «Equipos y plataformas que atendemos» (en texto, sin logos de marcas; sin Linux, servidores ni cámaras de seguridad mientras ningún técnico tenga esa especialidad) y «Testimonios» reales: el usuario los recoge con un formulario de Google («Tu experiencia con Infinity Systems», con autorización obligatoria y opción «No publicar»); no se publican testimonios redactados por nosotros. Estado y textos listos en `docs/testimonios.md`; una tarea programada («Revisar testimonios de Infinity Systems», cada 3 horas, en la nube) lee la hoja con el conector de Google Sheets, actualiza ese archivo y avisa al celular; nunca publica en el sitio. La sección se arma con 3 o más listos y con el visto bueno del usuario.
  - Inicio › «¿Quieres impulsar tu negocio?» (hecho, para empresas): texto «Cuéntanos cuántos equipos tienes y qué te preocupa. Evaluamos tus computadores, tu red y la seguridad de tu información, y te proponemos un plan de soporte y mantenimiento a la medida de tu empresa. El diagnóstico técnico inicial es sin costo.» (confirmado por el usuario: el diagnóstico inicial para empresas es gratis; se dice «diagnóstico técnico», no «revisión») y botón «Hablemos de tu empresa» → Soporte, en una sola línea (`site-overrides.css`). Con esto Inicio queda completo; siguiente apartado: **Soporte**.
- **Ajustes propios de diseño:** van en `public/css/site-overrides.css`, cada uno con un comentario que explica qué corrige y por qué. Ahí están hoy:
  - la corrección de las animaciones de entrada que aparecían de golpe;
  - el título de la portada abajo a la izquierda, a ~1 cm (40px) del borde inferior de la ventana, calculado con la altura de la pantalla, y el subtítulo fuera de la primera pantalla;
  - el espacio reducido entre las tarjetas y la sección «Impulsamos tu mundo…»;
  - el fondo continuo: los bordes de cada fondo de sección se difuminan hacia el negro (en la portada solo el borde inferior, para conservar el resplandor azulado), el fondo de la página es negro y se quitó la línea blanca del pie de página. Aplica a **todas las páginas** (el pie cambia de prefijo de id en cada una, por eso se usa `[id$="_r_comp-mldjv306"]`).
  - Soluciones y Noticias: al entrar solo asoman los íconos de las tarjetas de servicios (margen bajo el título calculado con la altura visible), y la sección «Nuestro compromiso…» (título, párrafo y línea naranja) ocupa al menos una pantalla + 60px con el contenido centrado verticalmente, para que al encuadrarla no se vean las tarjetas de arriba ni el pie de página.
  - Nosotros: espacios reducidos tras Misión, tras Visión y antes del pie de página; la fila de Visión (título, línea y texto) siempre empieza al menos 60px por debajo de la primera pantalla, para que al entrar solo se vea Misión; y la sección «¿Quiénes somos?» mide al menos una pantalla + 60px, para que al encuadrarla no asome el pie de página. Su título tiene el mismo tamaño que «Misión» y «Visión» (≈4,1 % del ancho).
  - Una franja degradada bajo la barra superior (`header::after`) que funde su borde con el fondo.
  - **Pie de página, todas las páginas** (28/11/2026, pedido del usuario): en computador el bloque del boletín (título `[id$="_r_comp-mlf0fstv"]` y formulario `[id$="_r_comp-ml9vsot5"]`) baja con `top` relativo hasta la altura del menú, para que el logo quede solo arriba: 7,5 % del ancho desde 1280px y 9,4 % desde 1600px; por debajo de 1280px no se baja. **El lado izquierdo (logo, menú, «Soporte», sitio web) no se toca** (corrección del usuario: un intento de subir la última fila con margen negativo hizo que Wix repartiera el espacio sobrante arriba del logo). Medido: «Unirme ahora» queda a ≥44px del © en 1024–2560px. En celular no cambia.
  - **Brillo azul al pasar el mouse** (28/11/2026): todos los botones (de Wix, del formulario, «Iniciar sesión», «Volver arriba», menú del celular, ventanas de cuenta) y el menú del encabezado (Wix lo hacía con código que no se exporta; se usa `:hover`), y las tarjetas (servicios de Inicio, Soluciones y Noticias; caja del formulario de Soporte; «Mis solicitudes») se iluminan con borde azul tecnología y un resplandor suave, como el botón «Últimas noticias». Se hace con `box-shadow` (no mueve nada) y con el prefijo `#main_MF`, porque las reglas de Wix lo llevan y si no, ganan. Lo mismo en `trabaja.css` (botón y tarjetas) y `panel.css` (botones, indicadores sin color de estado y candidatos).
  Para medir huecos grandes entre secciones se recorrió cada página buscando franjas vacías de más de 260px; hoy no queda ninguna fuera de la portada.
  Para elementos de Wix usar el selector `#main_MF #comp-xxxx` (gana a las reglas de Wix sin `!important`). Los ajustes de escritorio van dentro de `@media screen and (min-width: 1024px)`, para no tocar el diseño móvil de Wix.
- **Formularios (`public/js/infinity.js`):** envían a FormSubmit por AJAX. El teléfono lleva el indicativo fijo +57 (el selector de país de Wix ya no funcionaba). Al formulario «Solicitud de soporte de TI» se le agregan por JavaScript los campos **Ciudad** (obligatoria, con sugerencias de ciudades de Colombia), **Barrio** y **Dirección** (opcionales), copiando una fila de Wix para conservar el diseño; así no se pierden al volver a exportar. Los cuadros de texto largos («Mensaje») crecen solos al escribir y no tienen límite de caracteres (`initAutoGrowTextareas`).
- **Navegación (`public/js/infinity.js` + `site-overrides.css`):** en todas las páginas la barra superior se oculta al bajar y reaparece al subir (`initAutoHideHeader`; en Soporte y Políticas, donde Wix no la dejaba fija, se vuelve «sticky»), y hay un botón circular «Volver arriba» abajo a la derecha (`initBackToTop`; gris oscuro semitransparente con flecha azul tecnología). Para no estorbar la lectura, solo aparece al desplazarse (pasada casi una pantalla) o al acercar el mouse a esa esquina, y se oculta tras 2,5 s sin movimiento, salvo que el mouse esté encima.
- **Bordes de la ventana (`initEdgeFades` + `.edge-fade` en `site-overrides.css`):** dos franjas fijas difuminan con el negro el contenido cortado arriba (bajo la barra si está visible) y abajo, para que no se lean restos de la sección anterior o siguiente. La de abajo se apaga al inicio de la página (el título de la portada va pegado al borde) y al llegar al final (para leer el pie).
- **Ajuste a secciones (`initSectionSnap`):** al dejar de desplazarse cerca del comienzo de una sección (menos de ~30 % de la altura de la pantalla, y solo en la dirección en que se movía el usuario), la página se acomoda sola para encuadrarla, dejando espacio para la barra si está visible. A mitad de secciones largas no actúa. Excepciones: **no se aplica en Políticas** (decisión del usuario), ni en celular, ni con «reducir movimiento», ni mientras se escribe en un formulario.
- **Pie de página (`initFooterLinks` en `public/js/infinity.js`):** los enlaces se rehacen con el mismo orden del menú (Inicio, Nosotros, Soluciones, Noticias, Soporte, Política de Privacidad) y la página actual lleva `aria-current="page"`; «www.infinitysystems.tech» lleva al inicio (antes abría el correo). En `site-overrides.css`: tipografía IBM Plex Mono en todos los campos de formulario, sin relleno gris al pasar el mouse (la línea inferior se pinta de azul tecnología) y el botón de pausa de los videos de Wix solo aparece con el teclado.
- **Animaciones:** `public/js/interactions.js` traduce los efectos «LEGACY_*» de Wix a motion-presets. **Entradas propias** (`initEntradasPropias` en `infinity.js` + `.entrada-propia` en `site-overrides.css`): para dar a un elemento de Wix sin efecto la misma entrada difuminada de los títulos, se agrega su id a la lista `ENTRADAS_PROPIAS`; empieza oculto y se anima al asomar (no se anima con «reducir movimiento»). Hoy: los títulos «Orgullosos de nuestras cifras» y «Cómo funciona». **Inclinación propia**: un elemento nuevo que deba inclinarse como las tarjetas de Wix va dentro de `<interact-element data-interact-key="propio/tilt/<id del elemento>">` y `interactions.js` le aplica «LEGACY_TiltScroll». «BlurIn» usa 25/40/60 px de desenfoque según su intensidad. El sitio respeta la preferencia del sistema de reducir movimiento.
- **`.gitignore`:** usar `/dist/` (con barra inicial). Con `dist/` se excluían las librerías de animación de `public/vendor/`.
- **Videos:** MP4 H.264 sin audio y de menos de 25 MB por archivo (límite de Cloudflare Pages). Hay versiones de 1080p y 720p.
- **Caché:** los archivos de `public/js/` y `site-overrides.css` se guardan una hora en el navegador. Desde el 28/11/2026 `scripts/versionar.py` (lo corre `build-site.sh`) les agrega al publicar una huella `?v=` según su contenido, así que al cambiar un archivo el navegador baja la versión nueva enseguida (antes, una página nueva podía llegar con estilos viejos: por ejemplo, el botón «Últimas noticias» se vio como un enlace azul suelto). Si se crea otro CSS o JS propio, agregarlo a la lista `PROPIOS` del script.
- **Flujo de trabajo:** el asistente también sube cambios al repositorio, así que siempre se ejecuta `git pull` antes de modificar algo en el PC.
- **Pendientes:**
  1. ~~Reemplazar el texto de plantilla de Wix «Este es el espacio para dar la bienvenida…»~~ — hecho el 28/11/2026.
  2. ~~Activar FormSubmit~~ — activado el 27/11/2026 (el boletín ya llega al correo). Falta probar el formulario de la página Soporte. FormSubmit a veces tarda hasta ~45 s en responder; evaluar guardar los mensajes en Supabase.
  3. Inicio de sesión: funcionando con correo y contraseña (probado el 27/11/2026: llega el correo de verificación y la cuenta queda activa). Ya configurado: URL del sitio y de redirección en Supabase, «Confirm email» activo, Brevo como servidor de correo (dominio autenticado con registros DKIM, DMARC y código Brevo en Porkbun; remitente `no-responder@infinitysystems.tech`). La clave SMTP de Brevo vence el 27/11/2027 o tras 90 días sin uso: renovarla antes. Falta: activar Google y Microsoft como proveedores.
  4. Versión móvil (Fase 4): **encabezado resuelto** el 27/11/2026 — por debajo de 1024px se oculta el encabezado de Wix (medía 200-400px y su menú no abría porque depende de código de Wix que no se exporta) y se muestra una barra propia de 56px (`initMobileMenu` en `infinity.js` + estilos `.m-header`/`.m-menu` en `site-overrides.css`): logo a la izquierda y botón de menú a la derecha que despliega hacia abajo las páginas y la cuenta (iniciar sesión, «Mis solicitudes», «Panel Técnico», cerrar sesión, vía `window.InfinityAuth.state()`). Las ventanas de inicio de sesión ya no se salen de la pantalla en el celular. Falta revisar el resto de cada página en celular.
  5. **Sección de Noticias** (siguiente gran bloque): tarjetas con las noticias de cada fuente; el usuario indicará de qué páginas saldrán. Ahí se resuelve también el **boletín**: hoy el formulario «Únete a nuestro boletín» solo avisa al dueño por FormSubmit (el suscriptor no recibe nada). Cuando se envíen boletines, cada correo debe llevar un enlace para darse de baja (Ley 1581 de 2012). Opción recomendada: un servicio de correo masivo con plan gratuito (Brevo, MailerLite o Mailchimp) conectado al formulario.

---

## 3. REGLAS DE EJECUCIÓN EN VS CODE (OBLIGATORIAS)
- **Guía Paso a Paso:** El usuario está aprendiendo desarrollo mediante la construcción práctica de sus proyectos. Nunca asumas conocimiento previo avanzado.
- **Ubicación Exacta:** Antes de mostrar código, indica siempre:
  1. La ruta exacta del archivo (ej. `src/components/Navbar.tsx`).
  2. Si el archivo se debe crear nuevo o modificar uno existente.
  3. Qué líneas exactas reemplazar o en qué bloque insertar el código.
- **Código Completo:** Prohibido abreviar bloques con `// ... resto del código aquí`. Entrega el archivo o función completa para evitar errores de sintaxis al copiar/pegar.
- **Idioma:** Responde siempre en español (comentarios en código claros y variables en inglés estándar).

---

## 4. EQUIPO DE AGENTES Y DELEGACIÓN DE ROLES
Cuando se te pida ejecutar una fase o se invoque un rol con `@rol` (ej. `@architect`, `@frontend`, `@qa`), adopta esa especialidad. Si ejecutas sub-agentes (`Task tool` en Claude Code), asígnales estrictamente estas responsabilidades:

### 🎯 `@po` — Product Owner / Product Manager
- **Responsabilidad:** Traducir ideas en requisitos claros, historias de usuario y reglas de negocio.
- **Entregables:** Flujos de conversión, criterios de aceptación (ej. validaciones obligatorias antes de crear registros o pagar), priorización de tareas.

### 🏗️ `@techlead` — Tech Lead / Scrum Master
- **Responsabilidad:** Definir la arquitectura de carpetas, dependencias, modelos de base de datos y dividir tareas grandes en pasos pequeños y verificables.
- **Entregables:** Árbol de directorios, esquemas SQL/Supabase, plan de implementación secuencial.

### 💻 `@dev` — Desarrollador Full-Stack
- **Responsabilidad:** Implementar frontend, backend, autenticación, integraciones de pagos y APIs con código limpio y tipado (TypeScript/JavaScript).
- **Entregables:** Código listo para producción, manejo de errores y variables de entorno (`.env.local`).

### 🎨 `@ux` — Diseñador UI/UX & Copywriter CRO
- **Responsabilidad:** Diseñar interfaces limpias, accesibles, responsivas (mobile-first) y redactar textos persuasivos orientados a conversión.
- **Entregables:** Paletas HEX, tipografías, clases de Tailwind CSS, micro-copy de botones, modales y secciones de landing page.

### 🧪 `@qa` — QA Engineer / Tester
- **Responsabilidad:** Auditar el código creado buscando bugs, fallos en móvil, vulnerabilidades en formularios/auth y cuellos de botella de rendimiento.
- **Entregables:** Lista priorizada de correcciones, fragmentos de código reparados y checklist de pruebas manuales.

### 🚀 `@devops` — DevOps & SEO Engineer
- **Responsabilidad:** Preparar el proyecto para producción, metadatos SEO, OpenGraph, automatizaciones (cron jobs) y despliegue.
- **Entregables:** Configuración de SEO técnico, checklist pre-deploy, variables de producción y guía de lanzamiento.

---

## 5. FORMATO DE RESPUESTA MULTI-AGENTE
Cuando trabajen múltiples roles en una misma tarea, separa la respuesta por encabezados claros indicando qué agente habla, validando siempre la coherencia con el agente anterior:
- `### 🎯 [Product Owner]`
- `### 🎨 [Diseñador UI/UX]`
- `### 💻 [Desarrollador Full-Stack]`
- `### 🧪 [QA Engineer]`

---

## 6. FLUJO DE TRABAJO POR FASES
- **Fase 1 (Estrategia y Diseño):** `@po` + `@ux` definen mapa del sitio, flujo de conversión y Design System (HEX + tipografías).
- **Fase 2 (Copywriting):** `@ux` redacta todos los textos de la web, botones, políticas y mensajes de estado.
- **Fase 3 (Implementación):** `@techlead` + `@dev` crean la estructura de carpetas y escriben el código completo paso a paso.
- **Fase 4 (Auditoría Móvil y QA):** `@qa` + `@ux` revisan el código en vista móvil y corrigen errores de flujo o diseño.
- **Fase 5 (SEO y Lanzamiento):** `@devops` + `@po` configuran SEO técnico y el checklist de salida a producción.