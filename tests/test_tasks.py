from test_plans import plan, save


def test_checklist_and_history(signup):
    a, b = signup(), signup()
    t = save(
        a,
        plan(
            rules=[
                dict(id="r", title="A", items=["a", "b"], weight=2),
                dict(id="s", title="B"),
            ]
        ),
    )
    tasks = a.get("/api/tasks").json()
    url = "/api/tasks/" + next(x["id"] for x in tasks if x["title"] == "A")
    for op in ["get", "patch", "delete"]:
        assert b.request(op, url, json={}).status_code == 404
    for checked, value in [(["a"], 40), (["a", "b"], 80), ([], 0), (["a", "b"], 80)]:
        assert a.patch(url, json={"checked": checked}).is_success
        assert a.get("/api/progress").json()["percent"] == value
    save(a, {**t["config"], "end": "2031-01-03"}, t["id"])
    assert a.get(url).json()["status"] == "done"
    assert len(a.get("/api/tasks").json()) == 2
    assert (
        b.post("/api/tasks", json={"title": "X", "tracker_id": t["id"]}).status_code
        == 404
    )
    assert b.get("/api/progress").json()["percent"] is None
    assert b.get("/api/progress?tracker_id=" + t["id"]).status_code == 404


def test_manual(signup):
    c = signup()
    t = save(c, plan())
    payload = dict(
        title="New", tracker_id=t["id"], on="2031-01-01", at="09:00", due="2031-01-02"
    )
    assert c.post("/api/tasks", json=payload).status_code == 409
    r = c.post("/api/tasks", json={**payload, "at": "12:00"}).json()
    url = "/api/tasks/" + r["id"]
    moved = c.patch(url, json={"due": "2031-01-04", "day": "2031-01-03"}).json()
    assert moved["original_due"] == payload["due"] and moved["history"]
    assert len(c.get("/api/tasks?start=2031-01-03&end=2031-01-03").json()) == 2
    assert c.delete(url).is_success
