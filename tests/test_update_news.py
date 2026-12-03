import unittest

from scripts.update_news import parse_feed, parse_published, plain_text


class ParseFeedTests(unittest.TestCase):
    def test_parses_rss_items_and_cleans_summaries(self):
        payload = """<?xml version="1.0"?>
        <rss version="2.0"><channel>
          <item>
            <title>Nueva alerta de ciberseguridad</title>
            <link>https://official.example/alerta</link>
            <pubDate>Wed, 25 Nov 2026 12:30:00 GMT</pubDate>
            <description><![CDATA[<p>Aviso <b>importante</b> de seguridad.</p>]]></description>
          </item>
        </channel></rss>""".encode("utf-8")

        articles = parse_feed(payload, "Official Security")

        self.assertEqual(len(articles), 1)
        self.assertEqual(articles[0]["title"], "Nueva alerta de ciberseguridad")
        self.assertEqual(articles[0]["source"], "Official Security")
        self.assertEqual(articles[0]["summary"], "Aviso importante de seguridad.")
        self.assertEqual(articles[0]["publishedAt"], "2026-11-25T12:30:00Z")
        self.assertEqual(articles[0]["category"], "ciberseguridad")

    def test_skips_items_without_topic_unless_source_has_default(self):
        # Desde el 29/11/2026 cada noticia necesita un tema; las que no encajan no se guardan,
        # salvo que la fuente tenga un tema por defecto (como ESET -> ciberseguridad).
        payload = b"""<?xml version="1.0"?>
        <rss version="2.0"><channel>
          <item>
            <title>Receta de cocina</title>
            <link>https://official.example/receta</link>
            <description>Sin relacion con tecnologia.</description>
          </item>
        </channel></rss>"""

        self.assertEqual(parse_feed(payload, "Fuente general"), [])

        articles = parse_feed(payload, "ESET", default_category="ciberseguridad")
        self.assertEqual(len(articles), 1)
        self.assertEqual(articles[0]["category"], "ciberseguridad")

    def test_parses_atom_links_and_skips_non_https_items(self):
        payload = b"""<?xml version="1.0"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <title>Cloud advisory</title>
            <link rel="alternate" href="https://official.example/advisory"/>
            <updated>2026-11-25T08:00:00-05:00</updated>
            <summary>Review the advisory.</summary>
          </entry>
          <entry>
            <title>Unsafe link</title>
            <link href="http://example.test/unsafe"/>
          </entry>
        </feed>"""

        articles = parse_feed(payload, "Cloud Security")

        self.assertEqual(len(articles), 1)
        self.assertEqual(articles[0]["url"], "https://official.example/advisory")
        self.assertEqual(articles[0]["publishedAt"], "2026-11-25T13:00:00Z")

    def test_parses_common_date_and_html_entities(self):
        self.assertEqual(
            parse_published("2026-11-25T12:30:00Z"),
            "2026-11-25T12:30:00Z",
        )
        self.assertEqual(
            plain_text("New&nbsp;<strong>security</strong> &amp; cloud news"),
            "New security & cloud news",
        )


if __name__ == "__main__":
    unittest.main()
