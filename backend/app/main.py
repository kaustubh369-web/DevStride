from fastapi import FastAPI
from sqlalchemy import text
from app.db import engine
app=FastAPI(title="DevStride",docs_url="/api/docs",openapi_url="/api/openapi.json",redoc_url=None)

@app.get("/api/health")
def health():
    with engine.connect() as conn:
        conn.execute(text("select 1 from accounts limit 1"))
    return {"status":"ok"}
