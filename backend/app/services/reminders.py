"""Reconcile upcoming deliveries inside a per-account transaction."""

from datetime import UTC, time
from zoneinfo import ZoneInfo

from app.auth import scoped
from app.models import Entry, Notice, Task, Tracker, Timer
from app.services.planner import DAY, MIN, local
from sqlalchemy import or_


def allowed(when, settings):
    tz = ZoneInfo(settings["timezone"])
    actual = when.astimezone(tz)
    start, end = map(
        time.fromisoformat, [settings["quiet_start"], settings["quiet_end"]]
    )
    clock = actual.time()
    if start <= clock < end or (start > end and (clock >= start or clock < end)):
        day = actual.date() + DAY if start > end and clock >= start else actual.date()
        return local(day, end, tz).astimezone(UTC)
    return when


def reconcile(db, user, now):
    s = user.settings
    tz = ZoneInfo(s["timezone"])
    today = now.astimezone(tz).date()
    expected = {}
    next_repeat = None
    running = db.scalar(scoped(Timer, user).with_only_columns(Timer.task_id))

    def queue(key, text, when, task=None):
        if when >= now - DAY and when < now + 8 * DAY:
            expected[key] = (text, allowed(when, s), task)

    if s["reminders"]:
        trackers = {
            t.id: t.config
            for t in db.scalars(scoped(Tracker, user).where(Tracker.status == "active"))
            if t.config["alerts"]
        }
        q = scoped(Task, user).where(
            Task.tracker_id.in_(trackers),
            Task.status.in_(["todo", "doing", "blocked"]),
            or_(
                Task.day.between(today - DAY, today + 9 * DAY),
                Task.due <= today + 9 * DAY,
            ),
        )
        for note in db.scalars(
            scoped(Entry, user).where(
                Entry.kind == "note", Entry.day.between(today - DAY, today + 8 * DAY)
            )
        ):
            reminder = note.data.get("remind_at")
            if reminder and (not note.tracker_id or note.tracker_id in trackers):
                at = local(note.day, time.fromisoformat(reminder), tz).astimezone(UTC)
                queue(
                    f"note:{note.id}:{note.day}:{reminder}",
                    note.data["text"][:150],
                    at,
                    note,
                )
        late = 0
        for task in db.scalars(q):
            info = task.details
            lead = info.get("lead")
            if lead == -1:
                continue
            zone = ZoneInfo(trackers[task.tracker_id]["timezone"])
            if task.starts and task.starts >= now - 5 * MIN:
                queue(
                    f"block:{task.id}",
                    task.title + " · planned session",
                    task.starts - (s["lead"] if lead is None else lead) * MIN,
                    task,
                )
            if (
                task.starts
                and trackers[task.tracker_id].get("timetable")
                and not info["event"]
            ):
                end = task.starts + task.minutes * MIN
                if end >= now - 60 * MIN:
                    queue(
                        f"finish:{task.id}",
                        task.title + " · Finished or need to shift this session?",
                        end,
                        task,
                    )
            due = task.due or (task.day if info["event"] else None)
            if due and due < now.astimezone(zone).date():
                late += 1
            clock = (
                info.get("due_time")
                or s["all_day"]
                or (
                    "09:00"
                    if info["event"] and trackers[task.tracker_id].get("timetable")
                    else ""
                )
            )
            if (
                due
                and clock
                and (
                    info["event"]
                    or info.get("due_time")
                    or not task.starts
                    or info.get("due")
                )
            ):
                due_at = local(due, time.fromisoformat(clock), zone).astimezone(UTC)
                if due_at >= now:
                    default = 1440 if info["event"] or info["milestone"] else s["lead"]
                    queue(
                        f"due:{task.id}",
                        task.title + " · due " + str(due),
                        due_at - (default if lead is None else lead) * MIN,
                        task,
                    )
        if late and s["digest"]:
            queue(
                f"digest:{today}",
                f"{late} overdue tasks to review",
                local(today, time(9), tz).astimezone(UTC),
            )
        if s["review_day"] == today.weekday():
            queue(
                f"review:{today}",
                "Time for your weekly review",
                local(today, time.fromisoformat(s["review_time"]), tz).astimezone(UTC),
            )
    q = scoped(Notice, user).where(
        or_(Notice.state.in_(["pending", "snoozed"]), Notice.key.in_(expected))
    )
    existing = {r.key: r for r in db.scalars(q)}
    for key, n in existing.items():
        if n.state in ("pending", "snoozed") and key not in expected:
            if (
                n.state == "pending"
                and n.task_id
                and s["reminders"]
                and n.send_at <= now < n.send_at + DAY
            ):
                # A quiet-hour delay may extend beyond the block itself.
                task = db.scalar(scoped(Task, user).where(Task.id == n.task_id))
                if (
                    task
                    and task.tracker_id in trackers
                    and task.status in ("todo", "doing", "blocked")
                    and task.starts
                    and task.starts < now
                    and task.details.get("lead") != -1
                ):
                    n.state = "sent"
                    n.attempts += 1
                    continue
            if (
                n.state == "snoozed"
                and s["reminders"]
                and n.key.startswith("note:")
                and n.send_at >= now - DAY
            ):
                if n.send_at <= now:
                    n.state = "sent"
                continue
            if n.state == "snoozed" and s["reminders"]:
                task = (
                    db.scalar(scoped(Task, user).where(Task.id == n.task_id))
                    if n.task_id
                    else None
                )
                if (
                    task
                    and task.tracker_id in trackers
                    and task.status in ("todo", "doing", "blocked")
                ):
                    if allowed(n.send_at, s) <= now:
                        n.state = "sent"
                    continue
            n.state = "dismissed" if n.state == "snoozed" else "cancelled"
    for key, (text, when, t) in expected.items():
        record = existing.get(key)
        if not record:
            record = Notice(
                account_id=user.id,
                key=key,
                tracker_id=t.tracker_id if t else None,
                task_id=t.id if isinstance(t, Task) else None,
                state="pending",
            )
            db.add(record)
        if (
            record.state in ("sent", "read", "dismissed")
            and record.send_at != when
            and when > now
        ):
            record.state = "pending"
            record.pushed = False
            record.attempts = 0
        if record.state in ("pending", "cancelled"):
            if record.state == "cancelled" or record.send_at != when:
                record.pushed = False
                record.attempts = 0
            record.text = text
            record.send_at = when
            record.state = "pending"
        if record.state in ("pending", "snoozed") and allowed(record.send_at, s) <= now:
            record.state = "sent"
            record.attempts = (record.attempts or 0) + 1
        # Keep a single inbox item. Repeat only an unattended finish reminder,
        # never a completed, moved, acknowledged or actively timed session.
        if (
            key.startswith("finish:")
            and record.state == "sent"
            and record.attempts < 3
            and t.id != running
            and t.status == "todo"
            and when == t.starts + t.minutes * MIN
            and when <= now
        ):
            repeat = allowed(record.send_at + 15 * MIN, s)
            cutoff = when + 60 * MIN
            if repeat <= now <= cutoff:
                record.send_at = now
                record.pushed = False
                record.attempts += 1
                repeat = allowed(now + 15 * MIN, s)
            if record.attempts < 3 and now < repeat <= cutoff:
                next_repeat = min(next_repeat or repeat, repeat)
    return next_repeat
