import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from wallpaper_manager import export_library, import_images, scan_library  # noqa: E402
from wallpaper_manager.library import MAX_IMAGE_BYTES, ensure_collections, sniff  # noqa: E402

JPEG = b"\xff\xd8\xff" + b"\x00" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


class Sniffing(unittest.TestCase):
    def test_identifies_by_content_not_extension(self):
        with TemporaryDirectory() as tmp:
            p = Path(tmp) / "actually-a-jpeg.png"
            p.write_bytes(JPEG)
            self.assertEqual(sniff(p), "image/jpeg")

    def test_rejects_a_renamed_text_file(self):
        with TemporaryDirectory() as tmp:
            p = Path(tmp) / "fake.jpg"
            p.write_text("not an image")
            self.assertIsNone(sniff(p))


class Library(unittest.TestCase):
    def test_creates_the_five_default_collections(self):
        with TemporaryDirectory() as tmp:
            made = ensure_collections(Path(tmp))
            self.assertEqual(len(made), 5)
            self.assertEqual(ensure_collections(Path(tmp)), [])

    def test_scan_counts_per_collection_and_reports_skips(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            ensure_collections(root)
            (root / "nature" / "a.jpg").write_bytes(JPEG)
            (root / "nature" / "b.png").write_bytes(PNG)
            (root / "space" / "c.jpg").write_bytes(JPEG)
            (root / "space" / "readme.txt").write_text("x")
            (root / "space" / "broken.jpg").write_text("not an image")
            report = scan_library(root)
            self.assertEqual(report.by_collection(), {"nature": 2, "space": 1})
            self.assertEqual(len(report.skipped), 2)

    def test_scan_of_a_missing_folder_is_not_an_error(self):
        report = scan_library(Path("/nonexistent-library-path"))
        self.assertEqual(report.entries, [])
        self.assertEqual(len(report.skipped), 1)

    def test_import_copies_and_refuses_duplicates(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "lib"
            src = Path(tmp) / "a.jpg"
            src.write_bytes(JPEG)
            first = import_images([src], root, "nature")
            self.assertEqual(len(first.entries), 1)
            second = import_images([src], root, "nature")
            self.assertEqual(len(second.entries), 0)
            self.assertIn("already in", second.skipped[0])
            third = import_images([src], root, "nature", overwrite=True)
            self.assertEqual(len(third.entries), 1)

    def test_import_rejects_oversize_and_non_images(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "lib"
            big = Path(tmp) / "big.jpg"
            big.write_bytes(b"\xff\xd8\xff" + b"0" * MAX_IMAGE_BYTES)
            bad = Path(tmp) / "bad.jpg"
            bad.write_text("nope")
            report = import_images([big, bad, Path(tmp) / "ghost.jpg"], root, "personal")
            self.assertEqual(report.entries, [])
            self.assertEqual(len(report.skipped), 3)

    def test_export_preserves_collections_and_guards_a_full_folder(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "lib"
            import_images([_make(Path(tmp) / "x.jpg")], root, "space")
            out = Path(tmp) / "out"
            export_library(root, out)
            self.assertTrue((out / "space" / "x.jpg").is_file())
            with self.assertRaises(FileExistsError):
                export_library(root, out)


def _make(path: Path) -> Path:
    path.write_bytes(JPEG)
    return path


if __name__ == "__main__":
    unittest.main()


class Publish(unittest.TestCase):
    def test_publishes_images_and_a_manifest(self):
        import json
        from wallpaper_manager import publish_library

        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "lib"
            import_images([_make(Path(tmp) / "a.jpg")], root, "nature")
            import_images([_make(Path(tmp) / "b.jpg")], root, "space")
            target = Path(tmp) / "public" / "wallpapers"
            result = publish_library(root, target)

            self.assertEqual(result["published"], 2)
            self.assertTrue((target / "nature" / "a.jpg").is_file())
            manifest = json.loads((target / "manifest.json").read_text())
            self.assertEqual(manifest["kind"], "personal-tv-wallpaper-manifest")
            self.assertEqual(sorted(manifest["collections"]), ["nature", "space"])
            self.assertEqual({i["file"] for i in manifest["items"]}, {"a.jpg", "b.jpg"})

    def test_refuses_to_replace_published_files_without_permission(self):
        from wallpaper_manager import publish_library

        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "lib"
            import_images([_make(Path(tmp) / "a.jpg")], root, "nature")
            target = Path(tmp) / "pub"
            publish_library(root, target)
            with self.assertRaises(FileExistsError):
                publish_library(root, target)
            publish_library(root, target, overwrite=True)

    def test_lists_stale_files_without_deleting_them(self):
        from wallpaper_manager import publish_library

        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "lib"
            import_images([_make(Path(tmp) / "a.jpg")], root, "nature")
            target = Path(tmp) / "pub"
            target.mkdir()
            (target / "nature").mkdir()
            leftover = target / "nature" / "old.jpg"
            leftover.write_bytes(JPEG)
            result = publish_library(root, target)
            self.assertIn(str(leftover), result["stale"])
            self.assertTrue(leftover.is_file())

    def test_skips_non_images_in_the_library(self):
        from wallpaper_manager import publish_library

        with TemporaryDirectory() as tmp:
            root = Path(tmp) / "lib"
            import_images([_make(Path(tmp) / "a.jpg")], root, "nature")
            (root / "nature" / "notes.txt").write_text("x")
            result = publish_library(root, Path(tmp) / "pub")
            self.assertEqual(result["published"], 1)
            self.assertTrue(any("notes.txt" in s for s in result["skipped"]))
