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
    # Built files carry a content hash in their name, so a new release has new URLs.
    built = request.url.path.startswith("/assets/") and result.status_code in (200, 304)
    result.headers["Cache-Control"] = (
        "public, max-age=31536000, immutable" if built else "no-store"
    )
    result.headers["X-Content-Type-Options"] = "nosniff"
    result.headers["Referrer-Policy"] = "no-referrer"
    return result


def explain(error):
    """Describe one invalid field in plain words. Never include the submitted value."""
    kind, limits = error["type"], error.get("ctx", {})
    names = [part for part in error["loc"][1:] if isinstance(part, str)]
    field = names[-1].replace("_", " ").capitalize() if names else "This request"
    if field == "Email" and kind == "value_error":
        return "Enter a valid email address."
    if kind == "value_error":
        # Our own validators already write a complete sentence.
        return error["msg"].removeprefix("Value error, ").rstrip(".") + "."
    if kind == "missing":
        return field + " is required."
    if kind == "string_too_short":
        if limits["min_length"] == 1:
            return field + " is required."
        return f"{field} needs at least {limits['min_length']} characters."
    if kind == "string_too_long":
        return f"{field} can have up to {limits['max_length']} characters."
    if kind == "greater_than_equal":
        return f"{field} must be {limits['ge']} or more."
    if kind == "less_than_equal":
        return f"{field} must be {limits['le']} or less."
    return field + " isn’t valid. Check it and try again."


async def validation_error(request: Request, exc: RequestValidationError):
    # The default validation payload can echo passwords.
    return JSONResponse(
        {
            "detail": " ".join(dict.fromkeys(explain(e) for e in exc.errors()[:3]))
        },
        422,
    )
