# DevStride

[Owner’s guide](OWNER_GUIDE.md) · [Website](https://devstride-yh2k.onrender.com/)

Build a private plan, check whether the work fits and track what actually happened. One account can run multiple projects, study schedules and habits. Try a sample plan on the sign-in screen without registering. New accounts start with a goal picker. The earlier screenshots below use synthetic accounts.

## Using the workspace

- Choose Exam prep, enter each subject, its exam date and one lesson per line. Adjust hours, days off and the start time. Review the dates and save. Edit plan reopens compatible guided setups. Advanced schedules keep the full rule editor.
- Open Today to start work or recover missed sessions. Reschedule checks the next free slot or searches from a chosen date. Undo is available briefly after a move or a status change. Quick add saves to a named tracker or to Quick capture for sorting later.
- Projects opens project trackers by default. Choose All active trackers to include other goals. On mobile use status tabs. On desktop drag a card or change its status. Use Calendar to see every occurrence of a routine.
- Analytics separates completed tasks from logged focus. Use Log focus time for a forgotten session. Timer corrections cannot exceed measured time. Reminders are visible inside the open app. Settings has a sample reminder.
- Search with Ctrl+K or Cmd+K. Guided forms save one new draft and separate edits per tracker on your account. Wait for Draft saved before leaving. Use Templates for reusable private plans and an editable exam example.

![DevStride Today dashboard with synthetic data](docs/dashboard.png)

[Mobile screenshot](docs/mobile.png) · [Architecture](ARCHITECTURE.md) · [Edit the app](CONTRIBUTING.md) · [Release scope](ROADMAP.md) · [Verification](docs/VERIFICATION.md) · [Checkpoints](CHANGELOG.md)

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

## Try the workflow

1. Choose **New tracker** or **Templates**. For **Exam prep**, enter a subject, its exam date and a syllabus with one lesson per line. Add more subjects as needed. For **Project**, name your project and paste a task list. Add milestones only if you need intermediate deadlines.
2. Check the dates and daily hours. Each line gets a session of up to one hour by default. Change this under **Options**. Daily hours are a cap. Exam prep skips exam days, adds all-day exam events and defaults the end date to the last exam. Project tasks follow deadline order, then list order. A **90-day roadmap** repeats your chosen activities and divides daily time evenly. For a detailed private timetable choose **Import a plan (.json)** and select an exported plan such as [this example](seed/example.json). Keep private plans out of Git. Full account backups use a different format.
3. Select **Preview plan**, review work by day and choose **Create tracker**. Imports open the preview directly. If a day is already full, review unscheduled items before saving. **Advanced edit** opens the detailed editor for checklists, prerequisites, custom times, overnight hours and reminders. **Blank tracker · Advanced** starts there. For long plans, **Plan next dates** adds up to 180 days.
4. On **Today**, check a task or open its title for the checklist and details. Use the play icon to start a focus session. Pause and resume across reloads. After at least one full minute, log up to the measured active time. The timer counts past the target until paused or logged.
5. Open a tracker to see milestones, notes, the project board, DSA records and reviews. **Edit plan** controls generation rules. Individual task edits lock that occurrence. **Save template** captures the reusable plan. **Duplicate** starts a fresh preview.
6. Use **Settings** for account preferences, in-app reminders, full JSON export, logout or permanent deletion. Ctrl+K searches trackers and tasks. Open the bell for the reminder inbox.

## Verification and recovery on a development machine

Local development defaults to a file outbox. A local developer with filesystem access can read the 20-minute, single-use codes. Signup works immediately for local testing. In Settings request a verification code, then paste it into Verify email. For recovery choose Forgot password. In PowerShell, from the project root, read the latest local code for the requested flow. Only use this shortcut on your own single-user development machine.

```powershell
Get-ChildItem backend/outbox/*.verify | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | Get-Content
Get-ChildItem backend/outbox/*.reset | Sort-Object LastWriteTime -Descending | Select-Object -First 1 | Get-Content
```

With Compose the outbox lives inside the API container. Use `docker compose exec api sh`, then `ls -t outbox` and read the corresponding file. An API container replacement can discard unsent codes. Request another if needed.

## Hosted account email

Verify a sender in [Brevo](https://app.brevo.com/) and set `MAIL_MODE=brevo`, `MAIL_FROM` (the verified sender address) and `BREVO_API_KEY` (a dedicated API key) in the Render web service environment. Keep secrets out of Git, browser code, logs and screenshots. Render disables the development outbox. If mail is unavailable, the recovery form reports that it is temporarily unavailable.

Test delivery with your own inbox before setting `REQUIRE_EMAIL_VERIFICATION=true`. That setting restricts workspace access for **all** unverified accounts, including existing ones. Users can sign in and request a code on the verification screen. With the flag off, new users can verify later in Settings. Recovery accepts only the latest reset code. A successful password reset verifies the account and signs out all sessions.

Edit `backend/app/mail.py` to change email wording or the delivery provider. Recovery runs after the HTTP response to avoid disclosing whether an account exists. A stopped process can interrupt delivery. Users can request a new code. Monitor transactional delivery in Brevo and the service logs for status codes. The process-local rate limits reset on restart.

## Publish an update

The [hosted preview](https://devstride-yh2k.onrender.com) runs on Render with a separate Neon database. Push or merge to `main` to publish. [GitHub Actions](https://github.com/kaustubh369-web/DevStride/actions/workflows/ci.yml) runs the tests first. Render deploys automatically once the checks pass. Work on a separate branch to test changes without publishing them.

See the [deployment and recovery guide](docs/OPERATIONS.md#automatic-deployment) for troubleshooting. Hosted email requires the configuration above. The hosted preview has no separate reminder worker. Review the [launch checklist](ROADMAP.md) before collecting real user data.

Built with AI-assisted coding and verification using Codex. Review changes and run the tests before publishing. No redistribution license has been selected.
