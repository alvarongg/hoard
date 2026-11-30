"""Set a user's password from the ADMIN_PASSWORD environment variable.

Recovery helper for when the first-run password was lost:

    docker exec hoard_backend python -m tools.set_admin_password [username]

The password is read from the environment and never printed.
"""

from __future__ import annotations

import asyncio
import os
import sys

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from core.config import get_settings
from core.security import hash_password


async def run(username: str) -> int:
    password = os.environ.get("ADMIN_PASSWORD", "")
    if len(password) < 8:
        print("ADMIN_PASSWORD is empty or shorter than 8 characters", file=sys.stderr)
        return 1
    engine = create_async_engine(get_settings().DATABASE_URL)
    async with engine.begin() as conn:
        result = await conn.execute(
            text(
                "update users set password_hash = :h, must_change_password = false, "
                "is_active = true where username = :u"
            ),
            {"h": hash_password(password), "u": username},
        )
    await engine.dispose()
    if result.rowcount != 1:
        print(f"user {username!r} not found", file=sys.stderr)
        return 1
    print(f"password updated for {username!r}")
    return 0


if __name__ == "__main__":
    name = sys.argv[1] if len(sys.argv) > 1 else get_settings().ADMIN_USERNAME
    raise SystemExit(asyncio.run(run(name)))
