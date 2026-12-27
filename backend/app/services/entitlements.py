import json
from pathlib import Path

from app.models import Tracker
from fastapi import HTTPException
from sqlalchemy import func, select

plans = json.loads(Path(__file__).parents[1].joinpath("plans.json").read_text())


def limits(user):
    return plans.get(user.tier, plans["free"])


def check_activation(db, user):
    # current() locks the account row for writes. Two tabs cannot both take the final slot.
    maximum = limits(user)["active_trackers"]
    if maximum is not None:
        count = db.scalar(
            select(func.count(Tracker.id)).where(
                Tracker.account_id == user.id, Tracker.status == "active"
            )
        )
        if count >= maximum:
            raise HTTPException(
                403, "Active tracker limit reached. Pause a tracker to make room."
            )


def check_template(user):
    if not limits(user)["private_templates"]:
        raise HTTPException(
            403, "Saving new private templates is disabled on this plan."
        )
