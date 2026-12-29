import os
import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from app.routes import push

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.db import engine
from app.guard import RequestValidationError, guard, validation_error
from app.routes import accounts, inbox, tasks, trackers, work


@asynccontextmanager
async def lifespan(app):
    async def dispatch():
        while True:
            await asyncio.sleep(30)
            try:
                await asyncio.to_thread(push.push_sweep)
            except Exception:
                logging.warning("Browser reminder sweep unavailable")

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
app.middleware("http")(guard)
app.add_exception_handler(RequestValidationError, validation_error)
for group in (accounts, trackers, tasks, work, inbox, push):
    app.include_router(group.router)


@app.get("/api/health")
def health():
    with engine.connect() as conn:
        conn.execute(text("select 1 from accounts limit 1"))
    return {"status": "ok"}


# The single-machine launcher serves the compiled SPA from the same origin.
if os.getenv("WEB_DIST"):
    app.mount("/", StaticFiles(directory=os.environ["WEB_DIST"], html=True))
