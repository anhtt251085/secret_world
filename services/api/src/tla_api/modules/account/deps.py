from __future__ import annotations

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from ...core.container import Container
from ...core.deps import get_container
from ...core.errors import AppError
from ...core.i18n import negotiate
from .models import Account


async def current_account(request: Request, c: Container = Depends(get_container)) -> Account:
    principal = await c.identity.authenticate(request.headers, request.query_params)
    if principal is None:
        raise AppError("unauthenticated", 401)
    return await account_for_subject(c, principal.subject, request.headers.get("accept-language"))


async def account_for_subject(c: Container, subject: str, accept_language: str | None = None) -> Account:
    async with c.uow() as uow:
        acc = await uow.session.scalar(select(Account).where(Account.subject == subject))
        if acc is None:
            acc = Account(subject=subject, ui_locale=negotiate(accept_language), created_at=uow.now)
            uow.session.add(acc)
            try:
                await uow.session.flush()
            except IntegrityError:  # concurrent first login
                await uow.session.rollback()
                acc = await uow.session.scalar(select(Account).where(Account.subject == subject))
    if acc is None or acc.status != "active":
        raise AppError("account_inactive", 403)
    return acc
