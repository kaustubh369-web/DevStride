# DevStride owner's guide

[Open the website](https://devstride-yh2k.onrender.com/) · [Check the API and database](https://devstride-yh2k.onrender.com/api/health) · [GitHub](https://github.com/kaustubh369-web/DevStride)

## Start here

The [live site](https://devstride-yh2k.onrender.com/) uses Render for both the app and its API. Neon holds the actual records. The GitHub repository and your download contain code, documentation and migrations. Keep the database, backups and credentials private.

### Set up a real week

- Open **New tracker → Project**. Enter 90 days, a start date, 3 hours and a project name. Choose 12:00 to 14:00 and 21:00 to 22:00. Review shows one week at a time.
- Use **Class routine** for weekly meetings and **Exam routine** for individual papers. **Exam prep** takes a subject, its date and an optional syllabus with one item per line. **Blank tracker** lets you choose the activities. DSA adds a problem log. The 90-day starter is optional.
- Tap a preview session to edit it. You can apply the edit on one date, from that date forward or everywhere. Check **Undo edit** before saving. The daily goal is a comparison. Scheduled times determine your actual timetable.
- The **Tasks** tab lets you step through dates. Open a task to change the time or checklist. Finish early by marking it done. If you missed it, choose **Shift time**. Use **Stopwatch** for measured time. Stopping does not automatically mark the task complete. Only whole active minutes are logged.
- Open **Notes** to write a tracker note. In **Calendar**, choose a date and **Add note** to set a timed reminder. The bell inbox has **Enable device alerts** on compatible browsers. Allow notifications only on your own device. Signing out removes its subscription. The server may sleep, so important deadlines need a separate alarm.
- In **Analytics** use the arrows for previous and next weeks. The ring counts completed sessions. Tap a bar for the day. Planned and completed minutes come from schedules, while logged minutes come from the stopwatch or manual entries.
- **Edit timetable** keeps completed, individually edited and logged sessions. Wait for Draft saved before leaving the form. **Delete tracker** asks for confirmation and permanently removes the tracker and its linked tasks, notes and logs. Finish any active stopwatch first. **Settings → Delete account** requires the password and a typed confirmation.
- To install on a phone use the browser menu or Share → Add to Home Screen. Reconnect if offline. No user records are stored in the service worker cache.

## Check the services

| What to inspect | Where to look |
| --- | --- |
| Website, backend and release | [Render dashboard](https://dashboard.render.com/) → DevStride → Events, Logs and Metrics. The same service serves the compiled frontend and FastAPI. Compare the live commit with GitHub. |
| Database | [Neon console](https://console.neon.tech/) → project → monitoring, storage and usage. Check connection errors before changing configuration. |
| Tests and deployments | [GitHub Actions](https://github.com/kaustubh369-web/DevStride/actions) → Check DevStride → relevant commit → failed step. |
| Verification and password resets | [Brevo](https://app.brevo.com/) → transactional logs and sender status. Use only your verified inbox for test messages. Check spam and request the latest code. |
| Costs | Check each dashboard's usage, limits and billing. Keep Render on Free. Decline paid upgrades and add-ons. No custom domain, paid AI provider or payment gateway is required. Provider limits can change. |

Dashboard access uses your provider accounts. There is no public admin password or universal access to user workspaces. Enable two-factor authentication on the provider accounts. Never share an API key, reset code, database URL, private user export or unredacted log.

## If the demo shows Bad Gateway

1. Check [the homepage](https://devstride-yh2k.onrender.com/) and [API health](https://devstride-yh2k.onrender.com/api/health). The [free Render service](https://render.com/docs/free) sleeps after 15 idle minutes. Give it about a minute on the next visit. The health page should report ok.
2. If both still return 502, record the time, time zone and Render request ID. Check [Render status](https://status.render.com/), then DevStride → Events and Logs. A shutdown followed by no startup after a real visit suggests the request never reached the web process. A Python exception or database error needs separate investigation.
3. Check that GitHub main is the tested revision. If it is, use Manual Deploy → Deploy latest commit and wait for Live. Recheck both URLs and try a sample task. If the failure repeats after idle, share the request ID and timestamps with Render support. Avoid posting raw logs publicly.
4. Keep Settings → Health Check Path set to `/api/live`. This checks the web process without opening a database connection. It cannot guarantee wake-up. An always-on instance avoids free-tier idle shutdown and requires separate spending approval.

On supported browsers that already installed the current service worker, a homepage gateway error opens a temporary sample checklist. It checks health up to five times, then stops. No checkmarks are synced. A fresh browser can still see Render's error before any app code loads. Before a presentation, visit the site a few minutes early and verify the sample works.

## Free uptime monitoring

Use one HTTPS monitor for [the lightweight probe](https://devstride-yh2k.onrender.com/api/live). On UptimeRobot Free select HTTP(S), the five-minute interval, and your own email for down and recovery alerts. Use GET or HEAD with no credentials. Check its history after deployment and watch for recurring 502 responses. Pause the monitor there if you retire the service. Do not send regular probes to `/api/health`, which opens a Neon connection.

A green probe means the app process can answer. If login fails, check [the database separately](https://devstride-yh2k.onrender.com/api/health) and look at Neon usage. Routine anonymous visits do not query accounts. The reminder scheduler starts on boot, wakes after edits and when work is due, and occasionally rescans. A busy application can still exhaust the free allowances.

Review Render workspace hours and Neon project compute each month, especially if adding another service. An active monitor can keep this instance running for most of the month. Avoid automatic paid overages or plan upgrades. For current limits see [Render Free](https://render.com/docs/free) and [Neon plans](https://neon.com/docs/introduction/plans).

## Publish safely

1. Start with the current GitHub main branch. Make a feature branch. For local setup see [README](README.md) and [contributor instructions](CONTRIBUTING.md). Use an isolated local database and local mail mode.
2. Check your changes in a narrow phone window and a desktop browser. Run the tests in CONTRIBUTING. Inspect the diff, especially configuration. Do not commit .env, .local, dependencies, databases or personal plans.
3. Push the branch and open a pull request. Review the diff and wait for green checks. Merging into main automatically starts the release workflow. Render waits for the main checks to pass.
4. Match the Render live commit to GitHub. Open the health link and expect a status of ok. Open the sample in a private window and check a lesson. A sleeping free service can take a while to respond on the first visit.
5. If a release fails, inspect the failing workflow or Render event first. Fix forward or open a revert pull request for the faulty change. Confirm database compatibility before rolling back app code. Never drop tables to fix a deployment.

## Protect the data

The source folder contains the code and migrations. Production records stay in Neon. There is no student-facing file import or export. Keep the private browser push signing key in the database backup. For a database backup, use a trusted PostgreSQL client and pg_dump in custom format with a securely configured connection. Keep backups encrypted outside GitHub. Test pg_restore into a separate empty database before relying on a backup. Review [operations](docs/OPERATIONS.md) before schema or infrastructure changes.

## Where changes belong

| Change | Start here |
| --- | --- |
| Mobile layout, colors, first visit | frontend/src/workspace.css, style.css and Account.tsx |
| Goal questions, defaults, templates | frontend/src/QuickStart.tsx, quickPlans.ts, Builder.tsx and timetable.ts |
| Calendar and work sessions | frontend/src/Calendar.tsx, Today.tsx, tasks.tsx and backend/app/services/planner.py |
| Drafts and accountability | frontend/src/useDrafts.ts, Analytics.tsx and backend/app/routes/work.py |
| Database and authentication | backend/app/models.py, backend/app/auth.py and Alembic revisions |
| Plan limits and future AI | Follow [architecture](ARCHITECTURE.md) and CONTRIBUTING. Keep paid features disabled until approved. |

For a future change, provide the GitHub link, the screen, steps to reproduce, expected result and device width. Use synthetic details in screenshots. Read [current limitations](ROADMAP.md) and [release checkpoints](CHANGELOG.md) first.
