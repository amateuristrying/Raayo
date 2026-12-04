# Raayo Repository Audit

Assessment: 18 October 2026. Baseline: `3c69c6b` on `main`.
Scope: Phase 0 of the supplied production backend brief. This is an audit of
implemented behavior, not a claim that the proposed backend exists.

## Executive assessment

Raayo is a working, componentized frontend preview. There is no application
server, database, authentication provider, network data client, pricing service,
resolution service, queue, or deployment infrastructure in this repository.
The existing layouts can be retained. The domain records and authoritative
mutation paths cannot be promoted from browser storage unchanged.

The immediate backend boundary is a TypeScript modular monolith, PostgreSQL
and Supabase Auth, with virtual points and centralized resolution. There is no
blockchain prerequisite. See [Domain Model](DOMAIN_MODEL.md) for proposed
constraints and [Implementation Status](IMPLEMENTATION_STATUS.md) for gates.

## Inspection and verification

The actual checkout is `/Users/uniprocenergies/PersistenceLabs/raayo`; the older
configured `/Users/uniprocenergies/raayo` path does not exist. A pre-existing
`vite.config.ts` change excludes the landing libraries from dependency
optimization. It was preserved. No application source or dependencies were
changed during this audit.

A temporary copy of the working tree was installed from `package-lock.json`
using `npm ci --ignore-scripts`. Checks ran on Node 22.18.0 / npm 10.9.3.
Browser checks used installed Chrome against the existing local Vite server
at `http://127.0.0.1:5178`, serving the same working tree. This is a local
development baseline, not verification of the deployed Cloudflare site.

| Check | Result |
| --- | --- |
| Locked install, scripts disabled | Passed; 97 packages installed |
| `npm run build` | Passed, including `tsc -b`; main JS 825.31 kB, 252.79 kB gzip |
| `npm run lint` | Exit 0; 89 warnings: 88 in mirrored vendor files, 1 in `Sidebar.tsx` |
| `npm run test:unit` | 3/3 passed; colour-wave timing tests only |
| `npm run test:ui` | 5/5 passed in 41.3 seconds |
| `npm audit --json` | Exit 1; 5 high-severity affected package entries |
| `npm audit --omit=dev --json` | Same 5 entries; dependency classification is not runtime reachability |
| Landing source/public directory comparison | Identical |
| Formatting check | No formatter or formatting-check script configured |
| Backend unit/integration, auth, concurrency, restore tests | Not present; not tested |

Browser tests cover local prediction/bookmark/follow persistence across routes,
search/filter states, draft display, eight routes at 1440/390 px, mobile
navigation, and first-frame hero pixels/animation. Dashboard desktop and
Portfolio mobile screenshots were also inspected. These are not exhaustive
accessibility, browser compatibility, performance, or security tests.

The bundle-size and lint warnings and dependency findings predate this phase.
See [Dependency and Security Report](DEPENDENCY_SECURITY_REPORT.md).

## Stack and organization

| Area | Actual implementation |
| --- | --- |
| Runtime | React/React DOM 19.2.7, TypeScript 6.0.3, Vite 8.1.3 from the lockfile |
| Routing | React Router DOM 7.18.1, declarative `BrowserRouter` / `Routes` |
| UI | Tailwind 4.3.2, Lucide React, Recharts 3.9.1, GSAP 3.15.0 |
| `src/pages` | Route-level composition; mostly reads imported fixtures |
| `src/components` | Shared UI, layout, dialogs, discovery, page sections and rails |
| `src/engine` | Synchronous observable stores and local domain simulations |
| `src/data` | Eight JSON fixture files plus assertion-only typed exports |
| `src/types/index.ts` | Presentation DTOs, not normalized database/domain contracts |
| `src/index.css`, `src/lib` | Theme tokens, responsive layouts, accent and heatmap helpers |
| `tests` | Playwright flows and native Node colour-wave tests |
| `raayo-landing`, `public/raayo-landing` | Mirrored standalone WebGPU scene and vendored modules |

There are no `services`, `database`, `infrastructure`, `.github/workflows`,
environment examples, SQL migrations, serverless handlers, or API schemas.
There is no backend package to extend. Frontend TypeScript does not enable
`strict`; the new server needs its own strict configuration rather than
assuming the root checks enforce it. `playwright.config.ts` is not included
in either existing TypeScript project.

## Routing and user journeys

`src/main.tsx` mounts `StrictMode` and `BrowserRouter`. `src/App.tsx` declares:

| Route | Current behavior | Backend integration |
| --- | --- | --- |
| `/` | Dark standalone landing iframe | No account or trade authority here |
| `/dashboard` | Ticker, hero, filters, event clusters, markets and rails | Home read model plus authoritative market snapshots |
| `/app` | Redirect to `/dashboard` | Keep compatibility |
| `/explore` | Entity/category/event discovery, illustrative graph, archive cards | Explore aggregates, typed graph, historical search |
| `/events` | Featured-event filters, live/soon strips, timeline, heatmap | Real event status, UTC dates, relations and pagination |
| `/categories` | Category ecosystem overview, comparisons and heatmap | Normalized category aggregates |
| `/search` | `q` and `type` URL params; substring/rank search | Validated paginated universal search |
| `/portfolio` | Predictions, activity and submitted drafts | Private positions, ledger history and creator drafts |
| `/watchlist` | Followed events/entities/categories and suggestions | User-scoped typed follows |
| `/bookmarks` | Saved demo markets | User-scoped market bookmarks |
| `/learn`, `/changelog` | Static information pages | Preserve static content |
| Unknown routes | Redirect to `/` | No explicit not-found page |

There are no route loaders/actions, authentication guards, login/signup
screens, profile-edit route, moderator console, or canonical resource detail
routes. Search results open a `DiscoveryResult` modal. Featured event cards
often open a prediction directly. Thus the product graph exists in discovery
surfaces, but deep-linked event/entity/market pages are not yet complete.

## Data flow and every store

Current flow:

```text
JSON fixtures -> asserted presentation types -> pages/components
            -> seeded in-memory market registry -> random walk
localStorage -> createStore -> useSyncExternalStore -> components
user action -> synchronous store mutations -> localStorage + local toast
```

`createStore` reads once during module initialization. It JSON-parses without
shape validation, migration versions or user ownership; ignores storage write
errors; and has no `storage` listener. Malformed JSON falls back to seeds,
but valid JSON of the wrong shape does not. The same browser keys are used for
every visitor. There is no session cache boundary or network pending/error state.

All proposed endpoints below are under `/api/v1`; none is implemented yet.

| Module/store | Stored shape and persistence | Replacement / ownership |
| --- | --- | --- |
| `store.ts` | Generic `{ get, set, subscribe }`; `useStore` wraps `useSyncExternalStore` | UI cache mechanism only; no server authority |
| `marketsStore` | Session-only map of `LiveMarket`: id/title/optional category/base probability/delta/probability/spark | `GET /markets`, `/markets/:id`, `/markets/:id/history`; backend pricing owns changes |
| `predictionsStore` | `raayo:predictions`: array of id, marketId, title, yes/no side, stake, entryProbability, numeric timestamp | `POST /quotes`, `POST /predictions`; `GET /portfolio/positions`, `/predictions/:id` |
| `walletStore` | `raayo:wallet`: numeric balance plus signed transactions `{id,label,amount,at}`, capped at 30 | `GET /portfolio`, `/portfolio/transactions`; ledger-only writes through approved commands |
| `userMarketsStore` | `raayo:my-markets`: question/category/event text/closesOn/source text, UUID, `in-review`, timestamp | `POST /market-drafts`, `PATCH /market-drafts/:id`, `POST /market-drafts/:id/submit`, own-draft reads |
| `bookmarksStore` | `raayo:bookmarks`: string market IDs | `GET /bookmarks`, `POST /bookmarks`, `DELETE /bookmarks/:marketId` |
| `followsStore` | `raayo:follows`: untyped string IDs | `GET /watchlist`, `POST /follows`, `DELETE /follows/:followId`; typed resource FK internally |
| `notificationsStore` | `raayo:notifications`: id/tone/text/relative time/read; 8 initial seeds, newest 20 retained on insertion | `GET /notifications`, `POST /notifications/read-all`, `PATCH /notifications/:id`; server-generated notifications |
| `uiStore` | Session-only prediction target and create-dialog flag | Remains local; modal target uses canonical server ID |
| `toastsStore` | Session-only messages, auto-expire after 3.8 seconds | Remains local; success follows confirmed server response |
| `search.ts` | No observable store; static non-market index + current registry; no persistence | `GET /search`; limit/cursor/filter validation; no natural-language interpretation yet |

Additional state: page filters/tabs/menu flags are component state, while Search
uses query parameters. Profile, badges, rank and accuracy come directly from
`home.json`; there is no identity store. Proposed identity endpoints are
`GET /me` and `PATCH /me`. Saved searches, recently viewed lists, collections,
heatmaps, ticker text and editorial briefings are fixtures, not user stores.
`raayo:landing-theme` appears only in a regression test; runtime no longer reads it.

## Prediction, wallet and draft mechanics

`placePrediction` requires a known demo market and integer stake of at least 10.
It reads the current probability, calls `spendPoints`, appends a position,
nudges probability by one percentage point and inserts a notification. Those
are separate operations/storage writes. There is no quote, order ID shared
with the ledger, inventory, sell path, idempotency, market status check, lock
deadline, account ownership, settlement or rollback.

The displayed share price is probability/100 (clamped); payout is rounded
stake/price. This is neither a cost-integrated LMSR quote nor an exact holding.
Positions are actually purchase records, not aggregated outcome balances.
`wallet.ts` seeds 12,840 points and four transactions, including a historic win
without a matching position. `addPoints` is an exported local helper, not an
authenticated grant API. Old browser balances must never become server grants.

`startMarketSimulation()` runs unconditionally in `AppLayout` every eight
seconds. Probabilities drift by -2 to +2 and are clamped to 3..97. Reloading
resets the registry even when positions remain. There is no production/demo
configuration switch, although the app displays a preview notice.

The draft form captures question, category label, event text, a calendar date
and source name. It saves directly as `in-review`; no draft-edit lifecycle or
reviewer exists. It lacks explicit outcomes, real event ownership, structured
criteria, source URL, separate lock/resolution deadlines, timezone, evidence,
funding/exposure, ambiguity/void policy and rule version. Form validation is
client-only and is not repeated by `submitMarketDraft`.

## Graph and fixture findings

The market registry contains 21 records: 1 home hero, 3 trending, 9 cluster
questions, 4 Events top questions and 4 Explore top questions. None has a
required `eventId` or explicit outcome records. Four representations of the
India/Australia winner question have separate IDs and independent probabilities.

Search currently returns 59 records: 21 markets, 11 event rows, 10 entities,
17 categories. The 11 event rows include duplicate representations of the ODI.
Explore's three non-ODI featured events are not indexed as events by this
search builder, although their top prediction markets are indexed.

Important semantic gaps:

- `events.json` contains a broad Bollywood category as an event cluster.
- `Which party will win Delhi?` opens the same yes/no prediction form as binary questions.
- `IPL 2027` is both an entity and featured event; graph node types are display strings.
- `Bollywood`/`Movies`, `Tech`/`Technology`, `Finance`/`Economy`/`Markets` and
  `Science`/`Science & Space` are inconsistent taxonomies, not safe automatic aliases.
- Related entities have names/emojis, not IDs. `DiscoveryResult` joins by
  display-name equality, generated IDs and category label comparison.
- Resolved/archive cards and alert IDs are not authoritative market references.
- Historical 2024/2025 fixtures coexist with 2027/2029 predictions and relative
  dates such as "today". They cannot be imported as live questions automatically.
- Participant counts, INR volumes, historical probabilities, accuracy and AI
  explanations are fixture values, not reproducible analytics or sourced evidence.

See the complete market import inventory in [Domain Model](DOMAIN_MODEL.md).

## Reproduced defects relevant to migration

These pre-existing observations were checked in isolated browser contexts;
the user's browser storage was not changed.

| Observation | Reproduction / result | Integration consequence |
| --- | --- | --- |
| Duplicate event follows | Follow `ind-vs-aus-odi`; Watchlist renders two ODI rows | Canonical event IDs plus typed follow relationships |
| Cross-tab stale balance | Both tabs start at 12,840; tab A spends 100; tab B remains 12,840 in memory while storage is 12,740 | Server serialization and fresh snapshots; browser stores cannot authorize spending |
| Invalid stored shape blanks Portfolio | Set `raayo:predictions` to `{}` then load Portfolio; `positions.reduce is not a function`, no `main` | Runtime schemas, invalid-cache recovery, error boundary |

Static inspection additionally identifies non-atomic writes, history truncation,
unconditional simulation, missing lifecycle enforcement and possible stale
search/bookmark probabilities: those lists call `browseAll()` without directly
subscribing to `marketsStore`, while each result row subscribes independently.
Do not infer concurrency safety from the synchronous single-tab happy path.

## Design, landing scene and operating baseline

Reusable components already cover app chrome, dialogs, buttons, icon buttons,
cards, metrics, charts, discovery results, market rows and responsive rails.
GSAP entrance effects and several reduced-motion guards exist. Preserve these
components, adding async states and resource IDs where needed. The API cannot
remove the need for sign-in, moderation, resolution and detail-view UI.

The landing page is a same-origin, unsandboxed iframe, not a separate security
origin. It loads local vendored Three.js WebGPU/TSL, stats-gl and lil-gui through
an import map. Three identifies revision 183; lil-gui identifies 0.21.0. There
are roughly 3.5 MB of vendor files in each mirror and 49,152 simulated balls.
Google Fonts is external. Hero metrics are hard-coded counters; the percentage
cycles every 3.2 seconds independently of the app. The initial wave is immediate,
with four-second sweeps launched every three seconds. No change is needed to
this visual mechanism for backend foundation work.

No tracked hosting configuration proves Cloudflare build settings, headers,
redirects or environment variables. No AWS/Supabase deployment was inspected.
No secrets were needed for the audit; no repository-wide history secret scan
was performed. Docker, psql and Supabase CLI were not found on this shell's
PATH; AWS CLI is available but no account calls were made. PostgreSQL integration
tests will require an isolated database runner, not an assumption of availability.

## Conclusion

The frontend is a viable presentation layer for a modular backend. Its existing
engine modules provide integration locations, not production-grade domain
implementations. Foundation, normalized identities and catalog reads come
first. Trades stay in explicit demo mode until authenticated quotes, accounting,
concurrency and settlement gates pass. Phase 0 is complete with known risks
recorded; no backend release gate has passed yet.
