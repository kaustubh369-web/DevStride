import os
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from threading import Lock
from time import monotonic
from typing import Annotated
from uuid import UUID

from fastapi import Depends, HTTPException, Request
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app import mail
from app.db import database
from app.models import Account, Token

DB = Annotated[Session, Depends(database)]
# Someone who opens the app at least once in this window stays signed in.
SESSION = timedelta(days=30)
buckets = defaultdict(deque)
lock = Lock()


def limit(key: str, count: int):
    now = monotonic()
    with lock:
        if len(buckets) > 5000:
            for old in list(buckets):
                if not buckets[old] or buckets[old][-1] < now - 60:
                    del buckets[old]
        events = buckets[key]
        while events and events[0] < now - 60:
            events.popleft()
        if len(events) >= count:
            raise HTTPException(429, "Please try again in a minute.")
        events.append(now)


def digest(raw):
    return sha256(raw.encode()).hexdigest()


def issue(db, user, purpose, response=None):
    raw = token_urlsafe(32 if purpose == "session" else 18)
    lifetime = SESSION if purpose == "session" else timedelta(minutes=mail.CODE_MINUTES)
    if purpose != "session":
        db.execute(
            delete(Token).where(Token.account_id == user.id, Token.purpose == purpose)
        )
    db.add(
        Token(
            account_id=user.id,
            digest=digest(raw),
            purpose=purpose,
            expires=datetime.now(UTC) + lifetime,
        )
    )
    if response is not None:
        set_session(response, raw)
    return raw


def set_session(response, raw):
    response.set_cookie(
        "stride",
        raw,
        httponly=True,
        secure=os.getenv("COOKIE_SECURE") == "true",
        samesite="lax",
        max_age=int(SESSION.total_seconds()),
    )


def renew(db, user, request, response):
    """Extend this session at most once a day. Device alerts follow the session."""
    raw = request.cookies.get("stride", "")
    now = datetime.now(UTC)
    changed = db.execute(
        update(Token)
        .where(
            Token.account_id == user.id,
            Token.digest == digest(raw),
            Token.purpose == "session",
            Token.expires > now,
            Token.expires < now + SESSION - timedelta(days=1),
        )
        .values(expires=now + SESSION)
    )
    # A session revoked meanwhile matches no row and never gets a new cookie.
    if changed.rowcount:
        set_session(response, raw)


def current(request: Request, db: DB):
    # A public sample visit has no session. Avoid waking Postgres just to reject it.
    raw = request.cookies.get("stride")
    if not raw:
        raise HTTPException(401, "Please sign in again.")
    q = (
        select(Account)
        .join(Token, Token.account_id == Account.id)
        .where(
            Token.digest == digest(raw),
            Token.purpose == "session",
            Token.expires > datetime.now(UTC),
        )
    )
    # Serialize changes per owner, including planner, timer and entitlement checks.
    if request.method != "GET":
        q = q.with_for_update(of=Account)
    user = db.scalar(q)
    if not user:
        raise HTTPException(401, "Please sign in again.")
    return user


SignedIn = Annotated[Account, Depends(current)]


def workspace_user(user: SignedIn):
    if mail.required() and not user.verified:
        raise HTTPException(403, "Verify your email before opening your workspace.")
    return user


User = Annotated[Account, Depends(workspace_user)]


def scoped(model, user):
    return select(model).where(model.account_id == user.id)


def owned(db, user, model, identity: UUID):
    row = db.scalar(scoped(model, user).where(model.id == identity))
    if row is None:
        raise HTTPException(404, "Item not found.")
    return row
