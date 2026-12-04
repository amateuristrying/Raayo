# Catalog Publication and Read API Contract

## Phase 4B: implemented public reads

Updated 20 October 2026. Phase 4A publication commands below remain internal;
the following public HTTP surface now exists under `/api/v1`:

| GET route | Response |
| --- | --- |
| `/categories` | `{ items: Category[], nextCursor: UUID or null }` |
| `/categories/:slug` | Category `{ id, slug, name }` |
| `/events` | Paginated Event records |
| `/events/:slug` | Event plus eligible `categories` (maximum 50), `hasMoreCategories` |
| `/markets` | Paginated Market records |
| `/markets/:slug` | Market plus explicit ordered `outcomes`, active `rules`, `sources` (maximum 50), `hasMoreSources` |

Event: `id, slug, title, status, scheduledDate, startsAt, endsAt, timezone`.
Market: `id, slug, eventId, eventSlug, question, marketType, status, opensAt,
locksAt, resolutionDeadline`. Timestamps are ISO UTC strings; date-only values
remain date strings. Unknown event dates are null, not invented timestamps.
Rule DTO includes version, criteria, deadline, timezone, ambiguity,
cancellation, postponement and void/refund policies. Source DTO includes
authority, HTTPS URL and primary flag. References are not verified evidence.
No profile, actor, moderation reason, provenance, historical draft rule,
statistics, probability or price fields are returned.

All lists accept `limit` (integer 1-50, default 20), `after` (UUID) and `q`
(trimmed literal substring 1-120 characters). Events additionally accept a
category slug; markets accept category and event slugs. Unknown query fields,
repeated scalar parameters and invalid values fail 400. Path/filter slugs are
lowercase alphanumeric/hyphen and at most 200 characters. New content-authoring
must respect that API limit; the historical database slug check has no length cap.
No client-controlled SQL sorting or raw patterns are accepted.

Ordering is ascending immutable UUID, not rank, popularity or chronological order.
Each query fetches `limit+1` and returns a cursor only when another row exists.
Cursors are untrusted validated positions, not access credentials. UUID order
provides a unique tie-breaker even with identical names/titles. Separate page
requests do not promise a historical snapshot: concurrent inserts before the
cursor will appear on a fresh traversal. No global count or hidden-record total.
Empty lists return 200 with `items: []`, `nextCursor: null`.
Unavailable/hidden details both return 404 `NOT_FOUND`; unavailable/unsafe
database access returns sanitized 503. Existing common error envelope applies.

### Database and visibility

The fifth additive migration, `1792540800000_catalog_reads.sql`, adds seven
public SELECT policies and three partial ID indexes; it grants only explicit
public columns to the existing runtime role. No data is changed or promoted.
Categories/events must each be PUBLISHED with production provenance. Their
business lifecycle does not establish publication. Explicitly published
postponed/cancelled/unknown events remain useful factual context and are not
silently reclassified.

Markets additionally require non-null `published_at`, production provenance
and status LIVE, LOCKED, RESOLVING, RESOLVED or ARCHIVED. The last two are future
read compatibility, not new allowed lifecycle transitions. DRAFT,
PENDING_REVIEW and CANCELLED are excluded. A hidden parent event hides the market,
outcomes, rules and sources. Category-event associations require both sides
eligible. A private category does not hide an independently published event
globally, but cannot appear in its associations or category-filtered projections.

RLS applies to direct runtime reads as well as HTTP. Related definitions use
the market's RLS and only its active rule version. Existing reviewer SELECT
policies remain for the internal command; public handlers explicitly clear
transaction-local identity, so sending a reviewer token does not widen public
responses. Public endpoints never accept an actor or role claim.

Each request uses a single REPEATABLE READ, READ ONLY transaction with a
2-second statement timeout and 1-second lock timeout, plus existing connection,
query and HTTP bounds. Owner, BYPASSRLS and privileged/missing-RLS configurations
are rejected. All values are SQL parameters. No elevated pool or SECURITY
DEFINER read helper exists. Writes/audit permissions remain unchanged.

Withdrawal applies to the next request. A response already in flight uses its
consistent pre-withdrawal snapshot; a browser that has rendered a response is
not live-invalidated. HTTP responses are `no-store`; no search index/cache exists.
Explicit re-publication restores only that record's eligibility.

### Frontend and verification

Connected Home/Explore/Search, Categories/Events and detail pages consume these
DTOs. Failure never triggers a fixture fallback. Existing demo components run
only with `VITE_DEMO_MODE=true` under the development server, never in a production
build. Unimplemented account/prediction workflows are explicitly unavailable.

The local gate has 89 API unit tests, 142 real PostgreSQL tests, 3 existing
frontend unit tests, 5 existing demo/hero browser tests, and 5 new database-backed
catalog browser tests. Exact commands, intermediate failures, changed files,
limits and next steps are in [the ledger](IMPLEMENTATION_STATUS.md).
Hosted CI and hosted Supabase remain unverified. No read implementation proves
pricing correctness, evidence truth or prediction transaction safety.

## Historical Phase 4A Contract (unchanged publication semantics)

Updated: 20 October 2026. Implemented: independent category/event publication
controls, an internal authorized command and transactional audit history.
Read endpoints and frontend integration are not implemented. See
[implementation status](IMPLEMENTATION_STATUS.md) for final acceptance evidence.

## Scope and migration

`services/api/migrations/1792454400000_publication.sql` is the fourth, additive
migration. The three historical migrations are unchanged. Apply it explicitly
using the existing separate migration connection and `npm run db:migrate` from
`services/api`; application startup never migrates or seeds the database.
No production database was accessed or modified during verification.

Each `categories` and `events` row gains:

| Column | Contract |
| --- | --- |
| `publication_state` | NOT NULL, default `PRIVATE`; constrained to `PRIVATE`, `PUBLISHED`, `WITHDRAWN` |
| `publication_version` | NOT NULL BIGINT, default 0; database increments on each transition; bounded to the JavaScript safe integer range |
| `publication_reason` | NULL initially; a trimmed, nonempty reason of at most 1,000 characters is required for each transition |
| `publication_changed_at` | NULL initially; database-generated TIMESTAMPTZ on transition |

Existing rows receive only private/zero/null defaults. No existing record is
approved based on provenance, dates, event status, relationships or published
markets. Insertion triggers reject attempts to create an already-published or
withdrawn record, even through ordinary migration-owner DML. Constraints require
consistent state/metadata and keep `development_fixture` records PRIVATE.
Runtime catalog insertion is not granted. Seeds/imports remain subject to the
same defaults and triggers; no fixture source or seed logic was changed.

Allowed transitions are `PRIVATE -> PUBLISHED`, `PUBLISHED -> WITHDRAWN`, and
`WITHDRAWN -> PUBLISHED`. There is no transition back to PRIVATE. Publication is
editorial approval, independent of `events.status`, market lifecycle, resolution
rules, outcomes and trading. Every operation affects exactly one category/event.
Publishing or withdrawing never cascades changes to related records.

The new migration is transactional and name-tracked by the existing runner.
Replays do nothing. Failed application rolls back DDL, grants, policies and its
history entry. A populated-upgrade test deliberately introduces a conflicting
table after Phase 3, verifies rollback, removes only that disposable test
collision and retries successfully. Destructive down migration is refused;
post-application corrections require a reviewed forward migration.

## Internal command and authorization

`src/catalog/publication.ts` exports `changePublication(pool, principal, command)`
and the explicit `requirePublicationCapability` policy. This is an internal
service, not an HTTP endpoint or a privileged CLI. Only callers using Phase 3's
verified JWT and fresh Supabase account-status check may supply the trusted
principal. A body/header user ID or role is never proof of identity.

The strict command contains only:
- `recordType`: `category` or `event`.
- `recordId`: UUID.
- `action`: `PUBLISH` or `WITHDRAW`.
- `expectedVersion`: integer 0 through `Number.MAX_SAFE_INTEGER - 1`.
- `reason`: trimmed, nonempty, maximum 1,000 characters.

Unknown fields, including actor/role/state claims, are rejected. The service
uses only the restricted runtime pool, refuses owner/BYPASSRLS/privileged role
configuration, establishes transaction-local identity context and reads the
matching application profile. Missing, disabled or deleted profiles fail closed;
the command does not create profiles. Only an ACTIVE profile with a current
database role MODERATOR or ADMIN has publication capability. No client claims,
token metadata, public profile update or self-service role assignment can grant it.

The transaction locks the actor `FOR SHARE` before updating the target, preserving
a consistent lock order and serializing against role/status revocation. If
revocation wins the lock first, the command sees the revoked state and fails. If
an authorized command wins first, it commits before the revocation can complete.
SQL values are parameterized; table selection is a fixed internal allowlist.
Statement timeout is 2 seconds, lock timeout 1 second, and idle transaction
timeout 5 seconds; the existing pool also bounds connection/client query waits.

## Database enforcement and audit

Category/event RLS now permits narrowly scoped reviewer operations only. An
ACTIVE MODERATOR/ADMIN profile must match both transaction-local issuer and
provider subject. Existing profile RLS and grants are unchanged. No public-read
policy is installed, even for published rows.

Runtime privileges on each target table are limited to:
- SELECT of `id`, `publication_state`, `publication_version`, subject to RLS.
- UPDATE of `publication_state`, `publication_reason`, subject to RLS.

No title/name/lifecycle/provenance/version/timestamp writes, INSERT, DELETE,
TRUNCATE, schema changes or migration access are granted. The invoker-rights
publication guard independently locks and checks the current reviewer profile,
rejects invalid transitions and fixtures, and generates version/timestamp.
Thus bypassing the TypeScript role check does not bypass publication authorization.

`catalog_publication_history` records UUID audit ID, record type/ID, one concrete
category/event FK, action, previous/next state, per-record version, profile actor
FK, reason and timestamp. A uniqueness constraint on `(record_type, record_id,
version)` prevents duplicate version history. FKs and checks enforce target and
transition integrity. UPDATE, DELETE and TRUNCATE guards make history append-only.
Runtime receives no history SELECT/INSERT/UPDATE/DELETE/TRUNCATE privileges.

A narrowly scoped, trigger-only SECURITY DEFINER audit function inserts the
history row in the same statement/transaction. This is not a privileged API
connection. Its owner is the migration role; its search path is fixed, its table
targets are checked, and direct EXECUTE is revoked from runtime and PUBLIC.
Because this helper runs as owner, it does not rely on profile RLS internally:
it explicitly rechecks issuer, subject, ACTIVE status and reviewer role, then
derives the actor itself. It never accepts an actor argument. The preceding
invoker guard and the caller's UPDATE remain subject to the restricted role.
An audit insert failure rolls back state, version and timestamp as well.

## Versions, conflicts and safe retries

The command embeds `expectedVersion` in the conditional UPDATE. PostgreSQL row
locking and predicate re-evaluation ensure concurrent requests for one version
cannot both transition it. Database triggers enforce monotonic versions and
valid transitions; the requirement to supply an expected version belongs to this
command contract, not a standalone database CHECK. Direct authorized SQL must
also use version predicates when implementing commands.

Successful commands return `{ recordType, recordId, state, version }`. Replaying
an old version or requesting the current state returns a safe 409 without an
extra audit entry, including after a withdrawal/re-publication cycle. This is
conflict-based retry safety, not cached idempotent-success replay. A missing
target also returns the same generic conflict. An exact direct SQL state/reason
no-op creates no audit event; reason-only edits are rejected by the trigger.

Malformed commands map to 400, insufficient capability/account eligibility to
403, invalid/stale/fixture transitions to 409, and unavailable/unsafe storage or
lock timeout to 503. Phase 3 authentication fails before the command when
credentials/provider eligibility are invalid. Responses do not contain SQL,
database secrets or raw driver errors. On an uncertain connection failure around
COMMIT, retry only the same expected version; never increment it automatically.
There is no automatic retry or operator reconciliation endpoint in 4A.

## Withdrawal and future public visibility

No read API ships in 4A. These are requirements for a separately authorized read
implementation, not claims about existing responses:

- Only an explicitly PUBLISHED, non-fixture category/event is publicly eligible.
- Withdrawal removes that record from public list/detail results, relationships,
  counts and search. Hidden and missing detail records must look identical.
- Withdrawing a category hides its category-specific views and associations; it
  does not withdraw independently published events or markets.
- Withdrawing an event hides the event and its dependent event/market projections
  from public discovery. It does not change market lifecycle or definitions.
  A published market alone must never expose its private/withdrawn parent event.
- Related categories, events and markets require their own eligibility checks.
  Parent approval never grants approval to a child, nor the reverse. Internal
  reasons, actor identities and history must never enter public DTOs or counts.
- Future caches/search indexes must recheck eligibility or invalidate on withdrawal;
  no caching, indexing, outbox or notification mechanism is implemented here.

The four proposed category/event list/detail routes remain absent. Their DTOs,
pagination, public RLS/grants and visibility-through-join tests are a later gate.

## Verification and limitations

The final resumed run uses real disposable PostgreSQL 17 and the restricted
application role. It covers fresh migrations, populated upgrades including an
already-published child market, failed-migration recovery, repeated seeds,
default-private inserts, authenticated role checks, direct SQL/RLS failures,
audit permission/immutability, atomic rollback, observed role-revocation lock
contention, bounded waits and eight competing requests producing one success.
See [the exact commands and outcomes](IMPLEMENTATION_STATUS.md#phase-4a-delivered).

Hosted Supabase behavior, hosted CI and hosted network/TLS/pooler behavior remain
unverified release gates. Controlled local keys/providers are not hosted proof.
Identity GUCs are trusted backend context, not database-verified JWTs; stolen
runtime SQL credentials could impersonate that context. Database owners can
disable triggers/change privileges. These safeguards do not defend against a
compromised server or malicious DBA. No browser receives runtime credentials.

No role-bootstrap/administration workflow, publication UI or production write
endpoint is included. Human reviewers remain responsible for editorial truth;
a reason string is not proof of authoritative evidence. There are no fixture
promotions, frontend changes, catalog read endpoints, market engine changes,
payments, oracles, infrastructure, push or deployment in this slice.
