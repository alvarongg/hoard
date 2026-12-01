"""Schemas for the part types library and item part overrides."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from api.schemas._types import StrUUID


class PartTypeCreate(BaseModel):
    name_es: str = Field(..., min_length=1, max_length=100)
    name_en: str | None = Field(None, max_length=100)
    role: str = Field("accessory", max_length=20)
    key: str | None = Field(None, pattern=r"^[a-z0-9_]{1,50}$")
    icon: str | None = Field(None, max_length=50)


class PartTypeUpdate(BaseModel):
    name_es: str | None = Field(None, min_length=1, max_length=100)
    name_en: str | None = Field(None, max_length=100)
    role: str | None = Field(None, max_length=20)
    icon: str | None = Field(None, max_length=50)
    sort_order: int | None = None


class PartTypeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: StrUUID
    key: str
    name_es: str
    name_en: str | None = None
    role: str
    icon: str | None = None
    sort_order: int = 0
    is_builtin: bool = False


class PartEntry(BaseModel):
    key: str = Field(..., min_length=1, max_length=50)
    name_es: str | None = Field(None, max_length=100)
    name_en: str | None = Field(None, max_length=100)
    role: str | None = Field(None, max_length=20)
    default: bool = True


class PartsOverride(BaseModel):
    """Body of ``PUT /catalog-items/{id}/components``."""

    components: list[PartEntry] = Field(default_factory=list, max_length=40)
