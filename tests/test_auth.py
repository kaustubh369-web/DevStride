from pathlib import Path

from conftest import password


def test_ownership_and_origin(client, signup):
    assert client.get("/api/me").status_code == 401
    a, b = signup(), signup()
    assert a.put("/api/me", json={"target": 30}).status_code == 200
    assert b.get("/api/me").json()["settings"]["target"] == 120
    assert b.put("/api/me", json={"account_id": "spoof"}).status_code == 422
    assert (
        a.put("/api/me", headers={"origin": "https://example.org"}, json={}).status_code
        == 403
    )
    assert "password" not in a.get("/api/me/export").text
    assert a.request(
        "DELETE", "/api/me", json={"confirm": "DELETE", "password": password}
    ).is_success
    assert a.get("/api/me").status_code == 401 and b.get("/api/me").is_success


def test_recovery(client, signup):
    a = signup()
    email = a.get("/api/me").json()["email"]
    code = next(Path("outbox").glob("*.verify")).read_text()
    assert a.post("/api/me/verify", json={"code": code}).json()["verified"]
    client.post("/api/auth/recover", json={"email": email})
    data = dict(
        code=next(Path("outbox").glob("*.reset")).read_text(),
        password="changed example password",
    )
    assert client.post("/api/auth/reset", json=data).is_success
    assert client.post("/api/auth/reset", json=data).status_code == 400
    assert a.get("/api/me").status_code == 401
    assert client.post(
        "/api/auth/login", json=dict(email=email, password=data["password"])
    ).is_success
    assert client.post("/api/auth/logout", json={}).is_success
    assert client.get("/api/me").status_code == 401
