import os
import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from app.routes import push

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app import mail
from app.auth import limit
from app.db import engine
from app.guard import RequestValidationError, guard, validation_error
from app.routes import accounts, inbox, tasks, trackers, work


@asynccontextmanager
async def lifespan(app):
    # One process on Render. Rebuild the schedule from Postgres after each restart.
    changed = asyncio.Event()
    app.state.push_changed = changed

    async def dispatch():
        while True:
            # Clear before querying so changes during a sweep trigger another pass.
            changed.clear()
            try:
                delay = await asyncio.to_thread(push.push_sweep)
            except Exception:
                logging.warning("Browser reminder sweep unavailable")
                delay = 60
            try:
                await asyncio.wait_for(changed.wait(), timeout=delay)
                # Coalesce bursts of edits without delaying the next due reminder.
                await asyncio.sleep(1)
            except TimeoutError:
                pass

    sender = asyncio.create_task(dispatch())
    try:
        yield
    finally:
        sender.cancel()
        with suppress(asyncio.CancelledError):
            await sender


app = FastAPI(
    lifespan=lifespan,
    title="DevStride",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    redoc_url=None,
)


@app.middleware("http")
async def handle_request(request, call_next):
    response = await guard(request, call_next)
    # The inbox read uses POST. Neither it nor autosaves change the timetable.
    if (
        request.method in {"POST", "PUT", "PATCH", "DELETE"}
        and 200 <= response.status_code < 300
        and request.url.path
        not in {"/api/inbox", "/api/drafts", "/api/planner/preview"}
    ):
        changed = getattr(request.app.state, "push_changed", None)
        if changed is not None:
            changed.set()
    return response


app.add_exception_handler(RequestValidationError, validation_error)
for group in (accounts, trackers, tasks, work, inbox, push):
    app.include_router(group.router)


@app.api_route("/api/live", methods=["GET", "HEAD"], include_in_schema=False)
async def live():
    """Process-only probe for Render and external monitors. Never open a DB session."""
    return {"status": "ok"}


@app.get("/api/health")
def health():
    with engine.connect() as conn:
        conn.execute(text("select 1 from accounts limit 1"))
    return {"status": "ok"}


@app.get("/api/health/mail")
def mail_health():
    """Test the mail connection and sign-in at most once a minute. Sends nothing."""
    limit("mail-health", 1)
    return {"status": mail.check(), "missing": mail.missing()}


# The single-machine launcher serves the compiled SPA from the same origin.
if os.getenv("WEB_DIST"):
    app.mount("/", StaticFiles(directory=os.environ["WEB_DIST"], html=True))
