# DevStride owner's guide

[Open the website](https://devstride-yh2k.onrender.com/) · [Check the API and database](https://devstride-yh2k.onrender.com/api/health) · [GitHub](https://github.com/kaustubh369-web/DevStride)

## Start here

Use **Try a sample plan** on the sign-in screen to demonstrate the app without an account. Check a lesson, watch the count change and close the sample to reset it. For your own tracker, sign up, choose a goal and preview your schedule before saving.

- **Exams** — Add subjects, their exam dates and one lesson per line. Set hours per day and the date range. Add a final revision if needed. Use Calendar → Next exam and Edit plan to change dates. Check the rename list before saving an edit. If a replacement is new work, choose Treat changed names as new tasks. Historical and completed records are preserved. Check older duplicates manually.
- **Projects** — List the work, choose dates and preview. Change a card to Blocked and save the reason and next step. Click the reason to edit it. Owners are text labels. Trackers are private.
- **Habits and roadmaps** — Start with a week, then expand to inspect dates. Shorten or skip a conflict for one date. Check in from the habit tracker. Extend a long plan when you reach the end of its current schedule.
- **Drafts** — Wait for Draft saved before closing the tab. New tracker has one guided draft per account. Open Edit plan on the same tracker to resume a separate edit. Use Discard draft to start over. Save imported files and custom rule changes before leaving. Preview adjustments need confirmation.
- **Daily work** — Use Done or start a timer. Undo is brief. If switching tasks, review the running or paused timer first. Only whole minutes count. Quick add can hold an unassigned idea with a date. Plan catch-up previews available times before moving work.
- **Weekly review** — Pick a range in Analytics. Each bar starts on its displayed date. Completion counts work, while focused time requires a timer or manual log. Check overdue items, move missed sessions and add tomorrow's first task.
- **Phone** — Open the website in Chrome or Safari, then use the browser menu or Share → Add to Home Screen. You need a connection to use the workspace. Inbox alerts are optional, only while the tab is visible and only for that visit. There is no background push service.

## Check the services

| What to inspect | Where to look |
| --- | --- |
| Website, backend and release | [Render dashboard](https://dashboard.render.com/) → DevStride → Events, Logs and Metrics. The same service serves the compiled frontend and FastAPI. Compare the live commit with GitHub. |
| Database | [Neon console](https://console.neon.tech/) → project → monitoring, storage and usage. Check connection errors before changing configuration. |
| Tests and deployments | [GitHub Actions](https://github.com/kaustubh369-web/DevStride/actions) → Check DevStride → relevant commit → failed step. |
| Verification and password resets | [Brevo](https://app.brevo.com/) → transactional logs and sender status. Use only your verified inbox for test messages. Check spam and request the latest code. |
| Costs | Check each dashboard's usage, limits and billing. Keep Render on Free. Decline paid upgrades and add-ons. No custom domain, paid AI provider or payment gateway is required. Provider limits can change. |

Dashboard access uses your provider accounts. There is no public admin password or universal access to user workspaces. Enable two-factor authentication on the provider accounts. Never share an API key, reset code, database URL, private user export or unredacted log.

## Publish safely

1. Start with the current GitHub main branch. Make a feature branch. For local setup see [README](README.md) and [contributor instructions](CONTRIBUTING.md). Use an isolated local database and local mail mode.
2. Check your changes in a narrow phone window and a desktop browser. Run the tests in CONTRIBUTING. Inspect the diff, especially configuration. Do not commit .env, .local, dependencies, databases or personal plans.
3. Push the branch and open a pull request. Review the diff and wait for green checks. Merging into main automatically starts the release workflow. Render waits for the main checks to pass.
4. Match the Render live commit to GitHub. Open the health link and expect a status of ok. Open the sample in a private window and check a lesson. A sleeping free service can take a while to respond on the first visit.
5. If a release fails, inspect the failing workflow or Render event first. Fix forward or open a revert pull request for the faulty change. Confirm database compatibility before rolling back app code. Never drop tables to fix a deployment.

## Protect the data

The source folder contains the code and migrations. Production records stay in Neon. Account export in Settings is a private copy of that account. For a database backup, use a trusted PostgreSQL client and pg_dump in custom format with a securely configured connection. Keep backups encrypted outside GitHub. Test pg_restore into a separate empty database before relying on a backup. Review [operations](docs/OPERATIONS.md) before schema or infrastructure changes.

## Where changes belong

| Change | Start here |
| --- | --- |
| Mobile layout, colors, first visit | frontend/src/workspace.css, style.css and Account.tsx |
| Goal questions, defaults, templates | frontend/src/QuickStart.tsx, quickPlans.ts, guided.ts and seed/ |
| Calendar and work sessions | frontend/src/Calendar.tsx, Today.tsx, tasks.tsx and backend/app/services/planner.py |
| Drafts and accountability | frontend/src/useDrafts.ts, Analytics.tsx and backend/app/routes/work.py |
| Database and authentication | backend/app/models.py, backend/app/auth.py and Alembic revisions |
| Plan limits and future AI | Follow [architecture](ARCHITECTURE.md) and CONTRIBUTING. Keep paid features disabled until approved. |

For a future change, provide the GitHub link, the screen, steps to reproduce, expected result and device width. Use synthetic details in screenshots. Read [current limitations](ROADMAP.md) and [release checkpoints](CHANGELOG.md) first.
