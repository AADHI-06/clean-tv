import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from device_manager import MockDeviceAdapter, create_adapter  # noqa: E402
from device_manager.base import ResultStatus  # noqa: E402


class MockAdapter(unittest.TestCase):
    def test_every_success_is_flagged_simulated(self):
        a = MockDeviceAdapter()
        for result in (a.detect(), a.connect(), a.info(), a.relaunch()):
            self.assertTrue(result.ok)
            self.assertTrue(result.simulated)
            self.assertIn("SIMULATED", result.describe())

    def test_never_claims_to_be_real_hardware(self):
        self.assertFalse(MockDeviceAdapter().is_real)

    def test_operations_refuse_before_connecting(self):
        a = MockDeviceAdapter()
        self.assertEqual(a.preflight(1).status, ResultStatus.REFUSED)

    def test_preflight_refuses_when_storage_is_short(self):
        a = MockDeviceAdapter(free_bytes=1024)
        a.connect()
        result = a.preflight(10 * 1024 * 1024)
        self.assertEqual(result.status, ResultStatus.REFUSED)
        self.assertIn("Nothing was copied", result.message)

    def test_install_is_a_dry_run_unless_asked(self):
        with TemporaryDirectory() as tmp:
            bundle = Path(tmp)
            (bundle / "index.html").write_text("<html></html>")
            a = MockDeviceAdapter()
            a.connect()
            dry = a.install(str(bundle), dry_run=True)
            self.assertIn("Would install", dry.message)
            wet = a.install(str(bundle), dry_run=False)
            self.assertIn("Installed", wet.message)
            self.assertTrue(wet.simulated)

    def test_install_reports_a_missing_bundle(self):
        a = MockDeviceAdapter()
        a.connect()
        self.assertEqual(a.install("/no/such/dir", dry_run=True).status, ResultStatus.ERROR)

    def test_install_is_blocked_by_preflight(self):
        with TemporaryDirectory() as tmp:
            (Path(tmp) / "big.bin").write_bytes(b"0" * 4096)
            a = MockDeviceAdapter(free_bytes=100)
            a.connect()
            self.assertEqual(a.install(tmp, dry_run=True).status, ResultStatus.REFUSED)

    def test_pull_config_is_honest_about_being_unsupported(self):
        self.assertEqual(MockDeviceAdapter().pull_config("x").status, ResultStatus.UNSUPPORTED)

    def test_sync_counts_files(self):
        with TemporaryDirectory() as tmp:
            (Path(tmp) / "a.jpg").write_bytes(b"\xff\xd8\xff")
            (Path(tmp) / "b.jpg").write_bytes(b"\xff\xd8\xff")
            a = MockDeviceAdapter()
            a.connect()
            r = a.sync_wallpapers(tmp, dry_run=True)
            self.assertEqual(r.data["count"], 2)


class Registry(unittest.TestCase):
    def test_default_is_the_mock_adapter(self):
        self.assertEqual(create_adapter().adapter_id, "mock")

    def test_planned_adapters_raise_rather_than_falling_back(self):
        for name in ("google-tv", "sony-smart-tv"):
            with self.assertRaises(NotImplementedError):
                create_adapter(name)

    def test_unknown_adapter_raises(self):
        with self.assertRaises(KeyError):
            create_adapter("roku")


if __name__ == "__main__":
    unittest.main()
