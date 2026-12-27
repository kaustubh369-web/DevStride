# Working locally

Run commands from backend with DATABASE_URL pointing to a dedicated PostgreSQL database. Use Python 3.12. Change app/models.py, run `alembic revision --autogenerate -m "short description"`, inspect the generated SQL operations and add backfills before applying constraints. Use `alembic upgrade head` and `alembic check`. Never rewrite a shipped revision.
