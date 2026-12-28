"""Agrega una «huella» (?v=...) a los estilos y scripts propios al publicar.

Por qué: el navegador guarda una hora los archivos de public/js/ y site-overrides.css.
Si una página nueva llega con estilos viejos guardados, algo puede verse mal por un
rato (por ejemplo, un botón nuevo sin su diseño). Con la huella, cada vez que un
archivo cambia, su dirección cambia y el navegador descarga la versión nueva.
La huella sale del contenido del archivo: si no cambia, se sigue usando el guardado.

Uso (lo corre scripts/build-site.sh): python3 scripts/versionar.py dist
"""
import hashlib
import re
import sys
from pathlib import Path

# Archivos propios cuyo nombre no cambia cuando cambia su contenido.
PROPIOS = [
    "public/css/site-overrides.css",
    "public/css/auth.css",
    "public/css/panel.css",
    "public/css/trabaja.css",
    "public/css/testimonios.css",
    "public/css/cliente.css",
    "public/css/arcavia.css",
    "public/js/infinity.js",
    "public/js/interactions.js",
    "public/js/auth.js",
    "public/js/panel.js",
    "public/js/reloj.js",
    "public/js/graficas.js",
    "public/js/cliente.js",
]


def huella(ruta: Path) -> str:
    return hashlib.sha256(ruta.read_bytes()).hexdigest()[:10]


def main(carpeta: str) -> None:
    base = Path(carpeta)
    versiones = {p: huella(base / p) for p in PROPIOS if (base / p).exists()}

    def poner(texto: str) -> str:
        for ruta, v in versiones.items():
            # Solo direcciones exactas entre comillas (sin ?v= previo).
            texto = re.sub(r'(["\'])' + re.escape(ruta) + r'\1', r"\g<1>" + ruta + "?v=" + v + r"\g<1>", texto)
        return texto

    # Primero infinity.js (carga auth.css y auth.js): su huella debe calcularse
    # después de cambiarle las direcciones internas.
    infinity = base / "public/js/infinity.js"
    if infinity.exists():
        infinity.write_text(poner(infinity.read_text(encoding="utf-8")), encoding="utf-8")
        versiones["public/js/infinity.js"] = huella(infinity)

    paginas = sorted(base.glob("*.html"))
    for pagina in paginas:
        pagina.write_text(poner(pagina.read_text(encoding="utf-8")), encoding="utf-8")
    print(f"Huellas de versión aplicadas a {len(versiones)} archivos en {len(paginas)} páginas.")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "dist")
