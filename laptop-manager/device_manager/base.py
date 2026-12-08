"""Device adapter contract.

Design rules, mirroring the TV safety policy:

* Every operation returns an :class:`OperationResult`. There is no API that
  can only succeed, so no caller can report a success that did not happen.
* Capabilities are declared up front and checked before anything runs.
* ``simulated`` is part of the result, not a side note, so the CLI always
  prints whether a device was actually touched.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Protocol, runtime_checkable


class DeviceCapability(str, Enum):
    DETECT = "detect"
    CONNECT = "connect"
    INSTALL = "install"
    UPDATE = "update"
    SYNC_WALLPAPERS = "sync_wallpapers"
    READ_CONFIG = "read_config"
    WRITE_CONFIG = "write_config"
    RELAUNCH = "relaunch"
    READ_STORAGE = "read_storage"


class ResultStatus(str, Enum):
    OK = "ok"
    UNSUPPORTED = "unsupported"
    REFUSED = "refused"
    ERROR = "error"


@dataclass(frozen=True)
class OperationResult:
    status: ResultStatus
    message: str
    simulated: bool = False
    data: dict = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return self.status is ResultStatus.OK

    def describe(self) -> str:
        prefix = {
            ResultStatus.OK: "SIMULATED" if self.simulated else "OK",
            ResultStatus.UNSUPPORTED: "UNSUPPORTED",
            ResultStatus.REFUSED: "REFUSED",
            ResultStatus.ERROR: "ERROR",
        }[self.status]
        return f"[{prefix}] {self.message}"

    @classmethod
    def unsupported(cls, capability: DeviceCapability, device: str) -> "OperationResult":
        return cls(
            ResultStatus.UNSUPPORTED,
            f"{device} does not support '{capability.value}'. Nothing was attempted.",
        )


@dataclass(frozen=True)
class DeviceInfo:
    adapter_id: str
    display_name: str
    model: str | None
    os_version: str | None
    free_bytes: int | None
    simulated: bool


@runtime_checkable
class DeviceAdapter(Protocol):
    adapter_id: str
    display_name: str
    is_real: bool

    def capabilities(self) -> set[DeviceCapability]: ...
    def detect(self) -> OperationResult: ...
    def connect(self) -> OperationResult: ...
    def info(self) -> OperationResult: ...
    def preflight(self, required_bytes: int) -> OperationResult: ...
    def install(self, bundle_dir: str, *, dry_run: bool) -> OperationResult: ...
    def sync_wallpapers(self, source_dir: str, *, dry_run: bool) -> OperationResult: ...
    def push_config(self, config_path: str, *, dry_run: bool) -> OperationResult: ...
    def pull_config(self, destination: str) -> OperationResult: ...
    def relaunch(self) -> OperationResult: ...
