import os
from uuid import uuid4

import pytest
from app.auth import buckets
from app.main import app
from fastapi.testclient import TestClient

assert os.environ["DATABASE_URL"].endswith("_test"), "Use a disposable *_test database"
headers = {"x-devstride": "1", "content-type": "application/json"}
password = "example only 12345"


@pytest.fixture
def client(tmp_path, monkeypatch):
    # The test suite must never contact a real email provider.
    for key in (
        "RENDER",
        "MAILJET_API_KEY",
        "MAILJET_SECRET_KEY",
        "MAIL_FROM",
        "REQUIRE_EMAIL_VERIFICATION",
    ):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setenv("MAIL_MODE", "local")
    monkeypatch.chdir(tmp_path)
    buckets.clear()
    return TestClient(app, headers=headers)


@pytest.fixture
def signup(client):
    def register():
        browser = TestClient(app, headers=headers)
        payload = dict(name="Test", email=f"{uuid4()}@example.org", password=password)
        assert browser.post("/api/auth/signup", json=payload).status_code == 201
        return browser

    return register
