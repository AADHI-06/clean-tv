import json
import unittest
import zipfile
from pathlib import Path
from tempfile import TemporaryDirectory

import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backup_manager import (  # noqa: E402
    BackupError,
    create_archive,
    export_config,
    load_default_config,
    restore_archive,
    validate_config,
)


class ValidateConfig(unittest.TestCase):
    def test_shipped_default_is_valid(self):
        self.assertEqual(validate_config(load_default_config()), [])

    def test_missing_required_section_is_reported(self):
        cfg = load_default_config()
        del cfg["clock"]
        self.assertIn("config.clock: missing", validate_config(cfg))

    def test_out_of_range_number_is_reported(self):
        cfg = load_default_config()
        cfg["wallpaper"]["intervalMinutes"] = 5000
        self.assertTrue(any("above the maximum" in p for p in validate_config(cfg)))

    def test_unknown_enum_is_reported(self):
        cfg = load_default_config()
        cfg["clock"]["format"] = "sundial"
        self.assertTrue(any("not one of" in p for p in validate_config(cfg)))

    def test_unknown_setting_is_reported(self):
        cfg = load_default_config()
        cfg["rootPassword"] = "nope"
        self.assertTrue(any("not a recognised setting" in p for p in validate_config(cfg)))

    def test_nullable_fields_accept_null_and_value(self):
        cfg = load_default_config()
        cfg["weather"]["latitude"] = 12.97
        cfg["weather"]["longitude"] = 77.59
        self.assertEqual(validate_config(cfg), [])
        cfg["weather"]["latitude"] = None
        self.assertEqual(validate_config(cfg), [])

    def test_bad_shortcut_entry_is_reported(self):
        cfg = load_default_config()
        cfg["shortcuts"][0]["kind"] = "teleport"
        self.assertTrue(any("shortcuts[0].kind" in p for p in validate_config(cfg)))


class ExportConfig(unittest.TestCase):
    def test_refuses_to_overwrite_by_default(self):
        with TemporaryDirectory() as tmp:
            target = Path(tmp) / "c.json"
            export_config(load_default_config(), target)
            with self.assertRaises(BackupError):
                export_config(load_default_config(), target)

    def test_overwrite_keeps_a_copy_of_the_previous_file(self):
        with TemporaryDirectory() as tmp:
            target = Path(tmp) / "c.json"
            target.write_text('{"old": true}')
            export_config(load_default_config(), target, overwrite=True)
            kept = [p for p in Path(tmp).iterdir() if "replaced-" in p.name]
            self.assertEqual(len(kept), 1)
            self.assertIn("old", kept[0].read_text())


class Archive(unittest.TestCase):
    def _library(self, root: Path) -> Path:
        wp = root / "wallpapers"
        wp.mkdir()
        (wp / "a.jpg").write_bytes(b"\xff\xd8\xff" + b"0" * 100)
        (wp / "notes.txt").write_text("ignored")
        return wp

    def test_archive_contains_config_and_images_only(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            wp = self._library(root)
            out = create_archive(load_default_config(), wp, root / "backup.ptvbak")
            with zipfile.ZipFile(out) as zf:
                names = zf.namelist()
            self.assertIn("config.json", names)
            self.assertIn("wallpapers/a.jpg", names)
            self.assertNotIn("wallpapers/notes.txt", names)

    def test_refuses_to_archive_an_invalid_config(self):
        with TemporaryDirectory() as tmp:
            cfg = load_default_config()
            cfg["theme"] = "neon"
            with self.assertRaises(BackupError):
                create_archive(cfg, None, Path(tmp) / "x.ptvbak")

    def test_round_trip_restore(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            wp = self._library(root)
            archive = create_archive(load_default_config(), wp, root / "b.ptvbak")
            result = restore_archive(archive, root / "restored")
            self.assertEqual(result["restored"], 2)
            self.assertTrue((root / "restored" / "config.json").is_file())
            self.assertTrue((root / "restored" / "wallpapers" / "a.jpg").is_file())

    def test_restore_refuses_to_clobber_without_permission(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = create_archive(load_default_config(), None, root / "b.ptvbak")
            target = root / "out"
            target.mkdir()
            (target / "config.json").write_text("{}")
            with self.assertRaises(BackupError) as ctx:
                restore_archive(archive, target)
            self.assertIn("already exist", str(ctx.exception))
            self.assertEqual((target / "config.json").read_text(), "{}")

    def test_restore_with_overwrite_keeps_the_previous_file(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = create_archive(load_default_config(), None, root / "b.ptvbak")
            target = root / "out"
            target.mkdir()
            (target / "config.json").write_text("{}")
            restore_archive(archive, target, overwrite=True)
            kept = [p for p in target.iterdir() if "replaced-" in p.name]
            self.assertEqual(len(kept), 1)

    def test_rejects_a_foreign_zip(self):
        with TemporaryDirectory() as tmp:
            bogus = Path(tmp) / "other.zip"
            with zipfile.ZipFile(bogus, "w") as zf:
                zf.writestr("hello.txt", "hi")
            with self.assertRaises(BackupError):
                restore_archive(bogus, Path(tmp) / "out")

    def test_rejects_a_path_traversal_entry(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            evil = root / "evil.ptvbak"
            with zipfile.ZipFile(evil, "w") as zf:
                zf.writestr("manifest.json", json.dumps({"kind": "personal-tv-archive", "archiveVersion": 1}))
                zf.writestr("config.json", json.dumps(load_default_config()))
                zf.writestr("wallpapers/../../escaped.jpg", b"\xff\xd8\xff")
            restore_archive(evil, root / "out")
            self.assertFalse((root / "escaped.jpg").exists())
            self.assertTrue((root / "out" / "wallpapers" / "escaped.jpg").exists())


if __name__ == "__main__":
    unittest.main()
