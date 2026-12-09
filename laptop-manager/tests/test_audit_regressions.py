"""Regression tests for defects found in the December 2026 audit.

Each test reproduces the original failure; see documentation/audit-2026-12.md.
"""

import hashlib
import io
import json
import sys
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import main  # noqa: E402
from backup_manager import BackupError, create_archive, export_config, load_default_config, restore_archive  # noqa: E402
from device_manager.base import DeviceCapability  # noqa: E402
from device_manager.mock import MockDeviceAdapter  # noqa: E402
from icon_manager import link, load_registry, publish, refresh  # noqa: E402
from icon_manager.resolver import USER_AGENT  # noqa: E402
from backup_manager import backup as backup_module  # noqa: E402
from wallpaper_manager.icons import import_icon  # noqa: E402
from wallpaper_manager.library import import_images, is_valid_collection_name  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
PNG_B = b"\x89PNG\r\n\x1a\n" + b"\x01" * 64


def _archive(path: Path, members: dict[str, bytes]) -> Path:
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("manifest.json", json.dumps({"kind": "personal-tv-archive", "archiveVersion": 1}))
        zf.writestr("config.json", json.dumps(load_default_config()))
        for name, data in members.items():
            zf.writestr(name, data)
    return path


class KeepPreviousNeverOverwritesACopy(unittest.TestCase):
    def test_two_replacements_in_the_same_second_keep_the_original(self):
        with TemporaryDirectory() as tmp:
            target = Path(tmp) / "config.json"
            export_config({"v": "original"}, target)
            export_config({"v": "second"}, target, overwrite=True)
            export_config({"v": "third"}, target, overwrite=True)
            kept = [json.loads(p.read_text())["v"] for p in Path(tmp).glob("config.replaced-*")]
            self.assertEqual(sorted(kept), ["original", "second"])
            self.assertEqual(json.loads(target.read_text())["v"], "third")


class ArchiveOverwriteKeepsThePreviousArchive(unittest.TestCase):
    def test_overwriting_an_archive_keeps_the_old_one(self):
        with TemporaryDirectory() as tmp:
            dest = Path(tmp) / "b.ptvbak"
            dest.write_bytes(b"the only good copy")
            create_archive(load_default_config(), None, dest, overwrite=True)
            kept = list(Path(tmp).glob("b.replaced-*.ptvbak"))
            self.assertEqual(len(kept), 1)
            self.assertEqual(kept[0].read_bytes(), b"the only good copy")
            self.assertTrue(zipfile.is_zipfile(dest))

    def test_an_invalid_config_does_not_touch_the_existing_archive(self):
        with TemporaryDirectory() as tmp:
            dest = Path(tmp) / "b.ptvbak"
            dest.write_bytes(b"keep me")
            cfg = load_default_config()
            cfg["clock"]["format"] = "sundial"
            with self.assertRaises(BackupError):
                create_archive(cfg, None, dest, overwrite=True)
            self.assertEqual(dest.read_bytes(), b"keep me")
            self.assertEqual(list(Path(tmp).glob("b.replaced-*")), [])


class RestoreRefusesUnsafeMembersBeforeWriting(unittest.TestCase):
    def assert_refused_and_untouched(self, members: dict[str, bytes]):
        with TemporaryDirectory() as tmp:
            archive = _archive(Path(tmp) / "x.ptvbak", members)
            out = Path(tmp) / "out"
            with self.assertRaises(BackupError):
                restore_archive(archive, out)
            self.assertFalse((out / "config.json").exists(), "config must not be written on refusal")

    def test_dot_dot_member(self):
        self.assert_refused_and_untouched({"wallpapers/..": b"x"})

    def test_traversing_member_is_flattened_inside_the_target(self):
        with TemporaryDirectory() as tmp:
            archive = _archive(Path(tmp) / "x.ptvbak", {"wallpapers/../../evil.jpg": PNG})
            out = Path(tmp) / "deep" / "out"
            restore_archive(archive, out)
            self.assertTrue((out / "wallpapers" / "evil.jpg").is_file())
            self.assertFalse((Path(tmp) / "evil.jpg").exists())
            self.assertFalse((Path(tmp) / "deep" / "evil.jpg").exists())

    def test_non_image_member(self):
        self.assert_refused_and_untouched({"wallpapers/run.exe": b"MZ"})

    def test_duplicate_names_after_flattening(self):
        self.assert_refused_and_untouched({"wallpapers/a/x.jpg": PNG, "wallpapers/b/x.jpg": PNG_B})

    def test_a_normal_archive_still_restores(self):
        with TemporaryDirectory() as tmp:
            archive = _archive(Path(tmp) / "x.ptvbak", {"wallpapers/a.jpg": PNG})
            result = restore_archive(archive, Path(tmp) / "out")
            self.assertEqual(result["restored"], 2)
            self.assertEqual((Path(tmp) / "out" / "wallpapers" / "a.jpg").read_bytes(), PNG)


class IconPublishing(unittest.TestCase):
    def test_hand_supplied_icons_are_published(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "y.png"
            src.write_bytes(PNG)
            icons = Path(tmp) / "icons"
            import_icon(src, icons, "youtube")
            target = Path(tmp) / "pub"
            result = publish(icons, target)
            self.assertEqual(result["published"], 1)
            item = json.loads((target / "manifest.json").read_text())["items"][0]
            self.assertEqual(item["shortcut"], "youtube")
            self.assertEqual(item["sha256"], hashlib.sha256(PNG).hexdigest())
            self.assertNotIn("url", item)

    def test_manifest_hash_matches_the_published_bytes_after_a_hand_replacement(self):
        pages = {
            "https://brand.test/": (b'<html><head><link rel="icon" href="/i.png"></head></html>', "text/html"),
            "https://brand.test/i.png": (PNG, "image/png"),
        }

        def opener(url):
            if url not in pages:
                raise OSError("404")
            return pages[url]

        with TemporaryDirectory() as tmp:
            icons = Path(tmp) / "icons"
            link(icons, "netflix", "brand.test", opener)
            replacement = Path(tmp) / "mine.png"
            replacement.write_bytes(PNG_B)
            import_icon(replacement, icons, "netflix", overwrite=True)
            target = Path(tmp) / "pub"
            publish(icons, target)
            item = json.loads((target / "manifest.json").read_text())["items"][0]
            self.assertEqual((target / item["file"]).read_bytes(), PNG_B)
            self.assertEqual(item["sha256"], hashlib.sha256(PNG_B).hexdigest())


class IconReimport(unittest.TestCase):
    def test_reimporting_the_staged_file_with_overwrite_does_not_destroy_it(self):
        with TemporaryDirectory() as tmp:
            src = Path(tmp) / "y.png"
            src.write_bytes(PNG)
            icons = Path(tmp) / "icons"
            import_icon(src, icons, "youtube")
            staged = icons / "youtube.png"
            report = import_icon(staged, icons, "youtube", overwrite=True)
            self.assertEqual(report.imported, [staged])
            self.assertEqual(staged.read_bytes(), PNG)
            self.assertEqual(sorted(p.name for p in icons.iterdir()), ["youtube.png"])

    def test_a_format_change_leaves_exactly_one_icon(self):
        with TemporaryDirectory() as tmp:
            png = Path(tmp) / "a.png"
            png.write_bytes(PNG)
            svg = Path(tmp) / "a.svg"
            svg.write_bytes(b'<svg xmlns="http://www.w3.org/2000/svg"></svg>')
            icons = Path(tmp) / "icons"
            import_icon(png, icons, "youtube")
            import_icon(svg, icons, "youtube", overwrite=True)
            self.assertEqual(sorted(p.name for p in icons.iterdir()), ["youtube.svg"])


class CollectionNames(unittest.TestCase):
    def test_rejects_names_that_escape_or_hide(self):
        for bad in ["", ".", "..", "../escaped", "a/b", "a\\b", ".hidden", "c:", " padded"]:
            self.assertFalse(is_valid_collection_name(bad), bad)
        for good in ["nature", "my-photos", "Family 2026"]:
            self.assertTrue(is_valid_collection_name(good), good)

    def test_import_refuses_a_traversing_collection(self):
        with TemporaryDirectory() as tmp:
            img = Path(tmp) / "a.png"
            img.write_bytes(PNG)
            with self.assertRaises(ValueError):
                import_images([img], Path(tmp) / "lib", "../escaped")
            self.assertFalse((Path(tmp) / "escaped").exists())

    def test_cli_reports_instead_of_tracebacking(self):
        with TemporaryDirectory() as tmp:
            img = Path(tmp) / "a.png"
            img.write_bytes(PNG)
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = main.main(["wallpaper", "import", str(img), "--collection", "../x", "--library", str(Path(tmp) / "lib")])
            self.assertEqual(code, 1)
            self.assertIn("not a usable collection name", buf.getvalue())


class CliChecksCapabilitiesFirst(unittest.TestCase):
    """Every device command must refuse, without calling the adapter, when
    the capability is absent."""

    def _limited_adapter(self):
        a = MockDeviceAdapter()
        a.capabilities = lambda: {DeviceCapability.DETECT}  # type: ignore[method-assign]
        for name in ("connect", "sync_wallpapers", "push_config", "relaunch"):
            setattr(a, name, mock.Mock(side_effect=AssertionError(f"{name} must not be called")))
        return a

    def _run(self, argv):
        buf = io.StringIO()
        with mock.patch.object(main, "create_adapter", return_value=self._limited_adapter()), redirect_stdout(buf):
            code = main.main(argv)
        return code, buf.getvalue()

    def test_sync_push_config_and_relaunch_are_gated(self):
        with TemporaryDirectory() as tmp:
            for argv in (
                ["device", "sync", "--library", tmp],
                ["device", "push-config"],
                ["device", "relaunch"],
            ):
                code, out = self._run(argv)
                self.assertEqual(code, 1, argv)
                self.assertIn("Nothing was attempted", out)

    def test_relaunch_reports_a_failure_exit_code(self):
        from device_manager.base import OperationResult, ResultStatus

        a = MockDeviceAdapter()
        a.relaunch = lambda: OperationResult(ResultStatus.ERROR, "boom")  # type: ignore[method-assign]
        with mock.patch.object(main, "create_adapter", return_value=a), redirect_stdout(io.StringIO()):
            self.assertEqual(main.main(["device", "relaunch"]), 1)


# ── follow-up items R8 and R10 ─────────────────────────────────────────────
def _brand_opener(icon: bytes):
    pages = {
        "https://brand.test/": (b'<html><head><link rel="icon" href="/i.png"></head></html>', "text/html"),
        "https://brand.test/i.png": (icon, "image/png"),
    }

    def opener(url):
        if url not in pages:
            raise OSError("404")
        return pages[url]

    return opener


class HandImportOverALinkedShortcut(unittest.TestCase):
    """R8: a later refresh used to replace the hand-imported icon."""

    def test_refresh_keeps_the_hand_icon(self):
        with TemporaryDirectory() as tmp:
            icons = Path(tmp) / "icons"
            link(icons, "youtube", "brand.test", _brand_opener(PNG))
            hand = Path(tmp) / "mine.png"
            hand.write_bytes(PNG_B)
            with redirect_stdout(io.StringIO()) as out:
                code = main.main(["icon", "import", "youtube", str(hand), "--icons", str(icons), "--overwrite"])
            self.assertEqual(code, 0)
            self.assertIn("link is removed", out.getvalue())
            self.assertNotIn("youtube", load_registry(icons))

            # The site's icon changes; the refresh must not touch the hand file.
            report = refresh(icons, _brand_opener(PNG + b"redesign"))
            self.assertEqual(report.changed, [])
            self.assertEqual((icons / "youtube.png").read_bytes(), PNG_B)

    def test_other_links_are_kept(self):
        with TemporaryDirectory() as tmp:
            icons = Path(tmp) / "icons"
            link(icons, "youtube", "brand.test", _brand_opener(PNG))
            link(icons, "netflix", "brand.test", _brand_opener(PNG))
            hand = Path(tmp) / "mine.png"
            hand.write_bytes(PNG_B)
            with redirect_stdout(io.StringIO()):
                main.main(["icon", "import", "youtube", str(hand), "--icons", str(icons), "--overwrite"])
            self.assertEqual(sorted(load_registry(icons)), ["netflix"])

    def test_user_agent_makes_no_robots_claim(self):
        self.assertNotIn("robots", USER_AGENT.lower())


class BackupWritesAreAtomic(unittest.TestCase):
    """R10: an error mid-write used to leave a truncated file behind."""

    def test_a_failed_export_leaves_no_file(self):
        with TemporaryDirectory() as tmp:
            dest = Path(tmp) / "config.json"
            with mock.patch.object(backup_module.os, "replace", side_effect=OSError("disk gone")):
                with self.assertRaises(OSError):
                    export_config(load_default_config(), dest)
            self.assertFalse(dest.exists())
            self.assertEqual(list(Path(tmp).iterdir()), [])

    def test_a_restore_that_fails_mid_copy_leaves_no_partial_wallpaper(self):
        with TemporaryDirectory() as tmp:
            archive = _archive(Path(tmp) / "a.ptvbak", {"wallpapers/a.png": PNG * 100})
            target = Path(tmp) / "out"

            def broken_copy(src, dst, *args, **kwargs):
                dst.write(src.read(10))
                raise OSError("disk full")

            with mock.patch.object(backup_module.shutil, "copyfileobj", side_effect=broken_copy):
                with self.assertRaises(OSError):
                    restore_archive(archive, target)
            wallpapers = target / "wallpapers"
            self.assertEqual(list(wallpapers.iterdir()), [])

    def test_a_failed_overwrite_keeps_the_old_wallpaper_intact(self):
        with TemporaryDirectory() as tmp:
            archive = _archive(Path(tmp) / "a.ptvbak", {"wallpapers/a.png": PNG_B * 100})
            target = Path(tmp) / "out"
            (target / "wallpapers").mkdir(parents=True)
            (target / "wallpapers" / "a.png").write_bytes(PNG)

            def broken_copy(src, dst, *args, **kwargs):
                dst.write(src.read(10))
                raise OSError("disk full")

            with mock.patch.object(backup_module.shutil, "copyfileobj", side_effect=broken_copy):
                with self.assertRaises(OSError):
                    restore_archive(archive, target, overwrite=True)
            self.assertEqual((target / "wallpapers" / "a.png").read_bytes(), PNG)

    def test_archive_and_restore_still_round_trip(self):
        with TemporaryDirectory() as tmp:
            walls = Path(tmp) / "w"
            walls.mkdir()
            (walls / "a.png").write_bytes(PNG)
            dest = create_archive(load_default_config(), walls, Path(tmp) / "b.ptvbak")
            result = restore_archive(dest, Path(tmp) / "out")
            self.assertEqual(result["restored"], 2)
            self.assertEqual((Path(tmp) / "out" / "wallpapers" / "a.png").read_bytes(), PNG)
            self.assertEqual([p.name for p in Path(tmp).iterdir() if p.name.startswith(".")], [])


if __name__ == "__main__":
    unittest.main()
