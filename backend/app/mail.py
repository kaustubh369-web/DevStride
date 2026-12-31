"""Transactional account mail. Never log recipient addresses, keys or codes."""

import logging
import os
import smtplib
import ssl
from collections import deque
from email.message import EmailMessage
from hashlib import sha256
from pathlib import Path
from smtplib import SMTPException
from threading import Lock
from time import monotonic

logger = logging.getLogger(__name__)
CODE_MINUTES = 20
HOST = "smtp.gmail.com"
# Gmail allows 500 a day. Leave room for the owner's own messages.
DAILY = 400
sent = deque()
lock = Lock()


def chosen() -> str:
    # Tolerate capitals and stray spaces from a hosting dashboard.
    return os.getenv("MAIL_MODE", "local").strip().lower()


def missing() -> list[str]:
    """Name the settings still needed for Gmail. Never include their values."""
    names = [] if chosen() == "gmail" else ["MAIL_MODE"]
    settings = ("GMAIL_ADDRESS", "GMAIL_APP_PASSWORD")
    return names + [name for name in settings if not os.getenv(name, "").strip()]


def mode() -> str:
    if chosen() == "gmail":
        return "unavailable" if missing() else "gmail"
    # A hosted server's filesystem is not an inbox its users can access.
    if os.getenv("RENDER") or chosen() != "local":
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
    if mode() != "gmail":
        return False

    action = {
        "verify": "Verify your DevStride email",
        "reset": "Reset your DevStride password",
    }[purpose]
    message = EmailMessage()
    message["Subject"] = action
    message["From"] = f"DevStride <{os.environ['GMAIL_ADDRESS'].strip()}>"
    message["To"] = address
    message.set_content(
        f"{action}\n\nPaste this code into DevStride within {CODE_MINUTES} minutes.\n\n"
        f"{code}\n\nUse only the latest code. Never share it with anyone. "
        "If you did not request this, you can ignore this email."
    )
    if not allowance():
        logger.warning("Account email paused at the daily limit")
        return False
    try:
        with connect() as server:
            sign_in(server)
            server.send_message(message, to_addrs=[address])
        return True
    except SMTPException as error:
        # The exception text can hold the recipient or the server's account hints.
        logger.warning("Account email rejected by Gmail (%s)", type(error).__name__)
    except (OSError, ValueError):
        logger.warning("Account email service unavailable")
    return False


def allowance() -> bool:
    """Stay under Gmail's daily limit, so a burst of signups cannot lock the mailbox."""
    now = monotonic()
    with lock:
        while sent and sent[0] < now - 86400:
            sent.popleft()
        if len(sent) >= DAILY:
            return False
        sent.append(now)
        return True


def connect():
    """Open an encrypted connection. Some hosts allow only one of Gmail's two ports."""
    context = ssl.create_default_context()
    try:
        return smtplib.SMTP_SSL(HOST, 465, timeout=5, context=context)
    except OSError:
        server = smtplib.SMTP(HOST, 587, timeout=5)
        try:
            server.starttls(context=context)
        except Exception:
            server.close()
            raise
        return server


def sign_in(server):
    # Google shows app passwords in four groups. The spaces are not part of them.
    password = "".join(os.environ["GMAIL_APP_PASSWORD"].split())
    server.login(os.environ["GMAIL_ADDRESS"].strip(), password)


def check() -> str:
    """Say whether this server can send email, without sending any."""
    ready = mode() == "gmail"
    try:
        with connect() as server:
            if ready:
                sign_in(server)
    except SMTPException:
        return "rejected"
    except (OSError, ValueError):
        return "unreachable"
    return "ok" if ready else "off"
