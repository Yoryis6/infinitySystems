"""Textos y botones propios que reemplazan los de Wix al publicar.

Por qué: las páginas exportadas de Wix no se editan a mano (la próxima exportación
las sobrescribe). Este script aplica los cambios de texto sobre la copia que se
publica (carpeta dist/), así que sobreviven a cualquier nueva exportación.

Cómo agregar un cambio: añade una entrada a CAMBIOS con la página, el texto exacto
que hay hoy («antes») y el texto nuevo («despues»). Si Wix cambia ese texto y ya no
se encuentra, el script avisa en la publicación pero no la detiene.

Uso (lo corre scripts/build-site.sh): python3 scripts/textos_sitio.py dist
"""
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

CAMBIOS = [
    ("index.html", PORTADA_FRASE_ANTES, PORTADA_FRASE_DESPUES),
    ("index.html", PORTADA_BOTON_ANTES, PORTADA_BOTON_DESPUES),
    ("index.html", PORTADA_ETIQUETA_ANTES, PORTADA_ETIQUETA_DESPUES),
    ("index.html", PORTADA_CONTENEDOR_ANTES, PORTADA_CONTENEDOR_DESPUES),
]
for _num_id, _num_antes, _num_nuevo, _txt_id, _txt_nuevo in CIFRAS:
    CAMBIOS.append(("index.html", f"{_num_id}{FIN_CLASE}{_num_antes}</p>", f"{_num_id}{FIN_CLASE}{_num_nuevo}</p>"))
    CAMBIOS.append(("index.html", f"{_txt_id}{FIN_CLASE}años de experiencia</p>", f"{_txt_id}{FIN_CLASE}{_txt_nuevo}</p>"))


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


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dist")
