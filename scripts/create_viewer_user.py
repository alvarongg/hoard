"""Create (or rotate) the read-only QA user ``qa-viewer``; ``--delete`` removes it.

Runs INSIDE the backend container (needs the app code and DATABASE_URL). The password is
written ONLY to stdout so the caller can redirect it straight into a 600 file on the host;
every message goes to stderr and the password is never logged or echoed anywhere else:

    umask 077
    docker exec -i <backend> python - < scripts/create_viewer_user.py \
        > /mnt/user/appdata/hoard-qa/viewer.cred
    docker exec -i <backend> python - --delete < scripts/create_viewer_user.py

Idempotent: if the user exists it is forced to role ``viewer``, active, and gets a new
random password (the only way to hand the credential over, since only a hash is stored).
"""

from __future__ import annotations

import argparse
import asyncio
import secrets
import sys

from sqlalchemy import select

USERNAME = "qa-viewer"
PASSWORD_BYTES = 24


def _err(message: str) -> None:
    print(message, file=sys.stderr)


async def _upsert() -> str:
    from api.models.user import User
    from core.database import async_session_factory
    from core.security import hash_password

    password = secrets.token_urlsafe(PASSWORD_BYTES)
    async with async_session_factory() as session:
        user = (
            await session.execute(select(User).where(User.username == USERNAME))
        ).scalar_one_or_none()
        if user is None:
            user = User(username=USERNAME, display_name="QA (read-only)")
            session.add(user)
            _err(f"creating {USERNAME}")
        else:
            _err(f"{USERNAME} exists: resetting role and password")
        user.password_hash = hash_password(password)
        user.role = "viewer"
        user.is_active = True
        user.must_change_password = False
        await session.commit()
    return password


async def _delete() -> None:
    from api.models.user import User
    from core.database import async_session_factory

    async with async_session_factory() as session:
        user = (
            await session.execute(select(User).where(User.username == USERNAME))
        ).scalar_one_or_none()
        if user is None:
            _err(f"{USERNAME} does not exist: nothing to do")
            return
        await session.delete(user)
        await session.commit()
        _err(f"deleted {USERNAME}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--delete", action="store_true", help="remove the QA viewer user")
    args = parser.parse_args()
    if args.delete:
        asyncio.run(_delete())
        return 0
    sys.stdout.write(asyncio.run(_upsert()) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
