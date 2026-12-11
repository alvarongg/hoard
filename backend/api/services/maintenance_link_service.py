"""Business logic for the external links of a maintenance task."""

from __future__ import annotations

from collections.abc import Iterable

from sqlalchemy.ext.asyncio import AsyncSession

from api.models.maintenance import MaintenanceLink, MaintenanceSchedule
from api.schemas.maintenance import LinkInput, LinkUpdate
from core.exceptions import NotFoundError, ValidationError
from core.links import classify_url

MAX_LINKS_PER_TASK = 30


def build_link(data: LinkInput) -> MaintenanceLink:
    """Validate (syntax only, nothing is fetched) and classify a link."""
    info = classify_url(data.url)
    title = (data.title or "").strip() or None
    return MaintenanceLink(
        url=info.url,
        title=title,
        kind=data.kind or info.suggested_kind,
        provider=info.provider,
        video_id=info.video_id,
        host=info.host,
    )


class MaintenanceLinkService:
    """Create/edit/delete links of a task; copy them to the next occurrence."""

    def __init__(self, db: AsyncSession) -> None:
        self._db = db

    @staticmethod
    def attach(sched: MaintenanceSchedule, links: Iterable[LinkInput]) -> None:
        """Add links to a (new) task before it is persisted."""
        for data in links:
            sched.links.append(build_link(data))

    @staticmethod
    def copy_links(source: MaintenanceSchedule, target: MaintenanceSchedule) -> None:
        """Give a recurring task's next occurrence the same links."""
        for link in source.links:
            target.links.append(
                MaintenanceLink(
                    url=link.url, title=link.title, kind=link.kind,
                    provider=link.provider, video_id=link.video_id, host=link.host,
                )
            )

    async def list(self, schedule_id: str) -> list[MaintenanceLink]:
        return list((await self._schedule(schedule_id)).links)

    async def add(self, schedule_id: str, data: LinkInput) -> MaintenanceLink:
        sched = await self._schedule(schedule_id)
        if len(sched.links) >= MAX_LINKS_PER_TASK:
            raise ValidationError(f"A task can have at most {MAX_LINKS_PER_TASK} links")
        link = build_link(data)
        sched.links.append(link)
        await self._db.commit()
        await self._db.refresh(link)
        return link

    async def update(self, link_id: str, data: LinkUpdate) -> MaintenanceLink:
        link = await self._get(link_id)
        changes = data.model_dump(exclude_unset=True)
        if "kind" in changes and changes["kind"] is not None:
            link.kind = changes["kind"]
        if "title" in changes:
            link.title = (changes["title"] or "").strip() or None
        await self._db.commit()
        await self._db.refresh(link)
        return link

    async def delete(self, link_id: str) -> None:
        link = await self._get(link_id)
        await self._db.delete(link)
        await self._db.commit()

    async def _schedule(self, schedule_id: str) -> MaintenanceSchedule:
        sched = await self._db.get(MaintenanceSchedule, schedule_id)
        if sched is None:
            raise NotFoundError(f"Maintenance '{schedule_id}' not found")
        return sched

    async def _get(self, link_id: str) -> MaintenanceLink:
        link = await self._db.get(MaintenanceLink, link_id)
        if link is None:
            raise NotFoundError(f"Link '{link_id}' not found")
        return link
