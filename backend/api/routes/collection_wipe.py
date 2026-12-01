"""Admin: delete the whole collection with written + sum + button confirmation."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import require_admin
from api.dependencies import get_backup_service
from api.models.user import User
from api.services.backup_service import BackupService
from api.services.collection_wipe_service import CollectionWipeService
from core.config import get_settings
from core.database import get_async_session
from core.exceptions import ToolUnavailableError, ValidationError

router = APIRouter(prefix="/admin/collection-wipe", tags=["admin"])


class WipeRequest(BaseModel):
    challenge_id: str = Field(min_length=1, max_length=64)
    answer: int
    phrase: str = Field(min_length=1, max_length=100)


def get_wipe_service(session: AsyncSession = Depends(get_async_session)) -> CollectionWipeService:
    return CollectionWipeService(session, get_settings().UPLOAD_DIR)


@router.post("/challenge")
async def create_challenge(
    user: User = Depends(require_admin),
    svc: CollectionWipeService = Depends(get_wipe_service),
) -> dict:
    return await svc.challenge(user.id)


@router.post("")
async def wipe_collection(
    body: WipeRequest,
    user: User = Depends(require_admin),
    svc: CollectionWipeService = Depends(get_wipe_service),
    backups: BackupService = Depends(get_backup_service),
) -> dict:
    try:
        svc.verify(body.challenge_id, body.answer, body.phrase, user.id)
    except ValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    try:
        backup = await backups.create(trigger="pre-wipe")
    except ToolUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"No se pudo crear el backup previo; no se borró nada. {exc}",
        ) from exc
    except Exception as exc:  # pg_dump failure etc.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No se pudo crear el backup previo; no se borró nada.",
        ) from exc
    deleted = await svc.wipe()
    return {"deleted": deleted, "backup": backup.filename}
