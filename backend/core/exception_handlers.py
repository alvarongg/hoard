"""Global exception handlers that map domain exceptions to HTTP responses."""

from fastapi import Request
from fastapi.responses import JSONResponse

from core.exceptions import (
    DuplicateError,
    FileValidationError,
    NotFoundError,
    RestoreFailedError,
    ToolUnavailableError,
    ValidationError,
)


async def not_found_handler(request: Request, exc: NotFoundError) -> JSONResponse:
    """Map NotFoundError to 404."""
    return JSONResponse(status_code=404, content={"detail": exc.message})


async def duplicate_handler(request: Request, exc: DuplicateError) -> JSONResponse:
    """Map DuplicateError to 409."""
    return JSONResponse(status_code=409, content={"detail": exc.message})


async def validation_handler(request: Request, exc: ValidationError) -> JSONResponse:
    """Map ValidationError to 422."""
    return JSONResponse(status_code=422, content={"detail": exc.message})


async def file_validation_handler(
    request: Request, exc: FileValidationError
) -> JSONResponse:
    """Map FileValidationError to 422."""
    return JSONResponse(status_code=422, content={"detail": exc.message})


async def service_unavailable_handler(
    request: Request, exc: ToolUnavailableError
) -> JSONResponse:
    """Map ToolUnavailableError to 503."""
    return JSONResponse(status_code=503, content={"detail": exc.message})


async def restore_failed_handler(
    request: Request, exc: RestoreFailedError
) -> JSONResponse:
    """Map RestoreFailedError to 500 with pg_restore's error lines."""
    return JSONResponse(status_code=500, content={"detail": exc.message})
