from datetime import date, datetime
from uuid import UUID

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped
from sqlalchemy.orm import mapped_column as col

from app.db import Base

UTC = sa.DateTime(timezone=True)


class Account(Base):
    __tablename__ = "accounts"
    email: Mapped[str] = col(unique=True)
    name: Mapped[str]
    password_hash: Mapped[str]
    settings: Mapped[dict] = col(JSONB, default=dict)
    verified: Mapped[bool] = col(default=False)
    tier: Mapped[str] = col(default="beta")
    created: Mapped[datetime] = col(UTC, server_default=sa.func.now())


class Owned:
    account_id: Mapped[UUID] = col(
        sa.ForeignKey("accounts.id", ondelete="CASCADE"), index=True
    )


class Token(Owned, Base):
    __tablename__ = "tokens"
    digest: Mapped[str] = col(unique=True)
    purpose: Mapped[str]
    expires: Mapped[datetime] = col(UTC)


class Tracker(Owned, Base):
    __tablename__ = "trackers"
    __table_args__ = (
        sa.UniqueConstraint("account_id", "id"),
        sa.Index("ix_owner_status", "account_id", "status"),
    )
    config: Mapped[dict] = col(JSONB)
    status: Mapped[str] = col(default="active")
    revision: Mapped[int] = col(default=1)
    through: Mapped[date]
    created: Mapped[datetime] = col(UTC, server_default=sa.func.now())


class Template(Owned, Base):
    __tablename__ = "templates"
    name: Mapped[str]
    config: Mapped[dict] = col(JSONB)
    version: Mapped[int] = col(default=1)


def tracker_fk():
    return sa.ForeignKeyConstraint(
        ["account_id", "tracker_id"],
        ["trackers.account_id", "trackers.id"],
        ondelete="CASCADE",
    )


class Task(Owned, Base):
    __tablename__ = "tasks"
    __table_args__ = (
        tracker_fk(),
        sa.UniqueConstraint("account_id", "tracker_id", "id"),
        sa.UniqueConstraint("tracker_id", "key"),
        sa.Index("ix_calendar", "account_id", "tracker_id", "day"),
        sa.Index("ix_task_status", "account_id", "status", "day"),
    )
    tracker_id: Mapped[UUID]
    key: Mapped[str]
    title: Mapped[str]
    day: Mapped[date | None]
    starts: Mapped[datetime | None] = col(UTC)
    due: Mapped[date | None]
    original_due: Mapped[date | None]
    minutes: Mapped[int]
    original_minutes: Mapped[int]
    status: Mapped[str] = col(default="todo")
    details: Mapped[dict] = col(JSONB)
    history: Mapped[list] = col(JSONB, default=list)
    locked: Mapped[bool] = col(default=False)


def task_fk():
    return sa.ForeignKeyConstraint(
        ["account_id", "tracker_id", "task_id"],
        ["tasks.account_id", "tasks.tracker_id", "tasks.id"],
        ondelete="CASCADE",
    )


class Log(Owned, Base):
    __tablename__ = "logs"
    __table_args__ = (
        tracker_fk(),
        task_fk(),
        sa.Index("ix_log_day", "account_id", "day"),
    )
    tracker_id: Mapped[UUID]
    task_id: Mapped[UUID | None]
    day: Mapped[date]
    minutes: Mapped[int]
    spans: Mapped[list] = col(JSONB)
    created: Mapped[datetime] = col(UTC, server_default=sa.func.now())


class Timer(Owned, Base):
    __tablename__ = "timers"
    __table_args__ = (tracker_fk(), task_fk(), sa.UniqueConstraint("account_id"))
    tracker_id: Mapped[UUID]
    task_id: Mapped[UUID | None]
    day: Mapped[date]
    started: Mapped[datetime | None] = col(UTC)
    spans: Mapped[list] = col(JSONB, default=list)


class Entry(Owned, Base):
    """User-authored notes, reviews, captures and problem logs."""

    __tablename__ = "entries"
    __table_args__ = (
        tracker_fk(),
        sa.UniqueConstraint("account_id", "tracker_id", "kind", "problem"),
        sa.Index("ix_entry_day", "account_id", "day"),
    )
    tracker_id: Mapped[UUID | None]
    kind: Mapped[str]
    problem: Mapped[str | None]
    day: Mapped[date]
    data: Mapped[dict] = col(JSONB)


class Notice(Owned, Base):
    __tablename__ = "notices"
    __table_args__ = (
        tracker_fk(),
        task_fk(),
        sa.UniqueConstraint("account_id", "key"),
        sa.Index("ix_delivery", "state", "send_at"),
    )
    tracker_id: Mapped[UUID | None]
    task_id: Mapped[UUID | None]
    key: Mapped[str]
    text: Mapped[str]
    send_at: Mapped[datetime] = col(UTC)
    state: Mapped[str] = col(default="pending")
    attempts: Mapped[int] = col(default=0)
    pushed: Mapped[bool] = col(default=False, server_default=sa.false())


class Subscription(Owned, Base):
    __tablename__ = "subscriptions"
    __table_args__ = (sa.UniqueConstraint("account_id"),)
    customer_ref: Mapped[str] = col(unique=True)
    provider_ref: Mapped[str] = col(unique=True)
    status: Mapped[str]
    period_end: Mapped[datetime | None] = col(UTC)
    updated_at: Mapped[datetime] = col(UTC)


class BillingReceipt(Owned, Base):
    __tablename__ = "billing_receipts"
    external_id: Mapped[str] = col(unique=True)
    received: Mapped[datetime] = col(UTC, server_default=sa.func.now())
    applied: Mapped[bool]


class PushIdentity(Base):
    __tablename__ = "push_identity"
    label: Mapped[str] = col(unique=True)
    pem: Mapped[str]


class PushDevice(Owned, Base):
    __tablename__ = "push_devices"
    session_id: Mapped[UUID] = col(
        sa.ForeignKey("tokens.id", ondelete="CASCADE"), unique=True
    )
    subscription: Mapped[dict] = col(JSONB)
