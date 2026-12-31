# DevStride owner's guide

[Open the website](https://devstride.hostless.app/) · [Check the API and database](https://devstride.hostless.app/api/health) · [GitHub](https://github.com/kaustubh369-web/DevStride)

## Start here

The [live site](https://devstride.hostless.app/) uses Hostless for the web app and API. Sign in again at this address, reinstall any home screen shortcut and re-enable device alerts. Sessions and notification permissions are specific to each site. Neon holds the actual records. The GitHub repository and your download contain code, documentation and migrations. Keep the database, backups and credentials private.

### Set up a real week

- Open **New tracker → Project**. Enter 90 days, a start date, 3 hours and a project name. Choose 12:00 to 14:00 and 21:00 to 22:00. Review shows one week at a time.
- Use **Class routine** for weekly meetings and **Exam routine** for individual papers. **Exam prep** takes a subject, its date and an optional syllabus with one item per line. **Blank tracker** lets you choose the activities. DSA adds a problem log. The 90-day starter is optional.
- Tap a preview session to edit it. You can apply the edit on one date, from that date forward or everywhere. Check **Undo edit** before saving. The daily goal is a comparison. Scheduled times determine your actual timetable.
- The **Tasks** tab lets you step through dates. Open a task to change the time or checklist. Finish early by marking it done. If you missed it, choose **Shift time**. Use **Stopwatch** for measured time. Stopping does not automatically mark the task complete. Only whole active minutes are logged.
- Open **Notes** to write a tracker note. In **Calendar**, choose a date and **Add note** to set a timed reminder. The bell inbox has **Enable device alerts** on compatible browsers. Allow notifications only on your own device. Signing out removes its subscription. Reminders can be delayed, so important deadlines need a separate alarm.
- In **Analytics** use the arrows for previous and next weeks. The ring counts completed sessions. Tap a bar for the day. Planned and completed minutes come from schedules, while logged minutes come from the stopwatch or manual entries.
- **Edit timetable** keeps completed, individually edited and logged sessions. Wait for Draft saved before leaving the form. **Delete tracker** asks for confirmation and permanently removes the tracker and its linked tasks, notes and logs. Finish any active stopwatch first. **Settings → Delete account** requires the password and a typed confirmation.
- To install on a phone use the browser menu or Share → Add to Home Screen. Reconnect if offline. No user records are stored in the service worker cache.

## Check mobile notifications

If the inbox shows **Permission allowed · Disconnected**, select **Connect device**.
If Brave cannot register for push, check **Use Google services for push messaging** under
Settings → Privacy and security. This browser-wide choice is optional. If you enable it,
relaunch Brave and connect again. The bell inbox works without background push.
If the site shows **Blocked**, change its notification permission in site settings first.

1. Sign in on the device. On iPhone with iOS 16.4 or later use Safari → Share → Add to Home Screen, then launch from that icon. On Android use Chrome or the installed web app.
2. Open the bell → **Enable device alerts** and allow notifications. Tap **Test notification**. This sends a real test only to that signed-in browser, up to three times per minute. Provider acceptance does not confirm that the phone displayed or sounded the alert.
3. Turn on **Show task names and times on my lock screen** only on a private device. Calendar note text stays in the inbox. If the alert was silent, check notification permissions, sound, volume and Focus or Do Not Disturb. Phone settings control persistence. Web Push cannot force a repeating ringtone or pin an alert.
4. Under Settings, check timetable reminders, lead time and overnight mute. Schedule a session for a few minutes ahead, close the app and lock the phone. Check the start reminder, then try **Snooze 15 min**. Tap an alert to open its inbox entry if buttons are missing.
5. **Start** opens the focus timer. If another timer is running, review it in the app. **Reschedule** opens a quick window that suggests a free time. Nothing moves until you confirm. An unattended session gets a check-in when it ends and up to two follow-ups, 15 minutes apart. Read or dismiss it in the inbox to stop follow-ups. Swiping the system banner away alone does not acknowledge it.

A session lasts 30 days and renews whenever the app is opened, so regular users stay signed in with alerts on. Signing out, resetting the password or staying away for 30 days ends it. Enable alerts again from the bell after signing back in. Do not collect subscription URLs or keys in support screenshots.

## Check the services

| What to inspect | Where to look |
| --- | --- |
| Website, backend and release | [Hostless deployments](https://hostless.cloud/apps/devstride/deployments) → latest build, logs and app metrics. The same service serves the compiled frontend and FastAPI. Compare the live commit with GitHub. |
| Database | [Neon console](https://console.neon.tech/) → project → monitoring, storage and usage. Check connection errors before changing configuration. |
| Tests and deployments | [GitHub Actions](https://github.com/kaustubh369-web/DevStride/actions) → Check DevStride → relevant commit → failed step. |
| Verification and password resets | [Mail check](https://devstride.hostless.app/api/health/mail) and the sending Gmail account's Sent folder. Email is disabled until the Gmail address and app password are configured in Hostless. Use only your verified inbox for test messages. Check spam and request the latest code. |
| Costs | Check each dashboard's usage, limits and billing. Keep Hostless on one free instance and Neon on Free. Decline paid upgrades and add-ons. No custom domain, paid AI provider or payment gateway is required. Provider limits can change. |

Dashboard access uses your provider accounts. There is no public admin password or universal access to user workspaces. Enable two-factor authentication on the provider accounts. Never share an API key, reset code, database URL, private user export or unredacted log.

## If the demo shows Bad Gateway

1. Open [the homepage](https://devstride.hostless.app/) and [the web process check](https://devstride.hostless.app/api/live). If both fail, record the timestamp and request ID. Check the latest deployment, port 8000 and memory usage in Hostless.
2. If the web process responds but [database health](https://devstride.hostless.app/api/health) fails, check Neon usage, connectivity and the migration logs. Keep the database URL private.
3. Compare the deployed revision with the last successful GitHub build. Redeploy a known compatible revision if needed. Never undo a deployment by deleting records.
4. If Hostless is unavailable for an extended period, verify the [previous Render site](https://devstride-yh2k.onrender.com/) before changing the portfolio's DevStride demo in content.js. Render can sleep on its free plan. Avoid running two reminder senders long term.

On supported browsers that already installed the current service worker, a homepage gateway error opens a temporary sample checklist. It checks health up to five times, then stops. No checkmarks are synced. A fresh browser can still see a gateway error before any app code loads. Before a presentation, visit the site a few minutes early and verify the sample works.

## Free uptime monitoring

Use one HTTPS monitor for [the lightweight probe](https://devstride.hostless.app/api/live). On UptimeRobot Free select HTTP(S), the five-minute interval, and your own email for down and recovery alerts. Use GET or HEAD with no credentials. Check its history after deployment and watch for recurring 502 responses. Pause the monitor there if you retire the service. Do not send regular probes to `/api/health`, which opens a Neon connection.

A green probe means the app process can answer. If login fails, check [the database separately](https://devstride.hostless.app/api/health) and look at Neon usage. Routine anonymous visits do not query accounts. The reminder scheduler starts on boot, wakes after edits and when work is due, and occasionally rescans. A busy application can still exhaust the free allowances.

Check Hostless usage and Neon compute each month. Keep the free plans. Health checks detect some outages, and no check guarantees continuous uptime.

## Desktop publishing

Use Git for Windows and Node.js 24 with GitHub access. The button uses the existing
free GitHub Actions workflow and the existing Hostless app. It needs internet access.
Never enter a token into the script. Use Git Credential Manager if Git asks you to sign in.

1. Edit the connected folder in VS Code on `main`. Save files, review the diff in Source Control and leave the changes unstaged. Keep credentials and personal data outside this folder. OneDrive can sync ignored files too.
2. Double-click **Publish-DevStride.cmd**. Review every file, including new files and deletions. Type **PUBLISH** only when everything is safe to make public. Anything else cancels. Use `Publish-DevStride.cmd --check` in Command Prompt for a preview without publishing.
3. The button commits locally and sends the changes to the public `desktop-checks` branch. It waits for the matching [test run](https://github.com/kaustubh369-web/DevStride/actions/workflows/ci.yml) covering PostgreSQL, the API, frontend, browser tests and containers. Keep the window open and avoid editing until it finishes.
4. Only a passing commit goes to `main` through the button. Hostless builds the root Dockerfile on push. The button checks the unique release file, homepage, process and database. Allow several minutes. Ordinary pushes or merges to main bypass this button's checks.

**If something stops**

- Failed tests leave the commit on the test branch and local main. Fix the error, save and click again. For a network timeout, rerun the button to resume. If a failed check was temporary, rerun it in GitHub Actions first. Never force-push.
- If GitHub main has moved, save your work and reconcile it in VS Code before retrying. The button stops on an unfamiliar local commit, staged work or a different remote. Use the pull request process below for workflow changes and independent commits.
- If main was updated but the live check timed out, inspect [Hostless deployments](https://hostless.cloud/apps/devstride/deployments). Compare the deployed commit with GitHub and run `Publish-DevStride.cmd --verify` from Command Prompt. This only checks the current release. A green home page alone cannot confirm an update.
- The button skips local screenshots in `docs/media`, START-HERE.txt, private plans, environment files and local database directories. Its safety checks cannot detect every secret. Review content before publishing.

To test the publisher itself, run `node --test tools/windows/publish.test.mjs` in this folder.

## Publish safely

1. Start with the current GitHub main branch. Make a feature branch. For local setup see [README](README.md) and [contributor instructions](CONTRIBUTING.md). Use an isolated local database and local mail mode.
2. Check your changes in a narrow phone window and a desktop browser. Run the tests in CONTRIBUTING. Inspect the diff, especially configuration. Do not commit .env, .local, dependencies, databases or personal plans.
3. Push the branch and open a pull request. Wait for green checks before merging because Hostless deploys on pushes to main.
4. Match the Hostless live commit to GitHub. Open the health link and expect a status of ok. Open the sample in a private window and check a lesson.
5. If a release fails, inspect the failing workflow or Hostless deployment first. Fix forward or open a revert pull request for the faulty change. Confirm database compatibility before rolling back app code. Never drop tables to fix a deployment.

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
