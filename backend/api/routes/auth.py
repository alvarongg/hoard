"""Login/logout, current user, password change and API tokens."""

from __future__ import annotations

import time
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import get_current_user
from api.models.user import ApiToken, User
from api.schemas.auth import (
    ChangePassword,
    LoginRequest,
    TokenCreate,
    TokenCreated,
    TokenResponse,
    UserResponse,
)
from core.config import get_settings
from core.database import get_async_session
from core.security import (
    SESSION_COOKIE,
    SESSION_TTL_SECONDS,
    create_session_token,
    hash_password,
    new_api_token,
    verify_password,
)

public_router = APIRouter(prefix="/auth", tags=["auth"])
router = APIRouter(prefix="/auth", tags=["auth"])

# Naive in-memory throttle: 5 failures / 15 min per (ip, username).
_FAILS: dict[tuple[str, str], list[float]] = {}
_WINDOW, _MAX_FAILS = 15 * 60, 5


def _throttled(key: tuple[str, str]) -> bool:
    now = time.time()
    recent = [t for t in _FAILS.get(key, []) if now - t < _WINDOW]
    _FAILS[key] = recent
    return len(recent) >= _MAX_FAILS


def reset_throttle() -> None:
    _FAILS.clear()


@public_router.post("/login", response_model=UserResponse)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    session: AsyncSession = Depends(get_async_session),
) -> User:
    key = (request.client.host if request.client else "?", body.username.lower())
    if _throttled(key):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many attempts. Try again later.",
        )
    user = (
        await session.execute(
            select(User).where(User.username == body.username)
        )
    ).scalar_one_or_none()
    if user is None or not user.is_active or not verify_password(
        body.password, user.password_hash
    ):
        _FAILS.setdefault(key, []).append(time.time())
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
        )
    _FAILS.pop(key, None)
    user.last_login_at = datetime.now(UTC).replace(tzinfo=None)
    await session.commit()
    token = create_session_token(user.id, get_settings().SECRET_KEY)
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
        path="/",
    )
    return user


@public_router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    response.delete_cookie(SESSION_COOKIE, path="/")


@router.get("/me", response_model=UserResponse)
async def me(user: User = Depends(get_current_user)) -> User:
    return user


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    body: ChangePassword,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> None:
    if not verify_password(body.current_password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect",
        )
    user.password_hash = hash_password(body.new_password)
    user.must_change_password = False
    await session.commit()


@router.get("/tokens", response_model=list[TokenResponse])
async def list_tokens(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> list[ApiToken]:
    rows = await session.execute(
        select(ApiToken)
        .where(ApiToken.user_id == user.id, ApiToken.revoked.is_(False))
        .order_by(ApiToken.created_at.desc())
    )
    return list(rows.scalars())


@router.post("/tokens", response_model=TokenCreated, status_code=status.HTTP_201_CREATED)
async def create_token(
    body: TokenCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> dict:
    plain, digest, prefix = new_api_token()
    token = ApiToken(
        user_id=user.id,
        name=body.name,
        token_hash=digest,
        token_prefix=prefix,
        scope=body.scope,
    )
    session.add(token)
    await session.commit()
    await session.refresh(token)
    return {**TokenResponse.model_validate(token).model_dump(), "token": plain}


@router.delete("/tokens/{token_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_token(
    token_id: str,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> None:
    token = await session.get(ApiToken, token_id)
    if token is None or token.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Token not found")
    token.revoked = True
    await session.commit()
