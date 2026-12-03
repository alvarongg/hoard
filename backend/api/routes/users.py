"""Admin-only user management."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import require_admin
from api.models.user import User
from api.schemas.auth import UserCreate, UserResponse, UserUpdate
from core.database import get_async_session
from core.security import hash_password

router = APIRouter(prefix="/users", tags=["users"], dependencies=[Depends(require_admin)])


async def _active_admins(session: AsyncSession) -> int:
    return (
        await session.execute(
            select(func.count()).select_from(User).where(
                User.role == "admin", User.is_active.is_(True)
            )
        )
    ).scalar_one()


@router.get("", response_model=list[UserResponse])
async def list_users(session: AsyncSession = Depends(get_async_session)) -> list[User]:
    rows = await session.execute(select(User).order_by(User.username))
    return list(rows.scalars())


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    body: UserCreate, session: AsyncSession = Depends(get_async_session)
) -> User:
    exists = (
        await session.execute(select(User.id).where(User.username == body.username))
    ).first()
    if exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already exists")
    user = User(
        username=body.username,
        display_name=body.display_name,
        password_hash=hash_password(body.password),
        role=body.role,
        must_change_password=body.must_change_password,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


@router.put("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: str,
    body: UserUpdate,
    me: User = Depends(require_admin),
    session: AsyncSession = Depends(get_async_session),
) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    data = body.model_dump(exclude_unset=True)
    demoting = (data.get("role") not in (None, "admin") and user.role == "admin") or (
        data.get("is_active") is False and user.role == "admin" and user.is_active
    )
    if demoting and await _active_admins(session) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one active admin is required",
        )
    if "password" in data and data["password"]:
        user.password_hash = hash_password(data.pop("password"))
    else:
        data.pop("password", None)
    for key, value in data.items():
        setattr(user, key, value)
    await session.commit()
    await session.refresh(user)
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: str,
    me: User = Depends(require_admin),
    session: AsyncSession = Depends(get_async_session),
) -> None:
    user = await session.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == me.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="You cannot delete yourself"
        )
    if user.role == "admin" and user.is_active and await _active_admins(session) <= 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="At least one active admin is required",
        )
    await session.delete(user)
    await session.commit()
