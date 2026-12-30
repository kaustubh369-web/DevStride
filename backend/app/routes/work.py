from datetime import UTC, date, datetime
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from app.auth import DB, User, owned, scoped
from app.models import Account, Entry, Log, Task, Timer, Tracker
from app.schemas import Input, zone
from app.services.planner import Rule
from fastapi import APIRouter, HTTPException, Query
from pydantic import Field, field_validator, ConfigDict
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

router = APIRouter(prefix="/api")


class Command(Input):
    previous_timer: UUID | None = None
    action: Literal["switch", "start", "resume", "pause", "finish", "discard"]
    tracker_id: UUID | None = None
    task_id: UUID | None = None
    minutes: int | None = Field(None, ge=1, le=1440)


@router.get("/timer")
def timer(user: User, db: DB):
    return db.scalar(scoped(Timer, user))


@router.post("/timer")
def change(data: Command, user: User, db: DB):
    current = db.scalar(scoped(Timer, user).with_for_update())
    now = datetime.now(UTC)
    if data.action in ("start", "switch"):
        if data.action == "switch":
            if not current or data.previous_timer != current.id:
                raise HTTPException(409, "Timer changed. Refresh and try again.")
            spans = list(current.spans)
            if current.started:
                spans.append([current.started.isoformat(), now.isoformat()])
            minutes = elapsed(spans)
            if minutes > 1440:
                raise HTTPException(422, "Review this long session before switching.")
            if minutes:
                db.add(
                    Log(
                        account_id=user.id,
                        tracker_id=current.tracker_id,
                        task_id=current.task_id,
                        day=current.day,
                        spans=spans,
                        minutes=minutes,
                    )
                )
            db.delete(current)
            db.flush()
        elif current:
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
    remind_at: str = Field("", pattern=r"^$|^([01]\d|2[0-3]):[0-5]\d$")
    blockers: str = Field("", max_length=2000)
    next_action: str = Field("", max_length=2000)


@router.get("/entries")
def entries(user: User, db: DB, offset: int = Query(0, ge=0)):
    return list(
        db.scalars(
            scoped(Entry, user)
            .where(Entry.kind.notin_(("converted", "draft")))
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
    row = db.scalar(
        scoped(Entry, user)
        .where(Entry.id == identity, Entry.kind.notin_(("converted", "draft")))
        .with_for_update()
    )
    if not row:
        raise HTTPException(404, "Entry not found.")
    return write(row, data, user, db)


@router.delete("/entries/{identity}")
def remove(identity: UUID, user: User, db: DB):
    db.delete(owned(db, user, Entry, identity))
    db.commit()
    return {"ok": True}


# Keep incomplete inputs (including blank dates and trailing line breaks)
# separate from executable plans. Planner validation still runs on preview.
class DraftGroup(Input):
    model_config = ConfigDict(str_strip_whitespace=False)
    name: str
    date: str
    list: str


class DraftSlot(Rule):
    title: str = Field("", max_length=160)
    minutes: int = Field(ge=-1440, le=2880)
    items: list[str] = Field(default_factory=list, max_length=60)


class Setup(Input):
    model_config = ConfigDict(str_strip_whitespace=False, allow_inf_nan=False)
    kind: Literal[
        "Exam",
        "Project",
        "Habit",
        "Learning",
        "Roadmap",
        "DSA",
        "Custom",
        "Class",
        "ExamRoutine",
        "Growth",
    ]
    timezone: str
    start: str
    end: str
    name: str
    groups: list[DraftGroup] = Field(min_length=1, max_length=500)
    hours: float
    session: float
    goal: float
    weekdays: list[int]
    rest: list[str]
    lengths: list[float]
    opens: str
    slots: list[DraftSlot] | None = Field(None, max_length=750)
    span: int | None = None
    target_minutes: int | None = None
    color: str | None = Field(None, pattern=r"^#[0-9a-fA-F]{6}$")
    _zone = field_validator("timezone")(zone)


class SaveDraft(Input):
    tracker_id: UUID | None = None
    revision: int | None = None
    expected: str | None = None
    setup: Setup | None


@router.get("/drafts")
def drafts(user: User, db: DB):
    return {
        str(d.tracker_id) if d.tracker_id else "new": d.data
        for d in db.scalars(scoped(Entry, user).where(Entry.kind == "draft"))
    }


@router.put("/drafts")
def save_draft(data: SaveDraft, user: User, db: DB):
    # Serialize the first save as well: new drafts have a nullable tracker ID.
    db.scalar(select(Account.id).where(Account.id == user.id).with_for_update())
    if data.tracker_id:
        tracker = owned(db, user, Tracker, data.tracker_id)
        if data.setup and (
            data.revision != tracker.revision
            or data.setup.kind != tracker.config["kind"]
        ):
            raise HTTPException(
                409, "This tracker changed. Reopen the plan before editing."
            )
    row = db.scalar(
        scoped(Entry, user).where(
            Entry.kind == "draft", Entry.tracker_id == data.tracker_id
        )
    )
    if (row.data["saved"] if row else None) != data.expected:
        raise HTTPException(409, "Draft changed in another tab. Reload before editing.")
    if not data.setup:
        if row:
            db.delete(row)
        db.commit()
        return None
    now = datetime.now(UTC)
    if not row:
        row = Entry(account_id=user.id, tracker_id=data.tracker_id, kind="draft")
        db.add(row)
    row.data = {
        "saved": now.isoformat(),
        "revision": data.revision,
        "setup": data.setup.model_dump(mode="json", exclude_unset=True),
    }
    row.day = now.date()
    db.commit()
    return row.data
