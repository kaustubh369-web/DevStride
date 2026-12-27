FROM python:3.12-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home stride && mkdir outbox && chown stride outbox
COPY app app
COPY migrations migrations
COPY alembic.ini .
USER stride
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--no-access-log"]
