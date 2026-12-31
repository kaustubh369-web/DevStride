from app.main import app
from fastapi.testclient import TestClient


def test_health():
    assert TestClient(app).get("/api/health").json() == {"status": "ok"}


def test_live_and_anonymous_visits_never_checkout_database(client):
    from app.db import engine
    from sqlalchemy import event

    checkouts = []

    def record(*args):
        checkouts.append(1)

    event.listen(engine, "checkout", record)
    try:
        for _ in range(10):
            assert client.head("/api/live").status_code == 200
            assert client.get("/api/live").json() == {"status": "ok"}
            assert client.get("/api/me").status_code == 401
        assert not checkouts
        assert client.get("/api/health").status_code == 200
        assert len(checkouts) == 1
    finally:
        event.remove(engine, "checkout", record)


def test_changes_wake_sender_but_monitors_and_polling_do_not(signup, monkeypatch):
    from threading import Event

    changed = Event()
    monkeypatch.setattr(app.state, "push_changed", changed, raising=False)
    browser = signup()
    changed.clear()
    browser.head("/api/live")
    browser.get("/api/me")
    assert browser.post("/api/inbox").status_code == 200
    assert browser.post("/api/tasks", json={}).status_code == 422
    assert not changed.is_set()
    assert browser.put("/api/me", json={"reminders": False}).status_code == 200
    assert changed.is_set()


def test_sender_wakes_for_calendar_note_and_stops_when_disabled(signup, monkeypatch):
    from app.routes import push
    from datetime import datetime, UTC

    class Clock(datetime):
        instant = datetime(2030, 1, 2, 12, 0, tzinfo=UTC)

        @classmethod
        def now(cls, tz=None):
            return cls.instant

    monkeypatch.setattr(push, "datetime", Clock)
    browser = signup()
    from app.db import Session
    from app.models import Token
    from app.auth import digest
    from sqlalchemy import select

    # Hold the synthetic session open through the fixed test time.
    with Session.begin() as db:
        token = db.scalar(
            select(Token).where(Token.digest == digest(browser.cookies["stride"]))
        )
        token.expires = datetime(2099, 1, 1, tzinfo=UTC)
    assert browser.put("/api/me", json={"timezone": "UTC"}).status_code == 200
    subscription = {
        "endpoint": "https://fcm.googleapis.com/fcm/send/test",
        "keys": {"p256dh": "A" * 87, "auth": "a" * 22},
    }
    assert browser.put("/api/push", json=subscription).status_code == 200
    sent = []
    monkeypatch.setattr(push, "deliver", lambda *args: sent.append(1) or True)
    for minute in (40, 12):
        note = browser.post(
            "/api/entries",
            json={
                "kind": "note",
                "text": "Exam",
                "day": "2030-01-02",
                "remind_at": f"12:{minute}",
            },
        )
        assert note.status_code in (200, 201)
        assert push.push_sweep() == minute * 60
    assert not sent
    Clock.instant = datetime(2030, 1, 2, 12, 12, tzinfo=UTC)
    assert push.push_sweep() == 28 * 60
    assert push.push_sweep() == 28 * 60
    assert sent == [1]
    assert browser.delete("/api/push").status_code == 200
    assert push.push_sweep() == 6 * 3600


def test_only_hashed_assets_are_cached():
    import asyncio

    from app.guard import guard
    from fastapi import Response
    from starlette.requests import Request

    def policy(path, status=200):
        async def respond(request):
            return Response(status_code=status)

        scope = dict(type="http", method="GET", path=path, headers=[], query_string=b"")
        response = asyncio.run(guard(Request(scope), respond))
        return response.headers["cache-control"]

    assert "immutable" in policy("/assets/index-abc.js")
    for path, status in (("/assets/missing.js", 404), ("/", 200), ("/api/me", 200)):
        assert policy(path, status) == "no-store"
