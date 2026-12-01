"""Static file serving that never exposes the private upload subtree."""

from __future__ import annotations

from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.types import Scope

from api.services.item_attachment_service import PRIVATE_DIR


class PublicUploadFiles(StaticFiles):
    """``StaticFiles`` that answers 404 for anything under ``_private/``."""

    async def get_response(self, path: str, scope: Scope):  # type: ignore[no-untyped-def]
        if path.split("/", 1)[0] == PRIVATE_DIR:
            raise HTTPException(status_code=404)
        return await super().get_response(path, scope)
