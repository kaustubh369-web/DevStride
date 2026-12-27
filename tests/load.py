"""One-shot fixture and benchmark for a fresh, migrated *_load_test database."""

import json
import os
import secrets
import statistics
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from urllib.request import Request, urlopen

from app.auth import digest
from app.db import Session
from app.models import Account, Notice, Task, Token, Tracker
from app.schemas import Preferences
from app.services.planner import Plan, Rule
from app.worker import sweep
from sqlalchemy import func, select

if not os.environ["DATABASE_URL"].endswith("_load_test"):
    sys.exit("Use an empty *_load_test database")
now = datetime.now(UTC)
tokens = []
with Session.begin() as db:
    if db.scalar(select(Account)):
        sys.exit("Use a new empty test DB")
    prefs = Preferences(quiet_start="00:00", quiet_end="00:00").model_dump()
    for i in range(200):
        user = Account(
            email=f"bench{i}@example.org",
            password_hash="disabled",
            name="Synthetic",
            settings=prefs,
        )
        db.add(user)
        db.flush()
        raw = secrets.token_urlsafe()
        tokens.append(raw)
        db.add(
            Token(
                account_id=user.id,
                purpose="session",
                digest=digest(raw),
                expires=now + timedelta(hours=1),
            )
        )
        for j in range(3):
            p = Plan(name=f"Test {j}", start=now.date())
            t = Tracker(
                account_id=user.id,
                config=p.model_dump(mode="json"),
                through=p.start + timedelta(days=30),
            )
            db.add(t)
            db.flush()
            info = Rule(id="session", title="Session").model_dump(mode="json")
            for day in range(10):
                when = now + timedelta(days=day, minutes=5 + 60 * j)
                db.add(
                    Task(
                        account_id=user.id,
                        tracker_id=t.id,
                        key=f"session:{day}",
                        day=when.date(),
                        starts=when,
                        minutes=30,
                        original_minutes=30,
                        title="Session",
                        details={**info, "checked": []},
                    )
                )
base = "http://127.0.0.1:8079/api/"
barrier = Barrier(20)


def run(i):
    barrier.wait()
    durations = []
    paths = [
        "trackers",
        "tasks?start="
        + str(now.date())
        + "&end="
        + str((now + timedelta(days=7)).date())
        + "&limit=12&offset=1",
        "progress",
    ]
    for path in paths * 4:
        started = time.perf_counter()
        with urlopen(
            Request(base + path, headers={"Cookie": "stride=" + tokens[i]}), timeout=30
        ) as r:
            data = json.load(r)
            if path.startswith("tasks"):
                assert len(data) == 12
        durations.append((time.perf_counter() - started) * 1000)
    return durations


process = subprocess.Popen(
    [
        sys.executable,
        "-m",
        "uvicorn",
        "app.main:app",
        "--port",
        "8079",
        "--no-access-log",
    ]
)
try:
    for attempt in range(50):
        try:
            with urlopen(base + "health", timeout=1) as r:
                break
        except OSError:
            time.sleep(0.25)
    with ThreadPoolExecutor(20) as pool:
        times = sum(pool.map(run, range(20)), [])
    print(
        f"200 accounts, 600 trackers, 6000 tasks, 20 threads, {len(times)} reads, zero errors, p50 {statistics.median(times):.0f} ms, p95 {statistics.quantiles(times, n=100)[94]:.0f} ms"
    )
    for i in range(2):
        start = time.perf_counter()
        assert not sweep()
        with Session() as db:
            count = db.scalar(
                select(func.count(Notice.id)).where(Notice.state == "sent")
            )
            print(f"Sweep {i + 1} {time.perf_counter() - start:.2f}s · {count} sent")
            assert count == 200
finally:
    process.terminate()
    process.wait()
