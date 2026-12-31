# DevStride

[Owner’s guide](OWNER_GUIDE.md) · [Website](https://devstride.hostless.app/)

Build a private plan, check whether the work fits and track what actually happened. One account can run multiple projects, study schedules and habits. Try a sample plan on the sign-in screen without registering. New accounts start with a goal picker. The earlier screenshots below use synthetic accounts.

## Your first timetable

1. Open **New tracker**. Choose Project, Blank tracker, Exam prep, DSA practice, Personal growth or another starter.
2. Enter the duration, start date, daily hours and a name. For example, choose 90 days, 3 hours and FinSight.
3. Set the first session to 12:00–14:00. Add a second session at 21:00–22:00. Give each a title or use the tracker name. Pick weekdays or custom days if needed.
4. Open **Review** and tap a session to change its time, date or title. Apply a change once, from this day forward or to the whole series. Resolve conflicts before creating the tracker.
5. In **Tasks**, open a session to change its time, add checklists or record a note. Mark it complete early or shift it after it ends. Use **Stopwatch** for measured time.
6. In **Notes**, save ideas with an optional reminder. In **Analytics**, choose a week and tap a day or a completion filter to inspect tasks. Calendar shows all trackers and date-specific notes.

Class routine repeats each class weekly from its first date. Exam routine places each paper once. Exam prep spreads syllabus items across study sessions before the subject's exam. Only scheduled days count toward activity. The goal is a target, so an extra session can take you above it.

Open the bell inbox → **Enable device alerts** → **Test notification**. Push needs HTTPS or localhost, a supported browser, permission and an active signed-in session. Optional task previews, Start, Snooze and Reschedule are described in the [mobile guide](OWNER_GUIDE.md#check-mobile-notifications). Keep an independent alarm for important appointments.

[Architecture](ARCHITECTURE.md) · [Edit the app](CONTRIBUTING.md) · [Product roadmap](ROADMAP.md) · [Checkpoints](CHANGELOG.md)

## Run on Windows x64

Double-click **Start-DevStride.cmd** in this folder. Keep the console open. After the API starts, open [DevStride](http://127.0.0.1:8080) and choose **Create a free account**. To stop, press Ctrl+C in the launcher window. The next run reuses your database.

A fresh checkout needs Python 3.12 on PATH, Node.js 24 including npm, and package registry access. If Python uses the Windows launcher, run `py -3.12 tools/windows/run.py` instead. The source download excludes machine-specific environments. Use `Start-DevStride.cmd --rebuild` from Command Prompt to update Python dependencies and recompile UI edits. Run `npm ci --prefix frontend` first if the npm lockfile changed.

The launcher installs an npm-distributed PostgreSQL 17 binary for Windows only. It creates an isolated, password-protected local cluster on loopback port 55438. Its data, generated credential and Python environment live under the ignored `.local/` directory. Keep this directory private and back it up before moving the workspace. Local Windows development uses the database named `postgres`. Compose uses a separate database named `devstride`. Do not run both launch options on port 8080 at once.

## Run with Docker Compose

1. Install Docker with Compose v2. Copy `.env.example` to `.env`. Use `Copy-Item .env.example .env` in PowerShell or `cp .env.example .env` in a POSIX shell.
2. Generate a random value using `python -c "import secrets; print(secrets.token_hex(32))"`. Set POSTGRES_PASSWORD in `.env` to that value. Use URL-safe characters only. Keep the file out of Git.
3. Run `docker compose up -d --build --wait`. Open [localhost](http://localhost:8080). Use this exact origin with the sample environment.
4. Check `docker compose ps` and `docker compose logs --tail 50 api worker` if needed. Stop with `docker compose down`. Keep the named database volume.

The API applies migrations before accepting requests. Web and worker wait for its database health probe. [Health](http://localhost:8080/api/health) and [OpenAPI schema](http://localhost:8080/api/openapi.json) are available through the web server. The interactive API docs use third-party static assets and may be blocked by the web server content security policy. Use the schema or the Vite development API for inspection.

## Verification and recovery on a development machine

Local development defaults to a file outbox. A local developer with filesystem access can read the 20-minute, single-use codes. Signup works immediately for local testing. In Settings request a verification code, then paste it into Verify email. For recovery choose Forgot password. In PowerShell, from the project root, read the latest local code for the requested flow. Only use this shortcut on your own single-user development machine.

```powershell
Get-ChildItem backend/outbox/*.verify | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | Get-Content
Get-ChildItem backend/outbox/*.reset | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | Get-Content
```

With Compose the outbox lives inside the API container. Use `docker compose exec api sh`, then `ls -t outbox` and read the corresponding file. An API container replacement can discard unsent codes. Request another if needed.

## Hosted account email

Codes are sent from a Gmail account. Turn on 2-Step Verification, create an [app password](https://myaccount.google.com/apppasswords) and set `MAIL_MODE=gmail`, `GMAIL_ADDRESS` and `GMAIL_APP_PASSWORD` in the Hostless runtime environment. Keep secrets out of Git, browser code, logs and screenshots. Keep the development outbox disabled on hosted instances. If mail is unavailable, the recovery form reports that it is temporarily unavailable.

Test delivery with your own inbox before setting `REQUIRE_EMAIL_VERIFICATION=true`. That setting restricts workspace access for **all** unverified accounts, including existing ones. Users can sign in and request a code on the verification screen. With the flag off, new users can verify later in Settings. Recovery accepts only the latest reset code. A successful password reset verifies the account and signs out all sessions.

Edit `backend/app/mail.py` to change email wording or the delivery provider. Recovery runs after the HTTP response to avoid disclosing whether an account exists. A stopped process can interrupt delivery. Users can request a new code. Open `/api/health/mail` to test the connection and sign-in without sending anything: `ok`, `off` (it lists the settings that are missing), `rejected` (wrong address or app password) or `unreachable`. DevStride stops at 400 emails a day because Gmail allows 500. Changing the Google password revokes the app password. The process-local rate limits reset on restart.

## Publish an update

On Windows, open a Git clone on `main`, save your edits and double-click
**Publish-DevStride.cmd**. Review the file list and type **PUBLISH** to send
the changes to the public test branch. The button waits for GitHub Actions,
pushes the same passing commit to main, then checks the Hostless release and
database. See the [Desktop publishing guide](OWNER_GUIDE.md#desktop-publishing)
for prerequisites, retries and limits. Saving files alone does not publish.

The [live app](https://devstride.hostless.app/) runs on Hostless with a separate Neon database. Hostless builds the root Dockerfile on pushes to `main`. Test changes on a separate branch and wait for [GitHub Actions](https://github.com/kaustubh369-web/DevStride/actions/workflows/ci.yml) before merging. The live site can deploy before checks on main finish.

For hosted uptime checks, use `/api/live` (GET or HEAD). It avoids touching Postgres. Use `/api/health` separately after deployment to verify the database. See [monitor setup](OWNER_GUIDE.md#free-uptime-monitoring).

See the [deployment and recovery guide](docs/OPERATIONS.md#automatic-deployment) for troubleshooting. Hosted email requires the configuration above. The hosted preview has no separate reminder worker. Review the [launch checklist](ROADMAP.md) before collecting real user data.

Built with AI-assisted coding and verification using Codex. Review changes and run the tests before publishing. No redistribution license has been selected.
