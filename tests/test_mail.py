from datetime import UTC, datetime, timedelta
from pathlib import Path
from smtplib import SMTPAuthenticationError
from unittest.mock import MagicMock, Mock
from uuid import uuid4

import pytest
from sqlalchemy import update

from app import mail
from app.auth import digest
from app.db import Session
from app.models import Token


@pytest.fixture
def provider(client, monkeypatch):
    monkeypatch.setenv("MAIL_MODE", "gmail")
    monkeypatch.setenv("GMAIL_ADDRESS", "sender@example.org")
    monkeypatch.setenv("GMAIL_APP_PASSWORD", "test placeholder")
    monkeypatch.setenv("REQUIRE_EMAIL_VERIFICATION", "true")
    mail.sent.clear()
    connection = MagicMock()
    monkeypatch.setattr(mail.smtplib, "SMTP_SSL", connection)
    monkeypatch.setattr(mail.smtplib, "SMTP", Mock(side_effect=TimeoutError))
    server = connection.return_value
    server.__enter__.return_value = server
    return server


def latest(provider, recipient):
    provider.login.assert_called_with("sender@example.org", "testplaceholder")
    args, kwargs = provider.send_message.call_args
    message = args[0]
    assert kwargs["to_addrs"] == [recipient] and message["To"] == recipient
    assert message["From"] == "DevStride <sender@example.org>"
    body = message.get_content()
    assert "20 minutes" in body
    return body.split("\n\n")[2]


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
    assert provider.send_message.call_count == 1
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
    provider.login.side_effect = SMTPAuthenticationError(535, b"test-placeholder")
    assert a.post("/api/me/code", json={}).status_code == 503
    provider.login.side_effect = None
    provider.send_message.side_effect = TimeoutError("test-placeholder")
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


def test_mail_check_sends_nothing(client, provider, monkeypatch):
    assert mail.check() == "ok"
    provider.login.side_effect = SMTPAuthenticationError(535, b"private hint")
    assert mail.check() == "rejected"
    monkeypatch.setattr(mail.smtplib, "SMTP_SSL", Mock(side_effect=TimeoutError))
    assert mail.check() == "unreachable"
    assert client.get("/api/health/mail").json() == {
        "status": "unreachable",
        "missing": [],
    }
    assert client.get("/api/health/mail").status_code == 429
    provider.send_message.assert_not_called()


def test_second_port_and_daily_limit(provider, monkeypatch):
    backup = MagicMock()
    backup.return_value.__enter__.return_value = backup.return_value
    monkeypatch.setattr(mail.smtplib, "SMTP_SSL", Mock(side_effect=TimeoutError))
    monkeypatch.setattr(mail.smtplib, "SMTP", backup)
    monkeypatch.setattr(mail, "DAILY", 1)
    assert mail.deliver("test@example.org", "verify", "example")
    backup.return_value.starttls.assert_called_once()
    assert not mail.deliver("test@example.org", "verify", "example")
    assert backup.return_value.send_message.call_count == 1


def test_mail_check_names_missing_settings_only(provider, monkeypatch):
    monkeypatch.setenv("MAIL_MODE", " Gmail ")
    assert mail.mode() == "gmail" and mail.missing() == []
    monkeypatch.delenv("GMAIL_ADDRESS")
    assert mail.mode() == "unavailable" and mail.missing() == ["GMAIL_ADDRESS"]
    assert mail.check() == "off"
    provider.login.assert_not_called()
    monkeypatch.setenv("MAIL_MODE", "disabled")
    assert mail.missing() == ["MAIL_MODE", "GMAIL_ADDRESS"]
