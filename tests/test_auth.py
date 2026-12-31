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


def test_active_session_is_renewed_and_a_revoked_one_is_not(client, signup):
    from datetime import UTC, datetime, timedelta

    from app.auth import SESSION, digest
    from app.db import Session
    from app.models import Token
    from sqlalchemy import select, update

    a, b = signup(), signup()

    def expires(browser):
        with Session() as db:
            return db.scalar(
                select(Token.expires).where(
                    Token.digest == digest(browser.cookies["stride"])
                )
            )

    now = datetime.now(UTC)
    # A fresh session is not rewritten on every visit.
    assert "set-cookie" not in a.get("/api/me").headers
    for request in (lambda: a.get("/api/me"), lambda: a.post("/api/inbox")):
        for browser in (a, b):
            with Session.begin() as db:
                db.execute(
                    update(Token)
                    .where(Token.digest == digest(browser.cookies["stride"]))
                    .values(expires=now + timedelta(days=2))
                )
        assert "Max-Age=2592000" in request().headers["set-cookie"]
        assert expires(a) > now + SESSION - timedelta(minutes=1)
        # Another account's session is untouched.
        assert expires(b) < now + timedelta(days=3)
    with Session.begin() as db:
        db.execute(
            update(Token)
            .where(Token.digest == digest(a.cookies["stride"]))
            .values(expires=now - timedelta(seconds=1))
        )
    expired = a.get("/api/me")
    assert expired.status_code == 401 and "set-cookie" not in expired.headers
