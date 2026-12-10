"""FastAPI dependencies shared by modules."""

from __future__ import annotations

from fastapi import Request

from .container import Container
from .i18n import request_locale


def get_container(request: Request) -> Container:
    return request.app.state.container


def get_locale(request: Request) -> str:
    return request_locale(request)
