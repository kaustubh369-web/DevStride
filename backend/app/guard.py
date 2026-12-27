import os

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.auth import limit


async def guard(request: Request, call_next):
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        if request.headers.get("x-devstride") != "1" or (
            origin and origin != os.getenv("APP_ORIGIN", "http://127.0.0.1:5173")
        ):
            return JSONResponse({"detail": "Request origin rejected."}, 403)
        if request.headers.get("content-type", "").split(";")[0] != "application/json":
            return JSONResponse({"detail": "JSON required."}, 415)
        size = request.headers.get(
            "content-length", "0" if "transfer-encoding" not in request.headers else ""
        )
        if not size.isdigit():
            return JSONResponse({"detail": "Content length required."}, 411)
        if int(size) > 2000000:
            return JSONResponse({"detail": "Request too large."}, 413)
        if request.url.path.startswith("/api/auth/"):
            try:
                limit("auth:" + request.client.host, 50)
            except HTTPException as e:
                return JSONResponse({"detail": e.detail}, e.status_code)
    result = await call_next(request)
    result.headers["Cache-Control"] = "no-store"
    result.headers["X-Content-Type-Options"] = "nosniff"
    result.headers["Referrer-Policy"] = "no-referrer"
    return result


async def validation_error(request: Request, exc: RequestValidationError):
    # The default validation payload can echo passwords.
    return JSONResponse(
        {
            "detail": " · ".join(
                ".".join(map(str, e["loc"][1:])) + " " + e["msg"]
                for e in exc.errors()[:3]
            )
        },
        422,
    )
