import json
from base64 import b64encode
from datetime import UTC, datetime, timedelta
from pathlib import Path
from unittest.mock import Mock
from uuid import uuid4

import pytest
from sqlalchemy import update

from app import mail
from app.auth import digest
from app.db import Session
from app.models import Token


@pytest.fixture
def provider(client, monkeypatch):
    monkeypatch.setenv("MAIL_MODE", "mailjet")
    monkeypatch.setenv("MAIL_FROM", "sender@example.org")
    monkeypatch.setenv("MAILJET_API_KEY", "test-key")
    monkeypatch.setenv("MAILJET_SECRET_KEY", "test-placeholder")
    monkeypatch.setenv("REQUIRE_EMAIL_VERIFICATION", "true")
    connection = Mock()
    connection.return_value.getresponse.return_value.status = 200
    monkeypatch.setattr(mail, "HTTPSConnection", connection)
    return connection.return_value


def latest(provider, recipient):
    args, kwargs = provider.request.call_args
    assert args[:2] == ("POST", "/v3.1/send")
    credentials = b64encode(b"test-key:test-placeholder").decode()
    assert kwargs["headers"]["Authorization"] == f"Basic {credentials}"
    [body] = json.loads(args[2])["Messages"]
    assert body["To"] == [{"Email": recipient}]
    assert body["From"]["Email"] == "sender@example.org"
    assert "20 minutes" in body["TextPart"]
    return body["TextPart"].split("\n\n")[2]


def test_required_verification_is_scoped_and_single_use(provider, signup):
    a = signup()
    me = a.get("/api/me")
    assert me.json()["verification_required"]
    email = me.json()["email"]
    first = latest(provider, email)
    assert first not in me.text and not Path("outbox").exists()
    assert a.get("/api/trackers").status_code == 403
    assert a.get("/api/me/export").status_code == 403
    b = signup()
    assert b.post("/api/me/verify", json={"code": first}).status_code == 400
    assert a.post("/api/me/code", json={}).is_success
    code = latest(provider, email)
    assert a.post("/api/me/verify", json={"code": first}).status_code == 400
    assert a.post("/api/me/verify", json={"code": code}).json()["verified"]
    assert a.post("/api/me/verify", json={"code": code}).status_code == 400
    assert a.get("/api/trackers").is_success
    assert b.get("/api/trackers").status_code == 403


def test_generic_recovery_and_expiry(client, provider, signup):
    a = signup()
    email = a.get("/api/me").json()["email"]
    verification = latest(provider, email)
    unknown = client.post("/api/auth/recover", json={"email": f"{uuid4()}@example.org"})
    assert provider.request.call_count == 1
    known = client.post("/api/auth/recover", json={"email": email})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json() == {"ok": True}
    expired = latest(provider, email)
    with Session.begin() as db:
        db.execute(
            update(Token)
            .where(Token.digest == digest(expired))
            .values(expires=datetime.now(UTC) - timedelta(seconds=1))
        )
    for invalid in (expired, verification):
        assert (
            client.post(
                "/api/auth/reset",
                json={"code": invalid, "password": "new password fixture"},
            ).status_code
            == 400
        )
    client.post("/api/auth/recover", json={"email": email})
    payload = {"code": latest(provider, email), "password": "new password fixture"}
    assert client.post("/api/auth/reset", json=payload).is_success
    assert a.get("/api/me").status_code == 401
    assert client.post("/api/auth/reset", json=payload).status_code == 400
    assert client.post("/api/auth/recover", json={"email": email}).status_code == 429


def test_mail_failure_is_redacted(client, provider, signup, caplog):
    a = signup()
    email = a.get("/api/me").json()["email"]
    provider.getresponse.return_value.status = 401
    assert a.post("/api/me/code", json={}).status_code == 503
    provider.request.side_effect = TimeoutError("test-placeholder")
    assert client.post("/api/auth/recover", json={"email": email}).json() == {
        "ok": True
    }
    assert "test-placeholder" not in caplog.text and email not in caplog.text
    assert latest(provider, email) not in caplog.text
    assert not Path("outbox").exists()


def test_render_never_uses_development_outbox(client, monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    assert (
        client.post(
            "/api/auth/recover", json={"email": "missing@example.org"}
        ).status_code
        == 503
    )
    assert not mail.deliver("test@example.org", "verify", "example")
    assert not Path("outbox").exists()
