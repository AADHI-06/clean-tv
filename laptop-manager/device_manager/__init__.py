"""Device adapters for the laptop-side manager.

Nothing in this package talks to a television. Each adapter declares what it
can do; the CLI refuses any operation a device has not declared support for.
"""

from .base import DeviceAdapter, DeviceCapability, DeviceInfo, OperationResult
from .mock import MockDeviceAdapter
from .registry import available_adapters, create_adapter

__all__ = [
    "DeviceAdapter",
    "DeviceCapability",
    "DeviceInfo",
    "OperationResult",
    "MockDeviceAdapter",
    "create_adapter",
    "available_adapters",
]
