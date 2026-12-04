# Backend Implementation Status

Updated: 20 October 2026. Baseline: `3c69c6b`, preserving the pre-existing Vite
configuration and Phase 0 audit documents.

## Current Checkpoint (4 December 2026): Phase 5 virtual-points loop

Migration `1792627200000_trading.sql` and `services/api/src/trading/` add the
authenticated prediction loop, reviewer workflow and saved items. Locally
verified only; hosted Supabase, hosted CI and deployment remain release gates.

| Workflow | Status | Boundary |
| --- | --- | --- |
| Sign-in, session refresh, sign-out (web) | Complete locally | Email + password against Supabase Auth REST; verified end to end against the controlled test identity server, not a hosted project |
| Points wallet | Complete | 1,000-point grant once per profile; double-entry ledger, balanced and immutable postings, non-negative user balances, reconciliation function |
| Pricing and quotes | Complete | LMSR_V1, uniform start, subsidy ceil(b·ln n) per market; SQL authoritative, TypeScript reference cross-checked in tests |
| Predictions | Complete | Buy-only; idempotency key per request, minShares slippage guard, market-row lock ordering, trading window re-checked by trigger |
| Portfolio, activity, bookmarks, watchlist | Complete | RLS owner-only reads; saved items only for published records |
| Market proposals and review | Complete | Users draft on published events; reviewers approve (no self-review), reject, lock; liquidity set at approval |
| Resolution and settlement | Complete (centralized) | Reviewer resolves with HTTPS evidence after trading closes; payout 1 point per whole share or full refund on void; at-most-once settlement. No dispute window, no oracle integration |
| Role administration | Complete | `scripts/grant-role.ts` with migration credentials; every role change audited in `raayo.role_changes` |
| Selling positions, notifications, live push updates | Not started | Web refreshes prices every 15 seconds on open markets |

Verification (4 December 2026, this checkout): API unit 94 passed; API
integration 160 passed on real disposable PostgreSQL 17 (18 new trading
tests, including concurrent overspend, concurrent grant, replay, settlement
and collateral-bound checks); web build, lint and unit tests pass; connected
browser suite 6 passed (new signed-in prediction journey); demo browser suite
5 passed.

## Previous Checkpoint

**20 October 2026 web MVP resume: Phase 4B public catalog reads and the initial
frontend discovery integration are implemented and locally verified. The full
MVP is NOT complete.** The prior Phase 1-4A reports below are historical.
Hosted CI and hosted Supabase remain unverified release gates.

### Current feature ledger

| Workflow | Status | Actual boundary |
| --- | --- | --- |
| Public categories/events/markets | Complete for the initial read scope | Six versioned GET endpoints, restricted-role RLS, independent publication visibility, bounded keyset pagination and literal substring search |
| Category/event/market detail | Complete for initial discovery | Event/category links, explicit outcomes, active rules and authoritative source references; sources are references, not verified evidence snapshots |
| Discovery frontend | Complete for initial read scope | Home/Explore/Search use published markets; Categories/Events use real responses; detail routes, loading/empty/error/retry/pagination/refresh/mobile verified |
| Rich Home intelligence, entities, rankings, live prices | Not started server-side | Existing fixture components preserved in development demo mode only; no fabricated metrics in connected discovery |
| Authentication and profiles | Partial | Phase 3 API and RLS verified; frontend sign-in/sign-out, session refresh and profile editing are not integrated |
| Predictions and virtual points | Not started server-side | No quotes/pricing/ledger/position writes. Browser simulation is not authoritative and is unavailable in normal mode |
| Portfolio/activity/watchlists/bookmarks | Partial demo only | Normal routes explicitly unavailable, not fabricated empty authenticated accounts; no browser balance migration |
| Reviewer management | Partial | Internal authenticated publication command and audit proven; no reviewer HTTP/UI workflow or role bootstrap |
| Oracle | Separate local prototype | No settlement integration. Pending fixture regeneration check completed separately; see oracle ledger |
| Hosted release / independent adversarial testing | Not started | Neither deployment nor separate adversarial phase executed |

### Implemented changes and security contract

Migration `1792540800000_catalog_reads.sql` is additive; all four earlier SQL
migrations are unchanged. It adds public SELECT policies/column grants and
indexes, not publication writes or data promotions. Markets require a published,
non-fixture parent event, their own publication timestamp, production provenance
and an eligible lifecycle. Hidden categories never leak through associations.
Active rules/outcomes/sources inherit market visibility; internal fields remain
ungranted. Existing reviewer policies and write guards remain in place.

Public queries use the restricted pool, reject owners/BYPASSRLS, clear identity
context, parameterize values and run in one bounded read-only repeatable-read
transaction. Withdrawal takes effect on the next request; an in-flight response
uses one consistent snapshot. There is no push invalidation of an already
rendered page. No global totals or unsupported probabilities are returned.
See [the catalog contract](CATALOG_API_CONTRACT.md).

Normal frontend routes now use `VITE_API_URL` and never fall back to fixtures.
`VITE_DEMO_MODE=true` is honored only in Vite development mode. Existing fixture
pages and interactions are preserved, but simulated wallets, notifications,
market creation and probability drift are not presented as production operations.
The existing layout, navigation destinations, typography and palette remain;
unsupported statistics and rails are absent from connected screens.
The landing hero and its old promotional content are unchanged and still need
a release-content review for unsupported aggregate claims.

### Actual commands and outcomes

All commands ran in the actual checkout
`/Users/uniprocenergies/PersistenceLabs/raayo`, not the initially configured
nonexistent path. Writes used approved access. No production service was used.

| Directory | Exact command | Result |
| --- | --- | --- |
| API | `npm run build` | Exit 0 |
| API | `npm run typecheck` | Exit 0 |
| API | `npm run lint` | Exit 0, warnings denied |
| API | `npm run format:check` | Exit 0 |
| API | `npm test` | Exit 0, 89 tests in 7 files |
| API | `npm run test:integration` | Exit 0, 142 tests in 5 files, real disposable PostgreSQL 17 |
| Root | `npm run build` | Exit 0, TypeScript and Vite; large-bundle warning remains |
| Root | `npm run lint` | Exit 0, existing vendor/Fast Refresh warnings remain |
| Root | `npm run test:unit` | Exit 0, 3 tests |
| Root | `CI=true PLAYWRIGHT_PORT=5181 npm run test:ui` | Exit 0, 5 legacy demo/hero browser tests, 46.0 seconds |
| Root | `CI=true npx playwright test --config=playwright.catalog.config.ts` | Exit 0, 5 real-API/disposable-PostgreSQL browser tests, 6.5 seconds |
| Root and API, separately | `npm audit` and `npm audit --omit=dev` | All four exit 0, zero vulnerabilities |
| Hosted CI / Supabase | Not executed | Not claimed as verified |

Earlier intermediate checks found an erasable-TypeScript parameter property,
a test inference error and the old OpenAPI route-list expectation. These were
corrected, not suppressed. The first full API unit attempt had 88 pass / 1 fail;
the corrected run has 89 pass. The initial browser suite had four tests, then
pagination was added for five. A copy-path error created three duplicate
frontend files; only those accidental copies were removed after the correct
destinations were verified. No unrelated file was removed.

New database tests cover hidden/draft/fixture visibility, relationship filtering,
active rules, direct restricted-role reads, column/write denial, privileged-pool
refusal, pooled identity clearing, tied-label pagination, SQL-like search,
withdrawal during a snapshot, migration collision rollback/recovery/replay and
repeatable private seeds. Existing identity and publication concurrency tests
continue to pass. These results are NOT proof of trade/accounting correctness.

The five new browser tests trace category -> event -> market -> rules, refresh,
literal search/empty results, hidden and invalid requests, network-error retry,
cancelled stale navigation, next-page/back history and mobile navigation.
Only the failure test injects an HTTP 503; successful reads use the real API and
database. Desktop/mobile screenshots were inspected. The disposable harness
creates synthetic published records only in its owned test database, never by
promoting development fixtures. Its cleanup closes the API and removes its DB.

### Exact files in this implementation slice

Created:
- `services/api/migrations/1792540800000_catalog_reads.sql`: additive RLS/grants/indexes.
- `services/api/src/catalog/reads.ts`: DTOs, validation, bounded public transactions and reads.
- `services/api/src/catalog/routes.ts`: six real OpenAPI-backed GET routes.
- `services/api/test/catalog-reads.test.ts`: nine validation/documentation/failure tests.
- `services/api/test/catalog-reads.integration.test.ts`: eighteen PostgreSQL cases.
- `services/api/test/catalog-browser-server.ts`: isolated database-backed browser harness.
- `src/lib/catalog.ts`: transport DTOs, API client and development-only demo flag.
- `src/pages/Catalog.tsx`: connected catalog lists/details and explicit unavailable state.
- `.env.example`: public API configuration, no secrets.
- `playwright.catalog.config.ts`, `tests/catalog.spec.ts`: five end-to-end journeys.

Modified:
- `services/api/src/app.ts`: catalog registration.
- `services/api/test/app.test.ts`: exact OpenAPI route inventory.
- `services/api/test/database.integration.test.ts`,
  `catalog.integration.test.ts`, `identity.integration.test.ts`,
  `publication.integration.test.ts`: five-migration history and new read permissions;
  existing denial/immutability assertions retained.
- `src/App.tsx`: connect existing routes and add category/event/market detail routes.
- `src/components/layout/AppLayout.tsx`, `Navbar.tsx`, `Sidebar.tsx`: separate demo
  interactions from normal discovery; preserve existing chrome.
- `playwright.config.ts`: explicit demo regression mode and separate catalog suite.
- `.github/workflows/ci.yml`: add catalog browser suite and API locked install.
- `services/api/README.md`, this ledger and `CATALOG_API_CONTRACT.md`: current setup/contracts/evidence.

The previously staged oracle README and O2 documentation were reconciled
separately. No oracle contract/operator source, frontend/API dependency or
historical migration was changed. Existing root dependency/configuration changes
predate this slice and are preserved.

### Next implementation steps and release gates

1. Integrate Supabase browser sign-in/sign-out/session refresh with `/api/v1/me`,
   preserving fail-closed behavior and adding profile ownership browser tests.
   No hosted project is required to write the client or controlled local tests;
   actual email delivery/hosted Supabase behavior remains a separate gate.
2. Expose reviewer-only catalog inspection/publication HTTP routes and UI over
   the existing command, enforcing current DB role, reason and expected version.
   Add an explicit, audited role-bootstrap/content-authoring procedure. The
   normal seeded database intentionally has no publicly eligible content.
3. Implement deterministic pricing, immutable quotes, append-only virtual-points
   ledger, positions and idempotent atomic prediction transactions. Test
   overspending, concurrency and rollback against PostgreSQL before wiring UI.
   Grant/liquidity/exposure policies remain proposals, not enabled economics.
4. Connect portfolio/history and other personal workflows, then complete ordinary
   end-to-end coverage. No money, deposits, withdrawals or oracle settlement.
5. Review landing copy/metrics, empty-data onboarding, hosted identity/CI,
   backup/restore and operational boundaries before any controlled release.

Future independent adversarial phase remains separate and not executed:
- Multiple tabs, repeated clicks, replayed requests and simultaneous spending.
- Cross-user access, stale/expired sessions and client-state manipulation.
- Reviewer conflicts, revocation, withdrawal and stale expected versions.
- Invalid/oversized inputs, slow/offline responses and transaction failures.
- Back/forward navigation, empty datasets and unavailable/resolved records.
- Ambiguous resolution evidence; absence of evidence must not become NO.

## Historical Phase 1-4A Checkpoint

**Phases 1, 2 and 3 pass their local acceptance gates. Hosted CI and an external
Supabase development project have not been verified.**
No catalog endpoints, pricing, trading, frontend integration or deployment.

**Phase 4A publication controls pass their local acceptance gate.** The new
independent, default-private publication gate resolves the earlier schema blocker.
Category/event read endpoints remain unimplemented and outside this slice. See
[the publication contract](CATALOG_API_CONTRACT.md). Hosted CI and external
Supabase remain unverified release gates.

The API is a standalone package under `services/api`. Its public routes
are `/health/live`, `/health/ready` and `/api/v1/openapi.json`; protected routes
are `GET/PATCH /api/v1/me`. See
[local setup and runtime policy](../../services/api/README.md).

## Phase 4A Delivered

The 19 October visibility inspection stopped before creating read endpoints:
categories/events had no explicit publication gate. The user subsequently
authorized only Phase 4A to fill that gap. The additive fourth migration now
establishes PRIVATE/PUBLISHED/WITHDRAWN independently on each table, private
defaults for all existing/new rows, fixture exclusion, restricted reviewer
RLS/column grants and atomic append-only history. No existing record is promoted;
no parent/child publication is inferred.

The internal command requires a verified principal, an ACTIVE database-backed
MODERATOR/ADMIN profile, reason and expected version. It refuses privileged pools,
locks the actor before the target and reuses existing identity context/policies.
The database independently enforces reviewer eligibility, valid transitions,
server-controlled metadata and audit insertion. Eight concurrent identical
commands yield one success and seven conflicts. Read APIs, frontend changes,
role bootstrap and a production publication endpoint are absent. See the contract
for the narrow trigger-only SECURITY DEFINER audit helper and the distinction
between command version predicates and database constraints.

### Recovery and actual final verification

The interrupted run had passed API checks (80 unit/124 integration), frontend
build/unit and four audits, but no browser completion was recoverable. At resume,
no matching test/PostgreSQL processes remained; the old process handle and
temporary baseline were unavailable. No files were reset or cleaned. The current
tracked diff and untracked Phase 4A implementation were inspected, and a new
234-file hash baseline was taken before documentation edits. The whole gate was
rerun in `/Users/uniprocenergies/PersistenceLabs/raayo` on 20 October 2026. Prior
results are not substituted for the following final-file verification.

| Working directory | Exact command | Actual result |
| --- | --- | --- |
| `services/api` | `npm run build` | PASS |
| `services/api` | `npm run typecheck` | PASS, strict TypeScript |
| `services/api` | `npm run lint` | PASS, warnings denied |
| `services/api` | `npm run format:check` | PASS |
| `services/api` | `npm test` | PASS, 80 tests / 6 files, 6.57 seconds |
| `services/api` | `npm run test:integration` | PASS, 124 tests / 4 files, 10.07 seconds; real disposable PostgreSQL 17 |
| Root | `npm run build` | PASS, includes `tsc -b`; existing 825.31 kB bundle warning |
| Root | `npm run lint` | PASS, 89 existing warnings; invoked through Node spawnSync to count warnings |
| Root | `npm run test:unit` | PASS, 3 tests |
| Root | `CI=true PLAYWRIGHT_PORT=5181 npm run test:ui` | PASS, 5 tests, 41.9 seconds; fresh Chrome/WebGPU server |
| `services/api` | `npm audit` | PASS, 0 vulnerabilities |
| `services/api` | `npm audit --omit=dev` | PASS, 0 vulnerabilities |
| Root | `npm audit` | PASS, 0 vulnerabilities |
| Root | `npm audit --omit=dev` | PASS, 0 vulnerabilities |
| Hosted CI / external Supabase | Not run | Explicit release gates, not local failures |

Final review: `git diff --check` passed. A SHA-256 comparison of all 234 tracked
and non-ignored untracked files confirmed that this resume changed only this
status document, the catalog contract and the API README; no files were removed.
All ten Phase 4A files passed a separate whitespace/credential-pattern scan.
No temporary `.local-data/database.env` or matching Vitest, Playwright, test Vite
server or disposable PostgreSQL processes remained. No dependencies were installed
or changed during the resume; existing installed dependencies were audited above.

The new coverage adds 14 unit tests and 27 real PostgreSQL integration tests to
the existing 66/97 suites. The upgrade test applies Phase 1-3, seeds all approved
development drafts, adds synthetic production-category/event records and an
already-published market, then applies Phase 4A. All 24 categories and five events
remain PRIVATE/version 0; existing field values and market rows are unchanged.
It proves migration rollback after a synthetic object collision, recovery without
resetting data, exact four-entry migration history, replay and repeatable seeds.

Other cases cover authenticated success, missing/disabled/deleted profiles,
revoked provider eligibility, forged claims, reviewer revocation, fixtures,
cross-role permissions, independent category/event/market state, direct SQL
authorization guards, immutable audit history, forbidden audit helper invocation,
privileged-pool rejection, lock timeouts and audit failure rolling back state.
The production app is tested to have no new catalog/publication routes.

During the earlier implementation, the lock-observation assertion initially
failed because the migration role cannot view another role's query text. The
test now observes runtime queries using that same restricted runtime role; no
monitoring privileges were granted and the assertion was retained. The resumed
run passes this observed-lock test. This proves publication concurrency only,
not trading or accounting correctness.

### Phase 4A changed files

Created:
- `services/api/migrations/1792454400000_publication.sql`
- `services/api/src/catalog/publication.ts`
- `services/api/test/publication.test.ts`
- `services/api/test/publication.integration.test.ts`

Modified:
- `services/api/test/database.integration.test.ts`: four-migration expectations.
- `services/api/test/catalog.integration.test.ts`: migration history/recovery counts.
- `services/api/test/identity.integration.test.ts`: audit actor FK and upgrade counts.
- `services/api/README.md`: publication module/setup and updated runtime grants.
- `docs/backend/CATALOG_API_CONTRACT.md`: implemented state, authorization, audit,
  retry, withdrawal and future public-visibility contract, replacing the blocker.
- `docs/backend/IMPLEMENTATION_STATUS.md`: current acceptance evidence and boundary.

No frontend source, demo fixture, dependency manifest/lockfile, historical SQL,
identity implementation or CI workflow was changed by Phase 4A. Existing unrelated
working-tree edits remain preserved. The resume required documentation completion,
not restarting or replacing the implementation.

### Remaining limits and stop boundary

Hosted CI, actual Supabase behavior and hosted TLS/pooler deployment remain
unverified. JWT/account checks use controlled local signing keys/provider tests.
Trusted transaction-local identity is not a database-verified JWT; stolen runtime
SQL credentials or a malicious owner can bypass that trust boundary. The audit
helper has intentionally narrow owner execution; the API itself never uses an
owner connection. Role administration, publication UI/operator reconciliation,
cache invalidation and public catalog reads are not implemented.

Withdrawal preserves audit history and every related record's own state. Future
public reads must hide withdrawn records and their dependent projections, apply
each related object's eligibility independently, and exclude fixtures/internal
notes from every count/join/detail. Those APIs and their visibility tests require
separate authorization. No trading, pricing, settlement, oracle, push or deployment
was performed. Stop after Phase 4A acceptance; do not start another phase.

## Phase 3 Delivered

Implemented verified asymmetric Supabase identity plus fresh provider account
checks, protected profile routes, strict editable fields, server roles, a new
profile migration, application identity FKs, restricted column grants and real
transaction-local RLS. No Supabase service-role key or cloud project is needed
for the local test setup. See [identity contract](IDENTITY_PHASE_3.md).

The initial beta requires confirmed email and a non-anonymous provider account.
Identity mapping is independent of sign-in method. Existing profile fields are
not overwritten from untrusted provider metadata. Missing profiles are created
once; disabled/deleted profiles are denied, not recreated. USER/MODERATOR/ADMIN
come only from server-owned database fields. There are no role-assignment or
market moderation endpoints. The frontend remains an unauthenticated demo.

### Actual Phase 3 verification

Checks ran in `/Users/uniprocenergies/PersistenceLabs/raayo` after the isolated
workspace run, on macOS arm64, Node 22.18.0, npm 10.9.3 and native PostgreSQL 17.10.

| Check | Actual result |
| --- | --- |
| API `npm ci` | PASS, locked installation including only new dependency jose 6.2.12 |
| API `npm run typecheck`, `npm run build` | PASS, strict independent compilation |
| API `npm run lint`, `npm run format:check` | PASS, warnings denied |
| API `npm test` | PASS, 66 tests across 5 files, 6.33 seconds |
| API `npm run test:integration` | PASS, 97 tests across 3 files, 8.24 seconds, real disposable PostgreSQL |
| API full and production `npm audit` | PASS, zero findings in each |
| Frontend `npm ci` | PASS; frontend dependencies unchanged |
| Frontend `npm run build` | PASS, includes TypeScript; existing 825.31 kB chunk warning |
| Frontend `npm run lint` | PASS, existing 89 warnings unchanged |
| Frontend `npm run test:unit` | PASS, 3 tests |
| Frontend `CI=true PLAYWRIGHT_PORT=5181 npm run test:ui` | PASS, 5 tests, 43.5 seconds, fresh local Chrome/WebGPU server |
| Frontend full and production `npm audit` | PASS, zero findings in each |
| Hosted GitHub Actions | NOT RUN; no push or external trigger |
| External Supabase project | NOT RUN; no project or production credentials requested |
| Final review | PASS, phase-specific diff reviewed against preserved Phase 2 snapshot; historical SQL, fixture snapshot and frontend files unchanged |
| Secret/process cleanup | No real secrets found; only deliberate rejected-key test placeholder matched the scan. No temporary DB credentials or PostgreSQL processes remain |

The 66 unit tests include all prior 34 plus 32 identity cases. They validate
ES256/RS256 signatures, wrong keys, issuer/audience/expiration/not-before/issued-at,
required UUID claims, anonymous/privileged-token rejection, JWKS rotation with
cooldown, provider errors/timeouts/oversized bodies, current account eligibility,
configuration safety and role policy. Signing keys are generated in memory and
served by a controlled local HTTP provider. No private test keys are committed.

The 97 integration tests include all prior 54 plus 43 identity cases using real
PostgreSQL and the controlled provider. They cover concurrent profile creation,
persisted allowlisted edits, missing/invalid credentials, cross-user attempts,
forged metadata, protected fields, disabled/deleted profiles, revoked provider
eligibility, server-owned role enforcement, exact runtime column privileges,
actual RLS with transaction-local context cleanup, and rejection of owner pools.
Tests compare ACLs after denied/no-op GRANT rather than trusting SQL exit status.
This proves profile isolation, not trading/accounting concurrency correctness.

Fresh databases apply three migrations. An upgrade test preserves populated
Phase 2 fixture records, injects a synthetic orphan creator, proves transactional
failure leaves prior data/history intact, explicitly repairs only that disposable
test record, then replays the successful upgrade without resets. Historical
Phase 1/2 SQL and source fixtures remain unchanged. Production was not accessed.

Failures found and corrected before acceptance: locked reads of disabled rows
were hidden by UPDATE RLS and initially returned 500; they now yield a safe 403
without recreation. A permissions test initially expected GRANT to throw, but
PostgreSQL can emit a no-op warning; the test now verifies unchanged actual ACLs.
Profile transactions also explicitly reject privileged misconfiguration rather
than assuming the caller always uses a non-owner connection.

### Phase 3 changed files

Created:
- `services/api/migrations/1792368000000_identity.sql`
- `services/api/src/identity/auth.ts`
- `services/api/src/identity/policy.ts`
- `services/api/src/identity/profiles.ts`
- `services/api/src/identity/routes.ts`
- `services/api/test/identity-provider.ts`
- `services/api/test/identity.test.ts`
- `services/api/test/identity.integration.test.ts`
- `docs/backend/IDENTITY_PHASE_3.md`

Modified:
- `services/api/package.json`, `services/api/package-lock.json`: pinned JOSE only.
- `services/api/scripts/migration-runner.ts`: supplies the existing restricted
  runtime-role name through a parameterized setting for explicit grants.
- `services/api/src/app.ts`, `src/config.ts`, `src/errors.ts`, `src/logging.ts`:
  route registration, OpenAPI bearer security, validated optional auth config,
  safe 401 challenge and additional credential redaction.
- `services/api/test/app.test.ts`, `test/catalog.integration.test.ts`,
  `test/database.integration.test.ts`: real endpoint documentation and new
  migration count/history expectations; previous assertions retained.
- `services/api/.env.example`, `services/api/README.md`: setup and boundaries.
- `docs/backend/DOMAIN_MODEL.md`, `SCHEMA_PHASE_2.md`,
  `DEPENDENCY_SECURITY_REPORT.md`, `IMPLEMENTATION_STATUS.md`: current identity
  contract, historical boundary clarification and actual verification evidence.

### Remaining Phase 3 limitations

- External Supabase sign-in/confirmation delivery, actual deployment-version
  ban/delete/logout semantics, hosted key rotation and remote network/TLS/pooler
  behavior need a separate development-project smoke test. Controlled provider
  tests are not described as a real Supabase deployment.
- Only asymmetric ES256/RS256 and public publishable keys are supported. Legacy
  HS256 projects require a reviewed signing-key migration. No service-role secret
  is accepted or needed. Auth outages deny private access; health remains public.
- Runtime RLS context is trusted server state, not a cryptographically signed DB
  identity. Stolen SQL credentials or a malicious database owner are outside that
  protection. Parameterized SQL and the verified API boundary remain essential.
- No role administration endpoint/audited operator workflow, privacy-erasure
  workflow, phone-only eligibility, frontend login or refresh-token handling was
  added. Role bootstrap is a separately reviewed operator action, not self-service.
- Hosted CI, deployment, infrastructure, payments, pricing and trading remain
  untouched. No code was pushed. Existing user and frontend changes are preserved.

**Next catalog slice, after separate authorization:** read-only category/event
list/detail APIs with bounded pagination and independent publication visibility.
Phase 4A establishes the prerequisite controls only. No frontend integration or
fabricated probabilities/aggregates are authorized.

## Phase 2 Delivered

Historical Phase 2 evidence below is preserved. Its identity/permission notes
describe that earlier checkpoint and are superseded by the Phase 3 contract above.

The new catalog migration adds eleven normalized tables, database-enforced
outcome/publication/lifecycle invariants and immutable published definitions.
Phase 1 SQL is unchanged. The development seed maps all 21 registry records:
six non-publishable drafts and fifteen explicit exclusions, with complete raw
source snapshots. Details: [schema](SCHEMA_PHASE_2.md) and
[fixture review](FIXTURE_IMPORT_REVIEW.md).

The seed creates 23 categories, 11 entities, 4 events, 6 markets, 12 outcomes,
4 category-event links and 11 category-entity links. The four events do not have
sufficient explicit entity identity evidence, so no event-entity edges are
invented. No rule, source, price, balance, activity or resolved outcome is seeded.
Only the Budget's explicit date is stored as a DATE; unknown instants stay NULL.
All six drafts fail review completeness checks and fixture provenance separately
blocks publication even if missing fields are later filled. The excluded fifteen
remain in the snapshot and review report with distinct canonical mappings.

### Actual Phase 2 verification

All checks below ran in `/Users/uniprocenergies/PersistenceLabs/raayo` after
copying the reviewed changes from the isolated workspace. Local environment:
macOS arm64, Node 22.18.0, npm 10.9.3, native PostgreSQL 17.10. The database
tests start genuine disposable PostgreSQL processes with separate runtime and
migration roles. No mock or simulated database is counted as integration proof.

| Check | Actual result |
| --- | --- |
| API `npm ci` | PASS, locked install, 0 vulnerabilities |
| API `npm run typecheck`, `npm run build` | PASS, strict independent compilation |
| API `npm run lint`, `npm run format:check` | PASS, no warnings |
| API `npm test` | PASS, 34 tests across 4 files |
| API `npm run test:integration` | PASS, 54 tests across 2 files, 8.65 seconds |
| API full and production `npm audit` | PASS, 0 findings in both |
| Manual `db:local` and migration CLI | PASS, 2 applied; replay reports 0 |
| Explicit seed CLI, twice | PASS, identical 21 inventory / 6 drafts / 15 excluded / 23 categories / 11 entities / 4 events |
| Disposable helper cleanup | PASS, SIGTERM exit 143; credential file removed; native process stopped |
| Frontend `npm ci` | PASS, locked install |
| Frontend `npm run build` | PASS, includes TypeScript; existing 825.31 kB chunk warning |
| Frontend `npm run lint` | PASS, existing 89 warnings retained |
| Frontend `npm run test:unit` | PASS, 3 tests |
| Frontend `CI=true PLAYWRIGHT_PORT=5181 npm run test:ui` | PASS, 5 tests, 46.1 seconds, fresh Chrome/WebGPU server |
| Frontend full and production `npm audit` | PASS, 0 findings in both |
| Final review | PASS, tracked diff check and whitespace check on all 38 untracked files; no secret-pattern matches; no temporary credentials included |
| Preservation | Phase 1 migration, both lockfiles and pre-existing Vite configuration match preserved copies byte-for-byte |
| Hosted GitHub Actions | UNVERIFIED, not run or triggered; existing jobs already discover both integration files |

The 54 integration tests comprise the existing 8 foundation tests and 46
catalog tests. They cover fresh migrations/history/replay, foreign keys,
required market events, valid unique outcomes, unique relationships, dates and
timezones, lifecycle failures, immutable published definitions and history,
real concurrent publication/outcome editing, repeatable seeds and preservation
of changed drafts, ambiguous imports, failed-migration rollback/recovery, and
existing health/readiness and runtime permission failures. This is **not** proof
of trade execution, ledger correctness or concurrent-spending safety.

Phase 2 added no dependencies and changed neither lockfile. The Phase 1
security remediation remains in place, including frontend-only router DOM.
CI was inspected: isolated PostgreSQL service, locked installs, tests and
unweakened full/production audits remain configured. A workflow file is not
evidence of a remote pass. No code was pushed and no deployment was triggered.

### Phase 2 changed files

Created:
- `services/api/migrations/1792281600000_catalog.sql`
- `services/api/fixtures/demo-markets.snapshot.json`
- `services/api/scripts/fixture-inventory.ts`
- `services/api/scripts/development-seed.ts`
- `services/api/scripts/seed.ts`
- `services/api/src/markets/lifecycle.ts`
- `services/api/test/catalog.integration.test.ts`
- `services/api/test/fixtures.test.ts`
- `docs/backend/SCHEMA_PHASE_2.md`
- `docs/backend/FIXTURE_IMPORT_REVIEW.md`

Modified:
- `services/api/package.json`: explicit `db:seed` command only.
- `services/api/scripts/migration-runner.ts`: optional internal migration
  directory for isolated failure/recovery tests; default CLI unchanged.
- `services/api/test/database.integration.test.ts`: expect both migrations.
- `services/api/README.md`: migration, seed, safety and test instructions.
- `docs/backend/DOMAIN_MODEL.md`: corrected implemented contract, identity
  mapping boundary and distinction from future proposals.
- `docs/backend/IMPLEMENTATION_STATUS.md`: this evidence and progress ledger.

All prior Phase 0/1 and user changes remain preserved. Frontend source, fixtures,
routes, visual identity and browser tests were not modified by Phase 2.

### Deliberate limitations and next gate

- Structural lifecycle/publication enforcement is in PostgreSQL, not only the
  TypeScript command. Moderator authorization and independent review are absent;
  the runtime role has no catalog privileges and there is no mutation endpoint.
- RESOLVED/ARCHIVED remain unreachable; cancellation is pre-publication only.
  No post-publication amendment, void or settlement path is enabled.
- A nonempty criterion/HTTPS source is structurally valid, not evidence of
  objective or authoritative content. Human review remains required.
- Creator/actor UUIDs are nullable with no identity FK yet. Phase 3 must validate
  existing values and add application-profile FKs in a new migration, without
  coupling local SQL to Supabase-managed internal tables.
- Seed provenance is immutable and cannot be promoted by changing a flag.
  Future reviewed production import is separate; no guessed facts fill gaps.
- Database-owner trigger bypass, migration name-only tracking, verified runtime
  RLS/permissions, backups/restores and deployed pooler/TLS behavior remain
  operational gates. Seed host guards cannot detect a production SSH tunnel.

**Next smallest safe slice, only after separate Phase 3 authorization:** an
application profile/provider-subject mapping, verified Supabase token boundary,
and denied-access/ownership tests against an isolated development environment.
Add creator/actor FKs and least-privilege runtime policies in forward migrations.
Do not begin catalog endpoints, trading, payments, oracles or deployment yet.

## Phase 1 Implemented

- Strict TypeScript; Fastify app factory separate from process startup.
- Zod environment validation, generic error envelopes and generated OpenAPI.
- Server-generated request IDs; redacted structured logs without raw request
  URLs, headers, bodies, SQL or exception details.
- Exact-origin CORS, security headers, rate limits, body limits, untrusted proxy
  headers and bounded HTTP/database timeouts.
- Liveness independent of PostgreSQL; readiness runs a bounded real SELECT.
- Graceful SIGINT/SIGTERM shutdown, in-flight draining and forced deadline.
- Explicit versioned SQL migration command, separate role validation,
  transaction/order/advisory-lock protection, private namespace/history only.
- Real disposable PostgreSQL 17 with random credentials and distinct restricted
  application/migration roles. No OS user creation and no cloud credentials.
- CI workflow for locked installs, API/frontend checks, PostgreSQL service
  integration tests, audits and Chrome/WebGPU browser tests.
- Focused frontend dependency remediation. Router DOM was updated in the
  frontend only, never added to the API.
- Secret ignores and placeholder environment examples.

## Phase 1 Verification Evidence (Preserved)

Local environment: macOS arm64, Node 22.18.0, npm 10.9.3. Checks first ran in an
isolated copy, avoiding the existing preview server, then were repeated in the
actual checkout at `/Users/uniprocenergies/PersistenceLabs/raayo`. A workflow
definition is not a successful hosted CI run.

| Check | Observed result |
| --- | --- |
| Frontend `npm ci` | PASS, clean locked install |
| Frontend `npm run build` (includes `tsc -b`) | PASS; existing 825.31 kB chunk warning |
| Frontend `npm run lint` | PASS with 89 baseline warnings: 88 vendor, 1 Sidebar fast-refresh |
| Frontend `npm run test:unit` | PASS, 3 tests |
| Frontend `CI=true PLAYWRIGHT_PORT=5181 npm run test:ui` | PASS, 5 tests, 46.5 seconds, fresh server in actual checkout |
| Frontend full and production audits | PASS, 0 findings in each |
| API `npm ci` | PASS using npm 10 after lockfile generation |
| API build and strict typecheck | PASS |
| API lint | PASS, warnings denied |
| API unit tests | PASS, 30 tests after final changes |
| Real PostgreSQL integration | PASS, 8 tests on native PostgreSQL 17.10; rerun after migration-tooling and helper changes |
| API full and production audits | PASS, 0 findings after final tooling upgrade |
| API formatting | PASS, `npm run format:check` |
| Documented local workflow | PASS: `db:local`, explicit migration, compiled server; live/ready/OpenAPI all HTTP 200 |
| Local helper cleanup | PASS after correction: SIGTERM exit 143, no raw error, generated credential file removed, no PostgreSQL process left |
| Final diff | PASS, `git diff --check`; pre-existing Vite changes preserved |
| Hosted GitHub Actions | NOT RUN; workflow added only |
| Production Supabase/TLS, deployment, auth, ledger concurrency | NOT RUN / not part of Phase 1 |

The real DB suite starts a native PostgreSQL 17 server and asserts its version.
It checks actual connectivity, explicit migration application and replay,
absence of startup migrations, permission denials, incorrect credentials,
unreachable server, exhausted pool, SQL timeout/recovery, connection loss, and
compiled-server SIGINT/SIGTERM shutdown. It does not use database doubles.
Unit HTTP/lifecycle tests use doubles only to isolate handler behavior; they
are not counted as database or transaction-concurrency evidence.

Initial failures fixed: strict logger type mismatch, unsafe malformed-URL
validation, an OpenAPI assertion expecting const instead of the generated enum,
deprecated Fastify logging configuration and inconsistent malformed-CORS
preflight errors. A manual local-helper smoke test also exposed a race between
our signal handler and embedded-postgres's exit hook, followed by an idle-client
error during shutdown. The helper now leaves native cluster shutdown to its
owner, removes its private credential file synchronously on exit, and handles
idle admin connection errors without raw logs. Startup/SIGTERM cleanup was
rerun successfully. npm 10's initial Vitest peer-resolution crash was resolved by
generating the lock with a temporary npm 11 invocation; normal npm 10 locked
installation then passed. No audit/peer checks were weakened.

## Phase 1 Changed Files

New standalone package:
- `services/api/package.json`, `services/api/package-lock.json`
- `services/api/tsconfig.json`, `services/api/tsconfig.build.json`
- `services/api/vitest.config.ts`, `services/api/.env.example`, `services/api/README.md`
- `services/api/src/app.ts`, `src/config.ts`, `src/db.ts`, `src/errors.ts`,
  `src/logging.ts`, `src/server.ts`, `src/shutdown.ts` (all under services/api)
- `services/api/scripts/migrate.ts`, `scripts/migration-runner.ts`,
  `scripts/disposable-database.ts`, `scripts/local-db.ts` (all under services/api)
- `services/api/migrations/1781800000000_foundation.sql`
- `services/api/test/app.test.ts`, `test/config.test.ts`,
  `test/shutdown.test.ts`, `test/database.integration.test.ts` (all under services/api)

Root changes: `.gitignore`, `package.json`, `package-lock.json`,
`playwright.config.ts`, `.github/workflows/ci.yml`, `README.md`,
`ARCHITECTURE.md`, `BACKEND_PLAN.md`,
`docs/backend/DEPENDENCY_SECURITY_REPORT.md`, and this ledger.
The Playwright change only permits an isolated port and enforces strict binding.
No frontend component, scene, route or browser-local state code was changed.
Pre-existing `vite.config.ts` changes remain untouched.
Phase 0 `REPOSITORY_AUDIT.md` remains preserved; Phase 2 updates `DOMAIN_MODEL.md`
while retaining its original inventory and future proposals.

## Phase Ledger

| Phase | State | Next acceptance requirement |
| --- | --- | --- |
| 0. Discovery | Complete | Historical evidence preserved in audit/domain docs |
| 1. Foundation | Local acceptance passed | First hosted CI run remains unverified |
| 2. Database/graph | Local acceptance passed | Hosted CI unverified; no auth or catalog HTTP access enabled |
| 3. Identity | Local acceptance passed | External Supabase project and hosted CI smoke checks remain unverified |
| 4A. Publication controls | Local acceptance passed | Hosted CI/Supabase remain separate release gates |
| 4. Catalog reads | Not implemented | Separate authorization; public DTOs, visibility through joins/counts and bounded pagination |
| 5. Pricing/quotes | Not started | Deterministic pricing, precision, expiry and version tests |
| 6. Ledger/execution | Not started | Real transactional and concurrent-spending proof |
| 7. Moderation | Not started | Persisted review and immutable published rules |
| 8. Resolution | Not started | Evidence, disputes, auditable finality and settlement |
| 9 onward | Not started | Jobs, live data, analytics, operations and deployment |

Do not infer a working prediction product from foundation tests. The existing
frontend still uses static/demo data and localStorage. Browser balances are not
authoritative, and nothing has imported them into PostgreSQL.

## Remaining Boundaries

- Hosted CI has not executed. Its PostgreSQL service-container path and macOS
  runner WebGPU capability must be verified in the first authorized CI run.
- No production database connection, TLS certificate, pooler or cloud account
  has been accessed. No deployments, paid resources, payments or blockchain.
- In-memory rate limiting and no proxy trust are intentional local defaults,
  not distributed production abuse controls.
- Npm audits do not cover the vendored landing JS or native PostgreSQL binary
  supply chain. Existing lint/bundle warnings remain documented, not suppressed.
- Remaining fixture/date/rule ambiguity, browser storage inconsistencies, catalog
  access policies, backups, restores, settlement and trade concurrency remain
  later gates. Profile RLS and identity are implemented as documented above.
- **This task stops after Phase 4A acceptance.** Category/event read endpoints,
  Phase 5, frontend integration, trading, push and deployment are out of scope.

## Reproduction

API commands and isolated PostgreSQL setup are in `services/api/README.md`.
At root run `npm ci`, `npm run lint`, `npm run build`,
`npm run test:unit`, `CI=true PLAYWRIGHT_PORT=5181 npm run test:ui`,
`npm audit`, and `npm audit --omit=dev`. Chrome/WebGPU are required for the
existing hero test. Never count a reused server from another checkout as proof
of the updated dependencies.
