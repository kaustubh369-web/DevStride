from datetime import UTC, datetime, timedelta
from uuid import uuid4

import requests
from app.auth import digest
from app.db import Session
from app.models import Token
from app.routes import push
from sqlalchemy import select
from test_plans import plan, save


def enroll(client, details=False):
    subscription = {
        "keys": {"p256dh": "A" * 87, "auth": "a" * 22},
        "endpoint": "https://fcm.googleapis.com/fcm/send/" + uuid4().hex,
        "details": details,
    }
    assert client.put("/api/push", json=subscription).is_success
    return subscription


def test_device_test_is_scoped_limited_and_expires(signup, monkeypatch):
    a, b = signup(), signup()
    sent = []
    monkeypatch.setattr(push, "deliver", lambda s, k, m: sent.append((s, m)) or True)
    sub = enroll(a)
    state = a.get("/api/push").json()
    assert state["endpoint_hash"] == digest(sub["endpoint"])
    assert sub["endpoint"] not in str(state)
    assert b.get("/api/push").json()["endpoint_hash"] is None
    assert b.post("/api/push/test").status_code == 409
    assert a.post("/api/push/test").json() == {"accepted": True}
    assert sent == [(sub, {"kind": "test"})]
    assert not a.get("/api/push").json()["details"]
    monkeypatch.setattr(push, "deliver", lambda *args: False)
    assert a.post("/api/push/test").status_code == 410
    assert not a.get("/api/push").json()["enabled"]
    enroll(a)

    def unavailable(*args):
        raise RuntimeError("private details")

    monkeypatch.setattr(push, "deliver", unavailable)
    error = a.post("/api/push/test")
    assert error.status_code == 503 and "private details" not in error.text
    assert a.post("/api/push/test").status_code == 429
    enroll(b)

    def timeout(*args):
        raise requests.Timeout()

    monkeypatch.setattr(push, "deliver", timeout)
    response = b.post("/api/push/test")
    assert response.status_code == 504 and "unconfirmed" in response.text
    b.delete("/api/push")
    a.delete("/api/push")


def setup_clock(monkeypatch, client):
    class Clock(datetime):
        instant = datetime(2035, 1, 2, 11, 50, tzinfo=UTC)

        @classmethod
        def now(cls, tz=None):
            return cls.instant

    monkeypatch.setattr(push, "datetime", Clock)
    with Session.begin() as db:
        token = db.scalar(
            select(Token).where(Token.digest == digest(client.cookies["stride"]))
        )
        token.expires = datetime(2099, 1, 1, tzinfo=UTC)
    client.put("/api/me", json={"timezone": "UTC"})
    return Clock


def test_distinct_alerts_repeat_twice_then_stop(signup, monkeypatch):
    a, b = signup(), signup()
    clock = setup_clock(monkeypatch, a)
    sub = enroll(a, True)
    messages = []

    def send(device, key, message):
        if device == sub:
            messages.append(message)
        return True

    monkeypatch.setattr(push, "deliver", send)
    save(
        a,
        plan(
            start="2035-01-02",
            end="2035-01-02",
            timetable=True,
            opens="00:00",
            closes="00:00",
            rules=[dict(id="study", title="Read", at="12:00", minutes=30)],
        ),
    )
    a.post(
        "/api/entries",
        json=dict(
            kind="note", text="Private note", day="2035-01-02", remind_at="11:50"
        ),
    )
    push.push_sweep()
    push.push_sweep()
    assert sorted(m["kind"] for m in messages) == ["block", "note"]
    first = next(m for m in messages if m["kind"] == "block")
    assert first["title"] == "Read" and first["tracker"] == "Practice"
    assert first["minutes"] == 30
    assert datetime.fromisoformat(first["start"]) == datetime(
        2035, 1, 2, 12, tzinfo=UTC
    )
    assert "Private note" not in str(messages)
    assert b.post("/api/inbox/" + first["id"] + "/start").status_code == 404
    assert b.get("/api/timer").json() is None
    for minute, count in ((40, 1), (54, 1), (55, 2), (70, 3), (85, 3)):
        clock.instant = datetime(2035, 1, 2, 11, 50, tzinfo=UTC) + timedelta(
            minutes=minute
        )
        delay = push.push_sweep()
        if minute == 40:
            assert delay <= 900
        assert len([m for m in messages if m["kind"] == "finish"]) == count
    assert len({m["id"] for m in messages if m["kind"] == "finish"}) == 1
    assert (
        a.post("/api/inbox/" + messages[-1]["id"] + "/start").json()["task_id"]
        == first["task"]
    )
    assert a.post("/api/inbox/" + first["id"] + "/start").status_code == 409
    a.delete("/api/push")


def test_private_finish_read_stops_repeats(signup, monkeypatch):
    a = signup()
    clock = setup_clock(monkeypatch, a)
    sub = enroll(a)
    sent = []
    monkeypatch.setattr(
        push, "deliver", lambda s, k, m: (sent.append(m) if s == sub else None) or True
    )
    save(
        a,
        plan(
            start="2035-01-02",
            end="2035-01-02",
            timetable=True,
            opens="00:00",
            closes="00:00",
            rules=[dict(id="study", title="Private exam", at="11:20", minutes=30)],
        ),
    )
    push.push_sweep()
    assert len(sent) == 1 and sent[0]["kind"] == "finish"
    assert (
        "title" not in sent[0] and "tracker" not in sent[0] and "start" not in sent[0]
    )
    assert a.patch("/api/inbox/" + sent[0]["id"], json={"state": "read"}).is_success
    clock.instant += timedelta(minutes=16)
    push.push_sweep()
    assert len(sent) == 1
    a.delete("/api/push")
