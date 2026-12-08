import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from wallpaper_manager.icons import MAX_ICON_BYTES, clear_icon, import_icon, list_icons  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"></svg>'


class Icons(unittest.TestCase):
    def test_imports_and_names_after_the_shortcut(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "whatever.png"
            src.write_bytes(PNG)
            icons = Path(tmp) / "icons"
            report = import_icon(src, icons, "netflix")
            self.assertEqual(len(report.imported), 1)
            self.assertEqual(report.imported[0].name, "netflix.png")

    def test_accepts_svg(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "logo.svg"
            src.write_bytes(SVG)
            report = import_icon(src, Path(tmp) / "icons", "youtube")
            self.assertEqual(len(report.imported), 1)

    def test_rejects_an_svg_that_is_not_one(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "fake.svg"
            src.write_text("just text")
            report = import_icon(src, Path(tmp) / "icons", "youtube")
            self.assertEqual(report.imported, [])
            self.assertIn("does not look like SVG", report.skipped[0])

    def test_rejects_an_unknown_shortcut(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "a.png"
            src.write_bytes(PNG)
            report = import_icon(src, Path(tmp) / "icons", "spotify")
            self.assertIn("not a known shortcut id", report.skipped[0])

    def test_rejects_a_renamed_non_image(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "a.png"
            src.write_text("nope")
            report = import_icon(src, Path(tmp) / "icons", "netflix")
            self.assertIn("not a recognisable image", report.skipped[0])

    def test_rejects_an_oversized_icon(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "a.png"
            src.write_bytes(PNG + b"0" * MAX_ICON_BYTES)
            report = import_icon(src, Path(tmp) / "icons", "netflix")
            self.assertIn("exceeds", report.skipped[0])

    def test_refuses_to_replace_without_permission(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "a.png"
            src.write_bytes(PNG)
            icons = Path(tmp) / "icons"
            import_icon(src, icons, "netflix")
            again = import_icon(src, icons, "netflix")
            self.assertIn("already staged", again.skipped[0])
            forced = import_icon(src, icons, "netflix", overwrite=True)
            self.assertEqual(len(forced.imported), 1)

    def test_overwrite_does_not_leave_a_second_extension_behind(self):
        with TemporaryDirectory() as tmp:
            icons = Path(tmp) / "icons"
            png = Path(tmp) / "a.png"
            png.write_bytes(PNG)
            svg = Path(tmp) / "a.svg"
            svg.write_bytes(SVG)
            import_icon(png, icons, "netflix")
            import_icon(svg, icons, "netflix", overwrite=True)
            self.assertEqual(len(list(icons.glob("netflix.*"))), 1)

    def test_list_and_clear(self):
        with TemporaryDirectory() as tmp:
            icons = Path(tmp) / "icons"
            src = Path(tmp) / "a.png"
            src.write_bytes(PNG)
            import_icon(src, icons, "netflix")
            self.assertEqual(list(list_icons(icons)), ["netflix"])
            self.assertEqual(clear_icon(icons, "netflix"), 1)
            self.assertEqual(list_icons(icons), {})

    def test_list_of_a_missing_folder_is_empty(self):
        self.assertEqual(list_icons(Path("/nonexistent-icons")), {})


if __name__ == "__main__":
    unittest.main()
