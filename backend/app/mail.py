"""Transactional account mail. Never log recipient addresses, keys or codes."""

import json
import logging
import os
from hashlib import sha256
from http.client import HTTPException, HTTPSConnection
from pathlib import Path

logger = logging.getLogger(__name__)
CODE_MINUTES = 20


def mode() -> str:
    if os.getenv("MAIL_MODE") == "brevo":
        return (
            "brevo"
            if os.getenv("BREVO_API_KEY") and os.getenv("MAIL_FROM")
            else "unavailable"
        )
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
    if mode() != "brevo":
        return False

    action = {
        "verify": "Verify your DevStride email",
        "reset": "Reset your DevStride password",
    }[purpose]
    payload = {
        "sender": {"name": "DevStride", "email": os.environ["MAIL_FROM"]},
        "to": [{"email": address}],
        "subject": action,
        "textContent": (
            f"{action}\n\nPaste this code into DevStride within {CODE_MINUTES} minutes.\n\n"
            f"{code}\n\nUse only the latest code. Never share it with anyone. "
            "If you did not request this, you can ignore this email."
        ),
    }
    # Use a fixed HTTPS destination and never follow redirects with the API key.
    connection = HTTPSConnection("api.brevo.com", timeout=8)
    try:
        connection.request(
            "POST",
            "/v3/smtp/email",
            json.dumps(payload),
            headers={
                "api-key": os.environ["BREVO_API_KEY"],
                "Content-Type": "application/json",
            },
        )
        status = connection.getresponse().status
        if status == 201:
            return True
        logger.warning("Account email rejected by Brevo (HTTP %d)", status)
    except (HTTPException, OSError, ValueError):
        logger.warning("Account email service unavailable")
    finally:
        connection.close()
    return False
