# Raayo API and domain database

Phases 1-4B: API foundation, normalized catalog database, reviewed development
drafts, private authenticated profiles and internal category/event publication
controls, plus public catalog reads. No publication-write, pricing, trading or
settlement endpoints. The frontend discovery routes now consume the real API;
account and prediction integration remains incomplete.
Node 22.18.0 and PostgreSQL 17 are the verified development targets.

## Local setup without cloud credentials

From `services/api`:

```sh
npm ci
npm run build
npm run db:local
```

Keep that terminal open. The helper starts a real, disposable PostgreSQL 17
process on a random loopback port, creates separate restricted runtime and
migration roles, and writes generated credentials to
`.local-data/database.env` with mode 0600. It will not overwrite an existing
file. It does not create an operating-system user. Ctrl-C drops the disposable
database and roles, stops PostgreSQL, and removes the generated credentials.
The native package owns signal shutdown; a SIGTERM exit status of 143 is normal
for this helper, unlike the API server's clean exit status of 0.
This is intentionally NOT durable product storage. If the process was killed
forcibly, inspect stale local files/processes before removing them or restarting.

In a second terminal, also in `services/api`:

```sh
node --env-file=.local-data/database.env --import tsx scripts/migrate.ts
SEED_DEVELOPMENT=1 node --env-file=.local-data/database.env --import tsx scripts/seed.ts
node --env-file=.local-data/database.env dist/server.js
```

The default API address is `http://127.0.0.1:3001`:

- `GET /health/live`: 200 when the HTTP process is responsive, independent of DB.
- `GET /health/ready`: 200 only after a real PostgreSQL `SELECT 1`; otherwise 503.
- `GET /api/v1/openapi.json`: generated OpenAPI for implemented routes.
- `GET /api/v1/me`: verified identity's application profile; safely creates a
  missing profile. Requires configured Supabase Auth and a bearer access token.
- `PATCH /api/v1/me`: updates only `displayName` and/or `bio`, both nullable.
  Unknown fields, IDs, roles and empty updates are rejected.
- `GET /api/v1/categories`, `/events`, `/markets`: public eligible records only,
  bounded UUID-keyset pagination and literal search.
- `GET /api/v1/categories/:slug`, `/events/:slug`, `/markets/:slug`: public detail,
  including eligible relationships and active market outcomes/rules/sources.
  Market reads include live LMSR probabilities, volume and any final resolution.
- `POST /api/v1/markets/:slug/quote`: public price for spending N points on an outcome.
- `POST /api/v1/predictions` (bearer + `Idempotency-Key`): places a buy with a
  `minShares` slippage guard; identical retries replay, changed payloads conflict.
- `GET /api/v1/me/wallet`, `/me/portfolio`, `/me/activity`: balance (1,000-point
  welcome grant on first use), positions with estimates, ledger history.
- `GET /api/v1/me/saved`, `PUT|DELETE /api/v1/me/saved/:type/:id`: bookmarks and watchlist.
- `POST /api/v1/market-drafts`, `GET /api/v1/me/markets`, `POST /api/v1/markets/:id/review`:
  propose, submit, withdraw; reviewers approve, request changes and lock.
- Reviewer only: `GET /api/v1/review/queue`, `POST /api/v1/review/markets/:id/resolve`,
  `POST /api/v1/review/categories`, `/review/events`, `/review/publication`.

Grant a reviewer role (operator only, migration credentials, audited):
`node --env-file=.env --import tsx scripts/grant-role.ts <profile-id> MODERATOR "<reason>"`.
The profile id is returned by `GET /api/v1/me` after the person signs in once.

See [Phase 3 identity setup and security contract](../../docs/backend/IDENTITY_PHASE_3.md)
for development Supabase setup, RLS, key rotation, account eligibility, role
administration boundaries and the future frontend handoff. Without both optional
Supabase settings, private routes return a safe 503 while health/OpenAPI remain
usable. No cloud credentials are required for local tests.

Alternatively configure a local PostgreSQL database using `.env.example` as
the field reference and run `npm run db:migrate`, then `npm start` or
`npm run dev`. Never use production credentials for these instructions.

## Dev stack (app and web development)

`npm run dev:stack` starts a throwaway PostgreSQL with all migrations, the API on
127.0.0.1:3001 and a local stand-in for Supabase Auth on 127.0.0.1:3002 (phone
code `123456`, a dev Google account, publishable key `sb_publishable_controlled_test`).
It seeds categories, events, markets with simulated trading history and one
pending proposal; `+91 99999 99999` is a reviewer. The Android emulator reaches
it as 10.0.2.2. Ctrl-C deletes everything. It refuses `NODE_ENV=production`.

`GET /api/v1/markets/:slug/history?points=120` returns each outcome's probability
after every book change (opening and each prediction), thinned evenly.

## Configuration and boundaries

The optional seed command inserts six non-publishable drafts, four events,
eleven entities and twenty-three categories. It keeps fifteen ambiguous market
records in the committed source snapshot/review report, not in published data.
Running the seed again verifies matching data and does not overwrite edits.
With a manually configured local `.env`, run `SEED_DEVELOPMENT=1 npm run db:seed`.
Only loopback `raayo_dev`/`raayo_test` databases (optional lowercase alphanumeric
suffix), development/test mode and explicit opt-in are accepted. Never point a
local tunnel at production. Seed/import failures are fatal, not partial success.
See [schema and constraints](../../docs/backend/SCHEMA_PHASE_2.md) and
[fixture mapping](../../docs/backend/FIXTURE_IMPORT_REVIEW.md).

`src/config.ts` is the runtime validator. Required: `DATABASE_URL` and
`CORS_ORIGINS`. `.env.example` lists optional settings and placeholders.
Unknown host environment variables are ignored. Validation errors print field
names only, not their values. URLs must include a username, host and database.
URL query parameters are rejected so `sslmode` cannot override TLS policy.
Verified TLS is the default; disabling TLS is allowed only on loopback.
Production CORS origins must be HTTPS. Production deployment is not authorized
or verified by this foundation.

`MIGRATION_DATABASE_URL` is read only by migration tooling. It must use a
different role and the same host, port and database as `DATABASE_URL`.
Runtime processes do not run migrations. Migration SQL is versioned under
`migrations/`; advisory locking, order checking and a transaction are enabled.
Phase 1 establishes private `raayo` and `raayo_migrations` namespaces/history.
Phase 2 adds eleven catalog/market tables in a new migration, without changing
the foundation migration. The wrapper exposes only `up`;
rollback/destructive changes require review. Never edit an applied migration.
The migration role owns the dedicated database; the application role needs
CONNECT for Phase 1. Phase 3 grants schema USAGE and narrowly scoped profile
read/insert/edit privileges with RLS. Phase 4A adds only reviewer-scoped SELECT
of publication IDs/state/version and UPDATE of publication state/reason on
categories/events, protected by RLS and triggers. Public catalog reads and audit
table access remained unavailable in Phase 4A. The fifth migration now adds
public SELECT column grants and RLS to the catalog and eligible relationships;
audit-table access remains unavailable.
Do not grant schema CREATE, migration history, superuser, BYPASSRLS, CREATEROLE
or CREATEDB privileges.
Do not apply this foundation to an existing shared database.

### Publication controls (Phase 4A)

The fourth migration defaults every category/event to PRIVATE, including existing
records and future seeds. Fixtures cannot publish. Internal `changePublication`
requires a verified Phase 3 principal, a current ACTIVE MODERATOR/ADMIN profile,
record type/ID, PUBLISH/WITHDRAW action, expected version and reason. It uses the
restricted runtime pool; no CLI accepting an arbitrary actor ID is provided.
Do not wire this helper to unverified request data or use migration credentials.

Publication, withdrawal and explicit re-publication increment the version and
write immutable actor-linked history atomically. Repeated/stale commands conflict
without duplicate history. No moderation/publication HTTP route, role bootstrap,
fixture promotion is part of the publication slice. The test-only protected
route demonstrates the intended authentication boundary but is not shipped.
See [the full publication contract](../../docs/backend/CATALOG_API_CONTRACT.md)
for database guarantees, the trigger-only audit helper, withdrawal semantics,
authorization limits and the distinction between versioned commands and SQL.

Defaults: 32 KiB bodies; 120 requests/minute/IP; pool max 5; connection/query
deadline 1 second each; HTTP receive timeout 15 seconds; handler timeout 12
seconds; connection timeout 10 seconds; keep-alive 5 seconds; shutdown 10
seconds. Readiness is bounded by connection plus query timeouts. Timed-out DB
connections are destroyed rather than reused. Handler deadlines bound the
HTTP response but do not cancel arbitrary business work; current handlers only
use bounded database/provider operations. SIGINT/SIGTERM drain HTTP requests, close the
pool, and force process exit if the shutdown deadline is exceeded.

CORS uses an exact allowlist, no cookies, and no wildcard. Proxy headers and
client-supplied request IDs are not trusted. Rate limiting is in-process, not
a distributed abuse-control system; health endpoints are also rate limited.
These settings need an explicit trusted-proxy and probe policy before deployment.
CORS is not authentication. Private profile routes require verified bearer tokens.

Logs contain generated request IDs, route templates, methods, response codes
and elapsed time. They omit raw URLs, request bodies, headers, SQL and raw
exceptions. Credential fields are redacted and errors serialized safely.
Do not add raw provider errors or user data to log messages in later phases.
HTTP errors use `{ error: { code, message, requestId } }`.

## Verification

```sh
npm run lint
npm run format:check
npm run typecheck
npm run build
npm test
npm run test:integration
npm audit
npm audit --omit=dev
```

Integration tests require the build because they start the compiled server.
They start native PostgreSQL by default and fail, rather than skip, if it cannot
start. Unit test database doubles are not integration evidence. Native binaries
come from the dev-only `embedded-postgres` package; its installation scripts
hydrate the required symlinks. Do not install this tool in production runtime.

For an existing isolated local service or CI container, set `TEST_DATABASE_URL`
to a PostgreSQL 17 admin connection on loopback whose database name is
`raayo_test` (or `raayo_test_<lowercase alphanumeric suffix>`). The test harness
creates a randomly named database and roles, then drops only those resources.
The service account needs CREATEDB and CREATEROLE. It must be disposable, never
a production service. CI uses a PostgreSQL service container and does not rely
on embedded binaries. No test claims trade concurrency safety: there is no
trade engine or ledger yet.

The root CI workflow separately runs frontend build/lint/unit tests, API checks
and real PostgreSQL integration tests, full/production audits, and the existing
Chrome/WebGPU UI suite. The macOS browser runner's GPU support remains subject
to the first real CI run; it is not silently skipped. See the implementation
status for actual local results versus workflow configuration.

## Connected discovery frontend

From the repository root, set `VITE_API_URL=http://127.0.0.1:3001` and run
`npm run dev -- --host 127.0.0.1 --port 5178`. The API CORS allowlist must include
that exact origin. The disposable local DB helper already uses port 5178 in
its generated CORS configuration. For production builds the public API URL is
a build-time Vite value; no secrets belong in `VITE_*`.

Without an API, the UI shows a recoverable error, not mock data. The approved
development seed is intentionally private and therefore produces empty public
lists. Do not promote those fixtures to make the screen look populated.
Curated production content authoring/reviewer UI is still a later implementation.

The old fixture experience remains available explicitly:
`VITE_DEMO_MODE=true npm run dev`. This flag has no effect in a production build.
Existing demo browser regressions select it explicitly; default application mode
uses real reads and does not run simulated prediction/wallet operations.

Run the new end-to-end suite from the root:
`CI=true npx playwright test --config=playwright.catalog.config.ts`.
It starts an owned disposable PostgreSQL cluster, applies all migrations, creates
synthetic test-only published content, runs the restricted-role API and Vite,
and shuts them down afterward. It does not use a configured application database
or Supabase credentials. Ports default to API 4013/UI 5183; override using
`CATALOG_API_PORT`/`CATALOG_UI_PORT` if occupied. Browser screenshots are ignored
local artifacts under `test-results/`. This suite does not verify authenticated
frontend flows or prediction accounting.
