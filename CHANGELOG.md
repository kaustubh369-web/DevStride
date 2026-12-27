# Development checkpoints
## 1 · Foundation

Added repository structure, PostgreSQL models, Compose database and API, migration and health probe. Fresh PostgreSQL 17 migration, schema comparison and health test passed. Container runtime unavailable locally.

## 2 · Account sessions and isolation

Cookie-based sessions, account settings, verification and reset codes, export and confirmed deletion. Three PostgreSQL tests passed, including revoked sessions and cross-user settings. Mail is local only and rate limits are per API process.

## 3 · Tracker builder and deterministic planning

Five editable built-ins and blank, JSON and private starts. Preview fingerprints prevent stale saves. Per-owner availability, exceptions, prerequisites, fixed slots and rolling 180-day chunks. Six API tests and TypeScript passed. Fixed events stay on their supplied dates. Review them before shifting. Continuation is explicit.

