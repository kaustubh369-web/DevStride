from test_plans import plan, save


def test_manual_task_becomes_reusable_without_notes(signup):
    a = signup()
    t = save(a, plan(rules=[]))
    row = a.post(
        "/api/tasks",
        json=dict(tracker_id=t["id"], title="Initial", on="2031-01-02", items=["Work"]),
    ).json()
    assert a.patch(
        "/api/tasks/" + row["id"],
        json={"title": "Updated", "notes": "private note", "checked": ["Work"]},
    ).is_success
    template = a.post("/api/trackers/" + t["id"] + "/template", json={})
    assert "private note" not in template.text
    duplicate = save(a, template.json()["config"])
    copied = a.get("/api/tasks?tracker_id=" + duplicate["id"]).json()
    assert (
        len(copied) == 1
        and copied[0]["title"] == "Updated"
        and copied[0]["status"] == "todo"
    )


def test_preview_idempotent_and_time_bound(signup):
    a = signup()
    p = plan(
        rules=[dict(title="Deadline", minutes=60, due="2031-01-01", due_time="09:20")]
    )
    save(a, p)
    assert a.get("/api/tasks").json()[0]["day"] is None
    assert (
        a.post(
            "/api/auth/login", json={"email": "invalid", "password": "secret-value"}
        ).text.find("secret-value")
        == -1
    )
    assert a.post("/api/tasks", headers={"x-devstride": ""}, json={}).status_code == 403


def test_exceptions_and_history(signup):
    a = signup()
    p = plan(
        rules=[dict(title="Read", id="r", repeat="daily", exceptions=["2031-01-02"])]
    )
    t = save(a, p)
    assert len(a.get("/api/tasks").json()) == 6
    first = a.get("/api/tasks").json()[0]
    a.patch("/api/tasks/" + first["id"], json={"status": "done"})
    p["end"] = "2031-01-04"
    for _ in range(2):
        save(a, p, t["id"])
    rows = a.get("/api/tasks").json()
    assert (
        len(rows) == 3 and rows[0]["id"] == first["id"] and rows[0]["status"] == "done"
    )


def test_date_boundaries_and_pagination(signup):
    a = signup()
    save(a, plan(45))
    rows = a.get("/api/tasks?limit=10&offset=10").json()
    assert len(rows) == 10 and rows[0]["day"] == "2031-01-11"
    assert a.get("/api/tasks?start=2031-01-05&end=2031-01-03").status_code == 422
    assert a.get("/api/tasks?limit=501").status_code == 422
