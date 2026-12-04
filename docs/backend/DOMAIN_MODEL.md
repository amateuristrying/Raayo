# Raayo Domain Model and Migration Contract

Updated: 19 October 2026. Phase 2 catalog and Phase 3 identity are implemented;
later pricing and settlement sections remain proposals, not capabilities.
The [Repository Audit](REPOSITORY_AUDIT.md) preserves the Phase 0 baseline.
The implemented database contract is in [Phase 2 Schema](SCHEMA_PHASE_2.md),
with verification recorded in [Implementation Status](IMPLEMENTATION_STATUS.md).
Verified identity, private profiles, server roles and actual runtime RLS are
documented in [Phase 3 Identity](IDENTITY_PHASE_3.md). Frontend auth is not wired.

## Phase 2 Corrections

Catalog publication and authenticated moderation are separate gates. Phase 2
enforces structural transitions in PostgreSQL, but exposes no HTTP mutation
or role grants. `DRAFT -> PENDING_REVIEW -> LIVE -> LOCKED -> RESOLVING` is the
supported path; review can return to DRAFT. DRAFT/PENDING_REVIEW can become
CANCELLED. RESOLVED/ARCHIVED are reserved and unreachable until evidence and
settlement gates exist. No reopen or post-publication void policy is invented.

Every committed market, including a draft, must have at least two outcomes;
binary markets require exactly `yes` and `no`. Unknown multi-outcome definitions
are quarantined, not converted to binary. Drafts may lack rules/dates; review
requires complete rules, authoritative source references and ordered deadlines.
Published outcome definitions and the active rule pointer are frozen permanently
in this phase. New rule versions can be proposed but cannot replace published
rules through an unreviewed update.

Creators and history actors are nullable application UUID references, not
Supabase foreign keys. Phase 3 adds application profiles with a unique provider,
issuer and verified-subject mapping, and validates four creator/actor FKs in a
new migration. Orphan legacy references fail the upgrade without erasing data.
No user is fabricated for the development seed.

The safe seed is six unpublished drafts for year-specific events, with explicit
binary outcomes and no fabricated resolution rules. Fifteen other registry
records are excluded pending review. All 21 retain separate mapping entries.
No displayed probabilities, balances, volumes, resolved claims or relative
dates are authoritative seed facts. See the Phase 2 schema and fixture reports
for the final enforced contract and actual test evidence.

## Boundaries

Keep the current React app at the repository root. Add an independently
buildable `services/api` rather than moving the frontend into `apps/web`.
Start one Fastify service with explicit modules and PostgreSQL transactions.
Add a separate worker process when durable jobs are implemented, not empty
service skeletons for every future product capability.

```text
React UI -> authenticated versioned API -> domain services -> PostgreSQL
Supabase Auth -> verified identity ------^
PostgreSQL outbox -> worker -> notifications/search/history/evidence
finalized centralized resolution -> settlement -> ledger
```

The browser never supplies authoritative probabilities, fees, user identity,
balances or outcomes of a market. LLM output and external evidence do not
authorize trading or settlement. MVP settlement uses virtual points only.
UMA, Chainlink, crypto assets and smart contracts are not MVP dependencies.

## Logical graph

This is the long-term graph. Phase 2 implements category-event, category-entity,
event-entity, event-market and market-outcome links only. Other links below are
future work, not existing tables.

```text
Category --< category_events >-- Event --< Market --< Outcome
Category --< category_entities >-- Entity
Event    --< event_entities >-- Entity --< entity_relationships >-- Entity
Market   --< market_categories >-- Category
Market   --< market_entities >-- Entity
Profile  --< PredictionExecution >-- Market / Outcome
Profile  --< Position >-- Outcome
```

An event is a particular real-world occurrence with identity and dates, not
just a category label. Markets must reference exactly one event. Categories
and entities can participate in multiple events. Market-level category/entity
links support a question about a particular subject within a larger event.
Collections are curated resource groups, not substitutes for event ownership.

## Data conventions

- Use stable UUID resource IDs. Human-readable slugs and imported fixture IDs
  are aliases, not foreign keys generated from editable titles.
- Use typed foreign keys and uniqueness constraints. Follow tables are
  `event_follows`, `entity_follows`, `category_follows` (and `profile_follows`
  when user-following is built), exposed through one typed API.
- Use UTC `timestamptz` values for actual instants and an IANA display/rule
  timezone. An unknown event date is explicitly unknown, never silently "today".
- Return raw amounts/counts/timestamps plus units. Strings like INR abbreviations,
  "6h 42m", "8.4K" and "High" are frontend formatting, not authoritative columns.
- Persist exact point/share units; propose 1 point = 1,000,000 point atoms and
  1 share = 1,000,000 share atoms, pending Phase 5 range/rounding review. A winning
  full share pays 1 virtual point. Use integer or fixed `NUMERIC` storage and
  decimal strings in JSON where JS safe-integer limits could be exceeded.
- Probabilities are derived pricing outputs with an explicit precision, not
  balances. Floating display probabilities never determine ledger postings.
- Validate DTOs at runtime. Existing `src/types` shapes remain view models;
  they are not a sufficient public API or database schema.
- Optional feed sections carry `available`, `unavailable` or `simulated` status,
  `asOf` and provenance where relevant; missing data is not reported as zero.

## Proposed record groups and invariants

| Group | Tables / authoritative relationships | Required invariant |
| --- | --- | --- |
| Identity | `profiles` linked to Supabase user UUID; separate role grants, suspension state | Identity from verified token; user-editable profile cannot grant roles |
| Social | Typed follow tables, `bookmarks`, `notification_preferences`, `notifications` | Owner plus resource FK; unique owner/resource; private reads filtered |
| Catalog | `categories`, `entities`, `events`, relationship tables, `collections` and typed collection members when needed | No orphan references; slugs scoped explicitly; event identity independent of title |
| Markets | `markets`, `market_outcomes`, `market_rule_versions`, `market_rule_sources` | Non-null event FK; explicit market type; at least two valid outcomes even for committed drafts; outcome belongs to its market |
| Governance | `market_reviews`, `market_status_history`, `market_locks`, `audit_logs` | Authorized transitions and immutable actor/time/rule-version audit |
| Pricing | `market_pricing_state`, per-outcome inventory, `quotes` | Positive bounded liquidity, monotonic market version, model version, expiry; no client price authority |
| Predictions | Immutable executions/orders and `positions` | User/outcome position uniqueness; no negative shares without an explicit shorting policy |
| Accounting | `ledger_accounts`, `ledger_transactions`, `ledger_postings`, `idempotency_records` | Posted transaction balances; immutable postings; exact amounts; no concurrent overspending |
| Resolution | `resolution_sources`, `evidence_snapshots`, cases, proposals, reviewer decisions, disputes | Evidence tied to rule version; final decisions immutable; reviewer permissions and separation of duties |
| Settlement | `settlement_records` linked to finalized decision, positions and ledger transactions | At-most-once credit per settlement unit; no payout before finality |
| Delivery | `outbox_events`, `job_records`, consumer receipt records, probability history | Authoritative commit and outbox atomic; consumers idempotent and replayable |
| Intelligence | Versioned briefings and analytics read models | Cited evidence/model/generation time; reproducible metrics; never mutation authority |

Critical multi-row constraints need transactional enforcement or database
constraint triggers, not only HTTP validation or a single-row `CHECK`.
Separate migration credentials from least-privilege runtime credentials.
Private-table access through Supabase's public data API must be denied or
protected by tested RLS. Backend ownership checks are required regardless.
Verify actual pooler mode, TLS, transaction semantics and prepared-statement
support before connecting a deployed instance. Do not leak per-user session
state across pooled connections.

## Market lifecycle

The table below describes eventual product authorization and settlement gates.
Phase 2 implements only the structural subset documented above; it does not
authenticate reviewers, provision liquidity, resolve markets or settle them.

| Transition | Authority and conditions |
| --- | --- |
| `DRAFT -> PENDING_REVIEW` | Creator submits complete event, outcomes, rules, sources and deadlines |
| `PENDING_REVIEW -> DRAFT` | Reviewer requests changes; retain rejected version and decision |
| `PENDING_REVIEW -> LIVE` | Authorized independent reviewer; rules frozen, dates valid, pricing/subsidy ready |
| `LIVE -> LOCKED` | Authorized moderator or due-time command; new trades rejected |
| `LOCKED -> RESOLVING` | Resolution case opens against frozen rule version |
| `RESOLVING -> RESOLVED` | Finalized decision and completed required settlement |
| `RESOLVED -> ARCHIVED` | Retention/archive policy; history still accessible |

Trading also checks the lock timestamp inside the database transaction; a late
scheduler must not extend the trading window. A dispute is resolution-case
state, not permission to reopen trading. A cancellation before any trades can
be audited as cancellation; after trades it must enter the documented void
and settlement workflow. Phase 2 permits `CANCELLED` only before publication.
Post-publication void states, reopen policy and compensating corrections require
separate approval and implementation.
Do not implement a free-form `PATCH status` escape hatch.

Published rule versions include criteria, primary/secondary source identifiers,
deadline/timezone, cancellation/postponement/ambiguity policy and outcome set.
Changing text after publication creates a new proposed version and invokes
that policy; it never rewrites the version attached to accepted trades.

## Pricing and accounting boundary

LMSR is a candidate for mutually exclusive, collectively exhaustive outcomes.
Before Phase 5 implementation, specify inventory semantics, subsidy funding,
quantity/exposure bounds, fees, rounding and deterministic numerical tolerance.
Existing fixture probabilities are not validated initial inventory or liquidity.

Keep the stake-oriented UI: a server quote may accept a point budget and solve
for an executable share quantity, or accept a quantity explicitly. The API must
document exactly one interpretation per request. Never convert client
`stake / displayedProbability` into an authoritative holding.

Quotes include resource/owner IDs, direction, quantity, exact charges/proceeds,
fees, before/after probabilities, pricing and market versions, timestamps and
expiry. Recording quote metadata is allowed; quoting does not debit, reserve
points or change pricing inventory. Execution revalidates everything.

Within one short transaction, claim the user/operation-scoped idempotency key,
lock the market and relevant accounts in documented consistent order, validate
the quote/status/deadline/balance, record the execution and position, append
balanced postings, update inventory/version, store the replay response and
insert an outbox record. A changed payload with a reused key is a conflict.
The same request returns the original accepted response even after its quote
would otherwise expire. Cached balance must reconcile to ledger postings.

Proposal for account conventions: user available-points and market collateral
accounts are credit-normal; a platform issuance/subsidy account is debit-normal.
Grants, trades and payouts all have explicit balancing entries. Accounts must
be designated spendable or system-only; grant issuance is not a public mutation.
Validate this model, reserves and bounded LMSR loss before enabling trades.
No withdrawals, deposits or cash-value claims are part of this model.

Voids cannot simply refund every historical buy if sells are later supported.
Define net-cashflow/position treatment and compensating ledger transactions
before that feature is enabled. Settlement requires a finalized decision and
atomic unique settlement records. Retries, corrections and reviewer failure
must never produce duplicate credits.

## Fixture import inventory

The table below preserves the original audit observations. The implemented
decisions, all 21 stable canonical UUIDs, exact source paths and outstanding
questions are in [Fixture Import Review](FIXTURE_IMPORT_REVIEW.md). Six records
are development drafts; fifteen are excluded. None is publication-ready.
Do not allocate canonical IDs by runtime array position or by a new random
UUID on every seed run. Existing local balances/trades do not migrate.

| Current market ID(s) | Candidate real-world parent | Import disposition |
| --- | --- | --- |
| `hero-india-vs-australia` | India/Australia ODI occurrence | Candidate alias of winner question; match date and rules unknown |
| `ind-vs-aus-odi--india-to-win-the-match` | Same ODI occurrence | Candidate winner alias; not an automatic merge |
| `ind-vs-aus-odi--top` | Same ODI occurrence | Candidate winner alias; conflicting display probabilities |
| `ind-vs-aus-odi--explore-top` | Same ODI occurrence | Candidate winner alias; verify occurrence before merging |
| `ind-vs-aus-odi--virat-kohli-to-score-100-runs` | Same ODI occurrence | Separate binary market; define innings and official score source |
| `ind-vs-aus-odi--rohit-sharma-highest-run-scorer` | Same ODI occurrence | Separate question; define tie policy and match scope |
| `rbi-repo-rate-june` | June 2024 RBI decision | Historical demo; do not promote to live |
| `rbi-mpc-meeting--top` | Particular RBI MPC meeting | Meeting date absent; do not merge with June 2024 by title |
| `kalki-1000-cr` | Kalki release/reporting period | Candidate alias of cluster question; verify gross definition and cutoff |
| `bollywood--kalki-2898-ad-crosses-1000-cr` | Kalki release/reporting period | Remove broad Bollywood event ownership in the future import |
| `bollywood--war-2-opening-day-above-50-cr` | War 2 release | Distinct event; define reporting territory/source |
| `bollywood--animal-park-release-in-2024` | Animal Park release deadline | Historical demo; not live |
| `sensex-80k` | Specific index close/week | Week/date absent; require official close criteria |
| `lok-sabha-2024--nda-to-get-majority` | Lok Sabha 2024 election | Historical demo; define alliance/majority rules |
| `lok-sabha-2024--congress-vote-share-above-25` | Lok Sabha 2024 election | Historical demo; define denominator and official publication |
| `lok-sabha-2024--voter-turnout-above-70` | Lok Sabha 2024 election | Historical demo; define revised-vs-final turnout |
| `war-3-release--top` | War 3 release/reporting period | Separate from War 2; incomplete cutoff/source |
| `delhi-assembly-elections--top` | Particular Delhi assembly election | Not binary as written; require explicit party outcomes or rewrite |
| `lok-sabha-2029--explore-top` | Lok Sabha 2029 election | Distinct from 2024; incomplete rule set |
| `ipl-2027--explore-top` | IPL 2027 tournament | Keep tournament occurrence distinct from organization/entity |
| `union-budget-2028--explore-top` | Union Budget 2028 announcement | Define fiscal year, metric and publication version |

There are 21 registry IDs, not necessarily 21 distinct canonical questions.
Historical dates above are fixture content, not verified historical outcomes.
Incomplete imports should remain marked development-only/ineligible for
publication. Never invent official evidence to make seed records look valid.

Additional mapping rules:

- Event search IDs `ind-vs-aus-odi` and `event-ind-vs-aus-odi` represent the same
  displayed event but both appear. Prefix stripping makes a follow select both.
- Explore uses `ipl-2027` for an entity and event. Canonical namespaces and
  resource-type validation must prevent accidental cross-type identity.
- `ind-vs-aus`, `ind-aus-live`, `cal-odi` and other rail/card IDs need an explicit
  occurrence mapping, not a string-prefix heuristic.
- Home has 8 real category pills plus `all`/`following`, while Categories has
  17 category rows. `all` and `following` are filters, never category records.
- `movies` versus `bollywood` and `technology` versus `tech` are mapping
  candidates; Finance, Economy and Markets require an intentional taxonomy
  decision. Do not collapse broad subjects merely to make names match.
- Entity display names inside events need canonical IDs; identical names do
  not prove identity. Keep event/entity/category relationships explicit.
- Resolved CSK IDs vary across rails (`resolved-csk`, `csk-playoffs`, `csk-ipl`).
  They have no evidence or execution history; do not seed settlements from them.
- Counts, synthetic chart series, AI text, user statistics, seed notifications
  and INR volumes are presentation fixtures, not migration source-of-truth data.

## API and frontend migration policy

Use `/api/v1` with explicit `:id` parameters; the pasted brief's blank trailing
slashes are not literal endpoint paths. Return DTOs, not database rows. Public
catalog GETs and private user GETs have distinct authorization rules. Use
`{ error: { code, message, requestId, fields? } }` consistently; expose no SQL,
token or stack details. Pagination must use stable ordering with an ID tie-breaker.
Volatile ranking feeds need a defined snapshot/freshness policy, not a cursor
that pretends random score changes cannot reorder results.

Preserve routes, cards and dialogs. Add a typed, cancellable API boundary with
validated responses and explicit loading/empty/error/stale/pending states.
Replace one domain at a time in the order specified by the brief: identity,
catalog/graph/search, social, notifications, portfolio, quotes/executions,
moderation, live updates. Do not let a server-owned domain fall back silently
to local mutation on network failure. Exclude the random walk and client price
mutation from production mode before any real API trade is enabled.

Legacy bookmarks/follows can be imported only after authentication and an
unambiguous reviewed alias mapping, with server validation and user consent.
Legacy drafts may be offered as untrusted draft input requiring all new fields.
Never import localStorage points, executions or "won" notifications as
authoritative history. A server welcome grant needs its own idempotent policy.

## Open decisions and required proof

| Decision | Needed before | Proof required |
| --- | --- | --- |
| Supported Node/Fastify/Zod/PostgreSQL versions | Phase 1 dependency selection | Compatibility review and locked CI install |
| Isolated PostgreSQL runner | Foundation/database verification | Real PostgreSQL health/migration tests; no in-memory substitute for locks |
| Supabase environment, signing mode, session/revocation strategy | Phase 3 | Invalid/expired/revoked token and suspension tests against the chosen provider |
| Canonical catalog and alias map | Phase 2 seed | No orphan markets, duplicate aliases or fake authoritative dates |
| Quantity/points scale, budget quoting, fees and liquidity bounds | Phase 5 | Deterministic pricing, exact postings, exposure and rounding tests |
| Self-review prohibition, dispute window, cancellation/void rules | Before publication/trading | Auditable transition and settlement tests |
| AWS runtime/region and Supabase connection mode | Staging infrastructure | Current availability/cost/limits review; pool and failover test |
| Evidence-source access/licensing | Source integration | Verified authorized retrieval and retained provenance |

These are stage gates, not reasons to redesign the existing frontend or add
premature microservices. Phase 1 health/configuration work does not require
production secrets or a production deployment.
