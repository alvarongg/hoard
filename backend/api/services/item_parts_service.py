"""Parts (components) of an owned copy: creation, edits and the computed summary.

The summary is derived from the *roles* of the effective template
(``primary``, ``packaging``, ``documentation``...), never from hard-coded part
names, so it works for games, consoles, vinyl, CDs and books alike.
"""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.accessory import ItemComponent
from api.models.collection import CollectionItem
from api.schemas.collection_item import PartInput
from api.services.catalog_service import CatalogService
from core.exceptions import NotFoundError, ValidationError

#: ``ItemComponent.component_type`` is validated against a closed set by the
#: legacy schema; map template roles onto it.
ROLE_TO_TYPE = {
    "primary": "required",
    "packaging": "packaging",
    "documentation": "documentation",
    "insert": "optional",
    "accessory": "accessory",
}

CONDITIONS = ("sealed", "mint", "near_mint", "excellent", "good", "fair", "poor")


def compute_summary(
    template: list[dict],
    present: Iterable[str],
    conditions: dict[str, str | None] | None = None,
    overall_condition: str | None = None,
) -> dict:
    """Summarise what a copy holds.

    Args:
        template: effective template (``key``, ``role``, ``default`` per part).
        present: keys of the parts that are present.
        conditions: condition per present part key.
        overall_condition: the copy's overall condition.

    Returns:
        ``{"code", "held", "missing"}`` where ``code`` is one of ``sealed``,
        ``cib``, ``complete_no_manual``, ``box_only``, ``manual_only``,
        ``loose`` or ``custom`` and ``held``/``missing`` list part keys.
    """
    present_set = set(present)
    keys = [p["key"] for p in template]
    held = [k for k in keys if k in present_set]
    missing = [k for k in keys if k not in present_set]
    conditions = conditions or {}

    def first_role(role: str) -> str | None:
        return next((p["key"] for p in template if p.get("role") == role), None)

    primary = first_role("primary")
    pack = first_role("packaging")
    doc = first_role("documentation")
    has_primary = primary in present_set if primary else False
    has_pack = pack in present_set if pack else False
    has_doc = doc in present_set if doc else False

    held_conditions = [conditions.get(k) for k in held]
    sealed = bool(held) and (
        overall_condition == "sealed"
        or all(c == "sealed" for c in held_conditions)
    )
    if sealed:
        code = "sealed"
    elif has_primary:
        if pack and has_pack and (has_doc or not doc):
            code = "cib"
        elif pack and has_pack and doc and not has_doc:
            code = "complete_no_manual"
        elif held == [primary]:
            code = "loose"
        else:
            code = "custom"
    elif held == [pack] and pack:
        code = "box_only"
    elif held == [doc] and doc:
        code = "manual_only"
    else:
        code = "custom"
    return {"code": code, "held": held, "missing": missing}


class ItemPartsService:
    """Creates, reads and updates the parts of a collection item."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def _template(self, item: CollectionItem) -> list[dict]:
        data = await CatalogService(self._db).effective_components(item.catalog_item_id)
        return list(data["components"])

    async def _rows(self, item_id: str) -> list[ItemComponent]:
        res = await self._db.execute(
            select(ItemComponent)
            .where(ItemComponent.collection_item_id == item_id)
            .order_by(ItemComponent.created_at)
        )
        return list(res.scalars().all())

    async def _item(self, item_id: str) -> CollectionItem:
        item = await self._db.get(CollectionItem, item_id)
        if item is None:
            raise NotFoundError(f"Collection item '{item_id}' not found")
        return item

    async def ensure_parts(
        self,
        item: CollectionItem,
        overrides: list[PartInput] | None = None,
    ) -> list[ItemComponent]:
        """Create the missing part rows from the effective template.

        New rows are present when the template says ``default`` (or as given
        in ``overrides``). Legacy rows are matched by key, then by name, and
        gain their ``component_key``/``role``.
        """
        template = await self._template(item)
        rows = await self._rows(item.id)
        by_key = {r.component_key: r for r in rows if r.component_key}
        by_name = {
            (r.component_name or "").lower(): r for r in rows if not r.component_key
        }
        over = {o.key: o for o in overrides or []}
        legacy = bool(rows)
        for entry in template:
            key = entry["key"]
            row = by_key.get(key)
            if row is None:
                names = {
                    (entry.get("name_es") or "").lower(),
                    (entry.get("name_en") or "").lower(),
                }
                row = next((by_name[n] for n in names if n in by_name), None)
                if row is not None:
                    row.component_key = key
                    by_key[key] = row
            if row is None:
                o = over.get(key)
                row = ItemComponent(
                    collection_item_id=item.id,
                    component_key=key,
                    component_name=entry.get("name_es") or key,
                    is_present=(
                        o.is_present if o is not None
                        else (
                            False if legacy or overrides is not None
                            else bool(entry.get("default"))
                        )
                    ),
                    condition=o.condition if o else None,
                    condition_notes=o.condition_notes if o else None,
                )
                self._db.add(row)
                rows.append(row)
                by_key[key] = row
            row.role = entry.get("role")
            row.component_type = ROLE_TO_TYPE.get(entry.get("role") or "", "optional")
        await self._db.flush()
        return rows

    async def list_parts(self, item_id: str) -> dict:
        """Effective template merged with the recorded state of every part."""
        item = await self._item(item_id)
        rows = await self.ensure_parts(item)
        await self._refresh_summary(item, rows)
        await self._db.commit()
        template = await self._template(item)
        by_key = {r.component_key: r for r in rows}
        parts = []
        for entry in template:
            r = by_key[entry["key"]]
            parts.append(
                {
                    **entry,
                    "component_id": r.id,
                    "is_present": r.is_present,
                    "condition": r.condition,
                    "condition_notes": r.condition_notes,
                    "retired": False,
                    "unrecorded": False,
                }
            )
        # Parts the catalog dropped after this copy was registered stay visible.
        in_template = {e["key"] for e in template}
        for r in rows:
            if r.component_key and r.component_key not in in_template:
                parts.append(
                    {
                        "key": r.component_key,
                        "name_es": r.component_name,
                        "name_en": r.component_name,
                        "role": r.role or "accessory",
                        "default": False,
                        "component_id": r.id,
                        "is_present": r.is_present,
                        "condition": r.condition,
                        "condition_notes": r.condition_notes,
                        "retired": True,
                        "unrecorded": False,
                    }
                )
        return {"parts": parts, "summary": item.parts_summary}

    async def update_parts(self, item_id: str, inputs: list[PartInput]) -> dict:
        """Advanced mode: set presence/condition/notes per part."""
        item = await self._item(item_id)
        rows = await self.ensure_parts(item)
        by_key = {r.component_key: r for r in rows}
        for p in inputs:
            row = by_key.get(p.key)
            if row is None:
                raise ValidationError(f"Unknown part '{p.key}' for this item")
            row.is_present = p.is_present
            row.condition = p.condition if p.is_present else None
            row.condition_notes = p.condition_notes
        await self._refresh_summary(item, rows)
        await self._db.commit()
        return await self.list_parts(item_id)

    async def refresh(self, item: CollectionItem) -> None:
        """Recompute the stored summary (call after the overall condition changes)."""
        rows = await self._rows(item.id)
        if rows:
            await self._refresh_summary(item, rows)

    async def _refresh_summary(
        self, item: CollectionItem, rows: list[ItemComponent]
    ) -> None:
        template = await self._template(item)
        present = [r.component_key for r in rows if r.is_present and r.component_key]
        conds = {r.component_key: r.condition for r in rows if r.component_key}
        item.parts_summary = compute_summary(template, present, conds, item.condition)
        required = [p["key"] for p in template if p.get("default")]
        item.is_complete = all(k in set(present) for k in required) if required else True
