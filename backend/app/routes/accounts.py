from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from app.auth import DB, User, digest, issue, limit, scoped
from app.models import (
    Account,
    Entry,
    Log,
    Notice,
    Task,
    Template,
    Timer,
    Token,
    Tracker,
)
from app.schemas import Input, Preferences, zone
from app.services.entitlements import limits
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import ConfigDict, EmailStr, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

router = APIRouter(prefix="/api")
hasher = PasswordHasher(memory_cost=32768, time_cost=3, parallelism=1)
dummy = hasher.hash("placeholder")


class Email(Input):
    email: EmailStr


class Credentials(Email):
    password: str = Field(min_length=1, max_length=256)
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


class Signup(Credentials):
    name: str = Field(min_length=1, max_length=70, pattern=r"\S")
    password: str = Field(min_length=12, max_length=256)
    timezone: str = "UTC"
    _zone = field_validator("timezone")(zone)


class Code(Input):
    code: str = Field(min_length=20, max_length=100)


class Reset(Code):
    password: str = Field(min_length=12, max_length=256)
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


def profile(u):
    return dict(
        name=u.name,
        email=u.email,
        settings=u.settings,
        verified=u.verified,
        tier=u.tier,
        limits=limits(u),
    )


def verify(hash_, password):
    try:
        hasher.verify(hash_, password)
    except VerifyMismatchError:
        raise HTTPException(401, "Invalid email or password.")


@router.post("/auth/signup", status_code=201)
def signup(data: Signup, db: DB, response: Response):
    u = Account(
        email=data.email.lower(),
        password_hash=hasher.hash(data.password),
        name=data.name.strip(),
        settings=Preferences(timezone=data.timezone).model_dump(),
    )
    db.add(u)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(
            409, "Unable to register. Try signing in or recovering your account."
        )
    issue(db, u, "session", response)
    issue(db, u, "verify")
    db.commit()
    return profile(u)


@router.post("/auth/login")
def login(data: Credentials, db: DB, response: Response):
    limit("email:" + data.email.lower(), 12)
    u = db.scalar(select(Account).where(Account.email == data.email.lower()))
    verify(u.password_hash if u else dummy, data.password)
    if not u:
        raise HTTPException(401, "Invalid email or password.")
    issue(db, u, "session", response)
    db.commit()
    return profile(u)


@router.post("/auth/logout")
def logout(db: DB, request: Request, response: Response):
    db.execute(
        delete(Token).where(
            Token.digest == digest(request.cookies.get("stride", "")),
            Token.purpose == "session",
        )
    )
    db.commit()
    response.delete_cookie("stride")
    return {"ok": True}


@router.post("/auth/recover")
def recover(data: Email, db: DB):
    limit("recover:" + data.email.lower(), 3)
    u = db.scalar(
        select(Account).where(Account.email == data.email.lower()).with_for_update()
    )
    if u:
        issue(db, u, "reset")
        db.commit()
    return {"ok": True}


@router.post("/auth/reset")
def reset(data: Reset, db: DB):
    u = db.scalar(
        select(Account)
        .join(Token)
        .where(
            Token.digest == digest(data.code),
            Token.purpose == "reset",
            Token.expires > datetime.now(UTC),
        )
        .with_for_update()
    )
    if not u:
        raise HTTPException(400, "Invalid or expired code.")
    u.password_hash = hasher.hash(data.password)
    u.verified = True
    db.execute(delete(Token).where(Token.account_id == u.id))
    db.commit()
    return {"ok": True}


@router.post("/me/code")
def resend(user: User, db: DB):
    limit("verify:" + str(user.id), 3)
    issue(db, user, "verify")
    db.commit()
    return {"ok": True}


@router.post("/me/verify")
def confirm(data: Code, user: User, db: DB):
    t = db.scalar(
        scoped(Token, user).where(
            Token.digest == digest(data.code),
            Token.purpose == "verify",
            Token.expires > datetime.now(UTC),
        )
    )
    if not t:
        raise HTTPException(400, "Invalid or expired code.")
    user.verified = True
    db.delete(t)
    db.commit()
    return profile(user)


@router.get("/me")
def me(user: User):
    return profile(user)


@router.put("/me")
def settings(data: Preferences, user: User, db: DB):
    user.settings = data.model_dump()
    db.commit()
    return profile(user)


@router.get("/me/export")
def export(user: User, db: DB):
    return {
        "profile": profile(user),
        **{
            m.__tablename__: list(db.scalars(scoped(m, user)))
            for m in (Tracker, Template, Task, Log, Entry, Timer, Notice)
        },
    }


class Removal(Input):
    confirm: Literal["DELETE"]
    password: str = Field(max_length=256)
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=False)


@router.delete("/me")
def remove(data: Removal, user: User, db: DB, response: Response):
    limit("delete:" + str(user.id), 6)
    verify(user.password_hash, data.password)
    for purpose in ("verify", "reset"):
        (Path("outbox") / (digest(user.email) + "." + purpose)).unlink(missing_ok=True)
    db.delete(user)
    db.commit()
    response.delete_cookie("stride")
    return {"ok": True}
