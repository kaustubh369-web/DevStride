from types import SimpleNamespace

from app.services.progress import completion


def test_events_are_calendar_markers():
    lesson = SimpleNamespace(status="done", details=dict(items=[], weight=1))
    exam = SimpleNamespace(status="todo", details=dict(event=True))
    assert completion([lesson, exam])["percent"] == 100
    assert completion([exam])["possible"] == 0


def test_suggestion_keeps_deadline_and_respects_account(signup):
    from datetime import date, timedelta

    a, b = signup(), signup()
    day = date.today() + timedelta(days=3)
    draft = {
        "plan": {
            "name": "Study",
            "start": str(day),
            "rules": [
                {"title": "A", "minutes": 60, "on": str(day)},
                {"title": "B", "minutes": 60, "on": str(day)},
            ],
        }
    }
    draft["fingerprint"] = a.post("/api/planner/preview", json=draft).json()[
        "fingerprint"
    ]
    assert a.post("/api/trackers", json=draft).status_code == 200
    first = a.get("/api/tasks").json()[0]
    url = "/api/tasks/" + first["id"] + "/slot"
    assert b.get(url).status_code == 404
    log = dict(tracker_id=first["tracker_id"], minutes=30, day=str(day))
    assert b.post("/api/logs", json=log).status_code == 404
    assert a.post("/api/logs", json=log).status_code == 422
    log["day"] = str(day - timedelta(days=7))
    row = a.post("/api/logs", json=log).json()
    assert row["spans"] == [] and row["minutes"] == 30
    assert b.get("/api/logs").json() == []
    path = "/api/logs/" + row["id"]
    assert b.patch(path, json={"minutes": 45}).status_code == 404
    assert a.patch(path, json={"minutes": 45}).json()["minutes"] == 45
    assert a.get(url).json() == {"day": str(day), "at": "09:00"}
    assert a.get(url, params={"start": str(day + timedelta(days=1))}).status_code == 422
