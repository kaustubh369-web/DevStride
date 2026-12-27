from datetime import UTC, datetime, timedelta

from app.db import Session
from app.models import Timer
from test_plans import plan, save


def test_timer(signup):
    a, b = signup(), signup()
    t = save(a, plan())
    task = a.get("/api/tasks").json()[0]
    payload = dict(action="start", tracker_id=t["id"], task_id=task["id"])
    assert b.post("/api/timer", json=payload).status_code == 404
    assert (
        a.post(
            "/api/timer", json={**payload, "tracker_id": save(a, plan())["id"]}
        ).status_code
        == 404
    )
    assert a.post("/api/timer", json=payload).is_success
    assert a.post("/api/timer", json=payload).status_code == 409
    assert b.get("/api/timer").json() is None
    with Session() as db:
        timer = db.get(Timer, a.get("/api/timer").json()["id"])
        timer.started = datetime.now(UTC) - timedelta(seconds=125)
        db.commit()
    assert a.post("/api/timer", json={"action": "pause"}).json()["started"] is None
    assert a.post("/api/timer", json={"action": "resume"}).is_success
    assert (
        a.post("/api/timer", json={"action": "finish", "minutes": 3}).status_code == 422
    )
    assert a.post("/api/timer", json={"action": "finish", "minutes": 2}).is_success
    log = a.get("/api/logs").json()[0]
    assert len(log["spans"]) == 2 and log["minutes"] == 2
    assert b.patch("/api/logs/" + log["id"], json={"minutes": 1}).status_code == 404
    assert a.get("/api/progress").json()["actual"] == 2


def test_problems(signup):
    a, b = signup(), signup()
    t = save(a, plan())
    p = dict(
        kind="problem",
        tracker_id=t["id"],
        day="2031-01-01",
        text="Solution",
        problem="LC-1",
        result="independent",
    )
    assert b.post("/api/entries", json=p).status_code == 404
    row = a.post("/api/entries", json=p).json()
    assert a.post("/api/entries", json={**p, "problem": "lc-1"}).status_code == 409
    url = "/api/entries/" + row["id"]
    assert b.put(url, json=p).status_code == 404
    assert b.delete(url).status_code == 404
    assert len(a.get("/api/entries").json()) == 1
