# Fixture Import Mapping and Review

Reviewed: 19 October 2026. This is a development fixture import, not verified
real-world facts. All 21 frontend registry records were inspected. Exactly six
become DRAFT rows, fifteen remain excluded, and **zero are publication-ready**.

## Canonical Market Mapping

No question-text deduplication is performed. Every source ID has its own UUID.
UUIDs for excluded rows are reserved mappings, not database rows. The precise
source record, including its original synthetic fields and parent data, is
preserved in `services/api/fixtures/demo-markets.snapshot.json`. The live
frontend fixtures are unchanged. Import compares the current structured source
to that snapshot and fails on drift, even when the question text stays the same.

| Source registry ID | Canonical market UUID | Disposition / parent |
| --- | --- | --- |
| `hero-india-vs-australia` | `8fdeb6d7-b530-5920-bb96-e60f22033ab5` | EXCLUDED: review required |
| `rbi-repo-rate-june` | `ac81423b-9ecb-5b6d-a925-e9ab0159bd36` | EXCLUDED: review required |
| `kalki-1000-cr` | `22219912-68af-558a-ba67-525604e048c6` | EXCLUDED: review required |
| `sensex-80k` | `7ffbc82c-c917-5c93-b2ee-8c37e4af44b5` | EXCLUDED: review required |
| `ind-vs-aus-odi--india-to-win-the-match` | `824c8c74-6edf-5fc3-b9ae-9ac49b041b42` | EXCLUDED: review required |
| `ind-vs-aus-odi--virat-kohli-to-score-100-runs` | `913a7fcd-34e0-544d-a9d3-d09f0de4b16c` | EXCLUDED: review required |
| `ind-vs-aus-odi--rohit-sharma-highest-run-scorer` | `089ca2e8-d14d-5310-85bc-78e149353643` | EXCLUDED: review required |
| `lok-sabha-2024--nda-to-get-majority` | `4117f3d0-d07d-5617-9276-8f121a973fa6` | DRAFT / `lok-sabha-2024` |
| `lok-sabha-2024--congress-vote-share-above-25` | `42a9ea4b-31e7-5e22-bdcd-bad1c831903e` | DRAFT / `lok-sabha-2024` |
| `lok-sabha-2024--voter-turnout-above-70` | `fd5233de-f4be-5dac-95bf-2f2367106f19` | DRAFT / `lok-sabha-2024` |
| `bollywood--kalki-2898-ad-crosses-1000-cr` | `4ccbdc72-d151-5465-bd2f-35bfa7dae5e6` | EXCLUDED: review required |
| `bollywood--war-2-opening-day-above-50-cr` | `55530dd6-1af5-5841-acfe-688bf652d43c` | EXCLUDED: review required |
| `bollywood--animal-park-release-in-2024` | `4b0568e5-66b4-5a78-a90a-923f9740f44b` | EXCLUDED: review required |
| `ind-vs-aus-odi--top` | `622efacc-a649-5c3b-b18d-2b9517c709ce` | EXCLUDED: review required |
| `rbi-mpc-meeting--top` | `77c812b5-9d87-5ce4-b313-44dcda170b4a` | EXCLUDED: review required |
| `war-3-release--top` | `a97fc8cf-ff1a-5472-aa5a-eca0316ed410` | EXCLUDED: review required |
| `delhi-assembly-elections--top` | `e81ac0fd-067c-56da-860c-d1ab7abe3de6` | EXCLUDED: review required |
| `ind-vs-aus-odi--explore-top` | `90657e78-25f7-5d99-8509-1652dbeabc6b` | EXCLUDED: review required |
| `lok-sabha-2029--explore-top` | `6fb160ce-d22f-5e2d-814e-a2b117c47066` | DRAFT / `lok-sabha-2029` |
| `ipl-2027--explore-top` | `01890183-b78b-52ef-bd9e-3bfbb13465d7` | DRAFT / `ipl-2027` |
| `union-budget-2028--explore-top` | `21ce6613-ea56-5c6c-a714-7e41de5c6971` | DRAFT / `union-budget-2028` |

## Per-Record Review

| Source record and location | Missing information / decision |
| --- | --- |
| `hero-india-vs-australia` (home.json#hero) | Match occurrence/date, draw/no-result policy and score source missing. |
| `rbi-repo-rate-june` (markets.json#rbi-repo-rate-june) | Historical June 2024 label; exact policy decision, baseline rate and source absent. |
| `kalki-1000-cr` (markets.json#kalki-1000-cr) | Reporting period/year, gross methodology and authoritative source missing. |
| `sensex-80k` (markets.json#sensex-80k) | This week has no reference date; exchange session, final close and source absent. |
| `ind-vs-aus-odi--india-to-win-the-match` (events.json#ind-vs-aus-odi) | Undated ODI; do not merge with hero/top/explore records. |
| `ind-vs-aus-odi--virat-kohli-to-score-100-runs` (events.json#ind-vs-aus-odi) | Undated ODI; innings, rain/no-result handling and official score missing. |
| `ind-vs-aus-odi--rohit-sharma-highest-run-scorer` (events.json#ind-vs-aus-odi) | Undated ODI; team/match scope, ties and official score missing. |
| `lok-sabha-2024--nda-to-get-majority` (events.json#lok-sabha-2024) | Draft only: alliance membership, majority threshold, source, deadlines and policies missing. |
| `lok-sabha-2024--congress-vote-share-above-25` (events.json#lok-sabha-2024) | Draft only: vote-share denominator/final revision, source, deadlines and policies missing. |
| `lok-sabha-2024--voter-turnout-above-70` (events.json#lok-sabha-2024) | Draft only: turnout denominator/final revision, source, deadlines and policies missing. |
| `bollywood--kalki-2898-ad-crosses-1000-cr` (events.json#bollywood) | Bollywood is a category, not an event; territory, reporting period and source missing. |
| `bollywood--war-2-opening-day-above-50-cr` (events.json#bollywood) | Broad category parent; release date/territory, gross/net convention and source missing. |
| `bollywood--animal-park-release-in-2024` (events.json#bollywood) | Historical proposed deadline does not identify an actual release event or release definition. |
| `ind-vs-aus-odi--top` (eventsPage.json#featured/ind-vs-aus-odi) | Today/2PM has no date anchor; preserve separately from other ODI questions. |
| `rbi-mpc-meeting--top` (eventsPage.json#featured/rbi-mpc-meeting) | Tomorrow is unanchored; cannot equate with June 2024. Decision and baseline missing. |
| `war-3-release--top` (eventsPage.json#featured/war-3-release) | 27 Oct has no year; War 3 must not merge with War 2. Territory and cutoff missing. |
| `delhi-assembly-elections--top` (eventsPage.json#featured/delhi-assembly-elections) | Multi-outcome, not binary. Exhaustive parties/other/ties and contradictory date range require review. |
| `ind-vs-aus-odi--explore-top` (explore.json#featuredEvents/ind-vs-aus-odi) | Today is unanchored; identical question is not proof of market identity. |
| `lok-sabha-2029--explore-top` (explore.json#featuredEvents/lok-sabha-2029) | Draft only: Apr-May 2029 is a display range, not an instant. Full rules missing. |
| `ipl-2027--explore-top` (explore.json#featuredEvents/ipl-2027) | Draft only: tournament year explicit; schedule, official final-result and cancellation rules missing. |
| `union-budget-2028--explore-top` (explore.json#featuredEvents/union-budget-2028) | Draft only: date-only 1 Feb 2028 retained; fiscal year, denominator and estimate/revision basis missing. |

All six drafts additionally lack complete objective criteria, authoritative
source references, ordered opening/lock/resolution instants, ambiguity handling,
postponement/cancellation policy and void/refund policy. Yes/No are explicit
structural outcomes for these binary propositions, not completed resolution
definitions. No rule version is invented. Development provenance is immutable
and cannot be published, even if someone manually fills the missing fields.
Any future promotion must be separately reviewed and create a production record
with an auditable source association; this seed is not that workflow.

## Event Evidence

| Canonical event | Fixture evidence | Dates imported |
| --- | --- | --- |
| lok-sabha-2024 | events.json cluster ID/title explicitly identify 2024; its three nested questions inherit that parent | No instant/date inferred from year |
| lok-sabha-2029 | explore.json featuredEvents ID/title identify 2029; nested NDA question belongs to that occurrence | Apr-May display range retained in snapshot only |
| ipl-2027 | explore.json featuredEvents ID/title and MI question identify the same tournament year | Mar-May range retained in snapshot only |
| union-budget-2028 | explore.json featuredEvents ID/title and nested deficit question; date string is explicitly 1 Feb 2028 | scheduled_date=2028-02-01 only; no time/timezone inferred |

These four events have status `unknown`, not the fabricated live/completed
labels of the preview. Date-only data is not silently converted to midnight UTC.
Historical 2024 questions are not asserted to have resolved.

The ODI source cards, hero and rails do not identify an absolute occurrence.
The four winner questions stay separate. RBI June 2024 and an undated
“tomorrow” MPC meeting are not merged. Bollywood is a category, not the parent
event of all films. War 2 and War 3 are different source subjects. Delhi's
question needs a reviewed exhaustive multi-outcome set, not an invented Yes/No
conversion. Party names on its card do not establish an exhaustive result set.

## Remaining Catalog Inventory

- Categories: all 17 categoriesPage.all rows are retained. Six distinct home
  categories are added: IPL, Bollywood, Finance, Tech, Startups and Science.
  All/Following/More are filters, not domain records. Movies/Bollywood,
  Technology/Tech, Science & Space/Science, and Economy/Finance/Markets remain
  distinct; taxonomy consolidation requires product review. Events-page Govt.
  is a filter-only label and is not silently promoted to a canonical category.
- Entities: 11 explicit fixture IDs are retained: virat-kohli, narendra-modi,
  rbi, tesla, shah-rukh-khan, bcci, champions-trophy, rohit-sharma, elon-musk,
  bjp, openai. Types are person, organization, company or competition according
  to the inspected card/graph context. This is not a people-only model.
- IPL 2027's Explore “entity” is an occurrence and is imported only as an event.
  The recommended “ind-vs-aus” entity and graph Event node are not treated as
  people, teams or companies. The undated occurrence remains under review.
- Name-only related entities (ICC, Inflation, Repo Rate, Hrithik Roshan, YRF,
  Bollywood, AAP, Congress) are preserved in snapshots where present but not
  assigned guessed identities. Repeated Tesla/BCCI/Kohli cards with the same
  explicit fixture ID do not create extra entities.
- Category-event seed links: the two election events -> Politics; IPL 2027 ->
  Cricket; Budget 2028 -> Economy. Category-entity links are documented curated
  development classification: Kohli/BCCI/Champions Trophy/Rohit -> Cricket;
  Modi/BJP -> Politics; RBI -> Economy; Tesla/Musk -> Business; SRK -> Movies;
  OpenAI -> Technology. No category activity counts are imported.
- No event-entity seed link is invented: the four safely identified events lack
  explicit related-entity IDs in their source records. The relationship table
  is implemented and tested, but those seed edges require reviewed identities.

Other event surfaces were inspected but are not promoted as authoritative events:
`ind-aus-live`, `ipl-auction-live`, `lok-sabha-live`, `sensex-live`;
`csk-vs-mi`, `apple-event`, `diwali-2024`, `rbi-policy-release`;
calendar IDs `cal-odi`, `cal-ipl`, `cal-lok-sabha`, `cal-sensex`, `cal-apple`;
recent cards `sbi-q2`, `iphone-16`, `up-by-elections`, `ai-summit`;
followed cards `ipl-2025`, `india-budget-2025`, `oscars-2025`, `world-cup-2027`;
category rail IDs `ind-aus`, `lok-sabha`, `rbi-repo`, `war-3`, `sensex`,
`ipl-auction`, `diwali`, `union-budget`.
These include relative dates, broad sessions, display-only IDs, and aliases
without sufficient occurrence evidence. Explicit year labels remain source
content, but additional catalog imports are deferred rather than manufactured.
Search-generated prefixes such as `event-ind-vs-aus-odi` are not stable IDs.

Resolved/archive/alert cards and recently-viewed shortcuts are display records,
not extra members of the 21-market registry. In particular `resolved-csk`,
`csk-playoffs` and `csk-ipl` are not merged or used to seed settlements.
Other resolved claims (monsoon, Adani, GDP, Delhi, budget and T20) lack evidence.
All original JSON files remain in `src/data`; none is deleted or rewritten.

## Determinism and Safety

`scripts/fixture-inventory.ts` is the executable mapping. UUIDv5 uses fixed
namespace `7bd99118-a7d6-4a9d-a2d8-f061897a9099` and name
`resource-kind:source-key`. Entity/event/category namespaces are separate;
outcome names include both market source key and outcome identifier. No array
position, random UUID or question-text merge controls canonical identity.

The importer validates the source inventory and snapshot before connecting.
Requested excluded/unknown records produce REVIEW_REQUIRED/UNMAPPED_FIXTURE
diagnostics. Conflicting existing rows produce SEED_CONFLICT and roll back the
whole transaction; nothing is overwritten. Matching repeated imports are no-ops.
A transaction-scoped advisory lock serializes seed runs. No balances, prices,
AI text, evidence, outcomes-of-resolved-markets, users or grants are imported.

Seed execution requires an explicit opt-in, development/test NODE_ENV, a
loopback database named raayo_dev/raayo_test (optional suffix), and distinct
migration credentials. There is no startup seed hook. These guards are not a
substitute for checking the operator's environment; never point an SSH tunnel
at production and call it local.
