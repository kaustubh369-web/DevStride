import hmac
import secrets
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from app.db import Session
from app.models import Account, Subscription
from app.services.integrations import SubscriptionEvent, apply_verified_event
from sqlalchemy import select
from test_plans import plan, save


def test_local_signed_fixture(signup):
    a = signup()
    first = save(a, plan())
    save(a, plan())
    email = a.get("/api/me").json()["email"]
    now = datetime.now(UTC)
    ref = str(uuid4())
    key = secrets.token_bytes(32)
    with Session.begin() as db:
        u = db.scalar(select(Account).where(Account.email == email))
        db.add(
            Subscription(
                account_id=u.id,
                customer_ref=str(uuid4()),
                provider_ref=ref,
                status="trial",
                updated_at=now,
            )
        )

    # The fixture signs a synthetic body locally. No vendor format or endpoint is enabled.
    def receive(raw, signature):
        if not hmac.compare_digest(hmac.digest(key, raw, "sha256"), signature):
            raise ValueError("Bad signature")
        with Session.begin() as db:
            return apply_verified_event(db, SubscriptionEvent.model_validate_json(raw))

    def event(status, n):
        raw = (
            SubscriptionEvent(
                subscription_ref=ref,
                event_id=str(uuid4()),
                status=status,
                occurred=now + timedelta(minutes=n),
            )
            .model_dump_json()
            .encode()
        )
        return raw, hmac.digest(key, raw, "sha256")

    bill = event("cancelled", 2)
    with pytest.raises(ValueError):
        receive(bill[0], b"forged")
    assert receive(*bill)
    assert not receive(*bill)
    assert not receive(*event("active", 1))
    assert len(a.get("/api/me/export").json()["trackers"]) == 2
    url = "/api/trackers/" + first["id"]
    assert a.post(url + "/template", json={}).status_code == 403
    assert a.patch(url, json={"status": "paused"}).is_success
    assert a.patch(url, json={"status": "active"}).status_code == 403
    draft = {"plan": plan()}
    preview = a.post("/api/planner/preview", json=draft).json()
    assert (
        a.post(
            "/api/trackers", json={**draft, "fingerprint": preview["fingerprint"]}
        ).status_code
        == 403
    )
    assert receive(*event("past_due", 3))
    assert receive(*event("active", 4))
    assert a.patch(url, json={"status": "active"}).is_success
    assert a.get("/api/me").json()["tier"] == "pro"
    assert a.post("/api/billing/webhook", json={}).status_code == 404
