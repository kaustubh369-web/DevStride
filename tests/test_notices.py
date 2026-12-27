from datetime import UTC, datetime, timedelta

from app.db import Session
from app.models import Notice
from app.services.reminders import allowed
from test_plans import plan, save


def test_quiet():
    s = dict(timezone="Asia/Kolkata", quiet_start="22:00", quiet_end="07:00")
    assert allowed(datetime(2031, 1, 1, 18, tzinfo=UTC), s) == datetime(
        2031, 1, 2, 1, 30, tzinfo=UTC
    )


def test_inbox(signup):
    a, b = signup(), signup()
    now = datetime.now(UTC)
    a.put("/api/me", json={"quiet_start": "00:00", "quiet_end": "00:00"})
    t = save(a, plan(start=str(now.date()), end=None, rules=[]))
    at = now + timedelta(minutes=6)
    a.post(
        "/api/tasks",
        json=dict(
            title="Alert",
            on=str(at.date()),
            at=at.strftime("%H:%M"),
            tracker_id=t["id"],
        ),
    ).json()

    def read():
        return a.post("/api/inbox", json={}).json()

    assert read()["unread"] == read()["unread"] == 1
    n = read()["items"][0]
    url = "/api/inbox/" + n["id"]
    assert b.patch(url, json={"state": "read"}).status_code == 404
    assert b.post("/api/inbox", json={}).json()["unread"] == 0
    assert a.patch(url, json={"state": "snoozed"}).is_success
    assert read()["items"] == []
    with Session() as db:
        db.get(Notice, n["id"]).send_at = now - timedelta(minutes=1)
        db.commit()
    assert read()["unread"] == 1
    assert a.patch(url, json={"state": "read"}).is_success
    assert read()["unread"] == 0
    assert a.patch(url, json={"state": "dismissed"}).is_success
    assert read()["items"] == []
