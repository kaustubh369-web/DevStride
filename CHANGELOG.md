# Development checkpoints
## 1 · Foundation

Added repository structure, PostgreSQL models, Compose database and API, migration and health probe. Fresh PostgreSQL 17 migration, schema comparison and health test passed. Container runtime unavailable locally.

## 2 · Account sessions and isolation

Cookie-based sessions, account settings, verification and reset codes, export and confirmed deletion. Three PostgreSQL tests passed, including revoked sessions and cross-user settings. Mail is local only and rate limits are per API process.

