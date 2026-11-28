"""Genera trabaja-con-nosotros.html a partir de politicas.html (página de Wix).

Por qué: «Trabaja con nosotros» no existe en Wix. Para que se vea como el resto del
sitio (mismo encabezado, menú, pie de página y estilos) se copia politicas.html y se
reemplaza solo su contenido principal (<main>) por el de la página de empleo.
Así, cuando se vuelva a exportar el sitio desde Wix, basta con correr este script
(también lo corre scripts/build-site.sh en cada publicación) y la página queda al día.

No editar trabaja-con-nosotros.html a mano: los cambios van en este script.
Uso: python3 scripts/build_trabaja.py
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATE = ROOT / "politicas.html"
OUTPUT = ROOT / "trabaja-con-nosotros.html"

TITLE = "Trabaja con nosotros | Infinity Systems"
DESCRIPTION = (
    "Únete como técnico aliado de Infinity Systems en tu ciudad: eliges tus servicios, "
    "manejas tu tiempo y ganas por cada servicio realizado."
)
URL = "https://www.infinitysystems.tech/trabaja-con-nosotros.html"

MAIN = """<main id="trabaja-main" class="jobs-page" data-main-content-parent="true">
  <section class="jobs-hero">
    <p class="jobs-kicker">Técnicos aliados · Toda Colombia</p>
    <h1>Trabaja con nosotros</h1>
    <p class="jobs-lead">Si sabes de soporte técnico, redes, cámaras o software, únete a Infinity Systems como aliado independiente en tu ciudad. Tú decides qué servicios tomas y ganas por cada uno que realizas.</p>
    <a class="jobs-cta" href="#postulacion">Postularme</a>
  </section>

  <section class="jobs-benefits" aria-label="Beneficios">
    <article>
      <h2>Trabaja en tu ciudad</h2>
      <p>Te llegan servicios de clientes cerca de ti, según la ciudad y las zonas que cubres.</p>
    </article>
    <article>
      <h2>Tú eliges</h2>
      <p>Aceptas o rechazas cada servicio. Sin horarios fijos ni turnos: manejas tu tiempo.</p>
    </article>
    <article>
      <h2>Ganas por servicio</h2>
      <p>Recibes un porcentaje de cada servicio que realizas, con liquidación clara cada mes.</p>
    </article>
    <article>
      <h2>Todo desde tu celular</h2>
      <p>Desde el Panel Técnico ves tus servicios, avisas «en camino» o «en sitio» y llevas tus resultados.</p>
    </article>
  </section>

  <section class="jobs-steps" aria-label="Cómo funciona">
    <h2>Cómo funciona</h2>
    <ol>
      <li><strong>Crea tu cuenta</strong><span>Con tu correo personal y verifícalo.</span></li>
      <li><strong>Postúlate</strong><span>Llena el formulario y adjunta tu hoja de vida en PDF.</span></li>
      <li><strong>Te contactamos</strong><span>Revisamos tu perfil y te escribimos por WhatsApp o correo.</span></li>
      <li><strong>Recibe servicios</strong><span>Si quedas, entras al Panel Técnico y empiezas a recibir servicios de tu ciudad.</span></li>
    </ol>
  </section>

  <section class="jobs-requirements" aria-label="Requisitos">
    <h2>Lo que necesitas</h2>
    <ul>
      <li>Experiencia en al menos una de nuestras especialidades.</li>
      <li>Celular con WhatsApp e internet.</li>
      <li>Tus propias herramientas de trabajo y forma de transportarte.</li>
      <li>Afiliación a seguridad social como independiente (salud, pensión y ARL).</li>
    </ul>
  </section>

  <section id="postulacion" class="jobs-apply" aria-labelledby="postulacion-titulo">
    <h2 id="postulacion-titulo">Postúlate</h2>
    <!-- public/js/auth.js llena este espacio: pide iniciar sesión o muestra el formulario. -->
    <div id="jobs-root" class="jobs-root"><p class="jobs-loading">Cargando el formulario…</p></div>
    <noscript><p>Para postularte necesitas activar JavaScript en tu navegador.</p></noscript>
  </section>
</main>"""


def replace_meta(html: str) -> str:
    html = re.sub(r"<title>.*?</title>", f"<title>{TITLE}</title>", html, count=1, flags=re.S)
    html = re.sub(r'(<meta name="description" content=")[^"]*(")', rf"\g<1>{DESCRIPTION}\2", html, count=1)
    html = re.sub(r'(<meta property="og:description" content=")[^"]*(")', rf"\g<1>{DESCRIPTION}\2", html, count=1)
    html = re.sub(r'(<meta name="twitter:description" content=")[^"]*(")', rf"\g<1>{DESCRIPTION}\2", html, count=1)
    html = re.sub(r'(<meta property="og:title" content=")[^"]*(")', rf"\g<1>{TITLE}\2", html, count=1)
    html = re.sub(r'(<meta name="twitter:title" content=")[^"]*(")', rf"\g<1>{TITLE}\2", html, count=1)
    html = re.sub(r'(<link rel="canonical" href=")[^"]*(")', rf"\g<1>{URL}\2", html, count=1)
    html = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf"\g<1>{URL}\2", html, count=1)
    # Estilos propios de esta página, después de los de Wix y de site-overrides.css.
    html = html.replace(
        '<link rel="stylesheet" href="public/css/site-overrides.css">',
        '<link rel="stylesheet" href="public/css/site-overrides.css">\n'
        '<link rel="stylesheet" href="public/css/trabaja.css">',
        1,
    )
    return html


def main() -> None:
    html = TEMPLATE.read_text(encoding="utf-8")
    start = html.index("<main")
    end = html.index("</main>") + len("</main>")
    html = html[:start] + MAIN + html[end:]
    html = replace_meta(html)
    if "public/css/trabaja.css" not in html:
        raise SystemExit("No se encontró site-overrides.css en la plantilla: revisa politicas.html")
    OUTPUT.write_text(html, encoding="utf-8")
    print(f"Listo: {OUTPUT.name} ({len(html) // 1024} KB)")


if __name__ == "__main__":
    main()
