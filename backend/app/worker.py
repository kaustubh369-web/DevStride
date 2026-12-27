import logging
import time
from datetime import UTC, datetime

from sqlalchemy import delete, select

from app.db import Session
from app.models import Account, Token
from app.services.reminders import reconcile


def sweep():
    last = None
    failed = 0
    with Session.begin() as db:
        db.execute(delete(Token).where(Token.expires < datetime.now(UTC)))
    while True:
        with Session() as db:
            q = select(Account.id).order_by(Account.id).limit(100)
            ids = list(db.scalars(q.where(Account.id > last) if last else q))
        if not ids:
            break
        last = ids[-1]
        for identity in ids:
            try:
                with Session.begin() as db:
                    user = db.scalar(
                        select(Account)
                        .where(Account.id == identity)
                        .with_for_update(skip_locked=True)
                    )
                    if user:
                        reconcile(db, user, datetime.now(UTC))
            except Exception as exc:
                failed += 1
                logging.error("Reminder transaction failed (%s)", type(exc).__name__)
    return failed


if __name__ == "__main__":
    while True:
        try:
            sweep()
        except Exception as exc:
            logging.error("Worker unavailable (%s)", type(exc).__name__)
        time.sleep(30)
