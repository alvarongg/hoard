"""Library of part types: seeding from the format templates, CRUD and validation."""

from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.part_type import PartType
from api.schemas.part_type import PartTypeCreate, PartTypeUpdate
from api.services.component_templates import _TEMPLATES, ROLES
from core.exceptions import DuplicateError, NotFoundError, ValidationError

MAX_PARTS_PER_ITEM = 40


def slug_key(value: str) -> str:
    """Stable ``snake_case`` key from a display name."""
    import unicodedata

    plain = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "_", plain.lower()).strip("_")[:50] or "part"


async def seed_builtin_part_types(db: AsyncSession) -> int:
    """Idempotently create every key used by the format templates. Returns new rows."""
    existing = {k for (k,) in (await db.execute(select(PartType.key))).all()}
    order = 0
    added = 0
    for rows in _TEMPLATES.values():
        for key, es, en, role, _default in rows:
            order += 1
            if key in existing:
                continue
            db.add(
                PartType(key=key, name_es=es, name_en=en, role=role,
                         sort_order=order, is_builtin=True)
            )
            existing.add(key)
            added += 1
    if added:
        await db.flush()
    return added


class PartTypeService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def list(self, q: str | None = None) -> list[PartType]:
        stmt = select(PartType).order_by(PartType.sort_order, PartType.name_es)
        rows = list((await self._db.execute(stmt)).scalars())
        if q:
            ql = q.lower()
            rows = [
                r for r in rows
                if ql in r.key or ql in r.name_es.lower() or ql in (r.name_en or "").lower()
            ]
        return rows

    async def get(self, part_type_id: str) -> PartType:
        row = await self._db.get(PartType, part_type_id)
        if row is None:
            raise NotFoundError(f"Part type '{part_type_id}' not found")
        return row

    async def create(self, data: PartTypeCreate) -> PartType:
        if data.role not in ROLES:
            raise ValidationError(f"role must be one of: {', '.join(sorted(ROLES))}")
        key = data.key or slug_key(data.name_es)
        dup = (
            await self._db.execute(select(PartType.id).where(PartType.key == key))
        ).first()
        if dup:
            raise DuplicateError(f"A part type with key '{key}' already exists")
        last = (
            await self._db.execute(select(PartType.sort_order).order_by(PartType.sort_order.desc()))
        ).scalars().first() or 0
        row = PartType(
            key=key, name_es=data.name_es.strip(), name_en=data.name_en,
            role=data.role, icon=data.icon, sort_order=last + 1, is_builtin=False,
        )
        self._db.add(row)
        await self._db.commit()
        await self._db.refresh(row)
        return row

    async def update(self, part_type_id: str, data: PartTypeUpdate) -> PartType:
        row = await self.get(part_type_id)
        values = data.model_dump(exclude_unset=True)
        if "role" in values and values["role"] not in ROLES:
            raise ValidationError(f"role must be one of: {', '.join(sorted(ROLES))}")
        for k, v in values.items():
            setattr(row, k, v)
        await self._db.commit()
        await self._db.refresh(row)
        return row

    async def delete(self, part_type_id: str) -> None:
        row = await self.get(part_type_id)
        if row.is_builtin:
            raise ValidationError("Built-in part types cannot be deleted")
        if await self.usage_count(row.key):
            raise ValidationError("Part type is in use by catalog items or catalogs")
        await self._db.delete(row)
        await self._db.commit()

    async def usage_count(self, key: str) -> int:
        """How many catalog items / catalogs / owned copies reference ``key``."""
        from api.models.accessory import ItemComponent
        from api.models.catalog import Catalog, CatalogItem

        n = 0
        for model in (CatalogItem, Catalog):
            comps = (
                await self._db.execute(
                    select(model.components).where(model.components.is_not(None))
                )
            ).scalars()
            n += sum(
                1 for c in comps
                if isinstance(c, list)
                and any(isinstance(p, dict) and p.get("key") == key for p in c)
            )
        n += len(
            (
                await self._db.execute(
                    select(ItemComponent.id).where(ItemComponent.component_key == key).limit(1)
                )
            ).all()
        )
        return n

    async def validate_parts(self, parts: list[dict]) -> list[dict]:
        """Check an override: known keys, no duplicates, one primary, size cap."""
        if len(parts) > MAX_PARTS_PER_ITEM:
            raise ValidationError(f"At most {MAX_PARTS_PER_ITEM} parts per item")
        keys = [p.get("key") for p in parts]
        if len(set(keys)) != len(keys):
            raise ValidationError("Duplicate part keys")
        known = {
            r.key: r for r in (await self._db.execute(select(PartType))).scalars()
        }
        out: list[dict] = []
        for p in parts:
            t = known.get(p.get("key"))
            if t is None:
                raise ValidationError(f"Unknown part type '{p.get('key')}'")
            role = p.get("role") or t.role
            if role not in ROLES:
                raise ValidationError(f"Invalid role '{role}'")
            out.append(
                {"key": t.key, "name_es": p.get("name_es") or t.name_es,
                 "name_en": p.get("name_en") or t.name_en, "role": role,
                 "default": bool(p.get("default", True))}
            )
        if out and sum(1 for p in out if p["role"] == "primary") != 1:
            raise ValidationError("Exactly one part must be primary")
        return out
