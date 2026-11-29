#!/usr/bin/env python3
"""Descarga noticias de tecnología en español y las ordena por tema.

Fuentes: medios especializados en español (decisión del usuario, 29/11/2026).
Cada noticia recibe un tema («category») según las palabras de su título y su
resumen; la página Noticias muestra una tarjeta por tema, con las mismas cinco
líneas del Portafolio: soporte, redes, consultoria, desarrollo y ciberseguridad.
Las noticias que no encajan en ningún tema no se guardan.
"""

from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from urllib.error import URLError
from urllib.request import Request, urlopen
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "data" / "noticias.json"
MAX_FEED_BYTES = 8 * 1024 * 1024
MAX_ITEMS_PER_FEED = 30
MAX_TOTAL_ITEMS = 120
USER_AGENT = "InfinitySystemsNews/1.0 (+https://www.infinitysystems.tech)"

SOURCES = (
    {
        "name": "WeLiveSecurity (ESET)",
        "url": "https://www.welivesecurity.com/es/rss/feed/",
        "default": "ciberseguridad",
    },
    {
        "name": "Enter.co",
        "url": "https://www.enter.co/feed/",
    },
    {
        "name": "Impacto TIC",
        "url": "https://impactotic.co/feed/",
    },
    {
        "name": "Xataka",
        "url": "https://feeds.weblogssl.com/xataka2",
    },
    {
        "name": "Genbeta",
        "url": "https://feeds.weblogssl.com/genbeta",
    },
    {
        "name": "Hipertextual",
        "url": "https://hipertextual.com/feed",
    },
)

# Palabras de cada tema (sin tildes y en minúscula). El título debe tener al menos
# una palabra del tema (así no entran notas generales que solo la mencionan de paso
# en el resumen). Entre los temas con palabras en el título gana el de más puntos:
# 2 por palabra en el título y 1 en el resumen; si empatan, el primero de la lista.
CATEGORIES = (
    ("ciberseguridad", (
        "ciberseguridad", "ciberataque", "ciberataques", "ciberdelincuente", "ciberdelincuentes",
        "hacker", "hackers", "hackeo", "hackeado", "hackearon", "hackean", "malware", "ransomware", "phishing", "smishing",
        "vishing", "estafa", "estafas", "fraude", "fraudes", "vulnerabilidad", "vulnerabilidades",
        "contrasena", "contrasenas", "filtracion", "brecha", "robo de datos", "troyano", "virus",
        "spyware", "suplantacion", "amenaza", "amenazas", "seguridad informatica", "antivirus",
        "doble factor", "autenticacion", "parche de seguridad", "botnet", "gestor de contrasenas",
    )),
    ("redes", (
        "wifi", "wi-fi", "router", "routers", "redes", "fibra optica", "5g", "4g", "conectividad",
        "banda ancha", "internet", "starlink", "servidor", "servidores", "centro de datos",
        "centros de datos", "data center", "nube", "cloud", "dns", "vpn", "telecomunicaciones",
        "cobertura movil", "senal movil", "cableado", "mesh",
    )),
    ("soporte", (
        "windows", "computador", "computadores", "ordenador", "ordenadores", "portatil",
        "portatiles", "pc", "laptop", "macos", "macbook", "impresora", "impresoras",
        "disco duro", "ssd", "memoria ram", "hardware", "procesador", "procesadores",
        "office", "excel", "drivers", "controladores", "reparar", "reparacion", "mantenimiento",
        "copia de seguridad", "copias de seguridad", "respaldo", "pantalla azul", "bios",
    )),
    ("desarrollo", (
        "software", "aplicacion", "aplicaciones", "app", "apps", "programacion", "programador",
        "programadores", "desarrollador", "desarrolladores", "codigo", "api", "github", "python",
        "javascript", "inteligencia artificial", "ia", "chatgpt", "gemini", "copilot", "openai",
        "automatizacion", "automatizar", "saas", "codigo abierto", "linux", "navegador",
    )),
    ("consultoria", (
        "pymes", "pyme", "empresa", "empresas", "transformacion digital", "comercio electronico", "productividad", "mintic", "digitalizacion",
        "economia digital", "teletrabajo", "trabajo remoto", "emprendimiento", "emprendedores",
        "startup", "startups", "empresas tecnologicas", "gobierno digital", "regulacion",
        "proteccion de datos", "habeas data", "licencias de software", "factura electronica",
    )),
)


def normalize(text):
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(c for c in text if unicodedata.category(c) != "Mn")


def keyword_hits(text, words):
    return sum(1 for word in words if re.search(r"(?<![a-z0-9])" + re.escape(word) + r"(?![a-z0-9])", text))


def categorize(title, summary, default=None):
    title_n, summary_n = normalize(title), normalize(summary)
    best, best_score = None, 0
    for name, words in CATEGORIES:
        in_title = keyword_hits(title_n, words)
        if not in_title:
            continue
        score = 2 * in_title + keyword_hits(summary_n, words)
        if score > best_score:
            best, best_score = name, score
    return best or default


def local_name(tag):
    return tag.rsplit("}", 1)[-1].lower()


def child_text(element, names):
    for child in element:
        if local_name(child.tag) in names:
            return " ".join("".join(child.itertext()).split())
    return ""


def entry_link(element):
    for child in element:
        if local_name(child.tag) != "link":
            continue
        href = child.attrib.get("href", "").strip()
        if href and child.attrib.get("rel", "alternate") == "alternate":
            return href
        value = " ".join("".join(child.itertext()).split())
        if value:
            return value
    return ""


def parse_published(value):
    if not value:
        return None
    try:
        published = parsedate_to_datetime(value)
    except (TypeError, ValueError, OverflowError):
        try:
            published = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except (TypeError, ValueError, OverflowError):
            return None
    if published.tzinfo is None:
        published = published.replace(tzinfo=timezone.utc)
    return published.astimezone(timezone.utc).isoformat(timespec="seconds").replace(
        "+00:00", "Z"
    )


def plain_text(value):
    value = unescape(value)
    value = re.sub(r"(?is)<(script|style)\b[^>]*>.*?</\1>", " ", value)
    value = re.sub(r"<[^>]+>", " ", value)
    return " ".join(value.split())


def parse_feed(payload, source_name, default_category=None):
    root = ET.fromstring(payload)
    entries = [
        node
        for node in root.iter()
        if local_name(node.tag) in {"item", "entry"}
    ]
    articles = []
    seen = set()

    for entry in entries:
        title = plain_text(child_text(entry, {"title"}))
        url = entry_link(entry)
        if not title or not url or not url.startswith("https://"):
            continue

        key = url.rstrip("/").lower()
        if key in seen:
            continue
        seen.add(key)

        summary = child_text(
            entry, {"description", "summary", "encoded", "content"}
        )
        published = child_text(
            entry, {"pubdate", "published", "updated", "date"}
        )
        summary_text = plain_text(summary)
        # WordPress agrega «La entrada … se publicó primero en …»; se quita.
        summary_text = re.split(r"\b(La entrada|The post)\b", summary_text)[0].strip()
        category = categorize(title, summary_text, default_category)
        if not category:
            continue
        articles.append(
            {
                "title": title,
                "url": url,
                "source": source_name,
                "category": category,
                "publishedAt": parse_published(published),
                "summary": summary_text[:500],
            }
        )

    articles.sort(
        key=lambda item: item["publishedAt"] or "",
        reverse=True,
    )
    return articles[:MAX_ITEMS_PER_FEED]


def fetch_feed(source):
    request = Request(
        source["url"],
        headers={
            "User-Agent": USER_AGENT,
            "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml",
        },
    )
    with urlopen(request, timeout=25) as response:
        payload = response.read(MAX_FEED_BYTES + 1)
    if len(payload) > MAX_FEED_BYTES:
        raise ValueError("Feed response exceeded the 8 MiB limit")
    return payload


def existing_articles():
    if not OUTPUT.exists():
        return []
    previous = json.loads(OUTPUT.read_text(encoding="utf-8"))
    articles = previous.get("articles", [])
    return articles if isinstance(articles, list) else []


def collect_news():
    articles = []
    statuses = []
    failed_sources = set()

    for source in SOURCES:
        try:
            fetched = parse_feed(fetch_feed(source), source["name"], source.get("default"))
            if not fetched:
                raise ValueError("Feed contained no usable articles")
            articles.extend(fetched)
            statuses.append(
                {
                    "name": source["name"],
                    "url": source["url"],
                    "ok": True,
                    "itemCount": len(fetched),
                }
            )
        except (URLError, ET.ParseError, ValueError, OSError) as error:
            message = str(error)[:250] or error.__class__.__name__
            print(f"ERROR: {source['name']}: {message}", file=sys.stderr)
            failed_sources.add(source["name"])
            statuses.append(
                {
                    "name": source["name"],
                    "url": source["url"],
                    "ok": False,
                    "itemCount": 0,
                    "error": message,
                }
            )

    if not any(status["ok"] for status in statuses):
        raise RuntimeError("All official news feeds failed; existing cache was kept.")

    # Las noticias guardadas de una fuente que falló hoy se conservan (marcadas «stale»).
    if failed_sources:
        current_keys = {item["url"].rstrip("/").lower() for item in articles}
        for old_item in existing_articles():
            if old_item.get("source") not in failed_sources:
                continue
            key = str(old_item.get("url", "")).rstrip("/").lower()
            if key and key not in current_keys:
                carried_item = dict(old_item)
                carried_item["stale"] = True
                articles.append(carried_item)
                current_keys.add(key)

    articles.sort(key=lambda item: item["publishedAt"] or "", reverse=True)
    return {
        "updatedAt": datetime.now(timezone.utc)
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z"),
        "sourceStatus": statuses,
        "articles": articles[:MAX_TOTAL_ITEMS],
    }


def write_cache(payload):
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix(".json.tmp")
    temporary.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    temporary.replace(OUTPUT)


def main():
    try:
        payload = collect_news()
    except (RuntimeError, OSError, json.JSONDecodeError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        return 1

    write_cache(payload)
    successful = sum(1 for source in payload["sourceStatus"] if source["ok"])
    print(
        f"Updated {len(payload['articles'])} articles "
        f"from {successful}/{len(SOURCES)} official feeds."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
