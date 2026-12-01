"""Inventory audits: snapshot a location, mark/scan items, summarise, apply fixes."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from api.models.collection import CollectionItem
from api.models.location import AuditEntry, AuditSession
from api.schemas.location import (
    AuditApplyResult,
    AuditCreate,
    AuditEntryResponse,
    AuditListItem,
    AuditResponse,
    AuditSummary,
)
from api.services.label_service import parse_code
from api.services.location_service import LocationService, LocationTree
from core.exceptions import NotFoundError, ValidationError

STATUS_PENDING = "pending"
STATUS_FOUND = "found"
STATUS_MISSING = "missing"
STATUS_SURPLUS = "surplus"
SESSION_OPEN = "open"
SESSION_CLOSED = "closed"


def _now() -> datetime:
    """Naive UTC timestamp (columns are TIMESTAMP without time zone)."""
    return datetime.now(UTC).replace(tzinfo=None)


def summarize(entries: list[AuditEntry]) -> AuditSummary:
    counts = {s: 0 for s in (STATUS_PENDING, STATUS_FOUND, STATUS_MISSING, STATUS_SURPLUS)}
    for entry in entries:
        counts[entry.status] = counts.get(entry.status, 0) + 1
    return AuditSummary(
        expected=counts[STATUS_PENDING] + counts[STATUS_FOUND] + counts[STATUS_MISSING],
        found=counts[STATUS_FOUND], missing=counts[STATUS_MISSING],
        surplus=counts[STATUS_SURPLUS], pending=counts[STATUS_PENDING],
    )


class InventoryAuditService:
    def __init__(self, db: AsyncSession) -> None:
        self._db = db
        self._locations = LocationService(db)

    async def _session(self, audit_id: str) -> AuditSession:
        session = await self._db.get(AuditSession, audit_id)
        if session is None:
            raise NotFoundError(f"Audit {audit_id} not found")
        return session

    async def _entries(self, audit_id: str) -> list[AuditEntry]:
        stmt = select(AuditEntry).where(AuditEntry.session_id == audit_id)
        return list((await self._db.execute(stmt)).scalars())

    def _require_open(self, session: AuditSession) -> None:
        if session.status != SESSION_OPEN:
            raise ValidationError("The audit is closed")

    async def create(self, data: AuditCreate) -> AuditResponse:
        await self._locations.get(data.location_id)
        tree = await self._locations.tree()
        ids = tree.descendant_ids(data.location_id) if data.include_descendants else [
            data.location_id
        ]
        session = AuditSession(
            location_id=data.location_id, include_descendants=data.include_descendants,
            notes=data.notes, status=SESSION_OPEN,
        )
        self._db.add(session)
        await self._db.flush()
        rows = (
            await self._db.execute(
                select(CollectionItem.id, CollectionItem.location_id).where(
                    CollectionItem.location_id.in_(ids)
                )
            )
        ).all()
        for item_id, loc_id in rows:
            self._db.add(
                AuditEntry(
                    session_id=session.id, collection_item_id=item_id,
                    status=STATUS_PENDING, previous_location_id=loc_id,
                )
            )
        await self._db.commit()
        return await self.get(session.id)

    async def list(self, location_id: str | None = None) -> list[AuditListItem]:
        stmt = select(AuditSession).order_by(AuditSession.created_at.desc())
        if location_id:
            stmt = stmt.where(AuditSession.location_id == location_id)
        sessions = list((await self._db.execute(stmt)).scalars())
        tree = await self._locations.tree()
        out = []
        for s in sessions:
            out.append(
                AuditListItem(
                    id=s.id, location_id=s.location_id,
                    location_path=tree.path(s.location_id) or "", status=s.status,
                    created_at=s.created_at, applied_at=s.applied_at,
                    summary=summarize(await self._entries(s.id)),
                )
            )
        return out

    async def get(self, audit_id: str) -> AuditResponse:
        session = await self._session(audit_id)
        tree = await self._locations.tree()
        stmt = (
            select(AuditEntry, CollectionItem)
            .join(CollectionItem, CollectionItem.id == AuditEntry.collection_item_id)
            .where(AuditEntry.session_id == audit_id)
            .options(selectinload(CollectionItem.catalog_item))
        )
        pairs = (await self._db.execute(stmt)).all()
        entries = [e for e, _ in pairs]
        rows = [self._entry_response(e, i, tree) for e, i in pairs]
        rows.sort(key=lambda r: (r.status, r.title.lower()))
        return AuditResponse(
            id=session.id, location_id=session.location_id,
            location_path=tree.path(session.location_id) or "",
            include_descendants=session.include_descendants, status=session.status,
            notes=session.notes, created_at=session.created_at, closed_at=session.closed_at,
            applied_at=session.applied_at, summary=summarize(entries), entries=rows,
        )

    @staticmethod
    def _entry_response(
        entry: AuditEntry, item: CollectionItem, tree: LocationTree
    ) -> AuditEntryResponse:
        title = item.title_override or (item.catalog_item.title if item.catalog_item else "")
        return AuditEntryResponse(
            id=entry.id, item_id=item.id, title=title, status=entry.status,
            previous_location_id=entry.previous_location_id,
            previous_location_path=tree.path(entry.previous_location_id),
            checked_at=entry.checked_at,
        )

    async def mark(self, audit_id: str, item_id: str, status: str) -> AuditResponse:
        session = await self._session(audit_id)
        self._require_open(session)
        entry = await self._find_entry(audit_id, item_id)
        if entry is None:
            if status != STATUS_FOUND:
                raise ValidationError("Only 'found' can be set on an item outside the audit")
            await self._add_surplus(session, item_id)
        else:
            self._set_status(entry, status)
        await self._db.commit()
        return await self.get(audit_id)

    async def scan(self, audit_id: str, code: str) -> AuditResponse:
        """Reusable entry point for any input (manual list, camera): mark a code as found."""
        kind, entity_id = parse_code(code)
        if kind != "item":
            raise ValidationError("Only item codes can be audited")
        return await self.mark(audit_id, entity_id, STATUS_FOUND)

    async def _find_entry(self, audit_id: str, item_id: str) -> AuditEntry | None:
        stmt = select(AuditEntry).where(
            AuditEntry.session_id == audit_id, AuditEntry.collection_item_id == item_id
        )
        return (await self._db.execute(stmt)).scalar_one_or_none()

    @staticmethod
    def _set_status(entry: AuditEntry, status: str) -> None:
        if entry.status == STATUS_SURPLUS:
            return  # a scanned stray stays a stray until the audit is applied
        entry.status = status
        entry.checked_at = None if status == STATUS_PENDING else _now()

    async def _add_surplus(self, session: AuditSession, item_id: str) -> None:
        item = await self._db.get(CollectionItem, item_id)
        if item is None:
            raise NotFoundError(f"Item {item_id} not found")
        self._db.add(
            AuditEntry(
                session_id=session.id, collection_item_id=item_id, status=STATUS_SURPLUS,
                previous_location_id=item.location_id, checked_at=_now(),
            )
        )

    async def close(self, audit_id: str) -> AuditResponse:
        session = await self._session(audit_id)
        self._require_open(session)
        await self._db.execute(
            update(AuditEntry)
            .where(AuditEntry.session_id == audit_id, AuditEntry.status == STATUS_PENDING)
            .values(status=STATUS_MISSING, checked_at=_now())
        )
        session.status = SESSION_CLOSED
        session.closed_at = _now()
        await self._db.commit()
        return await self.get(audit_id)

    async def apply(self, audit_id: str, unassign_missing: bool) -> AuditApplyResult:
        session = await self._session(audit_id)
        if session.status != SESSION_CLOSED:
            raise ValidationError("Close the audit before applying corrections")
        if session.applied_at is not None:
            raise ValidationError("Corrections were already applied")
        entries = await self._entries(audit_id)
        surplus = [e.collection_item_id for e in entries if e.status == STATUS_SURPLUS]
        missing = [e.collection_item_id for e in entries if e.status == STATUS_MISSING]
        if surplus:
            await self._db.execute(
                update(CollectionItem)
                .where(CollectionItem.id.in_(surplus))
                .values(location_id=session.location_id)
            )
        if unassign_missing and missing:
            await self._db.execute(
                update(CollectionItem)
                .where(CollectionItem.id.in_(missing))
                .values(location_id=None)
            )
        session.applied_at = _now()
        await self._db.commit()
        return AuditApplyResult(
            moved_surplus=len(surplus),
            unassigned_missing=len(missing) if unassign_missing else 0,
        )

    async def delete(self, audit_id: str) -> None:
        session = await self._session(audit_id)
        await self._db.execute(delete(AuditEntry).where(AuditEntry.session_id == audit_id))
        await self._db.delete(session)
        await self._db.commit()
