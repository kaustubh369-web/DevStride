# Developing DevStride

## Run editable services

Use Python 3.12, Node.js 24 and PostgreSQL 17. Create an empty local database and a development role, then set DATABASE_URL in each backend shell. Example for PowerShell with a locally configured role and password environment variable:

```powershell
$env:DATABASE_URL = "postgresql+psycopg://devstride:$($env:POSTGRES_PASSWORD)@127.0.0.1:5432/devstride"
$env:APP_ORIGIN = "http://127.0.0.1:5173"
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --no-access-log
```

In a second shell under backend run `.\.venv\Scripts\python.exe -m app.worker` with the same database URL. On Linux or macOS use `.venv/bin/python`. In a third shell from the root:

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173. Vite proxies /api to port 8000. Use the same hostname and port as APP_ORIGIN. The launcher and Compose are alternative ways to run the app. Do not point a test run at your real data.

## Make a change

| Goal | Start here | How to verify |
|---|---|---|
| Change dashboard widgets | frontend/src/Today.tsx and Analytics.tsx | Sign up with an empty account, then add a scheduled task. Compare both states at 390 and 1400 pixels. |
| Change navigation, theme or forms | App.tsx, style.css and Fields.tsx | Keep visible labels, keyboard focus and dark/light contrast. Layout uses Tailwind utilities and component CSS. |
| Add a field | backend/app/schemas.py or the route input model, frontend/src/api.ts, then the editor | Update validation, export and the UI together. Avoid private values in error messages. |
| Change generation | services/planner.py, Builder.tsx and RuleForm.tsx | Preview twice. Test date boundaries, exceptions, out-of-capacity work and completed history. |
| Add an API | backend/app/routes with a small router, then register it in app/main.py | Use DB and User dependencies. Validate nested IDs with owned(). Add a two-user failure test. |
| Change a quick start | frontend/src/quickPlans.ts and QuickStart.tsx | Edit starter labels, defaults, questions and rule generation. Add tests in quickPlans.test.ts. A matching kind uses the quick start in place of the old preset. |
| Add an advanced template | backend/app/templates.json | Copy one definition. Give rules stable unique IDs and set duration to a suggested day count or null. Restart the API. Use a private template for personal data. |
| Change subscription gates | backend/app/plans.json and services/entitlements.py | Restart the API. Test both creation and reactivation with tests/test_entitlements.py. Keep export and deletion independent of tier. |

### A first template exercise

Import seed/example.json through New tracker. Select Advanced edit. Change the start date and inspect what the scheduler does when a prerequisite takes too long. Set target to 30 minutes and preview again. The review on the first day no longer fits. A user can edit the plan before committing. Use Export plan to inspect the normalized JSON. A saved private template belongs only to the signed-in account.

### Database changes

Edit backend/app/models.py. From backend with the virtual environment active run:

```sh
alembic revision --autogenerate -m "add task reference"
alembic upgrade head
alembic check
```

Inspect the generated revision **before** applying it. Prefer adding nullable fields, backfilling in bounded batches and tightening constraints in a later revision. Test both a fresh database and an upgraded snapshot. Never edit an applied revision to change history. Take a verified backup before migrations. A downgrade may discard newer fields.

## Quality checks

With a separate, migrated PostgreSQL database whose name ends in `_test`, run from backend:

```sh
python -m pytest ../tests -q
ruff check app ../tests --select F
ruff format --check app ../tests
```

Tests insert synthetic rows and never drop the schema. Use a fresh test database for a clean baseline. With the editor services running on the documented ports, run from frontend:

```sh
npm test
npm run build
npx playwright install chromium
npx playwright test
```

If Chrome is already installed on Windows, setting `$env:CHROME='1'` selects Chrome without downloading Chromium. The browser test creates a synthetic account. CI uses its own ephemeral database. Keep demos and screenshots synthetic. Check `git status --ignored` before sharing and distribute tracked files only with `git archive --format=zip HEAD -o ../DevStride-source.zip`.

## Review checklist

- Include the behavior change, assumptions, relevant tests, screenshots for layout changes and any migration or rollback considerations.
- Do not add client-supplied account identifiers, omit ownership checks or make existing data inaccessible during a downgrade.
- Keep generated dependencies, private imports, logs, outboxes, secrets and database dumps outside Git.
- Update README, ARCHITECTURE, ROADMAP and CHANGELOG as needed. Do not publish a repository or deploy without explicit approval.

## Changing the daily workspace

- Start with `frontend/src/quickPlans.ts` for scheduling defaults. `guided.ts` restores stored rules and keeps stable IDs. Add a round-trip test for any change in rule generation. Never transfer progress by visual position.
- Use `planning.ts` for visibility decisions and `tasks.tsx` for completion. Keep the Python progress service consistent. Check an exam plus a long habit plus a project together.
- Add Playwright coverage under `frontend/e2e`. Use a disposable database and local mail. Verify a narrow viewport, both themes, Back and reload. Run the PostgreSQL tests for ownership changes. The public demo must remain synthetic and work without signing in.
## Testing guided changes

Check the private draft shape in backend/app/routes/work.py alongside frontend/src/quickPlans.ts. Update both together. Reproduce a stale save and check a second account cannot access the edit. Keep previews non-destructive. Use frontend/e2e/reliability.spec.ts for edits, timer switching, recovery and habits. visitor.spec.ts checks mobile and desktop first visits and the offline retry page. Run browser tests only against disposable accounts with local mail. See [Owner's guide](OWNER_GUIDE.md) for release checks.
