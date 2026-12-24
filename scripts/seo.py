"""Direcciones definitivas para los buscadores (lo corre build-site.sh sobre dist/).

Cloudflare Pages publica «soporte.html» en «/soporte» y redirige la primera a la
segunda. Este paso hace que la canónica, og:url, el mapa del sitio y los enlaces
internos usen siempre la dirección corta, que es la que responde sin redirigir.

Uso: python3 scripts/seo.py dist
"""
import re
import sys
from pathlib import Path

SITIO = "https://www.infinitysystems.tech/"


def corta(nombre: str) -> str:
    return "" if nombre == "index" else nombre


def main(carpeta: str) -> None:
    base = Path(carpeta)
    paginas = sorted(base.glob("*.html"))
    nombres = "|".join(re.escape(p.stem) for p in paginas if p.stem != "404")
    absoluta = re.compile(re.escape(SITIO) + rf"({nombres})\.html")
    enlace = re.compile(rf'(<a\b[^>]*?\shref=")/?({nombres})\.html(?=["?#])')

    for archivo in paginas + [base / "sitemap.xml"]:
        texto = archivo.read_text(encoding="utf-8")
        texto = absoluta.sub(lambda m: SITIO + corta(m[1]), texto)
        texto = enlace.sub(lambda m: m[1] + "/" + corta(m[2]), texto)
        archivo.write_text(texto, encoding="utf-8", newline="\n")

    # Si algo quedó con la dirección vieja, la publicación se detiene.
    malos = [a.name for a in paginas + [base / "sitemap.xml"] if absoluta.search(a.read_text(encoding="utf-8"))]
    if malos:
        raise SystemExit("Quedaron direcciones con .html en: " + ", ".join(malos))
    print(f"Direcciones definitivas aplicadas a {len(paginas)} páginas y al mapa del sitio.")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dist")
