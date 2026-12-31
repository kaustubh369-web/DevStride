from datetime import UTC, date, datetime, timedelta


def commit(client, plan, tracker=None):
    draft = {"plan": plan, "tracker_id": tracker}
    preview = client.post("/api/planner/preview", json=draft)
    assert preview.status_code == 200, preview.text
    draft["fingerprint"] = preview.json()["fingerprint"]
    result = client.post("/api/trackers", json=draft)
    assert result.status_code == 200, result.text
    return result.json()["id"]


def test_edit_preserves_completion_and_does_not_backdate(signup):
    a = signup()
    today = datetime.now(UTC).date()
    day = lambda n: str(today + timedelta(days=n))
    plan = dict(
        name="Exam prep",
        kind="Exam",
        start=day(-3),
        end=day(10),
        rules=[
            dict(id="step-1", title="Light", on=day(-3), due=day(2)),
            dict(id="step-2", title="Sound", on=day(-2), due=day(2)),
            dict(id="step-3", title="SQL", on=day(3), due=day(5)),
            dict(id="step-4", title="Exam", event=True, on=day(3), due=day(3)),
        ],
    )
    tracker = commit(a, plan)
    task = a.get("/api/tasks").json()[0]
    a.patch("/api/tasks/" + task["id"], json={"status": "done"})
    plan["rules"][0]["title"] = "Light basics"
    plan["rules"][1]["due"] = day(7)
    plan["rules"][2]["on"] = day(-2)
    plan["rules"][3].update(on=day(8), due=day(8))
    commit(a, plan, tracker)
    rows = {t["title"]: t for t in a.get("/api/tasks").json()}
    assert len(rows) == 4
    assert rows["Light basics"]["id"] == task["id"]
    assert rows["Light basics"]["status"] == "done"
    assert rows["Sound"]["due"] == day(7) and rows["Sound"]["original_due"] == day(2)
    assert rows["SQL"]["day"] >= day(0)


def test_capture_and_timer_switch_are_atomic_and_private(signup):
    a, b = signup(), signup()
    day = str(date.today())
    tracker = commit(a, dict(name="Lab", start=day))
    capture = a.post(
        "/api/entries", json=dict(kind="capture", text="Keep my notes", day=day)
    ).json()
    own = commit(b, dict(name="Other", start=day))
    payload = dict(capture_id=capture["id"], title="Converted", tracker_id=own)
    assert b.post("/api/tasks", json=payload).status_code == 404
    payload["tracker_id"] = tracker
    task = a.post("/api/tasks", json=payload).json()
    assert task["details"]["notes"] == "Keep my notes"
    assert a.post("/api/tasks", json=payload).status_code == 409
    assert not a.get("/api/entries").json()
    first = a.post("/api/timer", json=dict(action="start", tracker_id=tracker)).json()
    switch = dict(
        action="switch", previous_timer=first["id"], tracker_id=own, task_id=task["id"]
    )
    assert a.post("/api/timer", json=switch).status_code == 404
    assert a.get("/api/timer").json()["id"] == first["id"]
    switch["tracker_id"] = tracker
    assert a.post("/api/timer", json=switch).json()["task_id"] == task["id"]
    assert a.post("/api/timer", json=switch).status_code == 409


def test_recovery_previews_without_mutating_and_checks_ownership(signup):
    a, b = signup(), signup()
    day = lambda n: str(datetime.now(UTC).date() + timedelta(days=n))
    plan = dict(
        name="Catch up",
        start=day(-2),
        end=day(4),
        rules=[
            dict(title="First", on=day(-2), minutes=60, due=day(4)),
            dict(title="Next", on=day(-1), minutes=60, due=day(4)),
        ],
    )
    commit(a, plan)
    payload = {"tasks": [t["id"] for t in a.get("/api/tasks").json()], "start": day(1)}
    url = "/api/recovery"
    assert b.post(url, json=payload).status_code == 404
    preview = a.post(url, json=payload).json()
    assert [v["at"] for v in preview] == ["09:00", "10:00"]
    assert a.get("/api/tasks").json()[0]["day"] == day(-2)
    assert a.post(url, json={**payload, "confirm": []}).status_code == 409
    assert a.post(url, json={**payload, "confirm": preview}).status_code == 200
    assert all(
        t["day"] == day(1) and t["due"] == day(4) for t in a.get("/api/tasks").json()
    )


def test_duration_override_only_affects_one_session(signup):
    a = signup()
    start = date.today() + timedelta(days=1)
    plan = dict(
        name="My roadmap",
        start=str(start),
        end=str(start + timedelta(days=2)),
        rules=[dict(id="read", title="Reading", repeat="daily", minutes=45)],
        adjustments={f"read:{start}": 20, f"read:{start + timedelta(days=1)}": 0},
    )
    commit(a, plan)
    assert [t["minutes"] for t in a.get("/api/tasks").json()] == [20, 45]


def test_private_drafts_and_stale_writes(signup):
    a, b = signup(), signup()
    setup = dict(
        kind="Exam",
        timezone="UTC",
        name="",
        start="",
        end="",
        opens="",
        color="#51dcb6",
        groups=[dict(name="Music", date="", list="Intro\n")],
        hours=2,
        session=60,
        goal=100,
        weekdays=[0],
        rest=[],
        lengths=[],
    )
    request = {"setup": setup}
    route = "/api/drafts"
    saved = a.put(route, json=request).json()
    assert a.get(route).json()["new"]["setup"] == setup
    assert b.get(route).json() == {}
    assert a.get("/api/entries").json() == []
    assert a.put(route, json=request).status_code == 409
    tracker = commit(
        a,
        dict(
            kind="Exam",
            name="Exam",
            start=str(date.today()),
            rules=[dict(id="step-1", title="Study")],
        ),
    )
    edit = dict(**request, tracker_id=tracker, revision=1)
    assert b.put(route, json=edit).status_code == 404
    assert a.put(route, json=edit).status_code == 200
    assert (
        a.put(route, json={"setup": None, "expected": saved["saved"]}).status_code
        == 200
    )
    assert list(a.get(route).json()) == [tracker]


def test_catch_up_is_spread_out_and_leaves_classes_alone(signup):
    a, b = signup(), signup()
    day = lambda n: str(datetime.now(UTC).date() + timedelta(days=n))
    missed = [dict(title=f"T{i}", on=day(-2), minutes=45) for i in range(5)]
    commit(a, dict(name="Lab", start=day(-3), end=day(3), rules=missed))
    commit(
        a,
        dict(
            name="Classes",
            kind="Class",
            start=day(-3),
            end=day(9),
            rules=[dict(title="Networks", on=day(-1), minutes=45)],
        ),
    )
    ids = [t["id"] for t in a.get("/api/tasks").json()]
    payload = {"tasks": ids, "start": day(1)}
    assert b.post("/api/recovery", json=payload).status_code == 404
    rows = a.post("/api/recovery", json=payload).json()
    work = [r for r in rows if r["title"] != "Networks"]
    assert [r["day"] for r in work] == [day(1), day(1), day(2), day(2), day(3)]
    fixed = next(r for r in rows if r["title"] == "Networks")
    assert "day" not in fixed and "own time" in fixed["reason"]
    # When the remaining days are full, say so instead of piling work up.
    late = {"tasks": [r["id"] for r in work], "start": day(3)}
    rows = a.post("/api/recovery", json=late).json()
    assert [r.get("day") for r in rows] == [day(3), day(3), None, None, None]
    assert "are full" in rows[2]["reason"]
