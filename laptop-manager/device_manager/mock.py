"""In-memory device adapter used for every operation until hardware exists."""

from __future__ import annotations

import os
from pathlib import Path

from .base import DeviceAdapter, DeviceCapability, DeviceInfo, OperationResult, ResultStatus


class MockDeviceAdapter(DeviceAdapter):
    adapter_id = "mock"
    display_name = "Mock device (no television involved)"
    is_real = False

    def __init__(self, free_bytes: int = 2 * 1024**3) -> None:
        self._free_bytes = free_bytes
        self._connected = False
        self.transcript: list[str] = []

    # -- plumbing ---------------------------------------------------------
    def _record(self, entry: str) -> None:
        self.transcript.append(entry)

    def _ok(self, message: str, **data) -> OperationResult:
        self._record(message)
        return OperationResult(ResultStatus.OK, message, simulated=True, data=data)

    def capabilities(self) -> set[DeviceCapability]:
        return {
            DeviceCapability.DETECT,
            DeviceCapability.CONNECT,
            DeviceCapability.INSTALL,
            DeviceCapability.UPDATE,
            DeviceCapability.SYNC_WALLPAPERS,
            DeviceCapability.READ_CONFIG,
            DeviceCapability.WRITE_CONFIG,
            DeviceCapability.RELAUNCH,
            DeviceCapability.READ_STORAGE,
        }

    # -- operations -------------------------------------------------------
    def detect(self) -> OperationResult:
        return self._ok("Found 1 mock device. No network or USB scan was performed.")

    def connect(self) -> OperationResult:
        self._connected = True
        return self._ok("Connected to the mock device.")

    def info(self) -> OperationResult:
        info = DeviceInfo(
            adapter_id=self.adapter_id,
            display_name=self.display_name,
            model=None,
            os_version=None,
            free_bytes=self._free_bytes,
            simulated=True,
        )
        return self._ok("Reported mock device information.", info=info)

    def preflight(self, required_bytes: int) -> OperationResult:
        if not self._connected:
            return OperationResult(ResultStatus.REFUSED, "Not connected. Run 'device connect' first.")
        if required_bytes > self._free_bytes:
            return OperationResult(
                ResultStatus.REFUSED,
                f"Needs {required_bytes / 1048576:.1f} MB but only "
                f"{self._free_bytes / 1048576:.1f} MB is free. Nothing was copied.",
            )
        return self._ok(
            f"Pre-flight passed: {required_bytes / 1048576:.1f} MB needed, "
            f"{self._free_bytes / 1048576:.1f} MB free."
        )

    def install(self, bundle_dir: str, *, dry_run: bool) -> OperationResult:
        path = Path(bundle_dir)
        if not path.is_dir():
            return OperationResult(ResultStatus.ERROR, f"Bundle directory not found: {bundle_dir}")
        size = _dir_size(path)
        pre = self.preflight(size)
        if not pre.ok:
            return pre
        verb = "Would install" if dry_run else "Installed"
        return self._ok(
            f"{verb} {size / 1048576:.1f} MB from {path} to the mock device. "
            "No launcher was replaced and no system package was touched."
        )

    def sync_wallpapers(self, source_dir: str, *, dry_run: bool) -> OperationResult:
        path = Path(source_dir)
        if not path.is_dir():
            return OperationResult(ResultStatus.ERROR, f"Wallpaper directory not found: {source_dir}")
        files = [p for p in path.iterdir() if p.is_file()]
        size = sum(p.stat().st_size for p in files)
        pre = self.preflight(size)
        if not pre.ok:
            return pre
        verb = "Would copy" if dry_run else "Copied"
        return self._ok(f"{verb} {len(files)} wallpaper(s), {size / 1048576:.1f} MB.", count=len(files))

    def push_config(self, config_path: str, *, dry_run: bool) -> OperationResult:
        if not Path(config_path).is_file():
            return OperationResult(ResultStatus.ERROR, f"Configuration file not found: {config_path}")
        verb = "Would send" if dry_run else "Sent"
        return self._ok(f"{verb} {config_path} to the mock device.")

    def pull_config(self, destination: str) -> OperationResult:
        return OperationResult(
            ResultStatus.UNSUPPORTED,
            "Reading configuration back from a device needs a real transport. "
            "Export the backup from the dashboard's Preferences screen instead.",
        )

    def relaunch(self) -> OperationResult:
        return self._ok("Asked the mock device to relaunch the dashboard.")


def _dir_size(path: Path) -> int:
    total = 0
    for root, _dirs, files in os.walk(path):
        for name in files:
            try:
                total += (Path(root) / name).stat().st_size
            except OSError:
                continue
    return total
