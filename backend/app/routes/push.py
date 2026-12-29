"""Web Push is opt-in, session-bound and intentionally contains no user content."""

import base64
import logging
import os
import re
from datetime import UTC, datetime, timedelta, time
from zoneinfo import ZoneInfo


import requests
from cryptography.hazmat.primitives import serialization
from fastapi import APIRouter, HTTPException, Request
from pydantic import Field
from py_vapid import Vapid02
from pywebpush import webpush, WebPushException
from sqlalchemy import select, delete, func
from sqlalchemy.dialects.postgresql import insert

from app.auth import DB, User, digest, limit, scoped
from app.db import Session
from app.models import Token, PushDevice, PushIdentity, Notice, Account
from app.schemas import Input
from app.services.reminders import reconcile
from app.services.planner import local

router = APIRouter(prefix="/api")


class Keys(Input):
    p256dh: str = Field(pattern="^[A-Za-z0-9_-]{87}$")
    auth: str = Field(pattern="^[A-Za-z0-9_-]{22}$")


class Subscription(Input):
    endpoint: str = Field(max_length=2048)
    keys: Keys


def valid_endpoint(url):
    # Endpoints come from the browser. Never let the sender act as a generic HTTP proxy.
    return bool(
        re.fullmatch(
            r"https://(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[A-Za-z0-9/_:%?=&.+~-]+",
            url,
        )
    )


def session_id(db, user, request):
    token = db.scalar(
        scoped(Token, user).where(
            Token.digest == digest(request.cookies.get("stride", "")),
            Token.purpose == "session",
        )
    )
    if not token:
        raise HTTPException(401, "Please sign in.")
    return token.id


def identity(db):
    key = db.scalar(select(PushIdentity))
    if not key:
        # One installation key survives restarts. Keep database backups private.
        generated = Vapid02()
        generated.generate_keys()
        db.execute(
            insert(PushIdentity)
            .values(label="application", pem=generated.private_pem().decode())
            .on_conflict_do_nothing()
        )
        key = db.scalar(select(PushIdentity))
    return Vapid02.from_pem(key.pem.encode())


@router.get("/push")
def state(user: User, db: DB, request: Request):
    sid = session_id(db, user, request)
    public = identity(db).public_key.public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    enabled = (
        db.scalar(scoped(PushDevice, user).where(PushDevice.session_id == sid))
        is not None
    )
    db.commit()
    return dict(
        public=base64.urlsafe_b64encode(public).decode().rstrip("="), enabled=enabled
    )


@router.put("/push")
def register(data: Subscription, user: User, db: DB, request: Request):
    limit("push:" + str(user.id), 10)
    if not valid_endpoint(data.endpoint):
        raise HTTPException(422, "This browser's notification service is unsupported.")
    sid = session_id(db, user, request)
    db.execute(
        delete(PushDevice).where(
            PushDevice.session_id == sid, PushDevice.account_id == user.id
        )
    )
    db.add(
        PushDevice(account_id=user.id, session_id=sid, subscription=data.model_dump())
    )
    db.commit()
    return {"enabled": True}


@router.delete("/push")
def disable(user: User, db: DB, request: Request):
    db.execute(
        delete(PushDevice).where(
            PushDevice.account_id == user.id,
            PushDevice.session_id == session_id(db, user, request),
        )
    )
    db.commit()
    return {"enabled": False}


class PushSession(requests.Session):
    def request(self, *args, **kwargs):
        kwargs["allow_redirects"] = False
        return super().request(*args, **kwargs)


def deliver(subscription, key):
    if not valid_endpoint(subscription["endpoint"]):
        return False
    try:
        with PushSession() as client:
            response = webpush(
                subscription_info=subscription,
                data="reminder",
                vapid_private_key=key,
                vapid_claims={
                    "sub": os.getenv("PUSH_CONTACT")
                    or os.getenv("APP_ORIGIN", "https://devstride-yh2k.onrender.com")
                },
                ttl=300,
                timeout=5,
                requests_session=client,
            )
            if not 200 <= response.status_code < 300:
                raise RuntimeError("Delivery rejected")
            return True
    except WebPushException as exc:
        if exc.response is not None and exc.response.status_code in (404, 410):
            return False
        raise


def push_sweep() -> float:
    """Deliver due notices and return seconds until the next useful scan."""
    now = datetime.now(UTC)
    with Session() as db:
        ids = list(
            db.scalars(
                select(PushDevice.account_id)
                .join(Token, Token.id == PushDevice.session_id)
                .where(Token.expires > now)
                .distinct()
            )
        )
    # Registration wakes the sender. A periodic check also covers missed signals.
    if not ids:
        return 6 * 3600
    wake = now + timedelta(hours=1)
    for account_id in ids:
        try:
            with Session.begin() as db:
                user = db.scalar(
                    select(Account)
                    .where(Account.id == account_id)
                    .with_for_update(skip_locked=True)
                )
                if not user:
                    # A concurrent edit may hold the account lock.
                    wake = min(wake, now + timedelta(seconds=30))
                    continue
                if not user.settings["reminders"]:
                    continue
                reconcile(db, user, now)
                db.flush()
                # Weekly reviews and digests are created for the account's local day.
                zone = ZoneInfo(user.settings["timezone"])
                tomorrow = now.astimezone(zone).date() + timedelta(days=1)
                wake = min(wake, local(tomorrow, time.min, zone).astimezone(UTC))
                upcoming = db.scalar(
                    scoped(Notice, user)
                    .with_only_columns(func.min(Notice.send_at))
                    .where(
                        Notice.state.in_(["pending", "snoozed"]), Notice.send_at > now
                    )
                )
                if upcoming:
                    wake = min(wake, upcoming)
                due = list(
                    db.scalars(
                        scoped(Notice, user).where(
                            Notice.state == "sent",
                            Notice.send_at.between(now - timedelta(minutes=5), now),
                            Notice.pushed.is_(False),
                        )
                    )
                )
                if not due:
                    continue
                devices = list(
                    db.scalars(
                        scoped(PushDevice, user)
                        .join(Token, Token.id == PushDevice.session_id)
                        .where(Token.expires > now)
                    )
                )
                key = identity(db)
                for row in due:
                    row.pushed = True
            # Send outside the planning transaction. One generic alert per device per sweep.
            for device in devices:
                try:
                    if not deliver(device.subscription, key):
                        with Session.begin() as db:
                            db.execute(
                                delete(PushDevice).where(PushDevice.id == device.id)
                            )
                except Exception:
                    logging.warning(
                        "Device notification failed. Reminder remains in inbox."
                    )
        except Exception:
            logging.warning("Reminder scan failed for one account.")
            wake = min(wake, now + timedelta(seconds=60))
    return max(1.0, (wake - datetime.now(UTC)).total_seconds())
