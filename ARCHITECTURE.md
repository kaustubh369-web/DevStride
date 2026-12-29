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

`QuickStart.tsx` collects goal-specific inputs. `quickPlans.ts` translates each line into an ordinary task rule and proposes dates. The algorithm reserves the latest possible slots in reverse deadline order, then distributes tasks forward without using those reserved slots. It excludes exam dates and respects selected weekdays. A daily goal instead uses repeating rules. No syllabus or personal timetable ships with the app.

`Builder.tsx` requests the same authenticated preview for simple plans, imported JSON and advanced edits. FastAPI checks the exact dates against other work, time windows and the account budget. This keeps the browser free of other trackers' busy intervals. A blocked date can leave a task unscheduled even if another date is free. `SchedulePreview.tsx` lists these items first. Saving checks the preview fingerprint. Saved plans use the existing rule format, so later structural changes use the advanced editor.

The browser owns temporary form state. The server owns authorization, schedules and time records. Docker uses Nginx for static files and API forwarding. Vite proxies development traffic. The Windows launcher mounts the compiled client directly in FastAPI. Each option serves the app and API at one origin. One codebase and one database serve every tracker.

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

Guided edits reconstruct supported inputs from tracker config and preserve rule identities by category, title and event type. For equal counts of unmatched titles within a category the preview proposes renames in order. Users can opt out before committing. Completed, locked and historical rows are retained by the server. The slot endpoint proposes a time using the existing planner. A normal task update validates the move. A suggestion does not reserve time.

Time entered by hand uses an empty spans list on Log. Timer logs have measured intervals and enforce the measured correction ceiling. The inbox response adds up to five pending or snoozed reminders scoped to the account. No schema change, new credentials, AI provider or billing service is required.
## Guided drafts and recovery

The draft API stores validated, incomplete guided inputs as private Entry rows of kind draft. These are excluded from regular entries. An account row lock serializes saves. The previous save timestamp guards concurrent tabs and the tracker revision guards edits. The client debounces writes and queues them in order. Reusing Entry avoids a migration but a future draft history feature should use its own table.

The recovery endpoint simulates up to twelve moves in a transaction and rolls back the preview. It recomputes slots and checks the submitted moves on confirmation. Timer switching validates the previous timer ID. Converted captures remain available for export. Date-specific exceptions are part of the plan JSON. No changes to PostgreSQL tables are needed.

The production service worker handles failed root navigation with a reconnect page. No private responses are cached. A visit can opt into generic browser notices for new inbox items while DevStride is visible. No external push provider or subscription keys are used.
