"""Offline mode: one switch that blocks every feature that needs the internet.

The core of H.O.A.R.D. works without internet. Anything that reaches an external
host (exchange-rate providers, remote catalog library, image mirroring, price
lookups) must call :func:`ensure_online` first, so ``OFFLINE_MODE=true`` blocks
all of them in one place.
"""

from __future__ import annotations

from core.config import get_settings
from core.exceptions import ToolUnavailableError


class OfflineModeError(ToolUnavailableError):
    """Raised when a feature needs the internet but OFFLINE_MODE is on."""

    def __init__(self, feature: str) -> None:
        super().__init__(f"'{feature}' needs internet access and OFFLINE_MODE is enabled")
        self.feature = feature


def is_offline() -> bool:
    """Return True when the instance is configured as air-gapped."""
    return bool(get_settings().OFFLINE_MODE)


def ensure_online(feature: str) -> None:
    """Raise :class:`OfflineModeError` when ``OFFLINE_MODE`` is enabled.

    Args:
        feature: Short name of the feature that wants network access (for the message).
    """
    if is_offline():
        raise OfflineModeError(feature)
