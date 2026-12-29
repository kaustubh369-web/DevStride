"""Opt-in push registrations and delivery state."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "a51d143c24a1"
down_revision = "b12665f2cd28"


def upgrade():
    op.add_column(
        "notices",
        sa.Column("pushed", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "push_identity",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("label", sa.String(), nullable=False, unique=True),
        sa.Column("pem", sa.String(), nullable=False),
    )
    op.create_table(
        "push_devices",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "account_id",
            sa.Uuid(),
            sa.ForeignKey("accounts.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        ),
        sa.Column(
            "session_id",
            sa.Uuid(),
            sa.ForeignKey("tokens.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("subscription", JSONB(), nullable=False),
    )


def downgrade():
    op.drop_table("push_devices")
    op.drop_table("push_identity")
    op.drop_column("notices", "pushed")
