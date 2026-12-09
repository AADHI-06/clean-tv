import hashlib
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from icon_manager import (  # noqa: E402
    ResolveError,
    discover_candidates,
    fetch_icon,
    link,
    load_registry,
    normalise_site,
    publish,
    refresh,
    resolve,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 200
PNG2 = b"\x89PNG\r\n\x1a\n" + b"\x11" * 200
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"></svg>'


def opener_for(pages: dict[str, tuple[bytes, str]]):
    """Fake network. Raises for anything not explicitly published."""
    calls: list[str] = []

    def opener(url: str):
        calls.append(url)
        if url not in pages:
            raise OSError(f"404 {url}")
        return pages[url]

    opener.calls = calls  # type: ignore[attr-defined]
    return opener


HTML_WITH_MANIFEST = b"""
<html><head>
  <link rel="icon" href="/favicon-32.png" sizes="32x32">
  <link rel="apple-touch-icon" href="/touch-180.png" sizes="180x180">
  <link rel="manifest" href="/site.webmanifest">
</head><body></body></html>
"""

MANIFEST = b"""
{"icons":[
  {"src":"/icons/small-96.png","sizes":"96x96","type":"image/png"},
  {"src":"/icons/large-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}
]}
"""


class NormaliseSite(unittest.TestCase):
    def test_adds_a_scheme(self):
        self.assertEqual(normalise_site("example.com"), "https://example.com/")

    def test_keeps_an_explicit_scheme_and_path(self):
        self.assertEqual(normalise_site("http://example.com/app"), "http://example.com/app")

    def test_rejects_rubbish(self):
        for bad in ("", "   ", "ftp://example.com"):
            with self.assertRaises(ResolveError):
                normalise_site(bad)


class Discovery(unittest.TestCase):
    def _pages(self):
        return {
            "https://brand.test/": (HTML_WITH_MANIFEST, "text/html"),
            "https://brand.test/site.webmanifest": (MANIFEST, "application/json"),
        }

    def test_prefers_the_sites_own_web_app_manifest(self):
        got = discover_candidates("brand.test", opener_for(self._pages()))
        self.assertEqual(got[0].origin, "manifest")

    def test_prefers_the_plain_logo_over_a_maskable_one(self):
        # The owner wants the logo exactly as the app publishes it; a maskable
        # icon is padded and full-bleed for launcher cropping.
        got = discover_candidates("brand.test", opener_for(self._pages()))
        urls = [c.url for c in got]
        self.assertLess(urls.index("https://brand.test/icons/small-96.png"), urls.index("https://brand.test/icons/large-512.png"))

    def test_monochrome_comes_last_among_manifest_icons(self):
        manifest = b"""{"icons":[
          {"src":"/mono.png","sizes":"512x512","purpose":"monochrome"},
          {"src":"/mask.png","sizes":"512x512","purpose":"maskable"},
          {"src":"/plain.png","sizes":"192x192","purpose":"any"}
        ]}"""
        pages = {
            "https://brand.test/": (b'<html><head><link rel="manifest" href="/m.json"></head></html>', "text/html"),
            "https://brand.test/m.json": (manifest, "application/json"),
        }
        urls = [c.url for c in discover_candidates("brand.test", opener_for(pages))]
        self.assertEqual(urls[:3], ["https://brand.test/plain.png", "https://brand.test/mask.png", "https://brand.test/mono.png"])

    def test_a_page_over_a_megabyte_is_read_from_its_head(self):
        big = b'<html><head><link rel="apple-touch-icon" href="/t.png" sizes="180x180"></head><body>' + b"x" * (3 * 1024 * 1024) + b"</body></html>"
        pages = {"https://brand.test/": (big, "text/html")}
        got = discover_candidates("brand.test", opener_for(pages))
        self.assertEqual(got[0].url, "https://brand.test/t.png")

    def test_falls_back_to_link_tags_when_there_is_no_manifest(self):
        pages = {"https://brand.test/": (b'<html><head><link rel="apple-touch-icon" href="/t.png" sizes="180x180"></head></html>', "text/html")}
        got = discover_candidates("brand.test", opener_for(pages))
        self.assertEqual(got[0].url, "https://brand.test/t.png")

    def test_always_offers_favicon_as_a_last_resort(self):
        pages = {"https://brand.test/": (b"<html></html>", "text/html")}
        got = discover_candidates("brand.test", opener_for(pages))
        self.assertEqual([c.url for c in got], ["https://brand.test/favicon.ico"])

    def test_resolves_relative_hrefs_against_the_site(self):
        pages = {"https://brand.test/": (b'<html><head><link rel="icon" href="assets/i.png"></head></html>', "text/html")}
        got = discover_candidates("https://brand.test/", opener_for(pages))
        self.assertIn("https://brand.test/assets/i.png", [c.url for c in got])

    def test_a_broken_manifest_does_not_lose_the_link_tags(self):
        pages = {
            "https://brand.test/": (HTML_WITH_MANIFEST, "text/html"),
            "https://brand.test/site.webmanifest": (b"{not json", "application/json"),
        }
        got = discover_candidates("brand.test", opener_for(pages))
        self.assertIn("https://brand.test/touch-180.png", [c.url for c in got])

    def test_an_unreachable_site_is_reported(self):
        with self.assertRaises(ResolveError):
            discover_candidates("brand.test", opener_for({}))


class Fetching(unittest.TestCase):
    def test_accepts_a_published_png(self):
        icon = fetch_icon("https://brand.test/i.png", opener_for({"https://brand.test/i.png": (PNG, "image/png")}))
        self.assertEqual(icon.suffix, ".png")
        self.assertEqual(icon.sha256, hashlib.sha256(PNG).hexdigest())

    def test_accepts_svg(self):
        icon = fetch_icon("https://brand.test/i.svg", opener_for({"https://brand.test/i.svg": (SVG, "image/svg+xml")}))
        self.assertEqual(icon.suffix, ".svg")

    def test_rejects_a_document_served_as_an_icon(self):
        with self.assertRaises(ResolveError):
            fetch_icon("https://brand.test/i", opener_for({"https://brand.test/i": (b"<html>", "text/html")}))

    def test_tolerates_a_mislabelled_type_when_the_extension_is_plain(self):
        icon = fetch_icon("https://brand.test/i.png", opener_for({"https://brand.test/i.png": (PNG, "application/octet-stream")}))
        self.assertEqual(icon.suffix, ".png")

    def test_rejects_an_empty_body(self):
        with self.assertRaises(ResolveError):
            fetch_icon("https://brand.test/i.png", opener_for({"https://brand.test/i.png": (b"", "image/png")}))

    def test_resolve_walks_past_a_candidate_that_fails(self):
        pages = {
            "https://brand.test/": (HTML_WITH_MANIFEST, "text/html"),
            "https://brand.test/site.webmanifest": (MANIFEST, "application/json"),
            # the best candidate 404s; the next one answers
            "https://brand.test/icons/small-96.png": (PNG, "image/png"),
        }
        icon = resolve("brand.test", opener_for(pages))
        self.assertEqual(icon.url, "https://brand.test/icons/small-96.png")

    def test_resolve_reports_when_nothing_is_usable(self):
        pages = {"https://brand.test/": (b"<html></html>", "text/html")}
        with self.assertRaises(ResolveError):
            resolve("brand.test", opener_for(pages))


class Registry(unittest.TestCase):
    def _pages(self, payload=PNG):
        return {
            "https://brand.test/": (b'<html><head><link rel="icon" href="/i.png"></head></html>', "text/html"),
            "https://brand.test/i.png": (payload, "image/png"),
        }

    def test_link_downloads_and_records_the_source(self):
        with TemporaryDirectory() as tmp:
            source = link(Path(tmp), "netflix", "brand.test", opener_for(self._pages()))
            self.assertEqual(source.file, "netflix.png")
            self.assertEqual(source.site, "brand.test")
            self.assertTrue((Path(tmp) / "netflix.png").is_file())
            self.assertEqual(load_registry(Path(tmp))["netflix"].sha256, source.sha256)

    def test_refresh_reports_no_change_when_the_icon_is_the_same(self):
        with TemporaryDirectory() as tmp:
            link(Path(tmp), "netflix", "brand.test", opener_for(self._pages()))
            report = refresh(Path(tmp), opener_for(self._pages()))
            self.assertEqual(report.unchanged, ["netflix"])
            self.assertEqual(report.changed, [])

    def test_refresh_picks_up_a_redesign_at_the_source(self):
        with TemporaryDirectory() as tmp:
            link(Path(tmp), "netflix", "brand.test", opener_for(self._pages()))
            report = refresh(Path(tmp), opener_for(self._pages(PNG2)))
            self.assertEqual(report.changed, ["netflix"])
            self.assertEqual((Path(tmp) / "netflix.png").read_bytes(), PNG2)
            self.assertTrue(report.any_change)

    def test_refresh_follows_the_icon_when_the_source_moves_it(self):
        with TemporaryDirectory() as tmp:
            link(Path(tmp), "netflix", "brand.test", opener_for(self._pages()))
            moved = {
                "https://brand.test/": (b'<html><head><link rel="icon" href="/brand-2027.png"></head></html>', "text/html"),
                "https://brand.test/brand-2027.png": (PNG2, "image/png"),
            }
            refresh(Path(tmp), opener_for(moved))
            self.assertEqual(load_registry(Path(tmp))["netflix"].url, "https://brand.test/brand-2027.png")

    def test_refresh_records_a_failure_without_losing_the_existing_icon(self):
        with TemporaryDirectory() as tmp:
            link(Path(tmp), "netflix", "brand.test", opener_for(self._pages()))
            report = refresh(Path(tmp), opener_for({}))
            self.assertEqual(report.changed, [])
            self.assertEqual(len(report.failed), 1)
            self.assertTrue((Path(tmp) / "netflix.png").is_file())

    def test_a_format_change_leaves_only_one_file(self):
        with TemporaryDirectory() as tmp:
            link(Path(tmp), "netflix", "brand.test", opener_for(self._pages()))
            svg_pages = {
                "https://brand.test/": (b'<html><head><link rel="icon" href="/i.svg"></head></html>', "text/html"),
                "https://brand.test/i.svg": (SVG, "image/svg+xml"),
            }
            refresh(Path(tmp), opener_for(svg_pages))
            self.assertEqual(sorted(p.name for p in Path(tmp).glob("netflix.*")), ["netflix.svg"])

    def test_refresh_can_be_limited_to_one_shortcut(self):
        with TemporaryDirectory() as tmp:
            link(Path(tmp), "netflix", "brand.test", opener_for(self._pages()))
            link(Path(tmp), "youtube", "brand.test", opener_for(self._pages()))
            report = refresh(Path(tmp), opener_for(self._pages()), only="netflix")
            self.assertEqual(report.unchanged, ["netflix"])

    def test_a_corrupt_registry_degrades_to_empty_rather_than_crashing(self):
        with TemporaryDirectory() as tmp:
            (Path(tmp) / "sources.json").write_text("{not json")
            self.assertEqual(load_registry(Path(tmp)), {})


class Publishing(unittest.TestCase):
    def test_publishes_files_and_a_manifest_with_hashes(self):
        import json

        pages = {
            "https://brand.test/": (b'<html><head><link rel="icon" href="/i.png"></head></html>', "text/html"),
            "https://brand.test/i.png": (PNG, "image/png"),
        }
        with TemporaryDirectory() as tmp:
            icons = Path(tmp) / "icons"
            source = link(icons, "netflix", "brand.test", opener_for(pages))
            target = Path(tmp) / "public" / "icons"
            result = publish(icons, target)

            self.assertEqual(result["published"], 1)
            self.assertTrue((target / "netflix.png").is_file())
            manifest = json.loads((target / "manifest.json").read_text())
            self.assertEqual(manifest["kind"], "personal-tv-icon-manifest")
            self.assertEqual(manifest["items"][0]["sha256"], source.sha256)
            self.assertEqual(manifest["items"][0]["url"], "https://brand.test/i.png")

    def test_reports_a_registry_entry_whose_file_is_gone(self):
        pages = {
            "https://brand.test/": (b'<html><head><link rel="icon" href="/i.png"></head></html>', "text/html"),
            "https://brand.test/i.png": (PNG, "image/png"),
        }
        with TemporaryDirectory() as tmp:
            icons = Path(tmp) / "icons"
            link(icons, "netflix", "brand.test", opener_for(pages))
            (icons / "netflix.png").unlink()
            result = publish(icons, Path(tmp) / "pub")
            self.assertEqual(result["missing"], ["netflix"])


if __name__ == "__main__":
    unittest.main()
