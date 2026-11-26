import unittest

from scripts.update_news import parse_feed, parse_published, plain_text


class ParseFeedTests(unittest.TestCase):
    def test_parses_rss_items_and_cleans_summaries(self):
        payload = b"""<?xml version="1.0"?>
        <rss version="2.0"><channel>
          <item>
            <title>Security update</title>
            <link>https://official.example/security-update</link>
            <pubDate>Wed, 25 Nov 2026 12:30:00 GMT</pubDate>
            <description><![CDATA[<p>Important <b>security</b> notice.</p>]]></description>
          </item>
        </channel></rss>"""

        articles = parse_feed(payload, "Official Security")

        self.assertEqual(len(articles), 1)
        self.assertEqual(articles[0]["title"], "Security update")
        self.assertEqual(articles[0]["source"], "Official Security")
        self.assertEqual(articles[0]["summary"], "Important security notice.")
        self.assertEqual(articles[0]["publishedAt"], "2026-11-25T12:30:00Z")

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
