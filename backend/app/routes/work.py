from datetime import UTC, date, datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from app.auth import DB, User, owned, scoped
from app.models import Entry, Log, Task, Timer, Tracker
from app.schemas import Input
from fastapi import APIRouter, HTTPException, Query
from pydantic import Field
from sqlalchemy.exc import IntegrityError

router = APIRouter(prefix="/api")


class Command(Input):
    action: Literal["start", "resume", "pause", "finish", "discard"]
    tracker_id: UUID | None = None
    task_id: UUID | None = None
    minutes: int | None = Field(None, ge=1, le=1440)


@router.get("/timer")
def timer(user: User, db: DB):
    return db.scalar(scoped(Timer, user))


@router.post("/timer")
def change(data: Command, user: User, db: DB):
    current = timer(user, db)
    now = datetime.now(UTC)
    if data.action == "start":
        if current:
            raise HTTPException(409, "Finish or discard the existing timer first.")
        tracker = owned(db, user, Tracker, data.tracker_id)
        task = owned(db, user, Task, data.task_id) if data.task_id else None
        if task and task.tracker_id != tracker.id:
            raise HTTPException(404, "Task not found.")
        day = now.astimezone(ZoneInfo(tracker.config["timezone"])).date()
        if (
            task
            and task.day
            and task.starts
            and task.starts <= now
            and (now - task.starts).total_seconds() < 86400
        ):
            day = task.day
        current = Timer(
            account_id=user.id,
            tracker_id=tracker.id,
            task_id=data.task_id,
            started=now,
            day=day,
        )
        db.add(current)
    elif not current:
        raise HTTPException(409, "No active timer.")
    elif data.action == "discard":
        db.delete(current)
        current = None
    elif data.action == "resume":
        if current.started:
            raise HTTPException(409, "Already running.")
        current.started = now
    else:
        if current.started:
            current.spans = [
                *current.spans,
                [current.started.isoformat(), now.isoformat()],
            ]
            current.started = None
        if data.action == "finish":
            maximum = elapsed(current.spans)
            if not data.minutes or data.minutes > maximum:
                raise HTTPException(
                    422,
                    f"Confirm 1 to {maximum} whole active minutes. Pause to review.",
                )
            db.add(
                Log(
                    account_id=user.id,
                    tracker_id=current.tracker_id,
                    task_id=current.task_id,
                    day=current.day,
                    spans=current.spans,
                    minutes=data.minutes,
                )
            )
            db.delete(current)
            current = None
    db.commit()
    return current


def elapsed(spans):
    return int(
        sum(
            (datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds()
            for a, b in spans
        )
        // 60
    )


class Correction(Input):
    minutes: int = Field(ge=1, le=1440)


@router.patch("/logs/{identity}")
def correct(identity: UUID, data: Correction, user: User, db: DB):
    row = owned(db, user, Log, identity)
    if row.spans and data.minutes > elapsed(row.spans):
        raise HTTPException(422, "Cannot exceed measured active time.")
    row.minutes = data.minutes
    db.commit()
    return row


class ManualLog(Correction):
    tracker_id: UUID
    day: date


@router.post("/logs")
def manual_log(data: ManualLog, user: User, db: DB):
    tracker = owned(db, user, Tracker, data.tracker_id)
    if data.day > datetime.now(ZoneInfo(user.settings["timezone"])).date():
        raise HTTPException(422, "Choose today or an earlier day.")
    # Only stopwatch logs have measured intervals. Never fabricate spans.
    row = Log(
        account_id=user.id,
        tracker_id=tracker.id,
        day=data.day,
        spans=[],
        minutes=data.minutes,
    )
    db.add(row)
    db.commit()
    return row


@router.get("/logs")
def logs(user: User, db: DB, offset: int = Query(0, ge=0)):
    return list(
        db.scalars(
            scoped(Log, user).order_by(Log.created.desc()).offset(offset).limit(250)
        )
    )


class Content(Input):
    tracker_id: UUID | None = None
    kind: Literal["note", "review", "problem", "capture"]
    day: date
    text: str = Field(min_length=1, max_length=6000)
    problem: str = Field("", max_length=300)
    attempts: int = Field(1, ge=1, le=100000)
    result: Literal["independent", "assisted", "attempted"] = "attempted"
    topic: str = Field("", max_length=100)
    difficulty: Literal["easy", "medium", "hard"] = "easy"
    revisit: date | None = None
    blockers: str = Field("", max_length=2000)
    next_action: str = Field("", max_length=2000)


@router.get("/entries")
def entries(user: User, db: DB, offset: int = Query(0, ge=0)):
    return list(
        db.scalars(
            scoped(Entry, user)
            .order_by(Entry.day.desc(), Entry.id)
            .offset(offset)
            .limit(250)
        )
    )


def write(row, data, user, db):
    if data.tracker_id:
        owned(db, user, Tracker, data.tracker_id)
    if data.kind == "problem" and (not data.tracker_id or not data.problem):
        raise HTTPException(422, "Choose a tracker and problem ID.")
    row.kind = data.kind
    row.tracker_id = data.tracker_id
    row.day = data.day
    row.problem = data.problem.lower().rstrip("/") if data.kind == "problem" else None
    row.data = data.model_dump(mode="json", exclude={"kind", "tracker_id", "day"})
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Problem already logged. Edit its attempts instead.")
    return row


@router.post("/entries")
def add(data: Content, user: User, db: DB):
    return write(Entry(account_id=user.id), data, user, db)


@router.put("/entries/{identity}")
def edit(identity: UUID, data: Content, user: User, db: DB):
    return write(owned(db, user, Entry, identity), data, user, db)


@router.delete("/entries/{identity}")
def remove(identity: UUID, user: User, db: DB):
    db.delete(owned(db, user, Entry, identity))
    db.commit()
    return {"ok": True}
