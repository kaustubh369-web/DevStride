# DevStride architecture

```mermaid
flowchart LR
  UI[React + TypeScript] --> Web[Same-origin web server]
  Web --> API[FastAPI]
  API --> Services[Domain services]
  Services --> DB[(PostgreSQL)]
  API --> DB
  Worker[Reminder worker] --> DB
  API --> Mail[Local development outbox]
```

### Tracker creation

Builder.tsx collects duration, goal and daily or weekly sessions. timetable.ts converts these to the existing Plan and Rule model. Fixed local start times and durations allow multiple non-contiguous sessions. Class sessions repeat every seven days and exam papers occur once. Exam prep binds a separate all-day paper to each subject and spreads checklist items across eligible dates before the exam.

Plan.timetable uses midnight to midnight as a local calendar day. The server checks UTC occupancy across active trackers. Daily minutes are a goal, so explicit sessions can exceed them. Preview and save use the same planner and fingerprint. A changed schedule or conflict stops the save. The old automatic planner remains available to the API for existing records.

## Data model

| Tables | Purpose and constraints |
|---|---|
| accounts, tokens | A single owner identity per account. Unique normalized email, password hash, JSON settings and tier. Token digests have a purpose and expiry. |
| trackers, templates | A tracker holds a versioned working plan, lifecycle status and generated-through date. Saved templates are private copies of rules. Built-ins are version-controlled JSON. |
| tasks | A unique key in each tracker identifies one occurrence. Local study day and UTC start are distinct. Each task has a status, JSON details containing checklist, weight, category, milestone and evidence, original deadlines and revision history. |
| timers, logs | One current timer per account. Foreign keys validate tracker and optional task. UTC start/stop pairs record only measured intervals. Confirmed minutes and local study day feed analytics. |
| entries | Notes, quick captures, reviews and practice records. Normalized problem identifier is unique per account and tracker. A capture or global review may have no tracker. |
| notices | Stable account and occurrence key, delivery state, scheduled UTC instant and optional task and tracker. Indexed by state and send time. |
| subscriptions, billing_receipts | Future provider references, lifecycle, time of last update and unique external event IDs. No card data. |

UUIDs identify rows. Owned rows have account foreign keys and cascade on confirmed account deletion. Compound references enforce ownership for tracker and task links. JSONB keeps plan loading simple and allows optional fields. Extensive reporting across milestones or checklist items may warrant normalized tables and a backfill later.

## How a request works

1. frontend/src/api.ts calls the same-origin /api path. Writes include a custom header and JSON. Browser cookies carry an opaque session. The origin guard blocks foreign origins. No cross-origin access is configured.
2. app/auth.py hashes the cookie for lookup, checks expiry and derives the account. Write requests lock the owner row to serialize timer, quota and planner changes. SQLAlchemy sessions are per request. Uncommitted work rolls back on close.
3. Route handlers in app/routes use scoped() for collections and owned() for individual resource IDs. Unknown and foreign IDs both return 404. PostgreSQL foreign keys prevent cross-account references if a handler misses a nested link. There is no row-level security policy.
4. Writes commit explicitly and the React shell reloads paginated resources. This is easy to debug and avoids maintaining a second client cache. It trades bandwidth for simplicity. Replace full refreshes with query invalidation and visible-date fetching when usage warrants it.

## API map

All application paths have an /api prefix. Consult the generated OpenAPI schema for field types.

| Path family | Behavior |
|---|---|
| /auth, /me | Signup, login, logout, verification, recovery, settings, export and deletion |
| /templates, /trackers | Catalog, private templates, list, lifecycle and creation or edit with a preview fingerprint |
| /planner/preview | Validate the plan, schedule work and report unscheduled rows before committing |
| /tasks, /progress | Query by date and tracker, move, mark, archive, update checklist, calculate weighted progress and time |
| /timer, /logs, /entries | Focus transitions, confirmation, corrections, notes, reviews and problem records |
| /inbox | Reconcile then list in-app reminders, mark read, snooze or dismiss |
| /health | Database and schema readiness |

There is no checkout, public webhook, admin API or AI generation route.

## Scheduling and measurements

services/planner.py validates an acyclic prerequisite graph and stable rule IDs. It considers earliest deadlines, priority, fixed slots and prerequisites. Each working day can cross midnight. The planner uses timezone-aware instants for conflicts, checks account and tracker budgets and avoids configured quiet periods. It greedily takes a fitting slot. This is deterministic but can miss a better overall arrangement. Inspect unscheduled items before saving.

Recurring keys combine a rule ID and study date. routes/trackers.py regenerates a bounded window, keeps protected work and retires obsolete rows. Saving recomputes the preview under the account lock and compares a fingerprint. This catches changed planning inputs between preview and save. It is a consistency check, separate from authorization. Individual task changes or history can preserve locked work outside a shortened date range. Manual task moves preserve the original deadline.

For a task with a checklist, each child contributes its task weight. A task without children contributes its own weight once. Divide completed eligible weight by total eligible weight and multiply by 100. Skipped and archived work is excluded and empty plans have no percentage. The Today count is a separate count of completed tasks. Original estimates and current estimates are displayed separately. Time adherence is measured minutes divided by scheduled minutes and can exceed 100%. An open-ended plan reports generated work or a selected date range only.

services/reminders.py reconciles unsent records against current task dates and settings. Worker sweeps lock one account at a time and skip accounts in use. Inbox polling provides the same reconciliation while the browser is open. A sent state means a record exists for the in-app inbox. It does not establish device delivery.

## Extending the product

The beta tier is configurable in app/plans.json. Activation and personal template creation call services/entitlements.py on the server. A downgrade preserves existing work and restricts additional activation. The event processor in services/integrations.py accepts only normalized events from trusted code. A future provider adapter must verify raw payloads and map known subscription references before handing them off. The synthetic signing fixture only exercises local boundaries.

The DraftProvider protocol accepts a short objective and daily minutes. A future implementation must validate output with Plan, apply usage checks, preview through the existing planner and wait for a user decision. The default allowance is zero. No external API is invoked.

## Workspace navigation and scheduling

React keeps a page, tracker ID and tab in the URL fragment. Calendar date and mode live in the browser history entry. Labels and search text stay out of URLs. The API remains the authority for ownership. The workspace fetches paged account data and filters it locally. This simplifies search but large histories still need measurement.

A single-date edit excludes the original occurrence and adds a one-off session. A future edit splits the series. The API preserves completed, locked, logged and historical work. A tracker deletion checks ownership, revision, explicit confirmation and the stopwatch before database cascades remove dependent rows.

Time entered by hand uses an empty spans list on Log. Timer logs have measured intervals and enforce the measured correction ceiling. The inbox response adds up to five pending or snoozed reminders scoped to the account. No schema change, new credentials, AI provider or billing service is required.
## Guided drafts and recovery

The draft API stores validated, incomplete guided inputs as private Entry rows of kind draft. These are excluded from regular entries. An account row lock serializes saves. The previous save timestamp guards concurrent tabs and the tracker revision guards edits. The client debounces writes and queues them in order. Reusing Entry avoids a migration but a future draft history feature should use its own table.

The recovery endpoint simulates up to twelve moves in a transaction and rolls back the preview. It recomputes slots and checks the submitted moves on confirmation. Timer switching validates the previous timer ID. Converted captures remain available for export. Date-specific exceptions are part of the plan JSON. No changes to PostgreSQL tables are needed.

The production service worker handles a failed navigation and displays one notification per task, with a shared tag for its updates. Device-specific lock-screen previews are off by default. The opt-in lives in the existing push_devices subscription JSON. Only endpoint and keys go into the provider subscription. Task details travel in the encrypted payload. Calendar note text stays private. It never caches private responses. The API uses pywebpush and an installation key generated once on first use in push_identity. Restrict database access and encrypt backups. push_devices references a session token row. Logout, token removal and account deletion remove subscriptions. The sender rejects non-provider endpoints and disables redirects. The hosted web process rebuilds its push schedule on startup. Successful writes signal an in-process event, except for inbox reads, drafts and previews. Each pass checks enrolled accounts, claims recent notices once and sends outside the transaction. The sender wakes at the next scheduled notice, local midnight or after one hour, whichever comes first. Without enrolled devices it checks every six hours unless a write wakes it sooner. Before scaling to multiple processes, replace the local wake event with shared scheduling or a dedicated worker. A failed send leaves the inbox entry available. PUSH_CONTACT may override the application URL used for VAPID. No extra hosted worker is required.

The weekly ring counts completed eligible sessions divided by all eligible sessions in the displayed Monday–Sunday week. The bars show planned minutes, planned minutes of completed sessions and logged minutes. Calendar days and recorded logs retain their study dates. Empty weeks have no percentage. Checklist partial progress is separate from the completed-session count.

## Mobile notification actions

POST /api/push/test targets the current account and session only. The worker sends authenticated same-origin requests to POST /api/inbox/{id}/start or PATCH /api/inbox/{id}. Start uses the normal timer transaction. Reschedule links to the inbox and opens an editor without writing. The finish notice reuses attempts and send_at for two 15-minute follow-ups within one hour of the end, respecting quiet hours and active timers. Tests use fake subscriptions and mock the provider. No user subscription is needed in CI.
