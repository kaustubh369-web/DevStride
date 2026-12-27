# System design

```mermaid
flowchart LR
  Browser[React] --> Web[Nginx]
  Web --> API[FastAPI]
  API --> PG[(PostgreSQL)]
  Worker[Reminder worker] --> PG
```

One account row represents one user and their settings. All owned tables have cascading account foreign keys. Composite foreign keys additionally tie task, log, timer and notification references to the same owner. Trackers store editable rules in JSONB. Generated task occurrences, logs, timers, entries and deliveries are queryable SQL rows. This avoids joins for a wizard draft while retaining indexed time and status queries. A team model would require a membership table and permission checks. All migrations are explicit Alembic revisions.
