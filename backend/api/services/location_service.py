"""Location tree: CRUD, breadcrumbs, contents, batch moves and QR target resolution."""

from __future__ import annotations

from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.catalog import CatalogItem
from api.models.collection import CollectionItem
from api.models.location import Location
from api.schemas.location import (
    Breadcrumb,
    LocationCreate,
    LocationDetail,
    LocationItem,
    LocationNode,
    LocationUpdate,
)
from core.exceptions import NotFoundError, ValidationError

PATH_SEPARATOR = " > "
ASSIGNABLE_LIMIT = 200


class LocationTree:
    """In-memory view of every location (the tree is small; one query)."""

    def __init__(self, rows: list[Location]) -> None:
        self.by_id: dict[str, Location] = {r.id: r for r in rows}
        self.children: dict[str | None, list[Location]] = {}
        for row in sorted(rows, key=lambda r: (r.sort_order or 0, r.name.lower())):
            self.children.setdefault(row.parent_id, []).append(row)

    def ancestors(self, location_id: str) -> list[Location]:
        """Root-first chain ending at ``location_id`` (cycle-safe)."""
        chain: list[Location] = []
        seen: set[str] = set()
        current = self.by_id.get(location_id)
        while current is not None and current.id not in seen:
            seen.add(current.id)
            chain.append(current)
            current = self.by_id.get(current.parent_id) if current.parent_id else None
        return list(reversed(chain))

    def path(self, location_id: str | None) -> str | None:
        if not location_id or location_id not in self.by_id:
            return None
        return PATH_SEPARATOR.join(n.name for n in self.ancestors(location_id))

    def descendant_ids(self, location_id: str) -> list[str]:
        """``location_id`` plus every id below it."""
        found = [location_id]
        stack = [location_id]
        while stack:
            for child in self.children.get(stack.pop(), []):
                found.append(child.id)
                stack.append(child.id)
        return found


class LocationService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    async def tree(self) -> LocationTree:
        rows = list((await self._db.execute(select(Location))).scalars())
        return LocationTree(rows)

    async def _direct_counts(self) -> dict[str, int]:
        stmt = (
            select(CollectionItem.location_id, func.count())
            .where(CollectionItem.location_id.is_not(None))
            .group_by(CollectionItem.location_id)
        )
        return {loc: n for loc, n in (await self._db.execute(stmt)).all()}

    async def get(self, location_id: str) -> Location:
        loc = await self._db.get(Location, location_id)
        if loc is None:
            raise NotFoundError(f"Location {location_id} not found")
        return loc

    async def list_tree(self) -> list[LocationNode]:
        tree = await self.tree()
        counts = await self._direct_counts()

        def build(loc: Location) -> LocationNode:
            kids = [build(c) for c in tree.children.get(loc.id, [])]
            direct = counts.get(loc.id, 0)
            return LocationNode(
                id=loc.id, parent_id=loc.parent_id, name=loc.name, kind=loc.kind,
                notes=loc.notes, sort_order=loc.sort_order or 0, item_count=direct,
                total_item_count=direct + sum(k.total_item_count for k in kids),
                children=kids,
            )

        return [build(r) for r in tree.children.get(None, [])]

    async def detail(self, location_id: str) -> LocationDetail:
        loc = await self.get(location_id)
        tree = await self.tree()
        counts = await self._direct_counts()
        ids = tree.descendant_ids(location_id)
        return LocationDetail(
            id=loc.id, parent_id=loc.parent_id, name=loc.name, kind=loc.kind, notes=loc.notes,
            sort_order=loc.sort_order or 0,
            breadcrumbs=[
                Breadcrumb(id=n.id, name=n.name, kind=n.kind) for n in tree.ancestors(loc.id)
            ],
            item_count=counts.get(loc.id, 0),
            total_item_count=sum(counts.get(i, 0) for i in ids),
        )

    async def create(self, data: LocationCreate) -> Location:
        if data.parent_id:
            await self.get(data.parent_id)
        loc = Location(**data.model_dump())
        self._db.add(loc)
        await self._db.commit()
        await self._db.refresh(loc)
        return loc

    async def update(self, location_id: str, data: LocationUpdate) -> Location:
        loc = await self.get(location_id)
        changes = data.model_dump(exclude_unset=True)
        if "name" in changes and changes["name"] is None:
            raise ValidationError("name cannot be null")
        if "parent_id" in changes:
            await self._check_parent(location_id, changes["parent_id"])
        for field, value in changes.items():
            setattr(loc, field, value)
        await self._db.commit()
        await self._db.refresh(loc)
        return loc

    async def _check_parent(self, location_id: str, parent_id: str | None) -> None:
        if parent_id is None:
            return
        await self.get(parent_id)
        tree = await self.tree()
        if parent_id in tree.descendant_ids(location_id):
            raise ValidationError("A location cannot be moved inside itself or its descendants")

    async def delete(self, location_id: str) -> None:
        """Delete a node; its children and items move up to its parent."""
        loc = await self.get(location_id)
        await self._db.execute(
            update(Location)
            .where(Location.parent_id == location_id)
            .values(parent_id=loc.parent_id)
        )
        await self._db.execute(
            update(CollectionItem)
            .where(CollectionItem.location_id == location_id)
            .values(location_id=loc.parent_id)
        )
        await self._db.delete(loc)
        await self._db.commit()

    async def items_in(
        self, location_id: str, include_descendants: bool = True
    ) -> list[LocationItem]:
        """Items stored in a location ("what is here")."""
        await self.get(location_id)
        tree = await self.tree()
        ids = tree.descendant_ids(location_id) if include_descendants else [location_id]
        return await self.items_for(ids, tree)

    async def items_for(
        self, location_ids: list[str], tree: LocationTree | None = None
    ) -> list[LocationItem]:
        tree = tree or await self.tree()
        stmt = (
            select(CollectionItem)
            .where(CollectionItem.location_id.in_(location_ids))
            .options(
                selectinload(CollectionItem.catalog_item),
                selectinload(CollectionItem.collection),
            )
        )
        rows = (await self._db.execute(stmt)).scalars().all()
        return sorted((self.to_item_row(r, tree) for r in rows), key=lambda i: i.title.lower())

    async def unassigned_items(self, q: str | None = None, limit: int = 500) -> list[LocationItem]:
        """Items with no location yet (to assign them), optionally filtered by title."""
        stmt = (
            select(CollectionItem)
            .join(CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id)
            .where(CollectionItem.location_id.is_(None))
            .options(
                selectinload(CollectionItem.catalog_item),
                selectinload(CollectionItem.collection),
            )
            .order_by(CatalogItem.title)
            .limit(limit)
        )
        if q:
            stmt = stmt.where(
                func.lower(func.coalesce(CollectionItem.title_override, CatalogItem.title)).like(
                    f"%{q.lower()}%"
                )
            )
        tree = await self.tree()
        rows = (await self._db.execute(stmt)).scalars().all()
        return [self.to_item_row(r, tree) for r in rows]

    async def assignable_items(
        self,
        q: str | None = None,
        collection_id: str | None = None,
        exclude_location_id: str | None = None,
        limit: int = ASSIGNABLE_LIMIT,
    ) -> list[LocationItem]:
        """Collection items that can be put in a location, with their current one.

        Filters by collection and title text; items already stored directly in
        ``exclude_location_id`` are left out. One query plus the in-memory tree.
        """
        stmt = (
            select(CollectionItem)
            .join(CatalogItem, CatalogItem.id == CollectionItem.catalog_item_id)
            .options(
                selectinload(CollectionItem.catalog_item),
                selectinload(CollectionItem.collection),
            )
            .order_by(func.lower(func.coalesce(CollectionItem.title_override, CatalogItem.title)))
            .limit(limit)
        )
        if collection_id:
            stmt = stmt.where(CollectionItem.collection_id == collection_id)
        if exclude_location_id:
            stmt = stmt.where(
                or_(
                    CollectionItem.location_id.is_(None),
                    CollectionItem.location_id != exclude_location_id,
                )
            )
        if q:
            stmt = stmt.where(
                func.lower(func.coalesce(CollectionItem.title_override, CatalogItem.title)).like(
                    f"%{q.lower()}%"
                )
            )
        tree = await self.tree()
        rows = (await self._db.execute(stmt)).scalars().all()
        return [self.to_item_row(r, tree) for r in rows]

    @staticmethod
    def to_item_row(item: CollectionItem, tree: LocationTree) -> LocationItem:
        catalog_item: CatalogItem | None = item.catalog_item
        collection = item.collection
        title = item.title_override or (catalog_item.title if catalog_item else "")
        return LocationItem(
            id=item.id, title=title, collection_id=item.collection_id,
            collection_name=collection.name if collection else None,
            condition=item.condition, location_id=item.location_id,
            location_path=tree.path(item.location_id),
        )

    async def move_items(self, item_ids: list[str], location_id: str | None) -> int:
        """Assign many items to ``location_id`` (None clears it). Returns rows moved."""
        if location_id:
            await self.get(location_id)
        unique = list(dict.fromkeys(item_ids))
        found = set(
            (
                await self._db.execute(
                    select(CollectionItem.id).where(CollectionItem.id.in_(unique))
                )
            ).scalars()
        )
        missing = [i for i in unique if i not in found]
        if missing:
            raise NotFoundError(f"Items not found: {', '.join(missing[:5])}")
        await self._db.execute(
            update(CollectionItem)
            .where(CollectionItem.id.in_(unique))
            .values(location_id=location_id)
        )
        await self._db.commit()
        return len(unique)
