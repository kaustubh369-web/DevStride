import os
from uuid import UUID, uuid4

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

engine = create_engine(
    os.environ["DATABASE_URL"], pool_pre_ping=True, pool_size=8, max_overflow=16
)
Session = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)


def database():
    with Session() as db:
        yield db
