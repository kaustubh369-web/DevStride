# Local verification report

## Reproducible checks

The test environment used Windows x64, Python 3.12, Node 24, PostgreSQL 17.10 and Chrome. The source-only verification used a clean extraction of Git archive at application checkpoint `4f1602d`. The local Git clone transport failed under the Windows sandbox. The archive excludes dependencies, private imports and development data. A new Python environment and npm ci were used. A new PostgreSQL database received both Alembic revisions. Alembic check reported no drift.

| Check | Observed result |
|---|---|
| Pytest | 17 passed, including API health, credentials, ownership failures, plan limits, recurrence, weighted checklists, timer corrections and inbox |
| Vitest | 3 passed covering leaf progress, overnight overlap and leap day |
| TypeScript and Vite | Build succeeded using the lockfile |
| Chrome Playwright | One end-to-end flow passed against the compiled client. Signup, blank plan, checklist, reload, timer, phone calendar, settings and logout |
| Accessibility sampling | Automated axe scan on mobile Today passed the selected WCAG A/AA rules after contrast and accessible name fixes. Also checked a populated edit dialog at 360 px. No full accessibility audit |
| Additional private-file check | Browser preview and persistence counts matched. Initial progress was zero. No private fixture ships in Git. |
| Local launch | Windows launcher initialized a separate SCRAM-protected cluster, served the compiled client, restarted and upgraded to the second migration |
| Containers and CI | Configuration parsed. Docker Engine and the hosted GitHub workflow were unavailable for execution |

Starlette emitted a test-client deprecation warning for the pinned httpx adapter. Recheck its supported replacement during the next dependency update. The npm client warned about an esbuild install hook. Type checking and bundling still completed.

## Synthetic workload

**Local observation only.** The exercise runs in tests/load.py. Use an empty PostgreSQL database whose name ends in `_load_test`, migrate it, and from backend run `python ../tests/load.py` with that DATABASE_URL and PYTHONPATH set to the backend directory. The script refuses populated databases. It inserts synthetic records and opens an API process on 127.0.0.1 port 8079. Use an isolated database and leave this port free.

The phase 6 run used 200 synthetic accounts with 3 trackers and 30 scheduled tasks each. Twenty client threads started together. Each issued four cycles of three authenticated reads, including a paginated, date-bounded task request. There was no external network hop or background write traffic.

| Measurement | Observed |
|---|---:|
| HTTP requests | 240 |
| Failures | 0 |
| Median | 165 ms |
| 95th percentile | 281 ms |
| First worker sweep over 200 accounts | 1.90 s |
| Repeat sweep | 1.10 s |
| Sent rows after first / second sweep | 200 / 200 |

The database was backed up with pg_dump custom format and restored with pg_restore into another empty database. Counts matched at 200 accounts, 600 trackers, 6,000 tasks and 200 sent notifications. This was a row-count smoke test on synthetic data, before the additive subscription migration. It was not a disaster recovery exercise on hosted infrastructure.

For the next beta rehearsal, use provisional targets of p95 under 500 ms for ordinary reads, zero tenant leaks, zero duplicate deliveries and less than one minute of reminder lag. Measure write concurrency, sign-in bursts, long plans, repeated refreshes, pool saturation, CPU, memory, failed jobs, full restore integrity and browser performance on the intended host. Change targets based on feedback. No throughput, hosting cost or active user guarantee follows from this run.
