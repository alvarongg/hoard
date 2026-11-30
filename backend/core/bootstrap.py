"""Startup tasks: create missing tables and the first admin user."""

from __future__ import annotations

import logging
import os
import secrets
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession

from api.models import Base  # noqa: F401  (imports every model)
from api.models.user import User
from core.config import get_settings
from core.security import hash_password

logger = logging.getLogger(__name__)


async def ensure_schema(engine: AsyncEngine) -> None:
    """Create tables that do not exist yet (never alters existing ones)."""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def ensure_admin(session: AsyncSession) -> str | None:
    """Create the first admin when there are no users. Returns a note or None.

    The password comes from ``ADMIN_PASSWORD``; when unset a random one is
    generated and written (mode 0600) to ``BACKUP_DIR/initial_admin_password.txt``
    -- never to the logs.
    """
    count = (await session.execute(select(func.count()).select_from(User))).scalar_one()
    if count:
        return None
    settings = get_settings()
    password = settings.ADMIN_PASSWORD
    generated = not password
    if generated:
        password = secrets.token_urlsafe(14)
    session.add(
        User(
            username=settings.ADMIN_USERNAME,
            display_name="Administrator",
            password_hash=hash_password(password),
            role="admin",
            must_change_password=generated,
        )
    )
    await session.commit()
    if generated:
        path = Path(settings.BACKUP_DIR) / "initial_admin_password.txt"
        path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as fh:
            fh.write(f"username: {settings.ADMIN_USERNAME}\npassword: {password}\n")
        logger.warning("Initial admin created; credentials written to %s", path)
        return str(path)
    logger.info("Initial admin %r created from ADMIN_PASSWORD", settings.ADMIN_USERNAME)
    return "env"
