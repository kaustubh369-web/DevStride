# Development checkpoints

## Simpler tracker creation

- Replaced the five-step setup for common goals with a short form and a daily preview. Added exam dates by subject, pasted syllabuses, project milestones and daily time limits.
- Added a customizable 90-day option and direct preview for private plan imports. The advanced editor remains available. Existing trackers and stored history are unchanged.
- Added planner unit tests and browser flows for multiple exams and mobile project creation. No migration or paid provider is required.

## Account email

Added Brevo delivery for signup, verification and recovery codes, an optional server-side verification requirement, inline verification and password reset feedback. Added PostgreSQL, simulated provider and browser coverage. Hosted email needs a verified sender and server-side credentials.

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
