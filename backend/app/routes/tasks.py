from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from app.auth import DB, User, owned, scoped
from app.models import Entry, Log, Task, Tracker
from app.routes.trackers import snapshot
from app.schemas import Input
from app.services.planner import DAY, MIN, Plan, Rule, generate, local, overlaps
from app.services.progress import completion
from fastapi import APIRouter, HTTPException, Query
from pydantic import Field
from sqlalchemy import func

router = APIRouter(prefix="/api")


def window(q, start, end):
    if start and end and (start > end or (end - start).days > 366):
        raise HTTPException(422, "Select a range of up to 367 days.")
    when = func.coalesce(Task.day, Task.due)
    if start:
        q = q.where(when >= start)
    if end:
        q = q.where(when <= end)
    return q


@router.get("/tasks")
def tasks(
    db: DB,
    user: User,
    tracker_id: UUID | None = None,
    start: date | None = None,
    end: date | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(250, ge=1, le=500),
):
    q = scoped(Task, user).where(Task.status != "archived")
    if tracker_id:
        owned(db, user, Tracker, tracker_id)
        q = q.where(Task.tracker_id == tracker_id)
    return list(
        db.scalars(
            window(q, start, end)
            .order_by(Task.day, Task.starts, Task.id)
            .offset(offset)
            .limit(limit)
        )
    )


@router.get("/progress")
def progress(
    db: DB,
    user: User,
    tracker_id: UUID | None = None,
    start: date | None = None,
    end: date | None = None,
):
    q = scoped(Task, user).join(Tracker).where(Tracker.status == "active")
    logs = scoped(Log, user)
    if tracker_id:
        owned(db, user, Tracker, tracker_id)
        q = scoped(Task, user).where(Task.tracker_id == tracker_id)
        logs = logs.where(Log.tracker_id == tracker_id)
    if start:
        logs = logs.where(Log.day >= start)
    if end:
        logs = logs.where(Log.day <= end)
    rows = list(
        db.scalars(
            window(q, start, end).where(Task.status.notin_(["archived", "skipped"]))
        )
    )
    rows = [r for r in rows if not r.details.get("event")]
    actual = sum(t.minutes for t in db.scalars(logs))
    planned = sum(t.minutes for t in rows if t.day)
    return {
        **completion(rows),
        "actual": actual,
        "planned": planned,
        "original": sum(t.original_minutes for t in rows if t.day),
        "adherence": round(100 * actual / planned, 1) if planned else None,
        "milestones": {
            m: completion(t for t in rows if t.details["milestone"] == m)
            for m in {r.details["milestone"] for r in rows if r.details["milestone"]}
        },
    }


class Add(Rule):
    capture_id: UUID | None = None
    tracker_id: UUID
    allow_overlap: bool = False


class Update(Input):
    title: str | None = Field(None, min_length=1, max_length=160)
    status: (
        Literal["todo", "doing", "blocked", "done", "skipped", "archived"] | None
    ) = None
    items: list[str] | None = Field(None, max_length=60)
    checked: list[str] | None = Field(None, max_length=60)
    notes: str | None = Field(None, max_length=5000)
    evidence: str | None = Field(None, max_length=500)
    owner: str | None = Field(None, max_length=80)
    blocker: str | None = Field(None, max_length=300)
    category: str | None = Field(None, max_length=100)
    milestone: str | None = Field(None, max_length=180)
    stage: Literal["", "learning", "practised", "demonstrated"] | None = None
    weight: int | None = Field(None, ge=1, le=100)
    confidence: int | None = Field(None, ge=1, le=5)
    lead: int | None = Field(None, ge=-1, le=10080)
    minutes: int | None = Field(None, ge=1, le=1440)
    day: date | None = None
    at: str | None = None
    due: date | None = None
    locked: bool | None = None
    allow_overlap: bool = False


def schedule(db, user, tracker, t, day, at, allow):
    plan = tracker.config
    if day and not plan["start"] <= str(day) <= (plan["end"] or "9999-12-31"):
        raise HTTPException(
            422, "Choose a date inside the tracker or extend its range."
        )
    start = None
    if day and at:
        try:
            clock = time.fromisoformat(at)
        except ValueError:
            raise HTTPException(422, "Use HH:MM for time.")
        night = plan["closes"] <= plan["opens"] and clock < time.fromisoformat(
            plan["opens"]
        )
        start = local(
            day + DAY if night else day, clock, ZoneInfo(plan["timezone"])
        ).astimezone(UTC)
        q = (
            scoped(Task, user)
            .join(Tracker)
            .where(
                Tracker.status == "active",
                Task.starts > start - DAY,
                Task.starts < start + DAY,
                Task.status.notin_(["archived", "skipped"]),
                Task.id != t.id,
            )
        )
        clash = next(
            (
                o
                for o in db.scalars(q)
                if overlaps(
                    start, start + t.minutes * MIN, o.starts, o.starts + o.minutes * MIN
                )
            ),
            None,
        )
        if clash and not allow:
            raise HTTPException(
                409,
                f"Time conflict with “{clash.title}”. Choose another time or allow the overlap.",
            )
    t.day = day
    t.starts = start
    t.locked = True
    t.details = {**t.details, "reason": "" if day else "Unscheduled"}


@router.post("/tasks")
def add(data: Add, user: User, db: DB):
    tracker = owned(db, user, Tracker, data.tracker_id)
    if data.repeat != "once" or data.after:
        raise HTTPException(422, "Use the builder for repeating or dependent work.")
    capture = None
    if data.capture_id:
        capture = db.scalar(
            scoped(Entry, user).where(Entry.id == data.capture_id).with_for_update()
        )
        if not capture:
            raise HTTPException(404, "Idea not found.")
        if capture.kind != "capture":
            raise HTTPException(409, "That idea is no longer in Quick capture.")
    info = data.model_dump(
        mode="json", exclude={"tracker_id", "allow_overlap", "capture_id"}
    )
    info["checked"] = []
    minutes = 0 if data.event else data.minutes
    task = Task(
        account_id=user.id,
        tracker_id=tracker.id,
        key="manual-" + str(uuid4()),
        title=data.title,
        due=data.due,
        original_due=data.due,
        minutes=minutes,
        original_minutes=minutes,
        details=info,
    )
    schedule(
        db,
        user,
        tracker,
        task,
        data.on,
        data.at.isoformat() if data.at else None,
        data.allow_overlap,
    )
    # Manual tasks also become reusable rules. The locked occurrence survives replanning.
    rule = data.model_dump(
        mode="json", exclude={"tracker_id", "allow_overlap", "capture_id"}
    ) | {"id": task.key}
    config = tracker.config
    if len(config["rules"]) >= 750:
        raise HTTPException(
            422, "Tracker rule limit reached. Split this plan into trackers."
        )
    tracker.config = {**config, "rules": [*config["rules"], rule]}
    tracker.revision += 1
    if capture:
        # Keep the full idea in exports and on the task, but retire it from capture.
        task.details = {
            **info,
            "notes": capture.data["text"][:5000],
            "source_capture": str(capture.id),
        }
        capture.kind = "converted"
        capture.data = {**capture.data, "task_key": task.key}
    db.add(task)
    db.commit()
    return task


@router.get("/tasks/{identity}/slot")
def next_slot(identity: UUID, user: User, db: DB, start: date | None = None):
    """Suggest a time without moving the task or changing its deadline."""
    task = owned(db, user, Task, identity)
    tracker = owned(db, user, Tracker, task.tracker_id)
    # Only fixed events matter here. An unrelated task must not block the search.
    events = [r for r in tracker.config["rules"] if r["event"]]
    plan = Plan.model_validate({**tracker.config, "rules": events})
    if plan.timetable:
        # A timetable spans the whole day. Never suggest a session overnight.
        quiet = user.settings["quiet_start"], user.settings["quiet_end"]
        if quiet[0] == quiet[1]:
            quiet = "23:00", "07:00"
        plan.quiet_from, plan.quiet_to = map(time.fromisoformat, quiet)
    now = datetime.now(UTC)
    today = now.astimezone(ZoneInfo(plan.timezone)).date()
    first = max(today, start or today, plan.start)
    if task.details.get("event") or task.status in ("done", "archived"):
        raise HTTPException(422, "Choose an unfinished work session.")
    # An expired deadline stays visible even when the user catches up later.
    deadline = task.due if task.due and task.due >= first else None
    if task.due and task.due >= today and first > task.due:
        raise HTTPException(422, "That would miss the deadline. Pick an earlier date.")
    if plan.end and first > plan.end:
        raise HTTPException(422, "Extend this plan first or pick a day within it.")
    rows = list(
        db.scalars(
            scoped(Task, user)
            .join(Tracker)
            .where(
                Tracker.status == "active",
                Task.id != task.id,
                Task.day >= first - 2 * DAY,
                Task.day <= first + timedelta(days=368 if plan.timetable else 182),
            )
        )
    )
    plan.excluded.extend(r.on for r in plan.rules if r.event and r.on)
    plan.rules = [
        Rule(
            title=task.title,
            minutes=task.minutes,
            due=deadline,
            due_time=task.details.get("due_time") if deadline else None,
            exceptions=task.details.get("exceptions", []),
        )
    ]
    own = {r.key: r for r in rows if r.tracker_id == tracker.id}
    result = generate(
        plan,
        user,
        first,
        own,
        rows,
        earliest_start=now.replace(second=0, microsecond=0) + MIN,
    )
    slot = result["rows"][0]
    if not slot["starts"]:
        raise HTTPException(
            422, "No free time fits. Shorten the task or adjust the plan."
        )
    return {
        "day": slot["day"],
        "at": slot["starts"].astimezone(ZoneInfo(plan.timezone)).strftime("%H:%M"),
    }


@router.get("/tasks/{identity}")
def get(identity: UUID, user: User, db: DB):
    return owned(db, user, Task, identity)


@router.patch("/tasks/{identity}")
def edit(identity: UUID, data: Update, user: User, db: DB):
    task = apply_edit(identity, data, user, db)
    db.commit()
    return task


def apply_edit(identity, data, user, db):
    t = owned(db, user, Task, identity)
    tracker = owned(db, user, Tracker, t.tracker_id)
    changes = data.model_dump(exclude_unset=True)
    if any(
        v is None and k not in ("day", "at", "due", "lead") for k, v in changes.items()
    ):
        raise HTTPException(422, "A required value was cleared.")
    info = {
        **t.details,
        **{
            k: v
            for k, v in changes.items()
            if k
            in (
                "items",
                "checked",
                "notes",
                "weight",
                "category",
                "milestone",
                "owner",
                "blocker",
                "stage",
                "confidence",
                "evidence",
                "lead",
            )
        },
    }
    items = info["items"]
    if len(set(items)) != len(items) or any(
        not i.strip() or len(i) > 200 for i in items
    ):
        raise HTTPException(422, "Checklist entries must be distinct and nonempty.")
    if "items" in changes:
        info["checked"] = [i for i in items if i in info["checked"]]
    if not set(info["checked"]) <= set(items) or len(set(info["checked"])) != len(
        info["checked"]
    ):
        raise HTTPException(422, "Invalid checklist selection.")
    if data.status:
        t.status = data.status
        if data.status == "done":
            info["checked"] = items
        elif data.status == "todo":
            info["checked"] = []
        elif items and info["checked"] == items and data.status in ("doing", "blocked"):
            info["checked"] = items[:-1]
    elif items and ("checked" in changes or "items" in changes):
        t.status = (
            "done"
            if len(info["checked"]) == len(items)
            else "doing"
            if info["checked"]
            else "todo"
        )
    if t.status == "done" and info.get("after"):
        predecessor = db.scalar(
            scoped(Task, user).where(
                Task.tracker_id == tracker.id, Task.key == info["after"]
            )
        )
        if not predecessor or predecessor.status != "done":
            raise HTTPException(409, "Complete the prerequisite first.")
    t.details = info
    if changes.keys() & {"title", "minutes", "day", "at", "due"}:
        t.history = [*t.history, snapshot(t)]
        for k in ("title", "minutes", "due"):
            if k in changes:
                setattr(t, k, changes[k])
        if changes.keys() & {"day", "at", "minutes"}:
            old = (
                t.starts.astimezone(ZoneInfo(tracker.config["timezone"])).strftime(
                    "%H:%M"
                )
                if t.starts
                else None
            )
            with db.no_autoflush:
                schedule(
                    db,
                    user,
                    tracker,
                    t,
                    changes.get("day", t.day),
                    changes.get("at", old),
                    data.allow_overlap,
                )
    if changes.keys() - {"status", "checked", "allow_overlap"}:
        t.locked = True
    if data.locked is not None:
        t.locked = data.locked
    if t.key.startswith("manual-"):
        # Never include private notes, evidence, completion or owner labels in a template.
        recurring = []
        for rule in tracker.config["rules"]:
            if rule["id"] == t.key:
                when = (
                    t.starts.astimezone(ZoneInfo(tracker.config["timezone"])).strftime(
                        "%H:%M"
                    )
                    if t.starts
                    else None
                )
                rule = {
                    **rule,
                    "title": t.title,
                    "due": str(t.due) if t.due else None,
                    "on": str(t.day) if t.day else None,
                    "at": when,
                    "minutes": max(t.minutes, 1),
                    **{
                        k: info[k]
                        for k in ("items", "category", "milestone", "weight", "lead")
                    },
                }
            recurring.append(rule)
        tracker.config = {**tracker.config, "rules": recurring}
    tracker.revision += 1
    db.flush()
    return t


# Classes and exam papers happen at a set time. Missing one is not work to move.
FIXED = ("Class", "ExamRoutine")
# Catch-up adds to days that already have a plan, so keep each addition small.
EXTRA_SESSIONS = 2
EXTRA_MINUTES = 120


def lighter_slot(task, user, db, start, added):
    """Find a free time on a day that has not already taken its share of catch-up."""

    def full(day):
        extra = added.get(day, [])
        return bool(extra) and (
            len(extra) >= EXTRA_SESSIONS or sum(extra) + task.minutes > EXTRA_MINUTES
        )

    moved = False
    while True:
        while full(start):
            start += DAY
            moved = True
        try:
            slot = next_slot(task.id, user, db, start)
        except HTTPException as exc:
            if moved and exc.status_code == 422:
                raise HTTPException(
                    422,
                    "The days before its deadline or end date are full. "
                    "Move it yourself or skip it.",
                )
            raise
        if not full(slot["day"]):
            added.setdefault(slot["day"], []).append(task.minutes)
            return slot
        start = slot["day"]


class Recovery(Input):
    tasks: list[UUID] = Field(min_length=1, max_length=12)
    start: date
    confirm: list[dict] | None = Field(None, max_length=12)


@router.post("/recovery")
def recovery(data: Recovery, user: User, db: DB):
    # Flush into the current transaction so each suggestion sees earlier moves.
    # Preview rolls back. Confirmation recomputes everything before committing.
    if len(set(data.tasks)) != len(data.tasks):
        raise HTTPException(422, "Select distinct tasks.")
    rows = []
    added = {}
    for identity in data.tasks:
        task = owned(db, user, Task, identity)
        if task.status not in ("todo", "doing") or task.details.get("event"):
            raise HTTPException(409, "The task list changed. Refresh and try again.")
        row = {
            "id": str(identity),
            "title": task.title,
            "from": str(task.day) if task.day else None,
        }
        try:
            tracker = owned(db, user, Tracker, task.tracker_id)
            if tracker.config["kind"] in FIXED:
                raise HTTPException(422, "Classes and exams keep their own time.")
            slot = lighter_slot(task, user, db, data.start, added)
        except HTTPException as exc:
            if exc.status_code != 422:
                raise
            row["reason"] = exc.detail
        else:
            apply_edit(identity, Update(**slot), user, db)
            row.update(day=str(slot["day"]), at=slot["at"])
        rows.append(row)
    if data.confirm is None:
        db.rollback()
    elif data.confirm != rows:
        raise HTTPException(409, "Available times changed. Preview again.")
    else:
        db.commit()
    return rows


@router.delete("/tasks/{identity}")
def retire(identity: UUID, user: User, db: DB):
    t = owned(db, user, Task, identity)
    tracker = owned(db, user, Tracker, t.tracker_id)
    if t.key.startswith("manual-"):
        tracker.config = {
            **tracker.config,
            "rules": [r for r in tracker.config["rules"] if r["id"] != t.key],
        }
    tracker.revision += 1
    t.status = "archived"
    db.commit()
    return {"ok": True}
