"""Genera testimonios.html a partir de politicas.html (página de Wix).

Igual que «Trabaja con nosotros»: para que la página tenga el mismo encabezado, menú,
pie de página y estilos del sitio, se copia politicas.html y se cambia solo su <main>.
Las opiniones no se escriben aquí: las dibuja public/js/infinity.js (initTestimonios)
leyendo public/data/testimonios.json, que actualiza la tarea programada «Revisar
testimonios de Infinity Systems». Así la página se mantiene al día sin regenerarla.

No edites testimonios.html a mano: scripts/build-site.sh la vuelve a crear al publicar.
Los textos de la página están en MAIN, abajo.
"""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "politicas.html"
OUTPUT = ROOT / "testimonios.html"

TITLE = "Testimonios de clientes | Infinity Systems"
DESCRIPTION = (
    "Opiniones reales de clientes de Infinity Systems sobre nuestro soporte técnico "
    "en Colombia: calificaciones y testimonios publicados con su autorización."
)
URL = "https://www.infinitysystems.tech/testimonios.html"

# Enlace del formulario de Google «Tu experiencia con Infinity Systems».
# Mientras esté vacío, el botón «Cuéntanos tu experiencia» no se muestra.
FORM_URL = ""

MAIN = """<main id="testimonios-main" class="tst-page" data-main-content-parent="true">
  <div class="tst-fondo" aria-hidden="true">
    <div class="tst-fondo-video">
      <video playsinline muted loop preload="none" data-src-1080="public/assets/fondo2.mp4" data-src-720="public/assets/fondo2-720.mp4"></video>
    </div>
  </div>
  <section class="tst-hero">
    <p class="tst-kicker">Opiniones reales · Clientes en Colombia</p>
    <h1 data-entrada>Lo que dicen nuestros clientes</h1>
    <p class="tst-lead">Cada testimonio lo escribió un cliente con sus propias palabras y lo publicamos con su autorización. Solo corregimos la ortografía.</p>
    <div id="testimonios-resumen" class="tst-resumen" aria-live="polite"></div>
  </section>

  <section class="tst-lista-seccion" aria-label="Testimonios">
    <div id="testimonios-pagina" class="testimonios-lista tst-lista">
      <p class="tst-cargando">Cargando testimonios…</p>
    </div>
    <noscript><p>Para ver los testimonios necesitas activar JavaScript en tu navegador.</p></noscript>
  </section>

  <section class="tst-cta">
    <h2>¿Necesitas ayuda con tu tecnología?</h2>
    <p>Un técnico calificado por Infinity Systems atenderá tu caso y podrás seguir el avance en línea.</p>
    <div class="tst-acciones">
      <a class="tst-boton" href="soporte.html">Solicitar soporte</a>
      __FORM_LINK__
    </div>
  </section>
</main>"""


def replace_meta(html: str) -> str:
    html = re.sub(r"<title>.*?</title>", f"<title>{TITLE}</title>", html, count=1, flags=re.S)
    for pattern, value in (
        (r'(<meta name="description" content=")[^"]*(")', DESCRIPTION),
        (r'(<meta property="og:description" content=")[^"]*(")', DESCRIPTION),
        (r'(<meta name="twitter:description" content=")[^"]*(")', DESCRIPTION),
        (r'(<meta property="og:title" content=")[^"]*(")', TITLE),
        (r'(<meta name="twitter:title" content=")[^"]*(")', TITLE),
        (r'(<link rel="canonical" href=")[^"]*(")', URL),
        (r'(<meta property="og:url" content=")[^"]*(")', URL),
    ):
        html = re.sub(pattern, rf"\g<1>{value}\2", html, count=1)
    # Estilos propios de esta página, después de los de Wix y de site-overrides.css.
    html = html.replace(
        '<link rel="stylesheet" href="public/css/site-overrides.css">',
        '<link rel="stylesheet" href="public/css/site-overrides.css">\n'
        '<link rel="stylesheet" href="public/css/testimonios.css">',
        1,
    )
    return html


def main() -> None:
    html = TEMPLATE.read_text(encoding="utf-8")
    start = html.index("<main")
    end = html.index("</main>") + len("</main>")
    form_link = (
        f'<a class="tst-boton tst-boton-secundario" href="{FORM_URL}" target="_blank" '
        'rel="noopener">Cuéntanos tu experiencia</a>'
        if FORM_URL
        else ""
    )
    html = html[:start] + MAIN.replace("__FORM_LINK__", form_link) + html[end:]
    html = replace_meta(html)
    if "public/css/testimonios.css" not in html:
        raise SystemExit("No se encontró site-overrides.css en la plantilla: revisa politicas.html")
    OUTPUT.write_text(html, encoding="utf-8")
    print(f"Listo: {OUTPUT.name} ({len(html) // 1024} KB)")


if __name__ == "__main__":
    main()
