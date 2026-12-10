from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .i18n import request_locale, t


class AppError(Exception):
    """An error with a stable machine code and a localised message (key `errors.<code>`)."""

    def __init__(self, code: str, status: int = 400, **params: Any) -> None:
        super().__init__(code)
        self.code = code
        self.status = status
        self.params = params


class NotFound(AppError):
    def __init__(self, what: str = "resource") -> None:
        super().__init__("not_found", 404, what=what)


class Conflict(AppError):
    def __init__(self, code: str = "conflict", **params: Any) -> None:
        super().__init__(code, 409, **params)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(request: Request, exc: AppError) -> JSONResponse:
        locale = request_locale(request)
        return JSONResponse(
            status_code=exc.status,
            content={
                "error": {
                    "code": exc.code,
                    "message": t(f"errors.{exc.code}", locale, **exc.params),
                    "params": {k: str(v) for k, v in exc.params.items()},
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        locale = request_locale(request)
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "validation_error",
                    "message": t("errors.validation_error", locale),
                    "details": [{k: e[k] for k in ("type", "loc", "msg") if k in e} for e in exc.errors()],
                }
            },
        )
