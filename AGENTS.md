# Traumabomen

Zero-knowledge encrypted web app for mapping intergenerational trauma onto visual family trees. Personal reflection tool — all sensitive data is encrypted client-side; the server never sees plaintext.

## Development

```bash
# First time setup
cp .env.example .env     # Then edit secrets as needed

# Start all services (postgres + api + frontend with hot-reload)
docker compose up

# Frontend: http://localhost:5173
# API:      http://localhost:8000
# API via frontend proxy: http://localhost:5173/api/health
```

### Version control

This project uses **trunk-based development**. Commit directly to `main`.

- Do **not** open pull requests for your own work. No feature branches, no review branches, no "let me run it through CI first" detours.
- Run the relevant tests, typecheck, and lint locally (see Quality guidelines) before pushing. Pre-commit hooks must pass.
- Keep commits small and self-contained so `git bisect` stays useful.
- The only PRs that live in this repo are from Dependabot, or exceptional cases where a human explicitly asks for review before merge.
- If CI fails on `main` after a push, fix-forward with another commit to `main`, don't revert unless the breakage is broad.

### Database Migrations

```bash
# Create a new migration
docker compose exec api uv run alembic revision --autogenerate -m "description"

# Run migrations
docker compose exec api uv run alembic upgrade head
```

### Running Tests

```bash
# Backend tests (all)
docker compose exec api uv run pytest

# Backend unit tests only (fast, no DB)
docker compose exec api uv run pytest tests/unit/

# Backend integration tests only (DB + HTTP)
docker compose exec api uv run pytest tests/integration/

# Frontend tests (all)
docker compose exec frontend npx vitest run

# Frontend unit tests only (fast, no DOM)
docker compose exec frontend npx vitest run --project unit

# Frontend integration tests only (jsdom)
docker compose exec frontend npx vitest run --project integration

# Frontend e2e
docker compose exec frontend npx playwright test
```

- TypeScript 7: typecheck via `@typescript/native` (`tsc -b`); the `typescript` package is the TS 6 API shim kept for ESLint tooling.

## Secrets

- **Local:** `.env` file (not committed, see `.env.example` for shape)
- **Production:** Google Cloud Secret Manager (injected as env vars at deploy time)
- **Never commit:** `.env`, encryption keys, JWT secrets, database credentials

## Domain Model

### Person
- `id`: UUID
- `name`: string
- `birth_year`: integer (approximate)
- `death_year`: integer (optional)
- `gender`: string
- `is_adopted`: boolean
- `notes`: string (optional)

### Relationship (edge between two Persons)
Typed and directional. Types:
- **Biological parent** —birth parent connection
- **Step-parent** —partner of a biological parent, no biological link
- **Adoptive parent** —legally/emotionally parenting, non-biological
- **Biological sibling** —shared both parents
- **Step-sibling** —connected through step-parent relationship
- **Partner** —romantic/marital relationship (temporal, see below)
- **Friend** —non-familial connection

Half-sibling relationships are inferred (two persons sharing exactly one biological parent), not stored as a separate edge type.

Parent-type relationships carry an optional `active_period` (start/end year) for step-parent relationships.

### Temporal Partner Relationships
Partner edges contain a list of `RelationshipPeriod` entries:
- `start_year`: integer
- `end_year`: integer (optional, null = ongoing)
- `status`: `together` | `married` | `separated` | `divorced`

Multiple periods on the same edge support real-world complexity (e.g., marry, divorce, reunite).

### TraumaEvent
- `id`: UUID
- `person_ids`: list of UUIDs (attached to one or more Persons)
- `title`: string
- `description`: string (free text)
- `category`: string (loss, abuse, addiction, war, displacement, illness, poverty)
- `approximate_date`: string (year or period)
- `severity`: integer (user-defined scale)
- `tags`: list of strings (optional)

### LifeEvent
- `id`: UUID
- `person_ids`: list of UUIDs (attached to one or more Persons)
- `title`: string
- `description`: string (free text)
- `category`: string (family, education, career, relocation, health, other)
- `approximate_date`: string (year or period)
- `impact`: integer (user-defined scale)
- `tags`: list of strings (optional)

### Classification (DSM-5)
- `id`: UUID
- `person_ids`: list of UUIDs (attached to one or more Persons)
- `dsm_category`: string (one of 22 DSM-5 major categories)
- `dsm_subcategory`: string (optional, e.g. ADHD under neurodevelopmental)
- `status`: `suspected` | `diagnosed`
- `diagnosis_year`: integer (optional, relevant when diagnosed)
- `periods`: list of `{ start_year, end_year }` (recurring time periods)
- `notes`: string (optional)

### Pattern
- `id`: UUID
- `name`: string
- `description`: string
- `color`: string (from predefined palette)
- `linked_entities`: list of `{ entity_type, entity_id }` (trauma events, life events, or classifications)
- `person_ids`: list of UUIDs (persons associated with the pattern)

Annotation layer linking multiple entities across generations to mark recurring themes. Supports linking trauma events, life events, and classifications. Visualized as connectors on the canvas and as cards on the dedicated pattern page.

### SiblingGroup
- `id`: UUID
- `person_ids`: list of UUIDs (full Person nodes in this sibling group)
- `members`: list of `{ name, birth_year }` (lightweight siblings not in the tree)

Compact representation of siblings without creating full Person nodes. One group per person constraint (server-side 409). Members can be promoted to full persons via bulk sync. Renders as a pill node on the canvas.

### TurningPoint
- `id`: UUID
- `person_ids`: list of UUIDs (attached to one or more Persons)
- `title`: string
- `description`: string (free text)
- `approximate_date`: string (year or period)

Key moments or transitions in a person's life used as anchors for journal reflections.

### JournalEntry
- `id`: UUID
- `tree_id`: UUID
- `title`: string
- `content`: string (free text)
- `linked_turning_point_ids`: list of UUIDs (optional)

Personal reflections tied to a tree. Can link to turning points for context.

### TreeShare
- `tree_id`, `owner_id`: the shared tree and who shares it
- `recipient_email`: normalized with `.strip().lower()`; unique per tree
- `recipient_id`: null until the recipient has an account
- `encrypted_tree_key`: the tree key wrapped with the recipient's RSA-OAEP public key (null while pending)
- `status`: `pending` | `active`

Revoking deletes the row, so the owner can share again later and the server keeps no record of who once had access. Shared tree keys live in the recipient's `treeKeys` only, never in their key ring. `display_name` on the user is stored in plaintext.

### GuestLink
- `id`, `tree_id`, `owner_id` (cascade on tree and account delete)
- `link_id`: unique, unpadded base64url of the 16 byte derived id
- `token_hash`: SHA-256 of the auth token, compared in constant time
- `ciphertext`: the AES-256-GCM copy (max 5 MB), only read after a correct token; `owner_blob`: `{ linkSecret, passphrase, label }` encrypted under the tree key
- `created_at`, `published_at`, `expires_at` (1, 7, 14 or 30 days; each extension at most 30 days ahead)
- `open_count`, `last_opened_at`, `failed_streak` (locks at 10), `failed_total`
- `GuestLinkNetwork`: HMAC hash of the visitor's IPv4 address or IPv6 /64 under a server-secret subkey, unique per link, at most 100 per link. Never raw addresses.

Up to 5 live links per tree. Expired rows are deleted by a sweep on guest opens, owner listing and login. The copy never contains journal entries, the tree key or the master key. Behind the `guest_links` flag (seeded `disabled`); the owner needs it for open, create, republish, extend and unlock, while list and end always work.

### FeatureFlag
- `key`: string (primary key, e.g., `some_feature`)
- `audience`: `disabled` | `admins` | `selected` | `all`

Controls feature availability. Audience determines who sees the feature: all users, admins only, a selected set of users, or nobody. Selected users stored in a `FeatureFlagUser` junction table (`flag_key`, `user_id`).

## Architecture

### Zero-Knowledge Encryption Flow
1. **Registration:** Email/password for auth + separate encryption passphrase + optional plaintext hint (max 255 chars). Client generates salt (stored server-side). Passphrase + salt derive AES-256 key via Argon2id. Key held in memory only.
2. **Login:** JWT auth -> fetch salt + hint -> prompt for passphrase (hint shown if set) -> derive key -> decrypt tree data.
3. **Data operations:** All sensitive fields encrypted client-side before any API call. Server stores opaque ciphertext blobs.
4. **Tab close / logout:** Key is garbage collected. No persistence.
5. **Passphrase change:** Decrypt all blobs with old key -> re-encrypt with new key -> bulk sync.
6. **Passphrase hint:** Optional plaintext reminder stored server-side. Shown on unlock page, auth modal, and manageable in account settings. Not the passphrase itself.
7. **Passphrase lost = data lost.** UI must make this explicit during registration with a confirmation step.

### Encryption Module (`/lib/crypto.ts`)
- `deriveKey(passphrase, salt)` -> AES-256-GCM key via Argon2id
- `encrypt(plaintext, key)` -> random IV + AES-256-GCM -> `{ iv, ciphertext }` as base64
- `decrypt(encryptedBlob, key)` -> extract IV, decrypt, return plaintext
- `generateSalt()` -> used during registration

### Backend is a Thin Encrypted Document Store
No domain logic server-side —content is opaque. Server validates auth, ownership, and structural integrity (referenced UUIDs exist) but cannot validate content.

## API Design

Every resource endpoint takes and returns `{ id, encrypted_data, metadata }`; the routers in `api/app/routers/` are the full list. The behaviour below is not obvious from the code.

### Guest links (behind the `guest_links` flag; all responses `Cache-Control: no-store`)
- `GET /trees/{id}/guest-links` —the owner's links with usage figures (always allowed)
- `POST /trees/{id}/guest-links` —create a link from a published ciphertext (flag, 403 `guest_links_not_enabled`)
- `PUT /trees/{id}/guest-links/{id}/copy` —republish the copy (flag)
- `PUT /trees/{id}/guest-links/{id}/expiry` —extend (flag)
- `POST /trees/{id}/guest-links/{id}/unlock` —reset the wrong passphrase streak (flag)
- `DELETE /trees/{id}/guest-links/{id}` —end the link (always allowed)
- `POST /guest/open` —`{ link_id, token }`; 404 `not_available` (unknown, expired, ended or owner without the flag, identical bodies), 423 `locked`, 401 `wrong_passphrase`, 200 with the ciphertext. The check runs under `SELECT ... FOR UPDATE`. No access log line is kept for `/guest/*`
- `GET /trees` carries `has_guest_links` per tree
- Test-only (only routed when `ENABLE_TEST_RESET` is true): `POST /test/guest-link-expire`, `POST /test/guest-open-limit-reset`

### Tree shares (read-only sharing, behind the `tree_sharing` flag)
- `POST /trees/{id}/shares` —share a tree with an email address; creating is gated by the flag (403 `sharing_not_enabled`) and rate limited (`tree-share`). Unknown emails need an explicit invite and become `pending`; at most 20 pending shares per owner
- `GET /trees/{id}/shares` —list who has access (owner only)
- `PUT /trees/{id}/shares/{share_id}` —owner's client completes a pending share by supplying the wrapped tree key once the recipient has a key (409 `recipient_has_no_key` otherwise)
- `DELETE /trees/{id}/shares/{share_id}` —revoke by deleting the grant
- A recipient can `GET` a shared tree and its entities but never write; journal entries and turning-point links to the journal stay the owner's. After revoke, `GET /trees/{id}` is a 404

## Testing Strategy

Frontend test tiers and naming live in `frontend/AGENTS.md`; backend test directories in `api/AGENTS.md`.

## Scope

### Implemented
- Auth (email/password + encryption passphrase + email verification)
- Onboarding safety acknowledgment modal (persisted server-side)
- Waitlist with admin approval and invite emails
- Multiple trees per user
- Person CRUD with all relationship types (including friend)
- Temporal partner relationships
- Trauma event CRUD with categories
- Life event CRUD with categories
- DSM-5 classification CRUD (suspected/diagnosed, periods, subcategories)
- Pattern CRUD (link trauma events, life events, classifications across persons; color-coded; canvas connectors)
- Tree canvas view (React Flow + Dagre layout)
- Timeline view (family stripes: Years and Age modes, year-by-year reading pane, highlight by entry or category)
- Pattern view (dedicated page with card grid and detail expansion)
- Zero-knowledge encryption
- English + Dutch
- Bulk sync endpoint
- Admin dashboard with analytics and waitlist management
- Account management (password change, passphrase change with re-encryption, account deletion)
- User feedback submission
- Privacy policy page
- Mental health support banner
- Route-based code splitting (lazy-loaded heavy pages with stale-deploy auto-reload)
- Turning point CRUD (key life moments as journal anchors)
- Journal entries (personal reflections linked to turning points)
- Personal insights summary page
- Feature flag system (audience-based: disabled/admins/selected/all)
- Admin feature toggles UI
- Two-theme system (dark/light) with synchronized state
- Sibling groups (compact sibling representation, promotion to full persons)
- Passphrase hints (optional plaintext reminder, shown on unlock/auth modal, manageable in settings)
- Read-only tree sharing (RSA-OAEP key exchange, pending invites that complete on the owner's next unlock, "Shared with me" section, read-only workspace), behind the `tree_sharing` feature flag
- Guest links (encrypted read-only copy of one tree for someone without an account, opened at `/view` with a link plus a five word passphrase, usage figures for the owner), behind the `guest_links` feature flag. Release steps (proxy secret, forged header check, Cloud Logging exclusion, flag) are in the plan's "Release steps (owner)" section, `docs/superpowers/plans/2026-11-26-guest-tree-links.md`

### Deferred
- OAuth/social login
- GEDCOM import
- PDF/image export
- Custom category management
- Collaborative trees (edit permissions)
- Offline-first with service worker
- Additional languages

## Quality guidelines

**ALWAYS** follow these quality guidelines:

- **IMPORTANT**: When you complete a task that has new functions write unit tests for the new function
- **IMPORTANT**: When you complete a task that updates code make sure all existing unit tests pass and write new tests if needed
- **IMPORTANT**: Each time you write or update a unit test run them and ensure they pass
- **IMPORTANT**: When you complete a task run `docker compose exec api uv run pytest` and `docker compose exec frontend npx vitest run` to ensure all tests pass
- **IMPORTANT**: When you complete a task run `docker compose exec frontend npx tsc -b` (the root tsconfig has `files: []`, so `--noEmit` checks nothing) and `docker compose exec api uv run mypy app/` to check for type errors and fix them
- **IMPORTANT**: After refactoring ALWAYS run `make complexity` and `make quality`. Degradation in code coverage and /o r quality is unacceptable

## Security guidelines

**ALWAYS** follow these security guidelines:

- **IMPORTANT**: Never store or log the encryption key or passphrase
- **IMPORTANT**: Never send plaintext sensitive data to the backend
- **IMPORTANT**: All sensitive fields must be encrypted before leaving the client 
- **IMPORTANT**: Encryption key must only exist in memory, never persisted to localStorage/sessionStorage/cookies
- **IMPORTANT**: Every `encrypt()` call must use a fresh random IV
- **IMPORTANT**: When you add or update a Python dependency run `docker compose exec api uv run pip-audit` to check for security issues
- **IMPORTANT**: When you add or update a npm dependency run `docker compose exec frontend npm audit` to check for security issues
- **IMPORTANT**: When you add or update a dependency run `docker compose exec frontend npm outdated` and `docker compose exec api uv run pip list --outdated` to check for outdated dependencies
- **IMPORTANT**: When you complete a task run `docker compose exec api uv run bandit -r app/` to check for Python security issues and fix any findings
