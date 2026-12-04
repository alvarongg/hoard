"""Shared constants/helpers for catalog image entries (no framework imports)."""

from __future__ import annotations

#: Image type of a picture whose part (front, back, cartridge...) is not chosen yet.
UNASSIGNED_TYPE = "unassigned"


def count_unassigned(images: object) -> int:
    """Number of pictures still waiting to be classified."""
    if not isinstance(images, list):
        return 0
    return sum(1 for i in images if isinstance(i, dict) and i.get("type") == UNASSIGNED_TYPE)
