# Dependency and Security Remediation Report

Assessment: 18 October 2026. Baseline `3c69c6b`. Status: findings recorded;
no remediation applied in Phase 0. Phase 1 remediation is recorded below.
No production credentials or systems were
accessed. This is not a penetration test or certification of production safety.

## Phase 3 verification, 19 October 2026

Added only `jose` 6.2.12 to the API's locked dependency tree for maintained
ES256/RS256 JWT verification. No frontend dependency changes or blanket upgrades.
The actual checkout passed locked API/frontend installs, strict API compilation,
66 API unit tests, 97 real PostgreSQL integration tests, frontend build and all
3 unit/5 browser tests. Full and production npm audits of both packages report
zero vulnerabilities; thresholds remain unchanged. Hosted CI is unverified.

Profile RLS and column privileges were tested using the restricted runtime role;
profile operations explicitly reject a mistakenly configured owner pool.
Controlled local signing keys and HTTP provider responses verify cryptographic
and failure paths, not real Supabase email delivery or hosted revocation behavior.
See [Identity Contract](IDENTITY_PHASE_3.md) for that remaining release gate.

## Phase 1 remediation, 18 October 2026

The frontend lockfile changes exactly five package versions: Router DOM and
Router 7.18.1 -> 7.18.2; nanoid 3.3.15 -> 3.3.20; PostCSS 8.5.16 -> 8.5.30;
source-map-js 1.2.1 -> 1.2.2. These are compatible updates within their existing
major versions. `react-router-dom` is a frontend dependency only; neither it nor
React exists in the API dependency tree. No forced audit fix or blanket override
was used. Frontend build, three unit tests and five browser tests passed.

The new API pins Fastify 5.12.7, CORS 11.3.1, Helmet 13.2.0, rate-limit 10.3.0,
Swagger 9.9.2, Zod provider 6.1.0, Zod 4.6.7 and Pino 10.4.0. Successful strict
compilation and HTTP tests exercise plugin registration, serialization and
failure paths. Vite is a dev-only Vitest peer, not an API runtime framework.

Initial node-pg-migrate 8.0.4 pulled deprecated glob 11.1.0. No compatible
non-deprecated glob 11 release exists. The new, not-yet-deployed migration tool
was updated to node-pg-migrate 9.0.0, which uses glob 13 and retains the required
Node support. Its loader/validation changes were reviewed; this project uses
SQL migrations and the programmatic runner, not removed CLI flags or empty
builder options. See the [upstream upgrade guide](https://salsita.github.io/node-pg-migrate/upgrading#from-v8-to-v9).
Migration application and replay were rerun against real PostgreSQL after the
upgrade; no transitive major override was imposed.

Full and `--omit=dev` audits of both package trees report zero findings. The
authoritative final rerun results are in IMPLEMENTATION_STATUS.md. CI uses plain
`npm audit` and `npm audit --omit=dev`, without reduced severity thresholds.
This does not cover vendored JS, native PostgreSQL binaries, source-level
vulnerabilities or future deployment configuration.

The initial npm 10 dependency resolver crashed while adding Vitest optional
peers. A temporary npm 11 invocation produced the lockfile; subsequent ordinary
npm 10 `npm ci` succeeded. No peer checks were disabled. Native PostgreSQL is
dev-only and CI also has an isolated PostgreSQL 17 service-container path.

## Fresh dependency baseline

The committed lockfile installs in a disposable copy with Node 22.18.0 and
npm 10.9.3 (`npm ci --ignore-scripts`). Build and frontend tests pass. Both
`npm audit --json` and `npm audit --omit=dev --json` return exit 1 with five
high-severity package entries and zero critical entries. There are six distinct
direct advisory records across four root packages; `react-router-dom` inherits
its finding from `react-router`. Do not interpret the count as five distinct
remotely exploitable production vulnerabilities.

| Locked package | Dependency path / report | Remediation target for these advisories |
| --- | --- | --- |
| `react-router-dom` 7.18.1 / `react-router` 7.18.1 | App router; RSC action CSRF issue, two affected package entries | Reviewed compatible 7.x update containing `react-router >=7.18.2` |
| `nanoid` 3.3.15 | Vite -> PostCSS; negative-size and zero-size generator loops | Compatible 3.x version >=3.3.18 |
| `postcss` 8.5.16 | Vite; source-map path traversal and incomplete follow-up fix | Compatible 8.x version >=8.5.23 |
| `source-map-js` 1.2.1 | Tailwind Node and PostCSS; indexed-map offset resource exhaustion | Compatible 1.x version >=1.2.2 |

Targets are minimum fixes for the retrieved advisories, not a statement that
these are the newest or universally sufficient releases. Re-audit the exact
new lockfile at remediation time; do not use `npm audit fix --force` blindly.

### Applicability and sources

The Router advisory explicitly concerns unstable React Server Component APIs.
Raayo uses client-side `BrowserRouter`, not RSC actions. Therefore that specific
server attack path was not found in this checkout; this is a code-based
applicability assessment, not permission to ignore patching before adding a
backend. [Router advisory](https://github.com/advisories/GHSA-qwww-vcr4-c8h2).

The Nano ID advisories concern invalid generator sizes. Application IDs here
use `crypto.randomUUID()`, and no direct application Nano ID use was found.
The vulnerable package is present transitively in the build tree.
[Negative-size advisory](https://github.com/advisories/GHSA-28wg-ghj8-5hjv),
[zero-size advisory](https://github.com/advisories/GHSA-2v37-7h3g-55p8).

PostCSS source-map loading can access unintended map files under the stated
conditions; the later fix is needed in addition to the initial traversal fix.
No runtime endpoint processing user-supplied CSS exists here. The relevant
surface is development/build tooling processing untrusted input.
[Traversal advisory](https://github.com/advisories/GHSA-r28c-9q8g-f849),
[follow-up advisory](https://github.com/advisories/GHSA-fxqj-rqcc-2cmp).

The source-map-js advisory concerns excessive work from indexed source-map
offsets. This dependency is used in the Tailwind/PostCSS toolchain. No public
source-map ingestion API was found.
[source-map-js advisory](https://github.com/advisories/GHSA-68fv-2mgg-jv7q).

`@tailwindcss/vite` is listed as a production dependency, and shared/peer build
dependencies remain in the production audit graph. `--omit=dev` does not prove
that a package executes in the deployed browser. Conversely, build-tool
exposure still matters in CI and must be addressed. Keep privileged deployment
credentials out of jobs that execute untrusted pull-request code.

## Proposed remediation sequence

1. Preserve the baseline and inspect compatible direct/transitive dependency
   ranges. Update Router within the intended major and the identified build
   dependencies through supported parent releases or reviewed lockfile updates.
2. Review the resulting lockfile diff for unrelated churn and unexpected
   install scripts. Do not bypass signature/integrity checks or suppress alerts.
3. Reinstall from zero; run build, lint, unit and UI tests, including hero
   rendering and direct-route navigation. Repeat full and production audits.
4. Record resolved advisories and any remaining findings with evidence and
   an explicit owner. Unverified fixes are not completed work.
5. Include the future API and worker lockfiles in dependency CI independently
   of the frontend. Set a reviewed exception policy rather than hiding failures.

The isolated install also reports several optional WASM/runtime packages as
extraneous in `npm ls --depth=0` despite successful installation. Investigate
lock/platform behavior during CI setup; this alone is not evidence of compromise.

## Vendored landing libraries

Three/WebGPU/TSL, addons, stats-gl and lil-gui are committed JavaScript under
both landing directories, not npm dependencies covered by this audit. Three
declares revision 183 and lil-gui 0.21.0; the repository lacks a complete
provenance/version/hash inventory for the vendor tree. Do not infer a precise
Three patch version or a clean security bill from npm audit.

Record upstream version, license, provenance and hashes before a security
release. Review upgrades separately because the GPU scene is sensitive to
runtime/shader changes. The two directories match now; there is no automated
source-to-public sync pipeline enforcing that invariant.

The iframe is same-origin and unsandboxed, so it is not isolated from browser
storage by origin. It also uses inline scripts/import maps and external fonts;
future CSP and session handling must account for those facts. A CSP policy
should be tested against the actual deployed app, not guessed and declared safe.

## Application security and integrity baseline

| Risk | Evidence / current impact | Required backend gate |
| --- | --- | --- |
| No authenticated identity | Static `homeData.user`; no route/API guards | Verified token/session, ownership, suspension and revocation before private data |
| Client-controlled points/prices | Local wallet, prediction calculations, probability nudges | Server quotes and transactional ledger; never import browser balances |
| Non-atomic and truncated accounting | Separate storage updates; wallet keeps 30 rows | Append-only balanced postings, atomic positions/inventory, reconciliation |
| Cross-tab inconsistency | Second tab retained 12,840 after first spent to 12,740 | Concurrent database tests and confirmed server snapshots |
| Malformed storage can crash UI | `{}` predictions triggers `positions.reduce` failure | Runtime schemas, safe cache invalidation, error handling |
| Untyped/duplicate identifiers | ODI follow renders twice; graph labels and synthetic IDs | Real FKs, typed follows and explicit alias mapping |
| Missing market governance | No lock/status/rules/version validation | Publication review and frozen objective criteria before trading |
| No operational controls | No API limits, logs, alerts, CI or backup tests | Foundation plus production hardening gates |
| Secret-ignore gap | `.gitignore` ignores `*.local` but not all `.env` variants | Add explicit secret ignores and tracked sanitized examples before configuration |

The app visibly identifies itself as a preview, but the landing's synthetic
market/volume/resolution statistics are not authoritative. No AI integration,
oracle, cash settlement or security boundary should be inferred from UI copy.
Product statistics need real provenance or explicit unavailable/simulated states
when backend-backed routes go live.

## Security requirements to carry into implementation

- Backend derives user identity from verified provider credentials, never a
  body user ID. Public profile edits cannot grant administrative capabilities.
- Database migrations and runtime roles are separate and least-privilege.
  Authorization tests must exercise cross-user reads/writes and restricted
  moderator operations, not just missing-token responses.
- Test invalid, expired and revoked credentials and account suspension. A valid
  JWT signature alone is not evidence that revocation policy works.
- Use parameterized SQL, bounded input and query sizes, explicit CORS and rate
  limits, bounded retries and consistent transaction lock ordering.
- Keep privileged keys out of frontend environment variables/assets. Redact
  tokens, cookies, database URLs and unnecessary personal data from logs.
- Evidence fetching needs URL/source policy, network restrictions against SSRF,
  size/time limits, provenance and authorized source access. Untrusted text
  never becomes tool instructions or automatic settlement authorization.
- Do not grant production points, import claimed winnings or restore identity
  based on user-editable localStorage. Grants are server-ledger transactions.
- Restrict migration/seed targets; seeding is development-only and explicit.
  Require approval for deployment and destructive data operations.
- Define data retention/deletion, audit retention, backup/PITR requirements,
  restore drills and incident ownership before production acceptance.

No cloud account configuration, source licensing, secret-history scan, RLS
policy, deployment headers, backup restoration, real authentication, external
provider or concurrent trade was tested during Phase 0. Those remain explicit
future acceptance gates, not implied capabilities of this audit.
