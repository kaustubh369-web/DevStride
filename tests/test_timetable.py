from datetime import date, timedelta


def test_split_day_ownership_conflicts_and_delete(signup):
    a, b = signup(), signup()
    start = date.today() + timedelta(days=1)

    def slot(title, at, minutes):
        return dict(title=title, at=at, minutes=minutes, repeat="daily", id=title)

    plan = dict(
        name="FinSight",
        kind="Project",
        timetable=True,
        start=str(start),
        end=str(start + timedelta(days=89)),
        target=180,
        opens="00:00",
        closes="00:00",
        rules=[slot("Build", "12:00", 120), slot("Test", "21:00", 60)],
    )

    def preview():
        return a.post("/api/planner/preview", json={"plan": plan}).json()

    result = preview()
    assert len(result["rows"]) == 180 and set(result["totals"].values()) == {180}
    row = a.post(
        "/api/trackers", json=dict(plan=plan, fingerprint=result["fingerprint"])
    ).json()
    assert len(preview()["warnings"]) == 180
    url = "/api/trackers/" + row["id"]

    def remove(c, revision=1):
        return c.request(
            "DELETE", url, json={"confirm": "DELETE", "revision": revision}
        ).status_code

    assert remove(b) == 404
    assert remove(a, 2) == 409
    assert (
        a.post(
            "/api/timer", json={"action": "start", "tracker_id": row["id"]}
        ).status_code
        == 200
    )
    assert remove(a) == 409
    a.post("/api/timer", json={"action": "discard"})
    assert remove(a) == 200 and not a.get("/api/tasks").json()
    plan["end"] = str(start + timedelta(days=364))
    assert len(preview()["rows"]) == 730
    plan["rules"][1]["at"] = "13:00"
    assert len(preview()["warnings"]) == 365


def test_calendar_note_and_private_push(signup, monkeypatch):
    from app.routes import push
    from datetime import datetime, UTC
    from app.db import Session
    from app.models import Account, PushDevice
    from sqlalchemy import select

    a, b = signup(), signup()
    assert a.get("/api/push").json()["enabled"] is False
    assert len(a.get("/api/push").json()["public"]) == 87
    sub = {
        "keys": {"p256dh": "A" * 87, "auth": "a" * 22},
        "endpoint": "http://example.org/invalid",
    }
    assert a.put("/api/push", json=sub).status_code == 422
    sub["endpoint"] = "https://fcm.googleapis.com/fcm/send/test"
    assert a.put("/api/push", json=sub).status_code == 200
    assert b.get("/api/push").json()["enabled"] is False
    b.delete("/api/push")
    assert a.get("/api/push").json()["enabled"] is True
    now = datetime.now(UTC)
    profile = a.get("/api/me").json()
    a.put(
        "/api/me",
        json={
            **profile["settings"],
            "timezone": "UTC",
            "quiet_start": "00:00",
            "quiet_end": "00:00",
        },
    )
    note = a.post(
        "/api/entries",
        json={
            "kind": "note",
            "text": "Library",
            "day": str(now.date()),
            "remind_at": now.strftime("%H:%M"),
        },
    ).json()
    assert b.delete("/api/entries/" + note["id"]).status_code == 404
    assert not b.post("/api/inbox").json()["items"]
    assert a.post("/api/inbox").json()["items"][0]["text"] == "Library"
    sent = []
    monkeypatch.setattr(push, "deliver", lambda sub, key, msg: sent.append(msg) or True)
    push.push_sweep()
    push.push_sweep()
    assert len(sent) == 1 and sent[0]["kind"] == "note"
    assert "Library" not in str(sent)
    a.post("/api/auth/logout")
    with Session() as db:
        account = db.scalar(select(Account).where(Account.email == profile["email"]))
        assert (
            db.scalar(select(PushDevice).where(PushDevice.account_id == account.id))
            is None
        )


def test_push_builds_a_real_envelope_offline(monkeypatch):
    from app.routes import push
    from base64 import urlsafe_b64encode
    from py_vapid import Vapid02
    from cryptography.hazmat.primitives import serialization
    import secrets
    import requests

    client = Vapid02()
    client.generate_keys()
    sender = Vapid02()
    sender.generate_keys()

    def encode(raw):
        return urlsafe_b64encode(raw).decode().rstrip("=")

    keys = {
        "auth": encode(secrets.token_bytes(16)),
        "p256dh": encode(
            client.public_key.public_bytes(
                serialization.Encoding.X962,
                serialization.PublicFormat.UncompressedPoint,
            )
        ),
    }
    seen = []

    def send(self, request, **kwargs):
        assert request.method == "POST"
        assert kwargs["allow_redirects"] is False
        assert b"reminder" not in request.body
        seen.append(request.url)
        result = requests.Response()
        result.status_code = 201
        return result

    monkeypatch.setattr(requests.Session, "send", send)
    endpoint = "https://fcm.googleapis.com/fcm/send/test"
    monkeypatch.delenv("PUSH_CONTACT", raising=False)
    monkeypatch.setenv("APP_ORIGIN", "http://127.0.0.1:5173")
    assert push.deliver(
        {"endpoint": endpoint, "keys": keys}, sender, {"kind": "reminder"}
    )
    assert seen == [endpoint]
