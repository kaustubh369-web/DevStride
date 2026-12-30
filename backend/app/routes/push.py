"""Session-bound Web Push. Task names require an explicit opt-in on each device."""

import base64
import json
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
from app.models import Token, PushDevice, PushIdentity, Notice, Account, Task, Tracker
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
    details: bool = False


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
    device = db.scalar(scoped(PushDevice, user).where(PushDevice.session_id == sid))
    db.commit()
    return dict(
        public=base64.urlsafe_b64encode(public).decode().rstrip("="),
        enabled=device is not None,
        # Match this login to the browser without returning a private push URL.
        endpoint_hash=digest(device.subscription["endpoint"]) if device else None,
        details=bool(device and device.subscription.get("details")),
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


def deliver(subscription, key, message):
    if not valid_endpoint(subscription["endpoint"]):
        return False
    try:
        # Local development runs over HTTP. VAPID requires an HTTPS contact
        # origin or mailto URI, independent of the browser request origin.
        origin = os.getenv("APP_ORIGIN", "").rstrip("/")
        contact = os.getenv("PUSH_CONTACT") or (
            origin if origin.startswith("https://") else "https://devstride.hostless.app"
        )
        with PushSession() as client:
            response = webpush(
                subscription_info={k: subscription[k] for k in ("endpoint", "keys")},
                data=json.dumps(message, ensure_ascii=False),
                headers={"Urgency": "high"},
                vapid_private_key=key,
                vapid_claims={"sub": contact},
                ttl=300,
                # A slow provider can deliver the message before acknowledging it.
                # Allow extra time for a single interactive test, not the whole sweep.
                timeout=12 if message.get("kind") == "test" else 5,
                requests_session=client,
            )
            if not 200 <= response.status_code < 300:
                raise RuntimeError("Delivery rejected")
            return True
    except WebPushException as exc:
        if exc.response is not None and exc.response.status_code in (404, 410):
            return False
        raise


@router.post("/push/test")
def test_device(user: User, db: DB, request: Request):
    limit("test-push:" + str(user.id), 3)
    sid = session_id(db, user, request)
    device = db.scalar(scoped(PushDevice, user).where(PushDevice.session_id == sid))
    if not device:
        raise HTTPException(409, "Enable device alerts on this device first.")
    key = identity(db)
    db.commit()
    try:
        accepted = deliver(device.subscription, key, {"kind": "test"})
    except requests.Timeout:
        raise HTTPException(
            504, "Delivery is unconfirmed. Check your notifications before trying again."
        ) from None
    except Exception:
        raise HTTPException(
            503, "Couldn’t confirm delivery. Check your notifications and try again later."
        ) from None
    if not accepted:
        db.execute(
            delete(PushDevice).where(
                PushDevice.id == device.id, PushDevice.account_id == user.id
            )
        )
        db.commit()
        raise HTTPException(
            410, "This subscription expired. Enable device alerts again."
        )
    return {"accepted": True}


def payload(notice, task, tracker, details):
    # Do not put calendar note contents or free-form inbox text on a lock screen.
    message = {"id": str(notice.id), "kind": notice.key.split(":", 1)[0]}
    if task:
        message.update(task=str(task.id), work=not task.details.get("event", False))
        if details:
            message.update(title=task.title[:90], tracker=tracker.config["name"][:70])
            if task.starts and message["kind"] in ("block", "finish"):
                message.update(start=task.starts.isoformat(), minutes=task.minutes)
    return message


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
                repeat = reconcile(db, user, now)
                if repeat:
                    wake = min(wake, repeat)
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
                # Fetch context in one account-scoped query, even for simultaneous alerts.
                tasks = {
                    task.id: (task, tracker)
                    for task, tracker in db.execute(
                        scoped(Task, user)
                        .add_columns(Tracker)
                        .join(Tracker, Tracker.id == Task.tracker_id)
                        .where(
                            Tracker.account_id == user.id,
                            Tracker.status == "active",
                            Task.id.in_([n.task_id for n in due if n.task_id]),
                            Task.status.in_(["todo", "doing", "blocked"]),
                        )
                    )
                    if tracker.config["alerts"] and task.details.get("lead") != -1
                }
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
            # Network calls run outside the transaction. A bad device or one failed
            # reminder must not stop the other deliveries.
            for device in devices:
                for row in due:
                    if row.task_id and row.task_id not in tasks:
                        continue
                    task, tracker = tasks.get(row.task_id, (None, None))
                    message = payload(
                        row, task, tracker, device.subscription.get("details")
                    )
                    try:
                        if not deliver(device.subscription, key, message):
                            with Session.begin() as db:
                                db.execute(
                                    delete(PushDevice).where(PushDevice.id == device.id)
                                )
                            break
                    except Exception:
                        logging.warning(
                            "Device notification failed. Reminder remains in inbox."
                        )
        except Exception:
            logging.warning("Reminder scan failed for one account.")
            wake = min(wake, now + timedelta(seconds=60))
    return max(1.0, (wake - datetime.now(UTC)).total_seconds())
