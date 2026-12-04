# Phase 2 PostgreSQL Contract

Updated: 19 October 2026. This preserves the implemented Phase 2 catalog contract,
not a trading API. [Phase 3 Identity](IDENTITY_PHASE_3.md) subsequently adds
profiles, creator/actor FKs, private profile routes and narrowly scoped runtime
profile privileges. The Phase 2 authorization/next-step notes below describe
the earlier boundary, superseded only where that Phase 3 contract specifies.

## Migration and ownership

`1781800000000_foundation.sql` is unchanged. The additive migration
`1792281600000_catalog.sql` creates eleven tables inside private schema `raayo`.
The existing migration runner applies ordered SQL files under an advisory lock
and transaction, records names in `raayo_migrations.versions`, and safely skips
already-applied names. It does not run at API startup. Never edit an applied
migration; it is name-tracked, not checksum-tracked. Destructive down migration
is deliberately refused; corrections require a reviewed forward migration.

Migration credentials own DDL. No catalog privileges were granted to the
runtime role. No Supabase-managed tables, RLS policies, public data API access,
new roles or privileged browser credentials are introduced. Superusers/table
owners can disable triggers; the safeguards below are data integrity controls,
not a security boundary against a malicious database administrator.

## Tables

| Table | Keys and important constraints |
| --- | --- |
| `categories` | UUID PK; unique immutable slug; nonempty name |
| `entities` | UUID PK; unique immutable slug; nonempty name; constrained person/team/company/organization/product/competition/indicator/other type |
| `events` | UUID PK; unique immutable slug; title; independent status; optional DATE and TIMESTAMPTZ schedule; valid timezone for known instants; ordered start/end; explanation required for postponed/cancelled |
| `event_entities` | Composite PK `(event_id, entity_id)`; both FKs; nonempty relationship description |
| `category_events` | Composite PK `(category_id, event_id)` and both FKs |
| `category_entities` | Composite PK `(category_id, entity_id)` and both FKs |
| `markets` | UUID PK; unique immutable slug; required event FK; question/type/status; optional creator UUID; ordered open/lock/resolution instants; composite FK to own active rule version |
| `market_outcomes` | UUID PK; market FK; market-scoped unique identifier and display position; position 0-99; nonempty label; immutable market ownership |
| `market_rule_versions` | Composite PK `(market_id, version)`; positive version; market FK; criteria/deadline/timezone/ambiguity/cancellation/postponement/void-refund policy; append-only |
| `market_rule_sources` | UUID PK; composite rule FK; unique URL per rule version; authority name; HTTPS source reference and primary flag |
| `market_status_history` | UUID PK; monotonic sequence for ordering; market and rule FKs; from/to status, reason, actor and timestamp; trigger-generated append-only history |

Categories, entities, events and markets have immutable provenance and optional
unique fixture keys: `development_fixture` requires a key; `production` forbids
one. A fixture cannot be converted into a production record by updating its
provenance. No anonymous production user is invented.

Mutable catalog rows/outcomes have server-maintained `updated_at` and immutable
IDs/creation timestamps. Relationships and append-only records have
`created_at`. Event cancellation does not automatically cancel markets or
invent financial consequences. An unknown event status/date remains unknown.

Indexes cover slug lookup, each relationship in both directions, markets by
event, markets by status/lock time, optional creator, event schedule, rule
lookup, outcome lookup and per-market history sequence. There are no speculative
search, leaderboard or pricing indexes without corresponding query contracts.

## Integrity and lifecycle

All structural invariants below are enforced in PostgreSQL, including for
direct SQL writers with normal DML permissions:

- Every committed market has 2-100 outcomes. Binary means exactly `yes` and
  `no`; multi-outcome identifiers are explicit and market-scoped.
- Market creation and outcome insertion must share a transaction. Deferred
  constraint triggers validate the final state at commit. The active-rule FK
  is also deferred to support transactional rule attachment.
- Submission/publication requires open/lock/deadline instants, a complete
  active rule version whose deadline matches the market, and at least one
  primary source reference. Rules contain all required policy text.
- Transition checks run immediately and again against final transaction state.
  Temporarily entering review and returning to draft cannot bypass checks.
- Published outcomes and sources cannot be inserted, updated or deleted.
  Published question, event, type, creator, dates, provenance and active rule
  pointer cannot change. `published_at` is database controlled.
- All rule versions are immutable even before publication. Correct a draft
  by inserting a new version and explicitly selecting it. The published active
  pointer stays frozen. Additional proposed rule rows are possible, but a full
  post-publication amendment/source workflow is intentionally not implemented.
- Definition writes lock the parent market, serializing them with publication.
  Tests prove an outcome edit waiting on publication is rejected after commit.
- History is generated for creation and status transitions. Direct inserts,
  updates and deletes are blocked. Market deletion and TRUNCATE of market,
  outcome, rule, source and history tables are blocked.

Allowed transitions:

| From | To |
| --- | --- |
| DRAFT | PENDING_REVIEW, CANCELLED |
| PENDING_REVIEW | DRAFT, LIVE, CANCELLED |
| LIVE | LOCKED |
| LOCKED | RESOLVING |

Publication additionally requires `opens_at <= now < locks_at` and non-fixture
provenance. `RESOLVED` and `ARCHIVED` are reserved values but cannot be inserted
as an initial state or reached in this phase. Cancellation is pre-publication
only. No reopening, settlement, post-publication void or automatic scheduler
is implemented.

`src/markets/lifecycle.ts` is an internal parameterized command contract:
market ID, expected status, target status, nonempty reason and optional actor.
It rejects stale commands and unknown fields. Its caller owns the transaction.
Structural transition enforcement is in database triggers, not only this
TypeScript helper. Authenticated ownership, role checks, verified actor identity
and independent reviewer approval are **not implemented**. The database can
require policy text and a source reference; it cannot establish that prose is
objective or that a URL is actually authoritative. Human review is a later gate.

## Development fixtures

See [Fixture Import Review](FIXTURE_IMPORT_REVIEW.md) for all 21 source IDs,
canonical UUIDs, source paths and individual decisions. Raw source snapshots
are committed, including all fifteen excluded records. No markets are merged.

The default seed inserts 23 categories, 11 entities, 4 events, 4 category-event
links, 11 category-entity links, 6 draft markets and 12 binary outcomes. No rule
versions, sources, publication dates or fake activity are seeded. No event-entity
edges are invented for those four events. Only the Budget fixture's explicit
`1 Feb 2028` is imported as a DATE; no midnight/timezone is guessed.

UUIDv5 identifiers derive from reviewed resource type plus source ID. One
transaction and advisory lock protect each import. Re-runs verify existing
values without overwriting edits or changing timestamps. Conflicts roll back
the entire import. Source drift, unknown IDs and excluded-record selections
fail with actionable diagnostics before any insertion.

Seeding requires `SEED_DEVELOPMENT=1`, development/test mode, loopback host,
a database named `raayo_dev` or `raayo_test` (optional lowercase alphanumeric
suffix), and separate migration credentials. No startup hook seeds anything.
These are safety checks, not detection of an SSH tunnel masquerading as a local
database: never forward production into a seed session. Use the disposable
helper documented in [API README](../../services/api/README.md).

## Verification and remaining gates

`test/catalog.integration.test.ts` uses real disposable PostgreSQL, not a mock.
It covers fresh/replayed migrations, exact history, FKs, required ownership,
outcome cardinality/uniqueness, relationship uniqueness, timezone/chronology,
review/publication constraints, immutability, concurrent publication/editing,
deterministic seeding, preserved user edits and Phase 1 health/readiness.
A deliberately failing later migration proves transactional rollback and
recovery without dropping an existing database or rewriting Phase 1 history.
`test/fixtures.test.ts` covers mapping drift and seed-target validation.
Actual test counts/results belong in the implementation status, not inferred
from the existence of tests. This is not proof of trade concurrency safety.

Nullable creator/actor UUID columns intentionally have no identity FK yet.
The smallest Phase 3 slice is an application `profiles` identity table with a
unique provider/verified-subject mapping, token verification and denied-access
tests. Add creator/actor FKs in a forward migration after validating values.
Do not couple local migrations to Supabase-managed `auth.users`. Runtime
permissions and RLS must be explicitly designed and tested before data access.
No authentication work is authorized by this Phase 2 delivery.
