import os
from uuid import uuid4, UUID
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, mapped_column, Mapped, sessionmaker

engine=create_engine(os.environ["DATABASE_URL"],pool_pre_ping=True,pool_size=8,max_overflow=16)
Session=sessionmaker(engine,expire_on_commit=False)

class Base(DeclarativeBase):
    id:Mapped[UUID]=mapped_column(primary_key=True,default=uuid4)

def database():
    with Session() as db:
        yield db
