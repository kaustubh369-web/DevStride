# Development checkpoints

## Privacy page

- Added a plain-language privacy page at /privacy/, linked from sign-in and Settings. Update it when the app stores something new or uses another service. No schema change.

## Account email through Mailjet

- Password reset and verification codes now go through Mailjet instead of Brevo. Email stays off until the sender and both Mailjet keys are set in Hostless. No schema change.

## Smoother study days

- Sessions last 30 days and renew when the app is opened, so regular users and their device alerts stay connected. Signing out and password resets still end them.
- Up next skips sessions that already ended. They join the needs-attention list, and new plans start tomorrow when today's first session would already be over.
- Catch-up adds at most two sessions or two hours a day and leaves classes and exam papers alone.
- Exam subjects share the daily hours evenly. A later exam date extends the plan.
- Added a link preview, long-term caching for built files, larger touch targets and hover styles that no longer stick on touchscreens. No schema change.

## Late-night tasks

- A single task that runs past midnight no longer stops you editing its timetable. It keeps its saved time, and repeating sessions still end by midnight. No schema change.

## Quicker rescheduling and phone layout

- Move and Reschedule open a quick window with the next free slot. The full editor is one tap away. Timetable suggestions avoid overnight hours, and one late task no longer breaks the search.
- The phone calendar shows a dot for each tracker and a task count. Today keeps missed work on one line so the schedule appears sooner.
- Trackers can be paused, archived and restored from a menu that also holds Delete. Paused trackers keep their tasks and history.
- Added tracker colours, a done-so-far count in Analytics, a shorter first screen, larger phone controls and consistent date ranges.
- Error messages name the task or field and say how to fix it. No schema change.

## Device alert connection

- Separate site permission from browser push registration. Reconnect without another permission prompt and explain blocked push services in Brave.
- Confirm the browser subscription matches the signed-in session before showing alerts as connected. Recover expired subscriptions and preserve working subscriptions during preference edits.

## Desktop publishing

- Added a Windows publish button with file review, private file exclusions and checks for newer GitHub changes.
- The button tests the candidate on the desktop-checks branch before updating main. A unique public release marker and health checks confirm the Hostless rollout.

## Mobile reminders

- Added a rate-limited device test, per-task notifications and opt-in lock-screen details. Device alerts request sound, vibration and continued visibility where supported.
- Added Start, Snooze 15 min and Reschedule, with the same controls in the inbox. Unanswered timetable sessions can trigger two more alerts at 15-minute intervals.
- Added tests for account boundaries, expired subscriptions, encrypted messages, device controls, repeat limits and browser action handling. No schema or paid service changes.

## Single-container hosting

- Open saved timetables when tasks load and keep the submit button disabled during the save. Added a regression test for slow inbox updates.
- Added a repository-root Dockerfile for one hosted React and FastAPI service with an external PostgreSQL database. The image serves compiled assets, runs migrations and starts one reminder scheduler. Local Compose and Render settings are unchanged.

## Idle database usage and uptime monitoring

- Added GET and HEAD at `/api/live` for network and process checks. Kept `/api/health` for explicit database diagnostics.
- Avoided anonymous session lookups and replaced 30-second hosted reminder scans with wake-ups after writes, upcoming notices, and occasional safety checks. A visible inbox refreshes when necessary, on return to the tab, and when opening the bell.
- Added tests for database connection counts, rescheduling, delivery, and an idle browser. No migration or paid provider is required.

## Gateway recovery

- Configured the Render HTTP health check at `/api/health` on the existing free service.
- Added a self-contained recovery screen for returning visitors after homepage 502, 503 or 504 responses. A short series of read-only checks offers a return to the workspace. The service worker does not cache account data.
- Added a browser regression test using a disposable local server and documented first-visit limits and recovery in the owner guide.

## Simpler tracker creation

- Replaced the five-step setup for common goals with a short form and a daily preview. Added exam dates by subject, pasted syllabuses, project milestones and daily time limits.
- Added a customizable 90-day option and direct preview for private plan imports. The advanced editor remains available. Existing trackers and stored history are unchanged.
- Added planner unit tests and browser flows for multiple exams and mobile project creation. No migration or paid provider is required.

## Account email

Added email delivery for signup, verification and recovery codes, an optional server-side verification requirement, inline verification and password reset feedback. Added PostgreSQL, simulated provider and browser coverage. Hosted email needs a verified sender and server-side credentials.

## Hosted preview and automatic updates

Connected the existing Render web service to GitHub. Pushes and merges to main trigger deployment after GitHub checks pass. Added release verification and troubleshooting steps to docs/OPERATIONS.md.

## 1 · Foundation

Added repository structure, PostgreSQL models, Compose database and API, migration and health probe. Fresh PostgreSQL 17 migration, schema comparison and health test passed. Container runtime unavailable locally.

## 2 · Account sessions and isolation

Cookie-based sessions, account settings, verification and reset codes, export and confirmed deletion. Three PostgreSQL tests passed, including revoked sessions and cross-user settings. Mail is local only and rate limits are per API process.

## 3 · Tracker builder and deterministic planning

Five editable built-ins and blank, JSON and private starts. Preview fingerprints prevent stale saves. Per-owner availability, exceptions, prerequisites, fixed slots and rolling 180-day chunks. Six API tests and TypeScript passed. Fixed events stay on their supplied dates. Review them before shifting. Continuation is explicit.

## 4 · Daily work and progress

Task editing, checklist reversal, milestone grouping, manual time conflict confirmation, date filters and calendar. Eight backend and three frontend tests passed. Archived and skipped tasks are excluded. Edits explicitly lock an occurrence. Moving a task uses the detail dialog.

## 5 · Project board and focus sessions

Added project lanes, review and problem journals, time confirmation and corrections. Ten API and three UI unit tests passed plus type checking. Sessions log measured whole minutes only. Owner names are labels, without invitations or collaboration.

## 6 · Reminder inbox and local verification

Worker and in-app reconciliation, snooze, quiet hours, digest and reviews. Twelve API tests passed. Synthetic PostgreSQL 17.10 run with 20 clients and 240 reads had zero failures, p50 165 ms and p95 281 ms. Two sweeps produced the same 200 sent rows. Restore verified counts. No external push or outbound mail.

## 7 · Responsive web app and local launch

Connected navigation, dashboards, templates, day/week/month views, light and dark themes. Built frontend and ran Chrome Playwright from signup through mobile logout. Mobile dashboard axe scan passed after contrast and label fixes. Windows launcher served the compiled app and health probe. Compose and CI are supplied but not executed on this machine.

## 8 · Configurable entitlements and future integrations

Beta remains free with multiple trackers. Added server checks, additive subscription migration, provider-independent event handling and a draft-only AI protocol. Thirteen backend tests passed, including a synthetic signed fixture checking forgery, replay, stale events, cancellation and recovery. No checkout, real webhook verifier, public endpoint or AI provider.


## Local release verification

Four regression tests added after phase 8. Manual tasks now carry into templates without notes or completion data. Preview IDs also work for imported rules without explicit IDs. Fixed handling of empty DELETE requests and time-of-day deadlines. Formatted source and separated shared validation into app/schemas.py. Clean Git archive passed 17 API tests, three Vitest cases, production build and Playwright. See docs/VERIFICATION.md for limitations.

## Workspace 1 · Separate projects, events and missed sessions

Projects defaults to active project trackers. Recurrences fold together and calendar events no longer earn progress or start timers. Missed sessions appear independently of due dates. Checked 12 frontend and 22 API tests.

## Workspace 2 · Make Today actionable and recover missed sessions

Today highlights the next task and missed work. Daily.tsx handles quick add, capture, skip and one-session moves. The account-scoped slot endpoint reuses the planner within the next 180 days. Added short-lived undo for moves and status changes. Verified with 23 backend tests, 12 unit tests and browser flows for exams, projects and recovery.

## Workspace 3 · Restore guided editing and tailor tracker views

Edit guided plans with the original questions. Preserve lesson identity across deadline changes and retain manual tasks. Customize rest dates and roadmap minutes, resume a new draft during the session, drag project cards or use status controls. See upcoming exams, habit check-ins and a week of recurring tasks. Advanced and imported plans may require the full editor. 14 unit checks and three browser journeys passed.

## Workspace 4 · Keep navigation and calendar context across reloads

The route hook stores the view and tracker ID in the hash. Each history entry remembers calendar date and mode. Mobile adds a navigation bar, weekly agenda and project status filters. Advanced management moves under More actions. Preview lists changed rule dates. Navigation, timer resume, mobile width and automated accessibility checks passed along with 15 unit tests.

## Workspace 5 · Separate focus from completion and expand workspace search

Analytics explains weighted completion, supports dated manual logs and separates timer records from manual time. Finder searches notes, problems, checklists and plans. Settings previews a sample reminder and the inbox lists upcoming reminders. Session finish offers optional task completion. Verified 23 backend tests including manual log isolation, 15 unit tests and 3 browser journeys including correction.

## Workspace 6 · Introduce a sample week and a simpler first visit

Sign-in now offers an interactive sample without registration. New accounts start with a goal picker. The Templates page has an editable exam week. Quick add respects future start dates. Verified all six browser journeys on synthetic data, including mobile status filters, draft recovery, note search, both themes and automated accessibility checks. TypeScript, production build, 15 unit tests, PostgreSQL schema checks and 23 API tests passed. Email tests used a local outbox.

## Usability 1 · Preserve lessons, deadlines, timers and captured tasks

Guided edits reserve exact matches before previewing renames. Linked deadlines follow the exam, keeping original dates in history. Replanning excludes past slots. Timer switches and capture conversion commit atomically. Verified 25 backend tests, 16 unit tests and a browser regression for all three actions. Earlier duplicates are retained for owner review.

## Usability 2 · Shorten Today and preview missed work together

Today shows Done with Undo, one urgent item and a batch catch-up preview for up to 12 available tasks. Changes are confirmed in a transaction. Quick capture accepts dates and reports the save destination. Passed 26 backend tests, 16 unit tests and both new browser journeys.

## Usability 3 · Preview routines by week and tailor each tracker

Show a single habit check-in, upcoming exams, course progress, problem reviews and roadmap phases. Shorten or skip individual recurring conflicts. Optional revision for exams. Verified 27 backend and 16 frontend tests with four browser journeys, including a 180-day habit. Changes to one occurrence do not modify its rule.

## Usability 4 · Make mobile tracker navigation, exams and project blockers visible

Tracker tabs wrap on phones. Jump to the nearest exam. Capture blockers directly on a project card and keep schedule details expandable in the editor. 16 unit tests and seven browser walks passed including 360px and 390px layouts. A blocker is optional.

## Usability 5 · Restore guided drafts and chart the selected date range

Autosave one new guided plan and separate editable tracker drafts, with explicit discard, timestamps and stale-write checks. Chart daily or weekly totals with session counts and direct rescheduling. Verified 28 API tests, 17 unit tests and seven browser journeys, including mobile refresh and discard. Advanced rule edits and imported files remain session-only.

## Usability 6 · Improve first visits, installation, offline recovery and owner handoff

Show sample before sign-in, carry a chosen goal through signup, support visible-tab alerts and provide an offline retry screen without storing account responses. Added install icons and a public-safe owner guide. Local release checks passed 28 backend tests with schema checks, 17 frontend tests and 12 Chromium journeys at phone and desktop widths including accessibility scans. No physical-device or background push claim.

## Timetable 1 · Schedule split sessions and protect tracker deletion

A timetable reserves user-selected blocks on calendar dates for 1–366 days, checks competing trackers and refuses conflicting saves. Tracker deletion requires a current revision, explicit confirmation and no running timer. 29 PostgreSQL tests passed including 90 days with two sessions, a full year, conflicting times and two accounts. Limit 3,000 sessions.

## Timetable 2 · Replace rule forms with editable timetables and three tracker tabs

Plan, Timetable and Review support split sessions and weekly class or dated exam schedules. Edit an occurrence, future sessions or all, with undo. Tasks, Notes and Analytics remain in trackers. Simplified settings, removed all import and export controls, added stopwatch and safe deletion. 19 unit tests passed. Nine initial browser journeys passed and the two label regressions passed on rerun. Previous records remain in the database.

## Timetable 3 · Add quick calendar notes and session-bound device reminders

Calendar and tracker notes can include a reminder time. An additive migration stores browser subscriptions and the server-generated signing key. Push is opt-in and signed-out sessions lose access. 30 API tests with simulated push, 19 client unit tests and four browser journeys passed. Free-host sleep can delay or prevent alerts. No push messages were sent to real devices in testing.

## Timetable 4 · Make weekly activity interactive and document the free timetable release

Monday–Sunday reports separate planned minutes, completed sessions and actual logged time. Session filters and bars open the underlying tasks. Added session-end actions, a simple overnight mute, first-day recurrence and rest-day fixes, and updated the owner guide. Release checks passed 31 API tests including real push encoding with mocked transport, 20 unit tests and 13 browser journeys. No paid or AI features enabled.
