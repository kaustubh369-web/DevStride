"""Transactional account mail. Never log recipient addresses, keys or codes."""

import json
import logging
import os
from base64 import b64encode
from hashlib import sha256
from http.client import HTTPException, HTTPSConnection
from pathlib import Path

logger = logging.getLogger(__name__)
CODE_MINUTES = 20


def mode() -> str:
    if os.getenv("MAIL_MODE") == "mailjet":
        settings = ("MAIL_FROM", "MAILJET_API_KEY", "MAILJET_SECRET_KEY")
        return "mailjet" if all(map(os.getenv, settings)) else "unavailable"
    # A hosted server's filesystem is not an inbox its users can access.
    if os.getenv("RENDER") or os.getenv("MAIL_MODE", "local") != "local":
        return "unavailable"
    return "local"


def required() -> bool:
    return os.getenv("REQUIRE_EMAIL_VERIFICATION") == "true"


def local_path(address: str, purpose: str) -> Path:
    return Path("outbox") / (sha256(address.encode()).hexdigest() + "." + purpose)


def deliver(address: str, purpose: str, code: str) -> bool:
    if mode() == "local":
        path = local_path(address, purpose)
        path.parent.mkdir(mode=0o700, exist_ok=True)
        path.write_text(code, encoding="utf8")
        path.chmod(0o600)
        return True
    if mode() != "mailjet":
        return False

    action = {
        "verify": "Verify your DevStride email",
        "reset": "Reset your DevStride password",
    }[purpose]
    message = {
        "From": {"Name": "DevStride", "Email": os.environ["MAIL_FROM"]},
        "To": [{"Email": address}],
        "Subject": action,
        "TextPart": (
            f"{action}\n\nPaste this code into DevStride within {CODE_MINUTES} minutes.\n\n"
            f"{code}\n\nUse only the latest code. Never share it with anyone. "
            "If you did not request this, you can ignore this email."
        ),
    }
    credentials = b64encode(
        f"{os.environ['MAILJET_API_KEY']}:{os.environ['MAILJET_SECRET_KEY']}".encode()
    ).decode()
    # Use a fixed HTTPS destination and never follow redirects with the API key.
    connection = HTTPSConnection("api.mailjet.com", timeout=8)
    try:
        connection.request(
            "POST",
            "/v3.1/send",
            json.dumps({"Messages": [message]}),
            headers={
                "Authorization": "Basic " + credentials,
                "Content-Type": "application/json",
            },
        )
        status = connection.getresponse().status
        if status == 200:
            return True
        logger.warning("Account email rejected by Mailjet (HTTP %d)", status)
    except (HTTPException, OSError, ValueError):
        logger.warning("Account email service unavailable")
    finally:
        connection.close()
    return False
