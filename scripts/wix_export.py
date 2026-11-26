#!/usr/bin/env python3
"""Exporta el sitio de Wix Studio a páginas estáticas que no dependen de Wix.

Descarga el HTML que sirve Wix para cada página y lo convierte así:

* Cada bloque <style> pasa a un archivo CSS local (public/css). Los bloques que
  comparten todas las páginas quedan en archivos comunes para aprovechar la caché.
* Las fuentes que usa ese CSS se descargan a public/fonts. Solo se conservan las
  familias con licencia libre (SIL OFL); las comerciales que Wix licencia para sus
  propios sitios (Helvetica Neue, DIN Next...) se quitan porque el sitio no las usa.
* Las imágenes (<wow-image>) se descargan a public/img y se les pone el src que
  antes calculaba el JavaScript de Wix.
* Los videos de fondo (<wow-video>) apuntan a MP4 locales en public/assets;
  public/js/infinity.js elige 720p o 1080p y los reproduce.
* Se elimina el runtime de Wix (scripts, rastreadores, prefetch, el banner
  "Creado con Wix") y los enlaces pasan a las páginas locales.
* Las animaciones se conservan con @wix/interact y @wix/motion-presets (licencia
  MIT), alojadas en public/vendor.

Uso:
    python scripts/wix_export.py              # descarga de Wix y escribe en la raíz del repo
    python scripts/wix_export.py --out DIR    # escribe en otra carpeta (para probar)
    python scripts/wix_export.py --offline    # usa el HTML guardado en la caché

Solo necesita Python 3.9+. Si Pillow está instalado, las imágenes se optimizan a WebP.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

try:  # opcional: optimización de imágenes
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None

ROOT = Path(__file__).resolve().parents[1]

# --------------------------------------------------------------------------- configuración
WIX_BASE = "https://yoryis677.wixsite.com/prueba2"
SITE_URL = "https://www.infinitysystems.tech"
SITE_NAME = "Infinity Systems"
WIX_SITE_NAME = "My Site 1"  # nombre que tiene el sitio dentro de Wix
CONTACT_EMAIL = "diomedesjpp@hotmail.com"
PLACEHOLDER_EMAIL = "info@mysite.com"
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
)

# archivo local -> ruta de la página en Wix
PAGES = [
    {
        "file": "index.html",
        "wix": "",
        "description": (
            "Infinity Systems: soporte técnico, redes e infraestructura, consultoría "
            "tecnológica, desarrollo de software y ciberseguridad para personas y "
            "empresas en Colombia."
        ),
    },
    {
        # Página mantenida a mano: el contenido de <main> se edita directamente
        # (estilos en public/css/nosotros.css). El exportador no la sobrescribe.
        "file": "nosotros.html",
        "wix": "/Visión",
        "manual": True,
        "description": (
            "Conoce Infinity Systems: quiénes somos, nuestra misión, visión y los "
            "valores que guían nuestro servicio tecnológico."
        ),
    },
    {
        "file": "soluciones.html",
        "wix": "/Soluciones",
        "description": (
            "Soluciones de Infinity Systems: soporte y mantenimiento, redes e "
            "infraestructura, consultoría, desarrollo de software y ciberseguridad."
        ),
    },
    {
        "file": "noticias.html",
        "wix": "/soluciones",
        "description": "Noticias y novedades de tecnología de Infinity Systems.",
    },
    {
        "file": "soporte.html",
        "wix": "/Contacto",
        "description": (
            "Solicita soporte técnico de TI a Infinity Systems. Cuéntanos qué "
            "necesitas y te contactamos."
        ),
    },
    {
        "file": "politicas.html",
        "wix": "/Política-de-Privacidad",
        "description": (
            "Política de privacidad y tratamiento de datos personales de "
            "Infinity Systems."
        ),
    },
]

# Videos de fondo: uri del video en Wix -> MP4 locales (curados a mano).
# Si aparece un video nuevo, el exportador descarga las versiones 1080p/720p de Wix.
VIDEO_FILES = {
    "c837a6_8420aadea8e84c4f979334b25dbccb4d": {
        "1080": "public/assets/fondo-1080.mp4",
        "720": "public/assets/fondo.mp4",
    },
    "aff7c7_6805e63b49ec4e8fad62a9bda37ea1ea": {
        "1080": "public/assets/fondo2.mp4",
        "720": "public/assets/fondo2-720.mp4",
    },
}

# Familias tipográficas permitidas (todas SIL Open Font License).
OFL_FONT_FAMILIES = {
    "inter",
    "ibm-plex-mono",
    "jetbrains-mono",
    "wix-madefor-text-v2",
    "wix-madefor-text",
    "wix-madefor-display",
    "wix-madefor-display-v2",
    "madefor-text",
    "madefor-display",
    "madefor-display-bold",
}

# Librerías de animación (MIT) que se alojan en public/vendor/wix-interact/<clave>/.
# clave -> (raíz del paquete en jsDelivr, módulo de entrada relativo a esa raíz)
VENDOR_MODULES = {
    "interact": ("https://cdn.jsdelivr.net/npm/@wix/interact@2.8.2/", "dist/es/web.min.js"),
    "motion-presets": (
        "https://cdn.jsdelivr.net/npm/@wix/motion-presets@1.1.0/",
        "dist/browser/motion-presets.min.js",
    ),
}
# Los paquetes de npm no incluyen el archivo LICENSE; ambos salen del monorepo wix/interact.
VENDOR_LICENSE_URL = "https://raw.githubusercontent.com/wix/interact/master/LICENSE"

MAX_IMAGE_WIDTH = 2560
WIX_HOST_MARKERS = (
    "wixsite.com",
    "wix.com/",
    "parastorage.com",
    "wixstatic.com",
    "wixapps.net",
    "wix-host.com",
    "wixpress.com",
    "sentry-cdn.com",
)


# --------------------------------------------------------------------------- utilidades
def log(msg: str) -> None:
    print(msg, flush=True)


def slugify(text: str, max_len: int = 40) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text).strip("-").lower()
    return text[:max_len].strip("-") or "img"


def short_hash(data: bytes | str, n: int = 8) -> str:
    if isinstance(data, str):
        data = data.encode("utf-8")
    return hashlib.sha1(data).hexdigest()[:n]


class Downloader:
    """Descargas con reintentos y caché en disco."""

    def __init__(self, cache_dir: Path, offline: bool = False):
        self.cache_dir = cache_dir
        self.offline = offline
        cache_dir.mkdir(parents=True, exist_ok=True)

    def get(self, url: str, use_cache: bool = True) -> bytes:
        if url.startswith("//"):
            url = "https:" + url
        key = self.cache_dir / (short_hash(url, 16) + ".bin")
        if use_cache and key.exists():
            return key.read_bytes()
        if self.offline:
            raise RuntimeError(f"sin conexión y sin caché para {url}")
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        last_err = None
        for attempt in range(4):
            try:
                with urllib.request.urlopen(req, timeout=90) as resp:
                    data = resp.read()
                key.write_bytes(data)
                return data
            except (urllib.error.URLError, TimeoutError, ConnectionError) as err:
                last_err = err
                time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"no se pudo descargar {url}: {last_err}")


# --------------------------------------------------------------------------- parser mínimo de etiquetas
TAG_NAME_RE = re.compile(r"<([a-zA-Z][\w:-]*)")
ATTR_RE = re.compile(r"""([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?""")


def parse_start_tag(s: str, start: int):
    """Analiza la etiqueta de apertura que empieza en s[start].

    Devuelve (nombre, [(atributo, valor_crudo|None)], fin, autocerrada). Los valores
    se mantienen tal cual (con entidades HTML) para no alterar el marcado.
    """
    m = TAG_NAME_RE.match(s, start)
    if not m:
        raise ValueError(f"no hay etiqueta en {start}")
    name, i, attrs = m.group(1), m.end(), []
    n = len(s)
    while i < n:
        while i < n and s[i] in " \t\r\n\f":
            i += 1
        if s.startswith("/>", i):
            return name, attrs, i + 2, True
        if s[i] == ">":
            return name, attrs, i + 1, False
        am = ATTR_RE.match(s, i)
        if not am or am.end() == i:
            raise ValueError(f"atributo inválido en {i}: {s[i:i + 40]!r}")
        val = next((g for g in am.group(2, 3, 4) if g is not None), None)
        attrs.append((am.group(1), val))
        i = am.end()
    raise ValueError("etiqueta sin cerrar")


def build_start_tag(name: str, attrs, self_closing: bool = False) -> str:
    parts = [name]
    for key, val in attrs:
        parts.append(key if val is None else f'{key}="{val}"')
    return "<" + " ".join(parts) + ("/>" if self_closing else ">")


def get_attr(attrs, key):
    for k, v in attrs:
        if k == key:
            return v
    return None


def set_attr(attrs, key, raw_value):
    """Pone un atributo con un valor ya escapado (o None para atributo booleano)."""
    for idx, (k, _) in enumerate(attrs):
        if k == key:
            attrs[idx] = (key, raw_value)
            return attrs
    attrs.append((key, raw_value))
    return attrs


def del_attr(attrs, *keys):
    return [(k, v) for k, v in attrs if k not in keys]


def esc(value: str) -> str:
    return html.escape(value, quote=True)


def find_element_end(s: str, tag: str, content_start: int) -> int:
    """Índice justo después del cierre </tag> que empareja (cuenta anidamiento)."""
    depth = 1
    pat = re.compile(rf"<(/?){tag}\b", re.I)
    for m in pat.finditer(s, content_start):
        if m.group(1):
            depth -= 1
            if depth == 0:
                close = s.index(">", m.end())
                return close + 1
        else:
            depth += 1
    raise ValueError(f"no se encontró el cierre de <{tag}>")


# --------------------------------------------------------------------------- contexto de la exportación
class Exporter:
    def __init__(self, out_dir: Path, dl: Downloader):
        self.out = out_dir
        self.dl = dl
        self.font_files: dict[str, str] = {}  # url -> ruta relativa a public/fonts
        self.font_names_used: set[str] = set()
        self.image_files: dict[str, tuple[str, int, int]] = {}  # url -> (ruta, w, h)
        self.dropped_font_families: set[str] = set()
        self.warnings: list[str] = []
        self.link_map = self._build_link_map()

    # ---------------------------------------------------------------- enlaces
    @staticmethod
    def _norm_url(url: str) -> str:
        url = html.unescape(url).strip()
        url = urllib.parse.unquote(url)
        url = unicodedata.normalize("NFC", url)
        url = url.split("#")[0].split("?")[0]
        return url.rstrip("/")

    def _build_link_map(self):
        mapping = {}
        for page in PAGES:
            mapping[self._norm_url(WIX_BASE + page["wix"])] = page["file"]
        return mapping

    def rewrite_links(self, s: str) -> str:
        # Reconstruye solo las etiquetas <a> cuyo href apunta a Wix o al correo de plantilla
        out, pos = [], 0
        for m in re.finditer(r"<a\b[^>]*\bhref=", s):
            name, attrs, end, sc = parse_start_tag(s, m.start())
            href = get_attr(attrs, "href")
            target = self._map_href(href) if href is not None else None
            if target is None:
                continue
            new_href, local = target
            attrs = set_attr(attrs, "href", esc(new_href))
            if local:
                attrs = del_attr(attrs, "target", "rel")
            out.append(s[pos:m.start()])
            out.append(build_start_tag(name, attrs, sc))
            pos = end
        out.append(s[pos:])
        s = "".join(out)
        return s.replace(PLACEHOLDER_EMAIL, CONTACT_EMAIL)

    def _map_href(self, href: str):
        raw = html.unescape(href).strip()
        if raw.lower().startswith("mailto:") and PLACEHOLDER_EMAIL in raw:
            return f"mailto:{CONTACT_EMAIL}", False
        norm = self._norm_url(raw)
        if norm in self.link_map:
            return self.link_map[norm], True
        if norm in ("https://www.wix.com", "http://www.wix.com", "https://wix.com"):
            return "index.html", True
        if "wixsite.com" in norm or "wix.com" in norm:
            self.warnings.append(f"enlace a Wix sin equivalente local: {raw}")
        return None

    # ---------------------------------------------------------------- scripts y <head>
    def strip_runtime(self, s: str) -> str:
        def repl_script(m):
            attrs = m.group(1)
            if 'id="interactions-config-' in attrs and "application/json" in attrs:
                return m.group(0)
            return ""

        s = re.sub(r"<script\b([^>]*)>.*?</script>", repl_script, s, flags=re.S | re.I)

        def repl_link(m):
            tag = m.group(0)
            low = tag.lower()
            drop = (
                "icon" in low
                or 'rel="canonical"' in low
                or "modulepreload" in low
                or 'rel="prefetch"' in low
                or 'rel="preload"' in low
                or "preconnect" in low
                or "dns-prefetch" in low
            )
            if drop:
                return ""
            if any(marker in low for marker in WIX_HOST_MARKERS):
                self.warnings.append(f"<link> externo eliminado: {tag[:160]}")
                return ""
            return tag

        s = re.sub(r"<link\b[^>]*>", repl_link, s, flags=re.I)
        s = re.sub(r'<meta name="generator"[^>]*>\s*', "", s, flags=re.I)
        s = re.sub(r"<meta\b[^>]*http-equiv=\"X-Wix[^>]*>\s*", "", s, flags=re.I)
        return self.remove_element_by_id(s, "WIX_ADS")

    @staticmethod
    def remove_element_by_id(s: str, element_id: str) -> str:
        m = re.search(rf'<(\w+)\b[^>]*\bid="{re.escape(element_id)}"', s)
        if not m:
            return s
        tag = m.group(1)
        _, _, content_start, sc = parse_start_tag(s, m.start())
        end = content_start if sc else find_element_end(s, tag, content_start)
        return s[: m.start()] + s[end:]

    def fix_head(self, s: str, page: dict, css_links: str) -> str:
        url = SITE_URL + "/" + ("" if page["file"] == "index.html" else page["file"])
        s = s.replace(f" | {WIX_SITE_NAME}", f" | {SITE_NAME}")
        s = re.sub(
            r'(<meta property="og:site_name" content=")[^"]*(")', rf"\g<1>{SITE_NAME}\g<2>", s
        )
        s = re.sub(r'(<meta property="og:url" content=")[^"]*(")', rf"\g<1>{url}\g<2>", s)
        desc = esc(page["description"])
        head_extra = "\n".join(
            [
                f'<meta name="description" content="{desc}">',
                f'<meta property="og:description" content="{desc}">',
                f'<meta property="og:image" content="{SITE_URL}/public/img/og-image.jpg">',
                f'<meta name="twitter:description" content="{desc}">',
                f'<link rel="canonical" href="{url}">',
                '<link rel="icon" href="public/img/favicon.svg" type="image/svg+xml">',
                '<link rel="icon" href="public/img/favicon-32.png" sizes="32x32" type="image/png">',
                '<link rel="apple-touch-icon" href="public/img/apple-touch-icon.png">',
                '<meta name="theme-color" content="#000000">',
                css_links,
                '<link rel="stylesheet" href="public/css/site-overrides.css">',
                '<link rel="modulepreload" href="public/vendor/wix-interact/interact/dist/es/web.min.js">',
                '<script src="public/js/infinity.js" defer></script>',
                '<script type="module" src="public/js/interactions.js"></script>',
            ]
        )
        title_end = s.index("</title>") + len("</title>")
        return s[:title_end] + "\n" + head_extra + s[title_end:]

    # ---------------------------------------------------------------- CSS y fuentes
    def collect_styles(self, s: str):
        blocks = []
        for m in re.finditer(r"<style\b([^>]*)>(.*?)</style>", s, flags=re.S | re.I):
            css = self.rewrite_css(m.group(2))
            blocks.append({"start": m.start(), "end": m.end(), "css": css, "hash": short_hash(css, 12)})
        return blocks

    def rewrite_css(self, css: str) -> str:
        def repl_face(m):
            block = m.group(0)
            fam_m = re.search(r"font-family\s*:\s*([^;}]+)", block)
            family = fam_m.group(1).strip().strip("'\"").lower() if fam_m else ""
            if family not in OFL_FONT_FAMILIES:
                self.dropped_font_families.add(family)
                return ""
            if not self._latin_range(block):
                return ""
            src_m = re.search(r"src\s*:\s*([^;}]+)", block)
            if not src_m:
                return block
            entries = [e.strip() for e in re.split(r",(?![^()]*\))", src_m.group(1))]
            woff2 = [e for e in entries if "woff2" in e]
            keep = woff2 or entries
            new_entries = []
            for entry in keep:
                um = re.search(r"url\(\s*(['\"]?)([^'\")]+)\1\s*\)", entry)
                if not um:
                    new_entries.append(entry)
                    continue
                local = self.fetch_font(um.group(2), family)
                if local is None:
                    continue
                new_entries.append(entry.replace(um.group(0), f'url("../fonts/{local}")'))
            if not new_entries:
                return ""
            return block[: src_m.start(1)] + ",".join(new_entries) + block[src_m.end(1):]

        css = re.sub(r"@font-face\s*\{[^{}]*\}", repl_face, css, flags=re.I)
        leftovers = re.findall(r"url\(\s*['\"]?(https?:)?//[^)]+\)", css)
        if leftovers:
            self.warnings.append(f"url() remotas que quedan en el CSS: {len(leftovers)}")
        return css

    @staticmethod
    def _latin_range(block: str) -> bool:
        m = re.search(r"unicode-range\s*:\s*([^;}]+)", block)
        if not m:
            return True
        for part in m.group(1).split(","):
            part = part.strip().upper().replace("U+", "")
            if not part:
                continue
            if "?" in part:
                lo, hi = int(part.replace("?", "0"), 16), int(part.replace("?", "F"), 16)
            elif "-" in part:
                a, b = part.split("-", 1)
                lo, hi = int(a, 16), int(b, 16)
            else:
                lo = hi = int(part, 16)
            if lo <= 0x024F and hi >= 0x0000:
                return True
        return False

    def fetch_font(self, url: str, family: str):
        if url.startswith("data:"):
            return None
        if url.startswith("//"):
            url = "https:" + url
        if url in self.font_files:
            return self.font_files[url]
        try:
            data = self.dl.get(url)
        except RuntimeError as err:
            self.warnings.append(str(err))
            return None
        base = urllib.parse.unquote(urllib.parse.urlparse(url).path.rsplit("/", 1)[-1]) or "font"
        stem, _, ext = base.rpartition(".")
        stem = re.sub(r"[^\w.-]", "_", stem or base)
        name = f"{slugify(family)}/{stem}.{ext or 'woff2'}"
        if name in self.font_names_used:
            name = f"{slugify(family)}/{stem}-{short_hash(url, 6)}.{ext or 'woff2'}"
        self.font_names_used.add(name)
        path = self.out / "public" / "fonts" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        self.font_files[url] = name
        return name

    def write_css_bundles(self, pages_blocks: dict[str, list]):
        """Agrupa los bloques en archivos respetando el orden de la cascada."""
        sets = [set(b["hash"] for b in blocks) for blocks in pages_blocks.values()]
        common = set.intersection(*sets) if sets else set()
        css_dir = self.out / "public" / "css"
        css_dir.mkdir(parents=True, exist_ok=True)
        links = {}
        for page_file, blocks in pages_blocks.items():
            runs = []
            for b in blocks:
                kind = "comun" if b["hash"] in common else "pagina"
                if runs and runs[-1][0] == kind:
                    runs[-1][1].append(b)
                else:
                    runs.append((kind, [b]))
            tags = []
            for kind, run in runs:
                css = "\n".join(b["css"] for b in run)
                prefix = "wix-comun" if kind == "comun" else "wix-" + page_file.rsplit(".", 1)[0]
                fname = f"{prefix}.{short_hash(css, 10)}.css"
                (css_dir / fname).write_bytes(css.encode("utf-8"))
                tags.append(f'<link rel="stylesheet" href="public/css/{fname}">')
            links[page_file] = "\n".join(tags)
        return links

    @staticmethod
    def remove_styles(s: str, blocks) -> str:
        out, pos = [], 0
        for b in blocks:
            out.append(s[pos:b["start"]])
            pos = b["end"]
        out.append(s[pos:])
        return "".join(out)

    # ---------------------------------------------------------------- imágenes
    def fetch_image(self, uri: str, name_hint: str):
        url = uri if uri.startswith("http") else f"https://static.wixstatic.com/media/{uri}"
        if url in self.image_files:
            return self.image_files[url]
        data = self.dl.get(url)
        ext = url.rsplit(".", 1)[-1].lower() if "." in url.rsplit("/", 1)[-1] else "bin"
        hint = re.sub(r"\.(png|jpe?g|gif|webp|svg|avif)$", "", name_hint.strip(), flags=re.I)
        base = slugify(hint) if hint else "imagen"
        tag = short_hash(url, 6)
        width = height = 0
        if ext == "svg" or Image is None:
            out_ext, payload = ext, data
            if ext == "svg":
                vb = re.search(rb'viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"', data)
                if vb:
                    width, height = round(float(vb.group(1))), round(float(vb.group(2)))
        else:
            payload, out_ext, width, height = self._optimize_image(data, ext)
        rel = f"public/img/{base}-{tag}.{out_ext}"
        path = self.out / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(payload)
        self.image_files[url] = (rel, width, height)
        return self.image_files[url]

    @staticmethod
    def _optimize_image(data: bytes, ext: str):
        im = Image.open(io.BytesIO(data))
        if getattr(im, "is_animated", False):
            w, h = im.size
            return data, ext, w, h
        im.load()
        if im.width > MAX_IMAGE_WIDTH:
            new_h = round(im.height * MAX_IMAGE_WIDTH / im.width)
            im = im.resize((MAX_IMAGE_WIDTH, new_h), Image.LANCZOS)
        has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
        buf = io.BytesIO()
        if has_alpha:
            im.convert("RGBA").save(buf, "WEBP", quality=90, method=6)
        else:
            im.convert("RGB").save(buf, "WEBP", quality=82, method=6)
        webp = buf.getvalue()
        if len(webp) >= len(data) and ext in ("jpg", "jpeg", "png") and im.width <= MAX_IMAGE_WIDTH:
            original = Image.open(io.BytesIO(data))
            if original.width <= MAX_IMAGE_WIDTH:
                return data, ext, original.width, original.height
        return webp, "webp", im.width, im.height

    def process_images(self, s: str) -> str:
        out, pos = [], 0
        first_main_poster_done = False
        for m in re.finditer(r"<wow-image\b", s):
            if m.start() < pos:
                continue
            name, attrs, content_start, sc = parse_start_tag(s, m.start())
            end = s.index("</wow-image>", content_start)
            inner = s[content_start:end]
            info_raw = get_attr(attrs, "data-image-info")
            if not info_raw:
                continue
            info = json.loads(html.unescape(info_raw))
            idata = info.get("imageData") or {}
            uri = idata.get("uri")
            if not uri:
                continue
            mode = info.get("displayMode") or idata.get("displayMode")
            wid = get_attr(attrs, "id") or ""
            is_poster = wid.startswith("videoPoster_")
            hint = idata.get("name") or ("portada-video" if is_poster else "imagen")
            rel, w, h = self.fetch_image(uri, hint)
            in_header = s.rfind("<header", 0, m.start()) > s.rfind("</header>", 0, m.start())
            eager = in_header or (is_poster and not first_main_poster_done and not in_header)
            if is_poster and not in_header:
                first_main_poster_done = True

            fp = idata.get("focalPoint") or {}
            fx, fy = fp.get("x", 50), fp.get("y", 50)
            if mode == "fit":
                style = "width:100%;height:100%;object-fit:contain;object-position:50% 50%"
            elif mode is None:
                style = "width:100%;object-fit:cover"
            else:
                style = f"width:100%;height:100%;object-fit:cover;object-position:{fx}% {fy}%"

            img_m = re.search(r"<img\b", inner)
            if not img_m:
                continue
            iname, iattrs, iend, isc = parse_start_tag(inner, img_m.start())
            iattrs = del_attr(iattrs, "src", "srcset", "style", "loading", "decoding", "fetchpriority")
            iattrs = set_attr(iattrs, "src", esc(rel))
            if w and h:
                iattrs = set_attr(iattrs, "width", str(w))
                iattrs = set_attr(iattrs, "height", str(h))
            iattrs = set_attr(iattrs, "style", esc(style))
            iattrs = set_attr(iattrs, "decoding", "async")
            iattrs = set_attr(iattrs, "loading", "eager" if eager else "lazy")
            if eager:
                iattrs = set_attr(iattrs, "fetchpriority", "high")
            new_inner = inner[: img_m.start()] + build_start_tag(iname, iattrs, True) + inner[iend:]

            attrs = del_attr(attrs, "data-image-info", "data-has-ssr-src")
            if is_poster:
                attrs = set_attr(attrs, "data-poster", None)
            out.append(s[pos:m.start()])
            out.append(build_start_tag(name, attrs, False) + new_inner)
            pos = end
        out.append(s[pos:])
        return "".join(out)

    # ---------------------------------------------------------------- videos
    def video_sources(self, info: dict) -> dict:
        uri = info.get("uri", "")
        files = dict(VIDEO_FILES.get(uri, {}))
        for quality in ("1080", "720"):
            rel = files.get(quality) or f"public/assets/{uri}-{quality}.mp4"
            files[quality] = rel
            path = self.out / rel
            if path.exists() or (ROOT / rel).exists():
                continue
            src = next(
                (
                    t["url"]
                    for q in info.get("sources", [])
                    if q.get("quality") == f"{quality}p"
                    for t in q.get("types", [])
                    if t.get("format") == "mp4"
                ),
                None,
            )
            if not src:
                self.warnings.append(f"video {uri}: no hay versión {quality}p en Wix")
                continue
            log(f"  descargando video {uri} {quality}p de Wix")
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(self.dl.get(src))
        return files

    def process_videos(self, s: str) -> str:
        out, pos = [], 0
        for m in re.finditer(r"<wow-video\b", s):
            name, attrs, content_start, sc = parse_start_tag(s, m.start())
            info_raw = get_attr(attrs, "data-video-info")
            if not info_raw:
                continue
            info = json.loads(html.unescape(info_raw))
            files = self.video_sources(info)
            hd = next((q for q in info.get("sources", []) if q.get("quality") == "1080p"), None)
            ratio = (hd["width"] / hd["height"]) if hd and hd.get("height") else 16 / 9
            attrs = del_attr(attrs, "data-video-info")
            attrs = set_attr(attrs, "data-video-name", esc(info.get("name", "")))
            vm = re.compile(r"<video\b").search(s, content_start)
            vname, vattrs, vend, vsc = parse_start_tag(s, vm.start())
            vattrs = del_attr(vattrs, "crossorigin", "src", "autoplay")
            vattrs = set_attr(vattrs, "preload", "none")
            vattrs = set_attr(vattrs, "data-src-1080", esc(files["1080"]))
            vattrs = set_attr(vattrs, "data-src-720", esc(files["720"]))
            vattrs = set_attr(
                vattrs, "style", esc(f"--aspect-ratio:{ratio};--focal-x:50;--focal-y:50")
            )
            out.append(s[pos:m.start()])
            out.append(build_start_tag(name, attrs, False))
            out.append(s[content_start:vm.start()])
            out.append(build_start_tag(vname, vattrs, vsc))
            pos = vend
        out.append(s[pos:])
        return "".join(out)

    # ---------------------------------------------------------------- librerías de animación
    def vendor_animation_libs(self):
        base = self.out / "public" / "vendor" / "wix-interact"
        for key, (root_url, entry) in VENDOR_MODULES.items():
            self._vendor_module(root_url + entry, base / key, root_url, set())
            for name, url in (("package.json", root_url + "package.json"), ("LICENSE", VENDOR_LICENSE_URL)):
                try:
                    (base / key / name).write_bytes(self.dl.get(url))
                except RuntimeError as err:
                    self.warnings.append(f"{name} de {key}: {err}")

    def _vendor_module(self, url: str, dest_dir: Path, root_url: str, seen: set):
        """Descarga un módulo ES y, recursivamente, sus imports relativos (misma estructura)."""
        if url in seen:
            return
        seen.add(url)
        if not url.startswith(root_url):
            self.warnings.append(f"import fuera del paquete, no se aloja: {url}")
            return
        data = self.dl.get(url).decode("utf-8")
        path = dest_dir / url[len(root_url):].split("?")[0]
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data.encode("utf-8"))
        for spec in re.findall(r"""(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)["']([^"']+)["']""", data):
            if spec.startswith(("./", "../")):
                self._vendor_module(urllib.parse.urljoin(url, spec), dest_dir, root_url, seen)
            elif spec.startswith(("/", "http:", "https:")) or re.match(r"^[@a-z]", spec):
                self.warnings.append(f"{path.name}: import no relativo '{spec}' (revisar)")

    # ---------------------------------------------------------------- verificación
    def leftover_wix_refs(self, s: str):
        found = {}
        for marker in WIX_HOST_MARKERS:
            for m in re.finditer(re.escape(marker), s):
                ctx = s[max(0, m.start() - 60): m.end() + 40].replace("\n", " ")
                found.setdefault(marker, []).append(ctx)
        return found


# --------------------------------------------------------------------------- main
def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--out", type=Path, default=ROOT, help="carpeta de salida (por defecto, la raíz del repo)")
    ap.add_argument("--cache", type=Path, default=ROOT / ".cache" / "wix-export", help="caché de descargas")
    ap.add_argument("--offline", action="store_true", help="no descargar; usar solo la caché")
    ap.add_argument("--refresh-html", action="store_true", help="volver a descargar el HTML aunque esté en caché")
    ap.add_argument(
        "--incluir-manuales",
        action="store_true",
        help="regenerar también las páginas mantenidas a mano (¡sobrescribe sus cambios!)",
    )
    args = ap.parse_args(argv)

    out = args.out.resolve()
    dl = Downloader(args.cache.resolve(), offline=args.offline)
    ex = Exporter(out, dl)

    pages = [p for p in PAGES if args.incluir_manuales or not p.get("manual")]
    for page in PAGES:
        if page not in pages:
            log(f"{page['file']}: página mantenida a mano, no se regenera")

    raw_pages = {}
    for page in pages:
        url = WIX_BASE + urllib.parse.quote(page["wix"])
        log(f"descargando {page['file']} <- {url}")
        raw_pages[page["file"]] = dl.get(url, use_cache=not args.refresh_html).decode("utf-8")

    stage1, blocks_by_page = {}, {}
    for page in pages:
        s = ex.strip_runtime(raw_pages[page["file"]])
        blocks = ex.collect_styles(s)
        blocks_by_page[page["file"]] = blocks
        stage1[page["file"]] = ex.remove_styles(s, blocks)
    css_links = ex.write_css_bundles(blocks_by_page)

    for page in pages:
        s = stage1[page["file"]]
        s = ex.process_images(s)
        s = ex.process_videos(s)
        s = ex.rewrite_links(s)
        s = ex.fix_head(s, page, css_links[page["file"]])
        dest = out / page["file"]
        dest.write_bytes(s.encode("utf-8"))
        leftovers = ex.leftover_wix_refs(s)
        log(f"  {page['file']}: {len(s) / 1024:.0f} KB" + (f"  restos Wix: { {k: len(v) for k, v in leftovers.items()} }" if leftovers else ""))
        for marker, ctxs in leftovers.items():
            for c in ctxs[:3]:
                ex.warnings.append(f"{page['file']}: resto '{marker}': …{c}…")

    ex.vendor_animation_libs()

    log(f"fuentes descargadas: {len(ex.font_files)}  imágenes: {len(ex.image_files)}")
    if ex.dropped_font_families:
        log(f"familias de fuentes omitidas (no OFL o no usadas): {sorted(ex.dropped_font_families)}")
    for w in ex.warnings:
        log(f"AVISO: {w}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
