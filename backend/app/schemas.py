from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def zone(value):
    try:
        ZoneInfo(value)
    except (ValueError, ZoneInfoNotFoundError):
        raise ValueError("Select a valid IANA timezone")
    return value


class Preferences(Input):
    timezone: str = "UTC"
    target: int = Field(120, ge=1, le=1440)
    budget: int = Field(480, ge=1, le=1440)
    theme: Literal["dark", "light"] = "dark"
    reminders: bool = True
    lead: int = Field(10, ge=0, le=10080)
    quiet_start: str = Field("23:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    quiet_end: str = Field("07:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    all_day: str = Field("", pattern=r"^$|^([01]\d|2[0-3]):[0-5]\d$")
    review_day: int = Field(-1, ge=-1, le=6)
    review_time: str = Field("18:00", pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    digest: bool = True
    _zone = field_validator("timezone")(zone)
