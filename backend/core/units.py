"""Units of measure for consumables: families and conversion inside a family."""

from __future__ import annotations

#: family -> {unit: factor to the family's base unit}. Order = display order in the UI.
UNIT_FAMILIES: dict[str, dict[str, float]] = {
    "count": {"u": 1.0, "par": 1.0, "caja": 1.0, "paquete": 1.0, "rollo": 1.0},
    "mass": {"mg": 0.001, "g": 1.0, "kg": 1000.0},
    "volume": {"ml": 1.0, "l": 1000.0},
    "length": {"mm": 1.0, "cm": 10.0, "m": 1000.0},
}



def family_of(unit: str) -> str | None:
    """Family key of a known unit (``None`` for free-text units)."""
    for family, units in UNIT_FAMILIES.items():
        if unit in units:
            return family
    return None


def convert(quantity: float, source: str, target: str) -> float | None:
    """Convert ``quantity`` between units of the same measurable family.

    Returns ``None`` when the conversion is not possible (different families, free text,
    or count-like units, which are never interchangeable with each other).
    """
    if source == target:
        return quantity
    family = family_of(source)
    if family is None or family != family_of(target) or family == "count":
        return None
    factors = UNIT_FAMILIES[family]
    return quantity * factors[source] / factors[target]
