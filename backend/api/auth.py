"""Authentication dependencies (session cookie or API bearer token)."""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.models.user import ApiToken, User
from core.audit_context import Actor, set_actor
from core.config import get_settings
from core.database import get_async_session
from core.security import (
    API_TOKEN_PREFIX,
    SESSION_COOKIE,
    hash_api_token,
    read_session_token,
)

# Paths an ``extension``-scoped token may call (least privilege).
EXTENSION_ALLOWED_PREFIXES = ("/api/extension/", "/api/auth/me")


# Roles ("admin", "user", "viewer"). A viewer may only issue safe (read) methods.
VIEWER_ROLE = "viewer"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
# Explicit, short allow-list of non-read endpoints a viewer may still call.
VIEWER_WRITE_ALLOWLIST: frozenset[tuple[str, str]] = frozenset(
    {("POST", "/api/auth/change-password")}
)


def _enforce_read_only(user: User, request: Request) -> None:
    """Reject any non-safe request from a ``viewer`` outside the allow-list."""
    if user.role != VIEWER_ROLE or request.method in SAFE_METHODS:
        return
    if (request.method, request.url.path.rstrip("/")) in VIEWER_WRITE_ALLOWLIST:
        return
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Read-only account: this action is not allowed",
    )


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Not authenticated",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def get_current_user(
    request: Request,
    session: AsyncSession = Depends(get_async_session),
) -> User:
    """Resolve the caller from a bearer API token or the session cookie."""
    settings = get_settings()
    header = request.headers.get("authorization", "")
    bearer = header[7:].strip() if header.lower().startswith("bearer ") else ""

    user: User | None = None
    if bearer.startswith(API_TOKEN_PREFIX):
        token = (
            await session.execute(
                select(ApiToken).where(
                    ApiToken.token_hash == hash_api_token(bearer),
                    ApiToken.revoked.is_(False),
                )
            )
        ).scalar_one_or_none()
        if token is None:
            raise _unauthorized()
        if token.scope == "extension" and not request.url.path.startswith(
            EXTENSION_ALLOWED_PREFIXES
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Token scope does not allow this endpoint",
            )
        token.last_used_at = datetime.now(UTC).replace(tzinfo=None)
        user = await session.get(User, token.user_id)
        await session.commit()
    else:
        cookie = bearer or request.cookies.get(SESSION_COOKIE, "")
        user_id = read_session_token(cookie, settings.SECRET_KEY) if cookie else None
        if user_id:
            user = await session.get(User, user_id)

    if user is None or not user.is_active:
        raise _unauthorized()
    _enforce_read_only(user, request)
    set_actor(Actor(user_id=user.id, username=user.username))
    return user


async def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin only")
    return user
