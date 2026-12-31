# DevStride operations

## Hostless deployment

Use one App on Free. Select the DevStride repository, Docker, the repository root and `Dockerfile`. Keep the start command empty to use the image default. Use one instance on port 8000 with no attached disk. The React build is served by FastAPI at the same origin. The service reads the platform's PORT, applies Alembic migrations and runs one in-process reminder sender.

Set APP_ORIGIN to the exact public HTTPS URL without a trailing slash. Store DATABASE_URL as a write-only runtime secret using the existing Neon SQLAlchemy URL with the postgresql+psycopg driver and TLS. Never use build arguments for secrets. For hosted email, set MAIL_MODE to mailjet and set MAIL_FROM, MAILJET_API_KEY, MAILJET_SECRET_KEY and the existing REQUIRE_EMAIL_VERIFICATION setting. Otherwise email stays disabled. Do not enable the local outbox on a public host.

Use /api/live for automatic health checks. Check /api/health manually after a release. Rehearse with isolated data before switching to the live database. Disable untrusted preview builds with production secrets. Verify HTTPS, sign-in, account isolation, reminders, the sample plan and mobile layouts. Keep the previous service available for rollback until the new site passes. Avoid leaving both notification senders running. Sign in and re-enable browser alerts after the hostname changes.

Only after validation, update the DevStride demo field in the portfolio's content.js. Check that the published button reaches the intended app. To roll back, restore the previous link and compatible service revision. Never reset the database to roll back a deploy.

## Automatic deployment

[Hostless](https://hostless.cloud/apps/devstride/deployments) tracks main with auto-deploy on push. Run GitHub checks on a feature branch before merging. Keep review apps disabled. Confirm the commit on the deployment page, check [web health](https://devstride.hostless.app/api/live) and [database health](https://devstride.hostless.app/api/health), then complete a sample lesson. Inspect the build and runtime logs if either fails. Never post the raw environment.

### Previous Render service

The existing Render web service tracks `kaustubh369-web/DevStride` through the GitHub integration. Its **Settings → Build → Auto-Deploy** option is **After CI Checks Pass**. This setting lives in Render. If you recreate the service, connect it through **Git Provider**, choose `main` and Python 3, then restore this setting. A public Git URL alone cannot deliver push events.

1. Review the diff before pushing to `main`. Each successful release can run Alembic migrations against Neon. Keep migrations compatible with the previous version.
2. Find the commit in [Check DevStride](https://github.com/kaustubh369-web/DevStride/actions/workflows/ci.yml). The workflow tests migrations, the API, the frontend, Chromium and Docker Compose using disposable databases. GitHub Actions needs no production database credentials or deploy hook.
3. Match the commit ID in Render's **Events** page. Wait for **Live**, then for a rollback check [API and database health](https://devstride-yh2k.onrender.com/api/health) and open the [app](https://devstride-yh2k.onrender.com). A sleeping free instance may take a minute to respond.
4. If tests fail, inspect the failed step and push a fix. If no deployment starts after a passing run, check GitHub App access, the selected branch and the auto-deploy setting. If the build fails, inspect the Render deploy logs. To undo a code change, check schema compatibility first, then use a revert commit. Reverting code does not undo migrations.

Render serves the compiled React client and FastAPI from one origin. Keep the Neon connection string in Render's environment settings. The hosted preview uses in-app reminder checks while open. For [account email](../README.md#hosted-account-email), check the configured Mailjet sender, delivery logs and quota. Never publish codes or keys.

## Data boundaries

Use this build for local development. Keep the web port bound to loopback. The Windows launcher uses port 8080 and its own PostgreSQL instance at 55438. Compose exposes only the web port on IPv4 loopback. Change APP_ORIGIN if the browser URL changes. COOKIE_SECURE must be true behind hosted HTTPS. Database credentials must be generated individually. Compose consumes the root .env file. An ordinary Python process uses shell variables.

The local database role owns its development cluster. Before hosting, separate schema migrations from a less privileged runtime role, rotate credentials and restrict network access. Keep the account filters even if row-level security is added. The current HTTP limiter is process-local. Behind Nginx, configure trusted forwarded addresses before relying on individual client limits. No managed email, push subscription, analytics SDK, payment key or model credential is required.

## Backup and restore drill

Keep backups outside the repository and protect them as private data. With PostgreSQL 17 command-line tools on PATH, a running local Windows launcher and PowerShell, choose an existing private backup directory and an unused restore database name. The example below assumes you are in the repository and have set BACKUP_DIR to an existing private location.

```powershell
$env:PGPASSWORD = (Get-Content -Raw .local/db.private.txt).Trim()
$backup = Join-Path $env:BACKUP_DIR ("devstride-" + (Get-Date -Format yyyyMMdd-HHmmss) + ".dump")
try {
    pg_dump -h 127.0.0.1 -p 55438 -U devstride -Fc -f $backup postgres
    if ($LASTEXITCODE -ne 0) { throw "Backup failed" }
    createdb -h 127.0.0.1 -p 55438 -U devstride stride_restore_check
    if ($LASTEXITCODE -ne 0) { throw "Choose an unused database name" }
    pg_restore --exit-on-error -h 127.0.0.1 -p 55438 -U devstride -d stride_restore_check $backup
    if ($LASTEXITCODE -ne 0) { throw "Restore failed" }
    psql -h 127.0.0.1 -p 55438 -U devstride -d stride_restore_check -c "select count(*) from trackers"
} finally { Remove-Item Env:PGPASSWORD }
```

The launcher package contains server binaries only. Install PostgreSQL client tools separately for the commands above. Compose includes them in the database container. To avoid binary redirection issues on Windows, use a temporary container path for Compose.

```sh
docker compose exec db pg_dump -U devstride -Fc -f /tmp/devstride.dump devstride
docker compose cp db:/tmp/devstride.dump ../devstride.private.dump
docker compose exec db createdb -U devstride stride_restore_check
docker compose exec db pg_restore --exit-on-error -U devstride -d stride_restore_check /tmp/devstride.dump
docker compose exec db psql -U devstride -d stride_restore_check -c "select count(*) from trackers"
```

Use a new database for each restore. Compare account, tracker, task and inbox counts and check the schema version. Verify access checks against a synthetic restored snapshot before relying on a recovery plan. Do not use recovered session tokens in a hosted recovery. Revoke sessions and reapply deletions since the snapshot.

## Retention and observability

Deletion removes the active account, its owned records and local code files. Individual task archival retains history for export. Verification and recovery codes stop working after 20 minutes. Expired token database rows are cleaned by the worker. Local outbox files can remain until replacement or deletion. User exports and independent backups persist until their operator removes them. No automated backup retention or offsite store is configured. Define deletion timelines and restore safeguards before a beta.

The optional local Compose worker sweeps at roughly 30-second intervals. Hosted Render runs only the web process with its event-driven sender. Set the Render Health Check Path and public HTTPS monitor to `/api/live`. Use `/api/health` for manual database checks. Monitor process restarts, errors, oldest pending send time, duplicate keys, API latency, connection use and storage. Do not log request bodies, cookies, passwords, code files or record contents. The health probe checks database connectivity and the account table. It does not prove worker health. If the browser cannot connect, check the terminal, port conflicts, APP_ORIGIN and the health URL before changing data.
