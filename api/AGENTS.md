# Traumabomen API

### Test Directory Convention (Backend)

Backend tests are split into two directories under `api/tests/`:

- **`tests/unit/`** -- Pure logic tests. No database, no HTTP client, no `db_session`/`client` fixtures. Tests use mocks and patches only. Use this for: email sending, rate limiter logic, database module setup, Sentry hooks, utility functions.

- **`tests/integration/`** -- Tests that need the DB and/or ASGI HTTP client. Fixtures (`db_session`, `client`, `user`, `headers`, `tree`, `person`) are defined in `tests/integration/conftest.py`. Use this for: API endpoint tests, auth flows, CRUD operations, bulk sync, ownership isolation. The DB backend is selected by `TEST_DATABASE_URL`: unset defaults to fast in-memory SQLite (so a plain `pytest` needs no services); CI sets it to the Postgres service so the suite runs against the same engine and version as production. To reproduce CI locally, create a `traumabomen_test` database on the `db` service and run with `TEST_DATABASE_URL=postgresql+asyncpg://<user>:<pass>@db:5432/traumabomen_test`.

**Rules (enforced in code review):**
- If a test uses `db_session`, `client`, or any DB fixture, it MUST live in `tests/integration/`
- If a test does NOT need DB or HTTP client, it MUST live in `tests/unit/`
- New utility/helper functions MUST have a `tests/unit/` companion test
- Shared fixtures for integration tests go in `tests/integration/conftest.py`
- The root `tests/conftest.py` contains only fixtures shared by both (rate limiter reset)

**Running tests:**
- `make test-be-unit` -- fast unit tests only (no DB, sub-second)
- `make test-be-integration` -- DB + HTTP tests (slower)
- `make test-be` -- both tiers combined
- CI and `make quality` run unit tests first for fast failure, then full suite with coverage
