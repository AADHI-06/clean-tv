"""Adapter selection.

Only the mock adapter exists. A Google TV or Sony adapter is added here once
the model and OS version are confirmed and a transport has been agreed; until
then asking for one is an error rather than a silent fallback, so a
deployment script can never think it is talking to a TV when it is not.
"""

from __future__ import annotations

from .base import DeviceAdapter
from .mock import MockDeviceAdapter

_ADAPTERS = {MockDeviceAdapter.adapter_id: MockDeviceAdapter}

_PLANNED = {
    "google-tv": "Needs the exact model, Google TV OS version and an agreed install transport.",
    "sony-smart-tv": "Needs the exact model, firmware version and confirmation that the set accepts a third-party app at all.",
}


def available_adapters() -> dict[str, str]:
    return {k: v.display_name for k, v in _ADAPTERS.items()}


def create_adapter(adapter_id: str = "mock") -> DeviceAdapter:
    if adapter_id in _ADAPTERS:
        return _ADAPTERS[adapter_id]()
    if adapter_id in _PLANNED:
        raise NotImplementedError(
            f"The '{adapter_id}' adapter is not implemented. {_PLANNED[adapter_id]}"
        )
    raise KeyError(f"Unknown adapter '{adapter_id}'. Available: {', '.join(_ADAPTERS)}")
