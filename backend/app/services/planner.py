"""Deterministic rolling schedule. All decisions use local dates and UTC intervals."""

from collections import defaultdict
from datetime import UTC, date, datetime, time, timedelta
from typing import Literal
from uuid import uuid4
from zoneinfo import ZoneInfo

from app.schemas import Input, zone
from fastapi import HTTPException
from pydantic import Field, field_validator, model_validator


class Rule(Input):
    id: str = Field(
        default_factory=lambda: str(uuid4()), pattern="^[a-zA-Z0-9_-]{1,64}$"
    )
    title: str = Field(min_length=1, max_length=160)
    category: str = Field("", max_length=100)
    milestone: str = Field("", max_length=180)
    minutes: int = Field(30, ge=1, le=1440)
    weight: int = Field(1, ge=1, le=100)
    priority: int = Field(2, ge=1, le=3)
    items: list[str] = Field(default_factory=list, max_length=60)
    repeat: Literal["once", "daily", "weekly"] = "once"
    on: date | None = None
    until: date | None = None
    due: date | None = None
    at: time | None = None
    due_time: time | None = None
    exceptions: list[date] = Field(default_factory=list, max_length=366)
    after: str = ""
    event: bool = False
    lead: int | None = Field(None, ge=-1, le=10080)

    @field_validator("items")
    @classmethod
    def valid_items(cls, v):
        if any(not i.strip() or len(i) > 200 for i in v) or len(set(v)) != len(v):
            raise ValueError(
                "Use distinct, nonempty checklist items under 201 characters"
            )
        return v


class Plan(Input):
    timetable: bool = False
    name: str = Field(min_length=1, max_length=100)
    description: str = Field("", max_length=3000)
    kind: str = Field("Custom", max_length=60)
    icon: Literal["layers", "book", "code", "target", "rocket", "heart"] = "layers"
    color: str = Field("#508bff", pattern=r"^#[0-9a-fA-F]{6}$")
    timezone: str = "UTC"
    start: date
    end: date | None = None
    days: list[int] = Field(
        default_factory=lambda: list(range(7)), min_length=1, max_length=7
    )
    opens: time = time(9)
    closes: time = time(18)
    quiet_from: time = time(0)
    quiet_to: time = time(0)
    excluded: list[date] = Field(default_factory=list, max_length=1000)
    target: int = Field(120, ge=1, le=1440)
    goal: int = Field(100, ge=1, le=100000)
    today: bool = True
    alerts: bool = True
    # One-off duration changes for routines. Zero skips just that occurrence.
    adjustments: dict[str, int] = Field(default_factory=dict, max_length=3000)
    rules: list[Rule] = Field(default_factory=list, max_length=750)
    _zone = field_validator("timezone")(zone)

    @model_validator(mode="after")
    def validate_plan(self):
        if any(n < 0 or n > 1440 or len(k) > 80 for k, n in self.adjustments.items()):
            raise ValueError("Invalid session adjustment")
        if self.end and self.end < self.start:
            raise ValueError("Choose an end date on or after the start date")
        if (
            self.start.year > 9997
            or self.start.year < 2
            or self.end
            and self.end.year > 9997
        ):
            raise ValueError("Choose dates between years 2 and 9997")
        if any(d not in range(7) for d in self.days):
            raise ValueError("Invalid weekday")
        # Make repeated preview and save requests stable even for imported rules without IDs.
        for index, rule in enumerate(self.rules):
            if "id" not in rule.model_fields_set:
                rule.id = f"rule-{index}"
        if self.timetable:
            if not self.end or (self.end - self.start).days >= 366:
                raise ValueError("Choose between 1 and 366 days")
            if self.opens != time.min or self.closes != time.min:
                raise ValueError("A timetable uses a full calendar day")
            for r in self.rules:
                if not r.at:
                    continue
                if r.at.tzinfo or r.at.second or r.at.microsecond:
                    raise ValueError(f"Choose a start time in whole minutes for “{r.title}”")
                # Individually added tasks keep their own saved time, even overnight.
                if r.id.startswith("manual-"):
                    continue
                if r.at.hour * 60 + r.at.minute + r.minutes > 1440:
                    when = f"{r.on:%b} {r.on.day}, " if r.on else ""
                    raise ValueError(
                        f"“{r.title}” ({when}{r.at:%H:%M}) runs past midnight. "
                        "Open it and choose an earlier start or a shorter length"
                    )
        by_id = {r.id: r for r in self.rules}
        if len(by_id) != len(self.rules):
            raise ValueError("Duplicate task IDs")
        for r in self.rules:
            if r.until and r.until < (r.on or self.start):
                raise ValueError(f"“{r.title}” stops repeating before it starts. Choose a later end date")
            if r.event and not r.on:
                raise ValueError(f"Choose a date for “{r.title}”")
            seen = {r.id}
            while r.after:
                if r.after not in by_id:
                    raise ValueError("Missing prerequisite")
                if r.after in seen:
                    raise ValueError("Dependency cycle")
                seen.add(r.after)
                r = by_id[r.after]
                if r.repeat != "once":
                    raise ValueError("Choose a one-off prerequisite")
        return self


DAY = timedelta(days=1)
MIN = timedelta(minutes=1)


def local(day, clock, tz):
    return datetime.combine(day, clock, tz)


def interval(day, opens, closes, tz):
    return local(day, opens, tz), local(
        day + DAY if closes <= opens else day, closes, tz
    )


def overlaps(a, b, c, d):
    return a < d and b > c


def generate(p, user, first, saved, busy, earliest_start=None, reflow=False):
    last = min(first + (365 if p.timetable else 179) * DAY, p.end or date.max)
    if first > last:
        raise HTTPException(422, "No more dates in this range.")
    tz = ZoneInfo(p.timezone)
    home = ZoneInfo(user.settings["timezone"])
    used = defaultdict(int)
    totals = defaultdict(int)
    calendar = defaultdict(list)
    warnings = []
    finishes = {}
    rows = []

    def reserve(start, n, own=False, day=None):
        finish = start + n * MIN
        used[start.astimezone(home).date()] += n
        for offset in (-1, 0, 1):
            calendar[start.astimezone(tz).date() + offset * DAY].append((start, finish))
        if own:
            totals[day] += n

    for b in busy:
        if b.starts and b.status not in ("skipped", "archived"):
            reserve(
                b.starts, b.minutes, b.key in saved and b.id == saved[b.key].id, b.day
            )
            if b.key in saved and b.id == saved[b.key].id:
                finishes[b.key] = b.starts + b.minutes * MIN

    dates = [first + DAY * i for i in range((last - first).days + 1)]
    eligible = [d for d in dates if d.weekday() in p.days and d not in p.excluded]

    if reflow:
        # An updated exam must never create work on another exam day.
        exams = {r.on for r in p.rules if r.event} if p.kind == "Exam" else set()
        eligible = [
            d
            for d in eligible
            if d >= earliest_start.astimezone(tz).date() and d not in exams
        ]

    def find_slot(day, r, earliest):
        opening, closing = interval(day, p.opens, p.closes, tz)
        start = (
            opening
            if r.at is None
            else local(
                day + DAY if r.at < p.opens and p.closes <= p.opens else day, r.at, tz
            )
        )
        if start < opening or (not p.timetable and totals[day] + r.minutes > p.target):
            return None
        blocks = list(calendar[day])
        if p.quiet_from != p.quiet_to:
            for delta in (-1, 0, 1):
                a, b = interval(day + delta * DAY, p.quiet_from, p.quiet_to, tz)
                blocks.append((a.astimezone(UTC), b.astimezone(UTC)))
        candidate = start.astimezone(UTC)
        if candidate.astimezone(tz) != start:
            return None
        if earliest_start:
            candidate = max(earliest_start, candidate)
        if earliest:
            candidate = max(earliest, candidate)
        for a, b in sorted(blocks):
            if overlaps(candidate, candidate + r.minutes * MIN, a, b):
                candidate = b
        if r.at and candidate != start.astimezone(UTC):
            return None
        finish = candidate + r.minutes * MIN
        if finish > closing.astimezone(UTC):
            return None
        deadline = r.due if r.repeat == "once" else day
        if (
            deadline
            and r.due_time
            and finish > local(deadline, r.due_time, tz).astimezone(UTC)
        ):
            return None
        if not p.timetable and (
            used[candidate.astimezone(home).date()] + r.minutes
            > user.settings["budget"]
        ):
            return None
        return candidate

    def place(r, key, options, due):
        if key in saved:
            return
        if len(rows) >= 3000:
            raise HTTPException(
                422,
                "More than 3,000 occurrences in this preview. Reduce recurring rules.",
            )
        start = day = None
        why = ""
        if r.event and r.on in dates:
            day = r.on
        elif r.after and r.after not in finishes:
            why = "Prerequisite is unscheduled"
        else:
            for d in options:
                if due and d > due:
                    break
                start = find_slot(d, r, finishes.get(r.after))
                if start:
                    reserve(start, r.minutes, True, d)
                    day = d
                    finishes[key] = start + r.minutes * MIN
                    break
            if not day:
                why = (
                    "This time is already taken. Choose another time."
                    if p.timetable
                    else "No available slot before deadline or within budget. Move or shorten this task."
                )
        if why:
            warnings.append(f"{r.title} · {due or key} · {why}")
        details = r.model_dump(mode="json")
        details.update(checked=[], reason=why)
        rows.append(
            dict(
                key=key,
                title=r.title,
                day=day,
                starts=start,
                due=due,
                minutes=0 if r.event else r.minutes,
                details=details,
            )
        )

    pending = sorted(
        p.rules,
        key=lambda r: (r.due or r.on or date.max, r.priority, not bool(r.at), r.id),
    )
    if p.timetable:
        # Reserve explicit appointments before flexible tasks. Daily hours are a goal.
        pending.sort(key=lambda r: r.at is None)
    processed = set()
    while pending:
        r = next(r for r in pending if not r.after or r.after in processed)
        pending.remove(r)
        processed.add(r.id)
        anchor = r.on or p.start
        if r.repeat == "once":
            if anchor > last and (p.end is None or anchor <= p.end):
                continue
            options = [
                d for d in eligible if (not r.on or d == r.on) and d not in r.exceptions
            ]
            # An explicitly added one-off can fall on a regular rest day.
            if p.timetable and r.on and first <= r.on <= last:
                options = [r.on]
            if reflow and not r.event and r.id.startswith("step-") and not r.at:
                # Prefer the requested date, then later slots, then earlier free days.
                # The lower bound still applies when a plan began in the past.
                possible = [
                    d
                    for d in eligible
                    if d not in r.exceptions and (not r.due or d <= r.due)
                ]
                anchor = r.on or first
                options = [d for d in possible if d >= anchor] + [
                    d for d in possible if d < anchor
                ]
            place(r, r.id, options, r.due or r.on)
        else:
            study_dates = [
                d
                for d in eligible
                if d >= anchor
                and d not in r.exceptions
                and (not r.until or d <= r.until)
            ]
            for index, d in enumerate(study_dates):
                if d < anchor or d in r.exceptions or (r.until and d > r.until):
                    continue
                if r.repeat == "weekly" and (d - anchor).days % 7:
                    continue
                key = f"{r.id}:{d}"
                minutes = p.adjustments.get(key, r.minutes)
                if minutes:
                    updates = {"minutes": minutes}
                    if (
                        p.timetable
                        and p.kind == "Exam"
                        and r.repeat == "daily"
                        and r.items
                    ):
                        # Spread syllabus items in order and leave spare dates for revision.
                        length = len(study_dates)
                        n = len(r.items)
                        lo = (index * n + length - 1) // length
                        hi = ((index + 1) * n + length - 1) // length
                        updates["items"] = r.items[lo:hi] or ["Revise " + r.title[:150]]
                    place(
                        r.model_copy(update=updates),
                        key,
                        [d],
                        r.due if p.timetable else d,
                    )
    return dict(
        rows=rows,
        through=last,
        totals={str(k): v for k, v in totals.items() if first <= k <= last},
        warnings=warnings,
    )
