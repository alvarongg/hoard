"""Admin: delete the whole collection.

Flow: challenge (phrase + sum) → fresh backup made right then → the admin downloads
the file → final button. The wipe is refused until that backup was downloaded.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth import require_admin
from api.dependencies import get_backup_service
from api.models.user import User
from api.services.backup_service import BackupService
from api.services.collection_wipe_service import CollectionWipeService
from core.config import get_settings
from core.database import get_async_session
from core.exceptions import NotFoundError, ValidationError

router = APIRouter(prefix="/admin/collection-wipe", tags=["admin"])


class WipeRequest(BaseModel):
    challenge_id: str = Field(min_length=1, max_length=64)
    answer: int
    phrase: str = Field(min_length=1, max_length=100)


def get_wipe_service(session: AsyncSession = Depends(get_async_session)) -> CollectionWipeService:
    return CollectionWipeService(session, get_settings().UPLOAD_DIR)


def _check(body: WipeRequest, user: User):
    return CollectionWipeService.check(body.challenge_id, body.answer, body.phrase, user.id)


def _bad_request(exc: Exception) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.post("/challenge")
async def create_challenge(
    user: User = Depends(require_admin),
    svc: CollectionWipeService = Depends(get_wipe_service),
    backups: BackupService = Depends(get_backup_service),
) -> dict:
    data = await svc.challenge(user.id)
    existing = backups.list()
    data["latest_backup"] = existing[0].model_dump(mode="json") if existing else None
    return data


@router.post("/backup")
async def create_wipe_backup(
    body: WipeRequest,
    user: User = Depends(require_admin),
    backups: BackupService = Depends(get_backup_service),
) -> dict:
    """Make a fresh backup now (the wipe needs it downloaded first)."""
    try:
        challenge = _check(body, user)
    except ValidationError as exc:
        raise _bad_request(exc) from exc
    try:
        backup = await backups.create(trigger="pre-wipe")
    except Exception as exc:  # pg_dump missing or failing: nothing is deleted
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"No se pudo crear el backup; no se borró nada. {exc}",
        ) from exc
    CollectionWipeService.attach_backup(challenge, backup.id)
    return {
        "backup": backup.model_dump(mode="json"),
        "download_url": f"/api/admin/collection-wipe/backup/{body.challenge_id}/download",
    }


@router.get("/backup/{challenge_id}/download")
async def download_wipe_backup(
    challenge_id: str,
    user: User = Depends(require_admin),
    backups: BackupService = Depends(get_backup_service),
) -> FileResponse:
    try:
        backup_id = CollectionWipeService.backup_for_download(challenge_id, user.id)
        path = backups.get_path(backup_id)
    except (ValidationError, NotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return FileResponse(path, media_type="application/gzip", filename=backup_id)


@router.post("")
async def wipe_collection(
    body: WipeRequest,
    user: User = Depends(require_admin),
    svc: CollectionWipeService = Depends(get_wipe_service),
    backups: BackupService = Depends(get_backup_service),
) -> dict:
    try:
        challenge = _check(body, user)
        backup_id = CollectionWipeService.require_downloaded_backup(challenge)
        backups.get_path(backup_id)  # the file must still be there
    except ValidationError as exc:
        raise _bad_request(exc) from exc
    except NotFoundError as exc:
        raise _bad_request(ValidationError("El backup ya no existe; generá uno nuevo.")) from exc
    CollectionWipeService.consume(body.challenge_id)
    deleted = await svc.wipe()
    return {"deleted": deleted, "backup": backup_id}
