"""Print a short-lived signed session token for the first active admin.

Run INSIDE the backend container (it reads SECRET_KEY/DATABASE_URL from env):
    docker cp mint_readonly_session.py hoard_backend:/tmp/ && \
    docker exec hoard_backend python /tmp/mint_readonly_session.py

Nothing is written to the database; the token is stateless (HMAC) and expires
after 2 hours. Use it as THEME_TOKEN for tests/e2e/theme-contrast.spec.ts.
"""

import asyncio

from sqlalchemy import select

from api.models.user import User
from core.config import get_settings
from core.database import async_session_factory
from core.security import create_session_token

TTL_SECONDS = 2 * 60 * 60


async def main() -> None:
    async with async_session_factory() as db:
        result = await db.execute(
            select(User).where(User.is_active.is_(True)).order_by(User.role, User.created_at)
        )
        user = result.scalars().first()
        if user is None:
            raise SystemExit("no active user")
        print(create_session_token(str(user.id), get_settings().SECRET_KEY, TTL_SECONDS))


asyncio.run(main())
