from datetime import date, timedelta

from app.routes.trackers import catalog


def plan(n=7, **updates):
    start = date(2031, 1, 1)
    return dict(
        {
            "name": "Practice",
            "start": str(start),
            "end": str(start + timedelta(days=n - 1)),
            "rules": [dict(title="Read", repeat="daily", id="read")],
        },
        **updates,
    )


def save(c, p, identity=None, extend=False):
    data = dict(plan=p, tracker_id=identity, extend=extend)
    preview = c.post("/api/planner/preview", json=data)
    assert preview.is_success, preview.text
    response = c.post(
        "/api/trackers", json={**data, "fingerprint": preview.json()["fingerprint"]}
    )
    assert response.is_success, response.text
    return response.json()


def test_lengths_and_privacy(signup):
    a, b = signup(), signup()
    for c, n in [(a, 7), (b, 45), (a, 120)]:
        p = plan(n)
        assert len(c.post("/api/planner/preview", json={"plan": p}).json()["rows"]) == n
        t = save(c, p)
    assert len(a.get("/api/trackers").json()) == 2
    assert len(b.get("/api/trackers").json()) == 1
    url = "/api/trackers/" + t["id"]
    assert b.get(url).status_code == 404
    assert b.patch(url, json={"status": "paused"}).status_code == 404
    assert b.post(url + "/template", json={}).status_code == 404
    saved = a.post(url + "/template", json={}).json()
    assert b.get("/api/templates").json()["personal"] == []
    assert b.delete("/api/templates/" + saved["id"]).status_code == 404
    save(a, saved["config"])
    for state in ("paused", "archived", "active"):
        assert a.patch(url, json={"status": state}).json()["status"] == state
    assert t["id"] not in b.get("/api/me/export").text


def test_invalid_and_collision(signup):
    a = signup()
    for p in [
        plan(end="2020-01-01"),
        plan(timezone="Bad/Zone"),
        plan(rules=[dict(title="x", minutes=-1)]),
        plan(
            rules=[
                dict(title="x", id="a", after="b"),
                dict(title="y", id="b", after="a"),
            ]
        ),
    ]:
        assert a.post("/api/planner/preview", json={"plan": p}).status_code == 422
    p = plan(
        1,
        rules=[dict(title="Night", id="n", at="23:30", minutes=60)],
        opens="22:00",
        closes="01:00",
        timezone="Asia/Kolkata",
    )
    save(a, p)
    r = a.post("/api/planner/preview", json={"plan": p}).json()
    assert r["warnings"] and r["rows"][0]["day"] is None
    assert a.post("/api/trackers", json={"plan": p}).status_code == 409


def test_rolling_and_catalog(signup):
    a = signup()
    t = save(a, plan(end=None))
    save(a, t["config"], t["id"], True)
    assert len(a.get("/api/me/export").json()["tasks"]) == 360
    save(a, plan(rules=[]))
    for template in catalog:
        save(a, plan(rules=template["rules"]))
