# Single hosted app. Local Compose still uses the per-service Dockerfiles.
FROM node:24-alpine AS frontend
WORKDIR /web
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src ./src
COPY frontend/public ./public
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
ENV WEB_DIST=/srv/site COOKIE_SECURE=true MAIL_MODE=disabled PYTHONDONTWRITEBYTECODE=1
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt && useradd --create-home stride
COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/alembic.ini .
COPY --from=frontend /web/dist ./site
USER stride
EXPOSE 8000
# Stop before migrations if the hosted configuration is incomplete.
CMD ["sh", "-ec", ": \"${APP_ORIGIN:?Set APP_ORIGIN to the public HTTPS origin}\"; : \"${DATABASE_URL:?Set DATABASE_URL}\"; alembic upgrade head; exec uvicorn app.main:app --host 0.0.0.0 --port \"${PORT:-8000}\" --no-access-log"]
