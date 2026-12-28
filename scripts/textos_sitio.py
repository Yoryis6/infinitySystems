"""Textos y botones propios que reemplazan los de Wix al publicar.

Por qué: las páginas exportadas de Wix no se editan a mano (la próxima exportación
las sobrescribe). Este script aplica los cambios de texto sobre la copia que se
publica (carpeta dist/), así que sobreviven a cualquier nueva exportación.

Cómo agregar un cambio: añade una entrada a CAMBIOS con la página, el texto exacto
que hay hoy («antes») y el texto nuevo («despues»). Si Wix cambia ese texto y ya no
se encuentra, el script avisa en la publicación pero no la detiene.

Uso (lo corre scripts/build-site.sh): python3 scripts/textos_sitio.py dist
"""
import html as html_lib
import json
import re
import sys
from pathlib import Path

# ---------------------------------------------------------------- Inicio: portada
# Opción D elegida por el usuario (28/11/2026): frase de confianza y dos botones,
# «Solicitar soporte» (principal, naranja) y «Últimas noticias» (secundario, solo borde).
PORTADA_FRASE_ANTES = "<p>Usa los datos para obtener una vista de 360 grados de tu negocio</p>"
PORTADA_FRASE_DESPUES = (
    "<p>Técnicos verificados en tu ciudad, tiempos de respuesta medidos "
    "y seguimiento en línea de cada solicitud.</p>"
)

PORTADA_BOTON_ANTES = '<a href="soluciones.html" class="_link_jzgsr_58 _root_jzgsr_1 builder-root builder-root comp-ml9smnfi'
PORTADA_BOTON_DESPUES = '<a href="soporte.html" class="_link_jzgsr_58 _root_jzgsr_1 builder-root builder-root comp-ml9smnfi'

PORTADA_ETIQUETA_ANTES = (
    'id="comp-ml9smnfi" data-semantic-classname="button"><span class="label _label_jzgsr_48 '
    'wixui-button__label" data-testid="stylablebutton-label">Más información</span>'
)
PORTADA_ETIQUETA_DESPUES = (
    'id="comp-ml9smnfi" data-semantic-classname="button"><span class="label _label_jzgsr_48 '
    'wixui-button__label" data-testid="stylablebutton-label">Solicitar soporte</span>'
)

# El botón secundario se agrega justo después del botón de Wix, dentro del mismo
# contenedor. Sus estilos están en public/css/site-overrides.css (.hero-secondary).
PORTADA_CONTENEDOR_ANTES = '<div class="wix-presets-wrapper w-4190f51c-3836-49f6-8114-96219c165b29 comp-ml9smnfi-presets-wrapper">'
PORTADA_CONTENEDOR_DESPUES = (
    '<div class="wix-presets-wrapper w-4190f51c-3836-49f6-8114-96219c165b29 comp-ml9smnfi-presets-wrapper hero-actions">'
)
PORTADA_SECUNDARIO = '<a class="hero-secondary" href="noticias.html">Últimas noticias</a>'

# ------------------------------------------------- Inicio: «Orgullosos de nuestras cifras»
# Cifras reales dadas por el usuario (28/11/2026): 28 años de experiencia en soporte
# técnico y unos 264 clientes satisfechos. Las otras tres salen del servicio que ya
# funciona: 5 especialidades, 1 h para atender casos críticos (tiempo objetivo) y
# seguimiento en línea de cada solicitud. Cada cifra va con su texto debajo.
CIFRAS = [
    # (id del número, número de Wix, número nuevo, id del texto, texto nuevo)
    # El orden se eligió para que se lea bien en las dos vistas: Wix acomoda las
    # cifras distinto en el celular (allí sale primero la segunda casilla).
    # Computador: +260 · 28 · 5 · 1 h · 100%   Celular: 28 · 1 h · +260 · 5 · 100%
    ("comp-ml9ir6ax", "15", "+260", "comp-ml9irb7j", "clientes satisfechos"),
    ("comp-ml9iuhag", "100", "28", "comp-ml9iui3v", "años en soporte técnico"),
    ("comp-ml9iui35", "22", "5", "comp-ml9iuk9j", "especialidades tecnológicas"),
    ("comp-ml9iuk8w", "2600", "1 h", "comp-ml9iuj05", "para atender casos críticos"),
    ("comp-ml9iuize", "5", "100%", "comp-ml9izu4y", "solicitudes con seguimiento en línea"),
]
FIN_CLASE = ' _wrichtext_aqg9v_1 wrichtext wixui-rich-text" data-testid="richTextElement"><p>'

# ------------------------------------------------------ Inicio: «Cómo funciona»
# Decisión del usuario (28/11/2026): la sección «Nuestros socios» traía logos de
# marcas inventadas de la plantilla de Wix. Se reemplaza por «Cómo funciona», en
# cuatro pasos que describen el servicio tal como funciona hoy, y un botón a
# Soporte. Los logos se ocultan en site-overrides.css; los pasos se insertan justo
# después del título (estilos en site-overrides.css, «Cómo funciona»).
SOCIOS_TITULO_ANTES = 'comp-ml9jbiby' + ' _wrichtext_aqg9v_1 wrichtext wixui-rich-text" data-testid="richTextElement"><p>Nuestros socios</p></div>'
COMO_FUNCIONA_TITULO = 'comp-ml9jbiby' + ' _wrichtext_aqg9v_1 wrichtext wixui-rich-text" data-testid="richTextElement"><p>Cómo funciona</p></div>'

_ICONO = '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">{}</svg>'
PASOS = [
    (
        '<rect x="10" y="6" width="28" height="36" rx="3"/><path d="M17 16h14M17 23h14M17 30h8"/>',
        "Solicitas",
        "Llenas el formulario de Soporte y eliges el tipo de falla. "
        "Tu caso recibe un número, por ejemplo <span class=\"cf-nobr\">#INF-0001</span>.",
    ),
    (
        '<circle cx="24" cy="15" r="7"/><path d="M10 41c1.5-8 7-12 14-12s12.5 4 14 12"/>'
        '<path d="M31 9l3 3 6-6"/>',
        "Un técnico de tu ciudad acepta",
        "Un técnico verificado que atiende tu zona toma el caso. "
        "Los casos críticos se atienden en máximo 1 hora.",
    ),
    (
        '<circle cx="24" cy="24" r="17"/><path d="M24 13v11l7 5"/>',
        "Sigues el avance en línea",
        "Desde «Mis solicitudes» ves cada etapa: aceptada, en camino, "
        "en sitio y en proceso.",
    ),
    (
        '<path d="M8 25l10 10 22-22"/>',
        "Queda solucionado",
        "Te enviamos por correo lo que se hizo y el caso queda registrado "
        "en tu cuenta.",
    ),
]


def bloque_como_funciona() -> str:
    """HTML de los cuatro pasos y el botón; va dentro de la cuadrícula de Wix.

    Cada tarjeta copia el diseño de las tarjetas de servicios de Inicio y va dentro
    de un <interact-element> con clave «propio/tilt/…»: public/js/interactions.js
    le da el mismo efecto de Wix (se inclina al entrar con el desplazamiento).
    """
    pasos = []
    for numero, (icono, titulo, texto) in enumerate(PASOS, start=1):
        pasos.append(
            f'<interact-element data-interact-key="propio/tilt/cf-paso-{numero}">'
            f'<div class="cf-paso" id="cf-paso-{numero}" role="listitem">'
            f'<span class="cf-icono">{_ICONO.format(icono)}</span>'
            f'<span class="cf-numero">{numero:02d}</span>'
            f"<h3>{titulo}</h3><p>{texto}</p></div></interact-element>"
        )
    return (
        '<div class="como-funciona" id="como-funciona-pasos">'
        f'<div class="cf-pasos" role="list">{"".join(pasos)}</div>'
        '<a class="cf-boton" href="soporte.html">Solicitar soporte</a>'
        "</div>"
    )


# ------------------------------------------- Inicio: «¿Quieres impulsar tu negocio?»
# Decisión del usuario (28/11/2026): la última sección de Inicio le habla a las
# empresas. Reemplaza el texto de plantilla de Wix y el botón «Empezar». El
# diagnóstico técnico inicial sin costo lo confirmó el usuario.
NEGOCIO_TEXTO_ANTES = (
    "<p>Este es el espacio para dar la bienvenida a los visitantes del sitio. "
    "Capta su atención con un texto que explique claramente de qué trata el sitio. "
    "Puedes añadir una imagen o un video atractivos.</p>"
)
NEGOCIO_TEXTO_DESPUES = (
    "<p>Cuéntanos cuántos equipos tienes y qué te preocupa. Evaluamos tus computadores, "
    "tu red y la seguridad de tu información, y te proponemos un plan de soporte y "
    "mantenimiento a la medida de tu empresa. El diagnóstico técnico inicial es sin costo.</p>"
)
NEGOCIO_BOTON_ANTES = (
    'id="comp-ml9jb4qb1" data-semantic-classname="button"><span class="label _label_jzgsr_48 '
    'wixui-button__label" data-testid="stylablebutton-label">Empezar</span>'
)
NEGOCIO_BOTON_DESPUES = (
    'id="comp-ml9jb4qb1" data-semantic-classname="button"><span class="label _label_jzgsr_48 '
    'wixui-button__label" data-testid="stylablebutton-label">Hablemos de tu empresa</span>'
)

# Inicio › botón que lleva a Nosotros (aprobado por el usuario, 9/12/2026). «Más
# información» no dice adónde lleva y Lighthouse le baja la nota de SEO a Inicio
# (revisión semanal del mantenimiento, mínimo 95).
NOSOTROS_BOTON_ANTES = (
    'id="comp-ml9ia3cg" data-semantic-classname="button"><span class="label _label_jzgsr_48 '
    'wixui-button__label" data-testid="stylablebutton-label">Más información</span>'
)
NOSOTROS_BOTON_DESPUES = (
    'id="comp-ml9ia3cg" data-semantic-classname="button"><span class="label _label_jzgsr_48 '
    'wixui-button__label" data-testid="stylablebutton-label">Conoce quiénes somos</span>'
)

# ---------------------------------------------------------------- Soporte: encabezado
# Decisión del usuario (28/11/2026): el título de la plantilla de Wix («Programa una
# cita» / «Contáctanos para una reunión») no hablaba de soporte. El subtítulo queda como
# instrucción visible arriba del formulario y debajo va una nota con el resto del texto
# del usuario (SOPORTE_NOTA, más abajo).
# Entradas (pedido del usuario): el título aparece como el título «Misión» de Nosotros
# (difuminado) y el subtítulo con su nota como el texto de la misión (se descubre de
# arriba hacia abajo). Cada uno va dentro de un <interact-element> con
# data-interact-key="propio/efecto/<id>" y data-efecto; interactions.js arma el efecto.
WIX_TEXTO_CLASE = ' class="_WRichTextNewSkin_vcky1_163 _supportTableDesign_vcky1_54 builder-root builder-root {id} _wrichtext_aqg9v_1 wrichtext wixui-rich-text" data-testid="richTextElement">'


def texto_wix(comp_id, interior):
    """El bloque de texto de Wix tal como viene en la exportación."""
    return '<div id="' + comp_id + '"' + WIX_TEXTO_CLASE.format(id=comp_id) + interior + "</div>"


def con_efecto(comp_id, efecto, interior):
    """El mismo bloque, envuelto para que interactions.js le dé una entrada."""
    return (
        '<interact-element data-interact-key="propio/efecto/' + comp_id + '" data-efecto="' + efecto + '">'
        + texto_wix(comp_id, interior)
        + "</interact-element>"
    )


SOPORTE_TITULO_ANTES = texto_wix("comp-mldlu2ap", "<h1>Programa una cita</h1>")
SOPORTE_TITULO_DESPUES = con_efecto("comp-mldlu2ap", "titulo", "<h1>Solicita soporte técnico</h1>")
SOPORTE_SUBTITULO_ANTES = texto_wix("comp-mle1f2vo", "<p>Contáctanos para una reunión</p>")
# La nota va en el HTML desde el 9/12/2026: si la agregaba solo infinity.js, aparecía
# después del primer dibujo y empujaba el formulario hacia abajo (salto visual que bajaba
# la nota de velocidad de Lighthouse). initSoporteNota queda de respaldo y no la duplica.
# Los textos deben ser los mismos de SOPORTE_NOTA en infinity.js.
SOPORTE_NOTA = (
    '<div class="soporte-nota">'
    "<p>Cuéntanos los detalles del inconveniente para asignar tu caso; un especialista de "
    "Infinity Systems se pondrá en contacto contigo a la brevedad.</p>"
    "<p>Si ya tienes cuenta, podrás monitorear cada actualización en tiempo real desde "
    "«Mis solicitudes».</p>"
    "</div>"
)
SOPORTE_SUBTITULO_DESPUES = con_efecto(
    "comp-mle1f2vo", "contenido", "<p>¿Qué está fallando en tu estación de trabajo?</p>" + SOPORTE_NOTA
)

# Noticias (29/11/2026): misma estructura de Portafolio, textos de noticias. Las
# tarjetas las llena initNoticias (public/js/infinity.js) con noticias por tema.
NOTICIAS_ETIQUETA_ANTES = texto_wix("comp-mwxu1rt31", "<p>Portafolio de Servicios</p>")
NOTICIAS_ETIQUETA_DESPUES = texto_wix("comp-mwxu1rt31", "<p>Noticias de tecnología</p>")
NOTICIAS_TITULO_ANTES = texto_wix("comp-mwxu1rta2", "<p>Infinity Systems contempla cinco líneas principales de negocio</p>")
NOTICIAS_TITULO_DESPUES = texto_wix("comp-mwxu1rta2", "<p>Lo último en tecnología, ordenado por nuestras cinco especialidades</p>")
NOTICIAS_CIERRE_TITULO_ANTES = texto_wix("comp-mwxu1rvf", "<p>Nuestro compromiso:</p>\n\n<p>hacer que la tecnología trabaje a favor de las personas y las organizaciones</p>")
NOTICIAS_CIERRE_TITULO_DESPUES = texto_wix("comp-mwxu1rvf", "<p>Información que te ayuda a decidir:</p>\n\n<p>lo que pasa en tecnología y cómo te afecta</p>")
NOTICIAS_CIERRE_TEXTO_ANTES = texto_wix("comp-mwxu1rvh12", "<p>En Infinity Systems integramos conocimientos, servicios y soluciones tecnológicas para ayudar a personas y empresas a aprovechar mejor sus recursos informáticos.</p>\n\n<p>\xa0</p>\n\n<p>Nuestro enfoque se basa en comprender las necesidades de cada cliente y ofrecer alternativas tecnológicas funcionales, confiables y adaptadas a sus objetivos.</p>")
NOTICIAS_CIERRE_TEXTO_DESPUES = texto_wix("comp-mwxu1rvh12", "<p>Cada día revisamos medios especializados en español y ordenamos sus noticias por tema, para que estés al tanto de lo que puede afectar tus equipos, tu red y tu información.</p>\n\n<p>\xa0</p>\n\n<p>Cada titular te lleva a la nota completa en su medio original. Si una noticia te genera dudas sobre tu caso, cuéntanos y te orientamos.</p>")

# Portafolio (aprobado por el usuario, 29/11/2026).
PORTAFOLIO_TITULO_ANTES = texto_wix("comp-ml9whh6r", "<p>Infinity Systems contempla cinco líneas principales de negocio</p>")
PORTAFOLIO_TITULO_DESPUES = texto_wix("comp-ml9whh6r", "<p>Cinco formas de cuidar tu tecnología</p>")

CAMBIOS = [
    ("index.html", PORTADA_FRASE_ANTES, PORTADA_FRASE_DESPUES),
    ("index.html", PORTADA_BOTON_ANTES, PORTADA_BOTON_DESPUES),
    ("index.html", PORTADA_ETIQUETA_ANTES, PORTADA_ETIQUETA_DESPUES),
    ("index.html", PORTADA_CONTENEDOR_ANTES, PORTADA_CONTENEDOR_DESPUES),
    ("index.html", SOCIOS_TITULO_ANTES, COMO_FUNCIONA_TITULO + bloque_como_funciona()),
    ("index.html", NEGOCIO_TEXTO_ANTES, NEGOCIO_TEXTO_DESPUES),
    ("index.html", NEGOCIO_BOTON_ANTES, NEGOCIO_BOTON_DESPUES),
    ("index.html", NOSOTROS_BOTON_ANTES, NOSOTROS_BOTON_DESPUES),
    ("soporte.html", SOPORTE_TITULO_ANTES, SOPORTE_TITULO_DESPUES),
    ("soporte.html", SOPORTE_SUBTITULO_ANTES, SOPORTE_SUBTITULO_DESPUES),
    ("soluciones.html", PORTAFOLIO_TITULO_ANTES, PORTAFOLIO_TITULO_DESPUES),
    ("noticias.html", NOTICIAS_ETIQUETA_ANTES, NOTICIAS_ETIQUETA_DESPUES),
    ("noticias.html", NOTICIAS_TITULO_ANTES, NOTICIAS_TITULO_DESPUES),
    ("noticias.html", NOTICIAS_CIERRE_TITULO_ANTES, NOTICIAS_CIERRE_TITULO_DESPUES),
    ("noticias.html", NOTICIAS_CIERRE_TEXTO_ANTES, NOTICIAS_CIERRE_TEXTO_DESPUES),
]
for _num_id, _num_antes, _num_nuevo, _txt_id, _txt_nuevo in CIFRAS:
    CAMBIOS.append(("index.html", f"{_num_id}{FIN_CLASE}{_num_antes}</p>", f"{_num_id}{FIN_CLASE}{_num_nuevo}</p>"))
    CAMBIOS.append(("index.html", f"{_txt_id}{FIN_CLASE}años de experiencia</p>", f"{_txt_id}{FIN_CLASE}{_txt_nuevo}</p>"))


# «Soluciones» se llama «Portafolio» en el menú, el pie y la pestaña del navegador
# (decisión del usuario, 29/11/2026). El archivo sigue siendo soluciones.html para no
# romper enlaces; /portafolio redirige ahí (_redirects).
MENU_RENOMBRAR = [
    ('data-part="label">Soluciones</span>', 'data-part="label">Portafolio</span>'),
    ('<a href="soluciones.html">Soluciones</a>', '<a href="soluciones.html">Portafolio</a>'),
    ("<title>Soluciones | Infinity Systems", "<title>Portafolio | Infinity Systems"),
    ('content="Soluciones | Infinity Systems"', 'content="Portafolio | Infinity Systems"'),
    ('content="Soluciones de Infinity Systems:', 'content="Portafolio de Infinity Systems:'),
    # Pie de página (boletín), sin palabras en inglés (aprobado por el usuario, 29/11/2026).
    ('>Dirección de email<span', '>Correo electrónico<span'),
    ('aria-label="Dirección de email"', 'aria-label="Correo electrónico"'),
    ("<span>Sí, acepto recibir emails promocionales.</span>", "<span>Sí, acepto recibir novedades por correo.</span>"),
]


def renombrar_menu(base: Path) -> int:
    cambios = 0
    for ruta in sorted(base.glob("*.html")):
        html = ruta.read_text(encoding="utf-8")
        nuevo = html
        for antes, despues in MENU_RENOMBRAR:
            nuevo = nuevo.replace(antes, despues)
        if nuevo != html:
            ruta.write_text(nuevo, encoding="utf-8")
            cambios += 1
    return cambios


# Logos oficiales (pedido del usuario, 5/12/2026): el engranaje naranja de la plantilla de Wix
# se cambia por el logo completo de Infinity Systems (símbolo del infinito, nombre y «Tecnología
# en buenas manos», public/img/logo-completo.webp) en el encabezado y el pie; el nombre en texto
# que pone Wix al lado se oculta en site-overrides.css («Logo oficial»). También cambian el ícono
# de la pestaña y la imagen para redes. 404.html no se toca (decisión del usuario).
LOGOS = [
    ('<img alt="Página de inicio" src="public/img/logo-eed000.svg" width="200" height="200"',
     '<img alt="Infinity Systems, tecnología en buenas manos. Ir a la página de inicio" '
     'src="public/img/logo-completo.webp" width="900" height="305"'),
    ('<link rel="icon" href="public/img/favicon.svg" type="image/svg+xml">\n', ''),
    ('<link rel="icon" href="public/img/favicon-32.png" sizes="32x32" type="image/png">',
     '<link rel="icon" href="public/img/favicon-infinito-32.png" sizes="32x32" type="image/png">'),
    ('<link rel="apple-touch-icon" href="public/img/apple-touch-icon.png">',
     '<link rel="apple-touch-icon" href="public/img/apple-touch-icon-infinito.png">'),
    ('public/img/og-image.jpg', 'public/img/og-imagen.jpg'),
]
SIN_LOGOS = {"404.html", "panel.html", "mis-solicitudes.html", "arcavia.html"}  # 404 no se toca; las propias ya lo traen


def aplicar_logos(base: Path) -> int:
    avisos = 0
    for ruta in sorted(base.glob("*.html")):
        if ruta.name in SIN_LOGOS:
            continue
        html = ruta.read_text(encoding="utf-8")
        for antes, despues in LOGOS:
            if antes in html:
                html = html.replace(antes, despues)
            elif not despues or despues not in html:
                if despues:  # quitar un enlace que ya no está no es un problema
                    print(f"Aviso: en {ruta.name} no se encontró el logo a cambiar: {antes[:60]}…")
                    avisos += 1
        ruta.write_text(html, encoding="utf-8")
    return avisos


# Subtítulos de los videos de fondo (20/12/2026, mantenimiento de accesibilidad). Los videos
# de fondo son decorativos y no tienen sonido, pero la revisión de accesibilidad (axe, regla
# «video-caption», WCAG 1.2.2) pide que todo <video> tenga una pista de subtítulos. Se agrega
# una pista vacía que lo explica (public/assets/video-sin-sonido.vtt). No se ve ni se descarga:
# el navegador solo la baja si alguien activa los subtítulos. 404.html no se toca.
PISTA_SUBTITULOS = (
    '<track kind="captions" src="public/assets/video-sin-sonido.vtt" srclang="es" '
    'label="Video decorativo sin sonido">'
)


def subtitulos_videos(base: Path) -> int:
    total = 0
    for ruta in sorted(base.glob("*.html")):
        if ruta.name == "404.html":
            continue
        html = ruta.read_text(encoding="utf-8")
        cambiado = html.replace("></video>", ">" + PISTA_SUBTITULOS + "</video>")
        if cambiado != html:
            total += html.count("></video>")
            ruta.write_text(cambiado, encoding="utf-8")
    return total


# Precarga de fuentes (9/12/2026). Las declara el CSS de Wix y el navegador solo las pide
# después de bajar ese CSS (más de 1 MB); cuando llegan, el texto cambia de tamaño y la
# página salta (en Soporte, todo el bloque del formulario). Eso bajaba la nota de
# velocidad de Lighthouse en el mantenimiento semanal. Con la precarga llegan junto con
# los estilos y ya están listas en el primer dibujo. Solo las que usa cada página (una
# precarga que no se usa deja un aviso en la consola).
FUENTE_PLEX = "public/fonts/ibm-plex-mono/-F63fjptAgt5VM-kVkqdyU8n1i8q131nj-o.woff2"
FUENTES_PRECARGA = {
    "index.html": [FUENTE_PLEX, "public/fonts/ibm-plex-mono/-F6qfjptAgt5VM-kVkqdyU8n3twJwlBFgsAXHNk.woff2"],
    "soporte.html": [FUENTE_PLEX, "public/fonts/jetbrains-mono/tDbV2o-flEEny0FZhsfKu5WU4xD7OwGtT0rU.woff2"],
    "soluciones.html": [FUENTE_PLEX],
    "nosotros.html": [FUENTE_PLEX],
}
PUNTO_PRECARGA = '<meta name="viewport" content="width=device-width, initial-scale=1" id="wixDesktopViewport" />'


def precargar_fuentes(base: Path) -> int:
    avisos = 0
    for pagina, fuentes in FUENTES_PRECARGA.items():
        ruta = base / pagina
        if not ruta.exists():
            continue
        html = ruta.read_text(encoding="utf-8")
        nuevas = [f for f in fuentes if f'rel="preload" href="{f}"' not in html]
        if not nuevas:
            continue
        if PUNTO_PRECARGA not in html:
            print(f"Aviso: en {pagina} no se encontró dónde precargar las fuentes.")
            avisos += 1
            continue
        enlaces = "".join(
            f'\n  <link rel="preload" href="{f}" as="font" type="font/woff2" crossorigin>' for f in nuevas
        )
        html = html.replace(PUNTO_PRECARGA, PUNTO_PRECARGA + enlaces, 1)
        ruta.write_text(html, encoding="utf-8")
    return avisos


# Datos estructurados (JSON-LD) de Inicio, pedidos por el usuario el 25/12/2026 (/seo datos-estructurados).
# Le dicen a Google quién es la empresa (Organization) y qué nombre mostrar para el sitio (WebSite).
# Se usa Organization y no LocalBusiness: los técnicos son independientes por ciudad y no hay una
# sede abierta al público (no se declaran sedes que no existen). Solo datos que la página muestra:
# sin dirección, teléfono, horarios, reseñas ni redes. El correo se deja fuera a propósito (es
# personal y está pendiente usar un alias). La descripción se toma de la meta description de Inicio
# al compilar, para que siempre coincidan. La CSP no lo bloquea: es un bloque de datos, no un script.
SITIO = "https://www.infinitysystems.tech/"
ESPECIALIDADES = [
    "Soporte técnico y mantenimiento",
    "Redes e infraestructura",
    "Consultoría tecnológica",
    "Desarrollo de software",
    "Ciberseguridad",
]


def datos_estructurados(base: Path) -> int:
    ruta = base / "index.html"
    if not ruta.exists():
        return 0
    html = ruta.read_text(encoding="utf-8")
    if "application/ld+json" in html:
        return 0
    descripcion = re.search(r'<meta name="description" content="([^"]*)"', html)
    if not descripcion or "</head>" not in html:
        print("Aviso: en index.html no se encontró la descripción o el </head> para los datos estructurados.")
        return 1
    organizacion = {
        "@type": "Organization",
        "@id": SITIO + "#organizacion",
        "name": "Infinity Systems",
        "slogan": "Tecnología en buenas manos",
        "url": SITIO,
        "logo": SITIO + "public/img/logo-completo.webp",
        "description": html_lib.unescape(descripcion.group(1)),
        "areaServed": {"@type": "Country", "name": "Colombia"},
        "knowsAbout": ESPECIALIDADES,
    }
    sitio = {
        "@type": "WebSite",
        "@id": SITIO + "#sitio",
        "name": "Infinity Systems",
        "url": SITIO,
        "inLanguage": "es-CO",
        "publisher": {"@id": SITIO + "#organizacion"},
    }
    datos = json.dumps({"@context": "https://schema.org", "@graph": [organizacion, sitio]}, ensure_ascii=False)
    datos = datos.replace("</", "<\\/")  # que ningún texto pueda cerrar la etiqueta <script>
    bloque = f'<script type="application/ld+json">{datos}</script>\n'
    ruta.write_text(html.replace("</head>", bloque + "</head>", 1), encoding="utf-8")
    return 0


def agregar_boton_secundario(html: str) -> str:
    """Inserta «Últimas noticias» después del botón principal de la portada."""
    inicio = html.find(PORTADA_CONTENEDOR_DESPUES)
    if inicio == -1:
        return html
    fin = html.find("</a>", inicio)
    if fin == -1:
        return html
    fin += len("</a>")
    return html[:fin] + PORTADA_SECUNDARIO + html[fin:]


def main(carpeta: str) -> None:
    base = Path(carpeta)
    avisos = 0
    paginas = {}
    for pagina, antes, despues in CAMBIOS:
        ruta = base / pagina
        html = paginas.get(pagina) or ruta.read_text(encoding="utf-8")
        if antes in html:
            html = html.replace(antes, despues, 1)
        elif despues not in html:
            print(f"Aviso: en {pagina} no se encontró el texto a cambiar: {antes[:70]}…")
            avisos += 1
        paginas[pagina] = html
    if "index.html" in paginas:
        paginas["index.html"] = agregar_boton_secundario(paginas["index.html"])
    for pagina, html in paginas.items():
        (base / pagina).write_text(html, encoding="utf-8")
    print(f"Textos propios aplicados ({len(CAMBIOS)} cambios, {avisos} avisos).")
    print(f"Menú «Portafolio» aplicado en {renombrar_menu(base)} páginas.")
    print(f"Logos oficiales aplicados ({aplicar_logos(base)} avisos).")
    print(f"Precarga de fuentes aplicada ({precargar_fuentes(base)} avisos).")
    print(f"Subtítulos agregados a {subtitulos_videos(base)} videos de fondo.")
    print(f"Datos estructurados de Inicio aplicados ({datos_estructurados(base)} avisos).")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dist")
