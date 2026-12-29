# Product roadmap

## Planner reliability release

Guided setup autosaves and separates edits per tracker. Today supports direct completion and catch-up previews. Habit check-ins, weekly previews, explicit exam dates, blocker notes, full-range charts and the visitor sample are available. See [Owner’s guide](OWNER_GUIDE.md).

## Daily workspace release

The six delivery checkpoints cover task visibility and progress, Today and catch-up, guided editing and tracker views, mobile calendars and navigation, time tracking and search, and the public demo and first visit. Check CHANGELOG for the per-phase verification record.

## Available features

- Private accounts, Argon2id password hashes, expiring sessions, local verification and recovery, account export and confirmed deletion.
- Short forms for exams, projects, learning, coding practice, habits and a customizable 90-day roadmap. Private JSON plans open directly in the day-by-day preview.
- Guided blank, built-in, private and JSON starts. Multiple editable trackers, duplicates, pause, archive and opt-in Today aggregation.
- Inclusive dates, a rolling preview, recurring and one-off tasks, prerequisite ordering, exceptions, capacity checks and visible unscheduled items.
- Calendar, task details, checklist progress, milestones, time logs, notes, quick capture, project lanes, individual DSA practice and weekly review.
- Settings, light and dark themes, inbox, snooze, quiet hours, worker, local launcher, containers, tests and GitHub Actions configuration.
- Server plan rules, offline subscription event tests and an AI draft interface without a provider.

## Limits to address during personal testing

- A tracker has one main availability window and one optional quiet interval. Use explicit fixed tasks for separate blocks. Manual task moves check collisions but can intentionally fall outside automatic working hours or budget. Cross-timezone Today uses the stored study date. Test ambiguous daylight saving transitions before relying on them.
- Plans generate in explicit chunks of up to 180 days, with 750 rules and 3,000 new occurrences per preview. The browser pages through all current records on refresh. Measure larger histories and move to windowed query caching before expanding usage. After editing a long plan, review and extend future chunks again. Completed and individually locked records remain available.
- Template duplication copies rules, including manual quick-add tasks. A recurring occurrence's private notes, checklist completion and local adjustments stay with the original. Milestones are grouping labels. Project owners are text labels. Collaboration is deferred.
- The timer saves whole measured minutes. A forgotten running timer can overstate focus until corrected. Use the log correction control. Weekly review does not automatically move outstanding tasks.
- Inbox reminders support optional browser notices during the current visible visit. Up to 100 recent inbox entries are shown, unread first. Jobs use database transactions and subsequent sweeps for recovery. A failed transaction has no dedicated dead-letter queue. Add failure tracking and bounded external retries before enabling push.
- The web manifest is included. Offline access, a push service worker, calendar sync, CSV, full account restore from JSON, calendar drag-and-drop, advanced editor draft recovery, multiple simultaneous availability windows and automatic workload splitting remain future work.

## Before a hosted beta

- Recheck free host limits and the selected region before expanding the beta. Use HTTPS, secure cookies, restricted app and migration roles and protected secrets. Configure trusted proxy handling, shared rate limits and a real verification and recovery channel.
- Run Compose and CI in the target environment, validate migrations and restoration, monitor latency and worker lag under mixed read/write and login traffic, and review privacy and retention requirements. Run manual keyboard, screen-reader and device checks.
- Invite a small group only with approval. Collect feedback on missed reminders, ease of setup and repeated usage. No users, revenue or commercial readiness are claimed.

## Future integrations

Decide packages and prices after validation. Choose a regional provider, use hosted checkout and portal, verify signatures against the raw request using its SDK, handle retries and out-of-order events and reconcile provider state. Use sandbox-only tests first. Require approval for live billing.

For AI, request consent, cap cost and usage, minimize the input, validate the returned Plan and run the ordinary preview. Keep final creation under user control. Never send private notes or export data automatically.
