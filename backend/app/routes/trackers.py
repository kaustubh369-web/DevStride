import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Literal
from uuid import UUID
from zoneinfo import ZoneInfo

from app.auth import DB, User, digest, limit, owned, scoped
from app.models import Account, Log, Task, Template, Timer, Tracker
from app.schemas import Input
from app.services.entitlements import check_activation, check_template
from app.services.planner import DAY, Plan, generate
from fastapi import APIRouter, HTTPException, Query
from fastapi.encoders import jsonable_encoder
from sqlalchemy import select

router = APIRouter(prefix="/api")
catalog = json.loads(
    Path(__file__).parents[1].joinpath("templates.json").read_text(encoding="utf8")
)


class Draft(Input):
    plan: Plan
    tracker_id: UUID | None = None
    extend: bool = False
    fingerprint: str = ""


def build(data, db, user):
    limit("plan:" + str(user.id), 40)
    p = data.plan
    tracker = owned(db, user, Tracker, data.tracker_id) if data.tracker_id else None
    old = {}
    keep = {}
    first = p.start
    if tracker:
        today = datetime.now(ZoneInfo(tracker.config["timezone"])).date()
        if data.extend:
            if Plan.model_validate(tracker.config) != p:
                raise HTTPException(409, "Save changes before extending.")
            first = tracker.through + DAY
        pinned = set(
            db.scalars(
                select(Log.task_id).where(
                    Log.account_id == user.id, Log.tracker_id == tracker.id
                )
            )
        )
        pinned.update(
            db.scalars(
                select(Timer.task_id).where(
                    Timer.account_id == user.id, Timer.tracker_id == tracker.id
                )
            )
        )
        for t in db.scalars(scoped(Task, user).where(Task.tracker_id == tracker.id)):
            if (
                data.extend
                or t.status != "todo"
                or t.locked
                or t.id in pinned
                or (t.day and t.day < today)
                or t.details["checked"]
            ):
                keep[t.key] = t
            else:
                old[t.key] = t
    q = (
        scoped(Task, user)
        .join(Tracker, Tracker.id == Task.tracker_id)
        .where(
            Tracker.status == "active",
            Task.day >= first - timedelta(days=2),
            Task.day <= first + timedelta(days=368 if p.timetable else 182),
        )
    )
    if tracker:
        q = q.where(Task.tracker_id != tracker.id)
    reflow = bool(
        tracker
        and not p.timetable
        and not data.extend
        and any(r.id.startswith("step-") for r in p.rules)
    )
    earliest = None
    changes = []
    if reflow:
        # Round up to a stable boundary so preview and save agree. If the boundary
        # passes while reviewing, the fingerprint will require a fresh preview.
        now = datetime.now(UTC)
        earliest = now.replace(second=0, microsecond=0) + timedelta(
            minutes=15 - now.minute % 15
        )
        prior = {r["id"]: r for r in tracker.config["rules"]}
        for r in p.rules:
            t = keep.get(r.id)
            before = prior.get(r.id)
            if (
                not t
                or not before
                or not r.id.startswith("step-")
                or t.status == "archived"
            ):
                continue
            # Never overwrite an individually edited name or deadline.
            title = r.title if t.title == before["title"] else t.title
            due = t.due
            if (
                p.kind == "Exam"
                and t.status not in ("done", "skipped")
                and str(t.due) == before["due"]
            ):
                due = r.due
            if (title, due) != (t.title, t.due):
                changes.append(
                    dict(
                        key=t.key,
                        title=title,
                        due=due,
                        old_title=t.title,
                        old_due=t.due,
                    )
                )
    result = generate(
        p,
        user,
        first,
        keep,
        [*db.scalars(q), *keep.values()],
        earliest_start=earliest,
        reflow=reflow,
    )
    result["updates"] = changes
    result["preserved"] = len(keep)
    result["revision"] = tracker.revision if tracker else 0
    result["fingerprint"] = digest(
        json.dumps(jsonable_encoder([p, result]), sort_keys=True)
    )
    return tracker, old, result


@router.post("/planner/preview")
def preview(data: Draft, db: DB, user: User):
    return build(data, db, user)[2]


@router.post("/trackers")
def save(data: Draft, db: DB, user: User):
    db.scalar(select(Account.id).where(Account.id == user.id).with_for_update())
    tracker, old, result = build(data, db, user)
    if data.plan.timetable and result["warnings"]:
        raise HTTPException(409, "Resolve the highlighted conflicts before saving.")
    if data.fingerprint != result["fingerprint"]:
        raise HTTPException(409, "Plan changed. Preview again before saving.")
    if not tracker:
        check_activation(db, user)
        tracker = Tracker(account_id=user.id, revision=0)
        db.add(tracker)
    if result["updates"]:
        updates = {v["key"]: v for v in result["updates"]}
        for t in db.scalars(
            scoped(Task, user).where(
                Task.tracker_id == tracker.id, Task.key.in_(updates)
            )
        ):
            update = updates[t.key]
            t.history = [*t.history, snapshot(t)]
            t.title = update["title"]
            t.due = update["due"]
            t.details = {
                **t.details,
                "title": t.title,
                "due": t.due.isoformat() if t.due else None,
            }
    tracker.config = data.plan.model_dump(mode="json")
    tracker.through = result["through"]
    tracker.revision += 1
    db.flush()
    for row in result["rows"]:
        previous = old.pop(row["key"], None)
        if previous:
            previous.history = [*previous.history, snapshot(previous)]
            for k, v in row.items():
                setattr(previous, k, v)
        else:
            db.add(
                Task(
                    account_id=user.id,
                    tracker_id=tracker.id,
                    original_due=row["due"],
                    original_minutes=row["minutes"],
                    **row,
                )
            )
    # Retire obsolete generated rows. Keep their audit trail available in exports.
    for t in old.values():
        t.status = "archived"
        t.key = "retired-" + str(t.id)
    db.commit()
    return tracker


def snapshot(t):
    return jsonable_encoder(
        dict(day=t.day, due=t.due, starts=t.starts, minutes=t.minutes, title=t.title)
    )


@router.get("/trackers")
def trackers(
    db: DB,
    user: User,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
):
    return list(
        db.scalars(
            scoped(Tracker, user)
            .order_by(Tracker.created.desc())
            .offset(offset)
            .limit(limit)
        )
    )


@router.get("/trackers/{identity}")
def get_tracker(identity: UUID, db: DB, user: User):
    return owned(db, user, Tracker, identity)


class Status(Input):
    status: Literal["active", "paused", "archived"]


@router.patch("/trackers/{identity}")
def change(identity: UUID, data: Status, db: DB, user: User):
    t = owned(db, user, Tracker, identity)
    if data.status == "active" and t.status != "active":
        check_activation(db, user)
    t.status = data.status
    t.revision += 1
    db.commit()
    return t


class DeleteTracker(Input):
    confirm: Literal["DELETE"]
    revision: int


@router.delete("/trackers/{identity}")
def delete_tracker(identity: UUID, data: DeleteTracker, db: DB, user: User):
    tracker = db.scalar(
        scoped(Tracker, user).where(Tracker.id == identity).with_for_update()
    )
    if not tracker:
        raise HTTPException(404, "Tracker not found.")
    if tracker.revision != data.revision:
        raise HTTPException(409, "Tracker changed. Refresh before deleting.")
    if db.scalar(scoped(Timer, user).where(Timer.tracker_id == identity)):
        raise HTTPException(409, "Finish or discard the active stopwatch first.")
    # Composite foreign keys cascade only within this account and tracker.
    db.delete(tracker)
    db.commit()
    return {"ok": True}


@router.get("/templates")
def templates(db: DB, user: User):
    return {"builtins": catalog, "personal": list(db.scalars(scoped(Template, user)))}


@router.post("/trackers/{identity}/template")
def store(identity: UUID, db: DB, user: User):
    t = owned(db, user, Tracker, identity)
    check_template(user)
    template = Template(account_id=user.id, name=t.config["name"], config=t.config)
    db.add(template)
    db.commit()
    return template


@router.delete("/templates/{identity}")
def remove(identity: UUID, db: DB, user: User):
    db.delete(owned(db, user, Template, identity))
    db.commit()
    return {"ok": True}
