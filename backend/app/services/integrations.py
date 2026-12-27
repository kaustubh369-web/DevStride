"""Future boundaries. Neither interface has an HTTP route or external client."""

from typing import Literal, Protocol

from app.models import Account, BillingReceipt, Subscription
from app.services.planner import Plan
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert


class GoalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    objective: str = Field(min_length=1, max_length=600)
    minutes_per_day: int = Field(ge=1, le=1440)


class DraftProvider(Protocol):
    def propose(self, goal: GoalRequest) -> Plan:
        """Return a draft for validation and planner preview. Never persist directly."""
        ...


class SubscriptionEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_id: str = Field(min_length=1, max_length=200)
    subscription_ref: str
    occurred: AwareDatetime
    period_end: AwareDatetime | None = None
    status: Literal["trial", "active", "past_due", "cancelled", "expired"]


def apply_verified_event(db, event: SubscriptionEvent):
    """Call in a transaction only after a future provider verifies the original body."""
    sub = db.scalar(
        select(Subscription)
        .where(Subscription.provider_ref == event.subscription_ref)
        .with_for_update()
    )
    if not sub:
        raise ValueError("Unknown provider reference")
    fresh = event.occurred > sub.updated_at
    result = db.execute(
        insert(BillingReceipt)
        .values(account_id=sub.account_id, external_id=event.event_id, applied=fresh)
        .on_conflict_do_nothing(index_elements=["external_id"])
        .returning(BillingReceipt.id)
    )
    if not result.scalar() or not fresh:
        return False
    owner = db.scalar(
        select(Account).where(Account.id == sub.account_id).with_for_update()
    )
    sub.status = event.status
    sub.updated_at = event.occurred
    sub.period_end = event.period_end
    # This provisional policy keeps all existing records usable after downgrade.
    owner.tier = "pro" if event.status in ("active", "trial") else "free"
    return True
