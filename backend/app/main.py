from fastapi import FastAPI
from sqlalchemy import text
from app.db import engine
app=FastAPI(title="DevStride",docs_url="/api/docs",openapi_url="/api/openapi.json",redoc_url=None)

@app.get("/api/health")
def health():
    with engine.connect() as conn:
        conn.execute(text("select 1 from accounts limit 1"))
    return {"status":"ok"}
from app.routes import accounts
from app.guard import guard,validation_error,RequestValidationError
app.middleware("http")(guard)
app.add_exception_handler(RequestValidationError,validation_error)
app.include_router(accounts.router)
from app.routes import trackers
app.include_router(trackers.router)
from app.routes import tasks
app.include_router(tasks.router)
from app.routes import work
app.include_router(work.router)
from app.routes import inbox
app.include_router(inbox.router)
