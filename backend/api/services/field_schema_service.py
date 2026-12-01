"""Custom field definitions per sub-category, and validation of item values."""

from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.category import SubCategory
from api.models.category_field_schema import CategoryFieldSchema
from api.schemas.field_schema import FieldSchemaCreate, FieldSchemaUpdate
from core.exceptions import DuplicateError, NotFoundError, ValidationError


def _check_value(field: CategoryFieldSchema, value: Any) -> None:
    """Raise ValidationError when ``value`` does not fit the field type."""
    label = field.field_label
    kind = field.field_type
    if kind == "text" and not isinstance(value, str):
        raise ValidationError(f"'{label}' must be text")
    if kind == "number" and (isinstance(value, bool) or not isinstance(value, (int, float))):
        raise ValidationError(f"'{label}' must be a number")
    if kind == "boolean" and not isinstance(value, bool):
        raise ValidationError(f"'{label}' must be true or false")
    if kind == "date":
        try:
            date.fromisoformat(str(value))
        except ValueError:
            raise ValidationError(f"'{label}' must be a date (YYYY-MM-DD)") from None
    if kind == "select" and value not in (field.field_options or {}).get("values", []):
        raise ValidationError(f"'{label}' must be one of the defined options")


def _is_blank(value: Any) -> bool:
    return value is None or value == ""


class FieldSchemaService:
    """CRUD of definitions plus value validation."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def list(self, sub_category_id: str) -> list[CategoryFieldSchema]:
        """Definitions of a sub-category in display order."""
        result = await self._db.execute(
            select(CategoryFieldSchema)
            .where(CategoryFieldSchema.sub_category_id == sub_category_id)
            .order_by(CategoryFieldSchema.sort_order, CategoryFieldSchema.field_label)
        )
        return list(result.scalars())

    async def get(self, field_id: str) -> CategoryFieldSchema:
        """One definition.

        Raises:
            NotFoundError: If it does not exist.
        """
        row = await self._db.get(CategoryFieldSchema, field_id)
        if row is None:
            raise NotFoundError(f"Field schema '{field_id}' not found")
        return row

    async def create(self, data: FieldSchemaCreate) -> CategoryFieldSchema:
        """Add a definition.

        Raises:
            NotFoundError: If the sub-category does not exist.
            DuplicateError: If the key is already defined for it.
        """
        if await self._db.get(SubCategory, data.sub_category_id) is None:
            raise NotFoundError(f"Sub-category '{data.sub_category_id}' not found")
        if any(f.field_name == data.field_name for f in await self.list(data.sub_category_id)):
            raise DuplicateError(f"Field '{data.field_name}' already exists")
        row = CategoryFieldSchema(**data.model_dump())
        self._db.add(row)
        await self._db.commit()
        await self._db.refresh(row)
        return row

    async def update(self, field_id: str, data: FieldSchemaUpdate) -> CategoryFieldSchema:
        """Edit label, options, flags or order."""
        row = await self.get(field_id)
        changes = data.model_dump(exclude_unset=True)
        if "field_options" in changes and row.field_type != "select":
            changes.pop("field_options")
        if row.field_type == "select" and not (
            changes.get("field_options", row.field_options) or {}
        ).get("values"):
            raise ValidationError("a select field needs at least one option")
        for key, value in changes.items():
            setattr(row, key, value)
        await self._db.commit()
        await self._db.refresh(row)
        return row

    async def delete(self, field_id: str) -> None:
        """Remove the definition (values already stored on items are kept)."""
        await self._db.delete(await self.get(field_id))
        await self._db.commit()

    async def validate_values(
        self, sub_category_id: str, values: dict | None, *, enforce_required: bool
    ) -> None:
        """Check ``values`` against the definitions; unknown keys are left alone.

        Raises:
            ValidationError: On a wrong type, a bad option or a missing required value.
        """
        fields = await self.list(sub_category_id)
        values = values or {}
        for field in fields:
            present = field.field_name in values
            if present and not _is_blank(values[field.field_name]):
                _check_value(field, values[field.field_name])
            elif field.is_required and enforce_required and (
                not present or _is_blank(values[field.field_name])
            ):
                raise ValidationError(f"'{field.field_label}' is required")
