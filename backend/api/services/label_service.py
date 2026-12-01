"""QR label data and landing-route resolution for locations and items."""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.collection import CollectionItem
from api.schemas.location import Label, LabelRequestEntry, ResolvedTarget
from api.services.location_service import LocationService
from api.services.qr_service import qr_svg
from core.exceptions import NotFoundError, ValidationError

LANDING_PREFIX = {"location": "/l/", "item": "/i/"}
_CODE_RE = re.compile(
    r"(?:^|/)(?P<prefix>[li])/(?P<id>[0-9a-fA-F-]{36})/?(?:[?#].*)?$"
)
_UUID_RE = re.compile(r"^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$")


def parse_code(code: str) -> tuple[str, str]:
    """Decode a scanned value into ``(kind, id)``.

    Accepts a label URL (``.../i/<uuid>``, ``.../l/<uuid>``) or a bare UUID
    (assumed to be an item).
    """
    value = code.strip()
    match = _CODE_RE.search(value)
    if match:
        return ("location" if match["prefix"] == "l" else "item"), match["id"].lower()
    if _UUID_RE.match(value):
        return "item", value.lower()
    raise ValidationError("Unrecognised code")


def build_url(base_url: str, kind: str, entity_id: str) -> str:
    return f"{base_url.rstrip('/')}{LANDING_PREFIX[kind]}{entity_id}"


class LabelService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._locations = LocationService(db)

    async def resolve(self, kind: str, entity_id: str) -> ResolvedTarget:
        """Frontend route for a scanned/printed code."""
        if kind == "location":
            await self._locations.get(entity_id)
            return ResolvedTarget(kind="location", id=entity_id, path=f"/locations/{entity_id}")
        item = await self._db.get(CollectionItem, entity_id)
        if item is None:
            raise NotFoundError(f"Item {entity_id} not found")
        return ResolvedTarget(
            kind="item", id=entity_id, path=f"/collections/{item.collection_id}/items/{entity_id}"
        )

    async def build_labels(self, entries: list[LabelRequestEntry], base_url: str) -> list[Label]:
        tree = await self._locations.tree()
        labels: list[Label] = []
        for entry in entries:
            labels.append(await self._label(entry, tree, base_url))
        return labels

    async def _label(self, entry: LabelRequestEntry, tree, base_url: str) -> Label:
        url = build_url(base_url, entry.kind, entry.id)
        if entry.kind == "location":
            loc = await self._locations.get(entry.id)
            return Label(
                kind="location", id=loc.id, title=loc.name,
                subtitle=tree.path(loc.parent_id), url=url, svg=qr_svg(url),
            )
        stmt = (
            select(CollectionItem)
            .where(CollectionItem.id == entry.id)
            .options(selectinload(CollectionItem.catalog_item))
        )
        item = (await self._db.execute(stmt)).scalar_one_or_none()
        if item is None:
            raise NotFoundError(f"Item {entry.id} not found")
        title = item.title_override or (item.catalog_item.title if item.catalog_item else "")
        return Label(
            kind="item", id=item.id, title=title, subtitle=tree.path(item.location_id),
            url=url, svg=qr_svg(url),
        )

    async def single_url(self, kind: str, entity_id: str, base_url: str) -> str:
        await self.resolve(kind, entity_id)
        return build_url(base_url, kind, entity_id)
