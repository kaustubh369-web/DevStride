from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID

from app.auth import DB, User, limit, owned, renew, scoped
from app.models import Notice, Task, Tracker
from app.routes import work
from app.schemas import Input
from app.services.reminders import allowed, reconcile
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import Field
from sqlalchemy import func

router = APIRouter(prefix="/api")


@router.post("/inbox")
def inbox(db: DB, user: User, request: Request, response: Response):
    limit("inbox:" + str(user.id), 30)
    renew(db, user, request, response)
    reconcile(db, user, datetime.now(UTC))
    db.commit()
    q = scoped(Notice, user).where(Notice.state.in_(["sent", "read"]))
    return {
        "unread": db.scalar(
            q.with_only_columns(func.count(Notice.id)).where(Notice.state == "sent")
        ),
        "upcoming": list(
            db.scalars(
                scoped(Notice, user)
                .where(Notice.state.in_(["pending", "snoozed"]))
                .order_by(Notice.send_at)
                .limit(5)
            )
        ),
        "items": list(
            db.scalars(
                q.order_by(
                    (Notice.state == "sent").desc(), Notice.send_at.desc()
                ).limit(100)
            )
        ),
    }


class Action(Input):
    state: Literal["read", "snoozed", "dismissed"]
    minutes: int = Field(15, ge=1, le=1440)


@router.post("/inbox/{identity}/start")
def start(identity: UUID, user: User, db: DB):
    """Start only the task linked to this signed-in account's notification."""
    notice = owned(db, user, Notice, identity)
    if notice.state not in ("sent", "read") or not notice.task_id:
        raise HTTPException(409, "This reminder is no longer active.")
    task = owned(db, user, Task, notice.task_id)
    tracker = owned(db, user, Tracker, task.tracker_id)
    if (
        tracker.status != "active"
        or task.status not in ("todo", "doing", "blocked")
        or task.details.get("event")
    ):
        raise HTTPException(409, "This session is no longer available.")
    notice.state = "read"
    # The timer endpoint commits both changes together or rolls back on conflict.
    return work.change(
        work.Command(action="start", tracker_id=tracker.id, task_id=task.id), user, db
    )


@router.patch("/inbox/{identity}")
def update(identity: UUID, data: Action, user: User, db: DB):
    n = owned(db, user, Notice, identity)
    if n.state not in ("sent", "read"):
        raise HTTPException(409, "Refresh your inbox.")
    n.state = data.state
    if data.state == "snoozed":
        n.pushed = False
    if n.state == "snoozed":
        n.send_at = allowed(
            datetime.now(UTC) + timedelta(minutes=data.minutes), user.settings
        )
    db.commit()
    return n
