"""Where an owned / wished item comes from (category, platform, region, year).

Shared by the wishlist, collection-item and "my items" responses so every card
can say e.g. "Videojuegos › Nintendo 64 · NA · 1998".
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._loaded import loaded_attr
from api.schemas._types import StrUUID


class ItemOrigin(BaseModel):
    """Category path and edition data of the linked catalog item."""

    category: str | None = Field(None, description="Main category name")
    sub_category: str | None = Field(None, description="Sub-category name")
    catalog_id: StrUUID | None = Field(None, description="Catalog UUID")
    catalog_name: str | None = Field(None, description="Catalog name")
    platform: str | None = Field(None, description="Platform of the catalog")
    region: str | None = Field(None, description="Region of the edition")
    language: str | None = Field(None, description="Language of the edition")
    year: int | None = Field(None, description="Release year")

    model_config = ConfigDict(from_attributes=True)


def origin_from_catalog_item(catalog_item: Any) -> ItemOrigin | None:
    """Build the origin from an ORM catalog item without triggering lazy loads."""
    if catalog_item is None:
        return None
    catalog = loaded_attr(catalog_item, "catalog")
    sub = loaded_attr(catalog, "sub_category") if catalog is not None else None
    main = loaded_attr(sub, "main_category") if sub is not None else None
    return ItemOrigin(
        category=getattr(main, "name", None),
        sub_category=getattr(sub, "name", None),
        catalog_id=getattr(catalog, "id", None),
        catalog_name=getattr(catalog, "name", None),
        platform=getattr(catalog, "platform", None),
        region=getattr(catalog_item, "region", None),
        language=getattr(catalog_item, "language", None),
        year=getattr(catalog_item, "release_year", None),
    )


#: Derived fields filled by :func:`catalog_display_fields`.
DISPLAY_FIELDS = ("origin", "catalog_cover_image_url", "catalog_cover_fallback_url")


def catalog_display_fields(owner: Any, catalog_item: Any) -> dict[str, Any]:
    """Origin + cover of ``owner`` (wishlist entry / copy) for its response.

    The cover prefers ``owner.resolved_cover`` (set by the cover resolver to the
    offline copy) and falls back to the raw catalog cover.
    """
    resolved = getattr(owner, "resolved_cover", None)
    raw = getattr(catalog_item, "cover_image_url", None)
    return {
        "origin": origin_from_catalog_item(catalog_item),
        "catalog_cover_image_url": resolved.url if resolved else raw,
        "catalog_cover_fallback_url": resolved.fallback_url if resolved else None,
    }
