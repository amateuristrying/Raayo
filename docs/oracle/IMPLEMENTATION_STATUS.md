# Raayo Oracle Implementation Status

Updated: 20 October 2026.

## Current status: O2 implemented; final integrity review pending

Phase O2 was explicitly authorized and implemented on 20 October 2026. The
isolated local implementation checks listed below passed in the actual checkout at
`/Users/uniprocenergies/PersistenceLabs/raayo/oracle`. O1 research below is retained
as historical context. No later phase is started, and no push, public-chain
deployment, hosted CI or production integration was performed.

### Implemented slice

- Frozen R1 encoding and a shared golden vector were compiled and tested before
  the lifecycle implementation. Typed ENUM3 and UINT128 results, canonical JSON,
  tagged commitments, strict ABI and EIP-712 bindings match across languages.
- Request nonce/domain isolation, immutable request definitions, one fixed
  3-of-4 ECDSA epoch, canonical signatures, deadlines, conflicts, finalization,
  expiry, revocation and explicit UNRESOLVED states. No result on failure states.
- Local signed numeric/announcement fixtures and closed-schema policy evaluation.
  Six social ambiguity fixtures abstain; this is not a social-event truth engine.
- Four separate processes recompute requests, read/verify evidence and produce
  the same report independently in the test harness. Durable per-request journals
  reject changed reports; restarts resend the same signature. Process separation
  is not organizational independence.
- Consumer domain/authority/schema checks, final-only result reads and an Anvil
  snapshot rollback regression. No callbacks or Raayo settlement integration.

### Actual verification

Final commands ran from the oracle directory in the actual checkout, after a
locked clean installation. Node 22; Foundry/Anvil 1.7.1 commit
`4072e48705af9d93e3c0f6e29e93b5e9a40caed8`; Solidity 0.8.30; Cancun; optimizer
200; via-IR. Tests also ran during development in isolated temporary staging;
the results below are the checkout runs, not historical O1 evidence.

| Exact command | Actual outcome |
| --- | --- |
| `npm ci --no-fund` | Passed; 21 installed packages, 22 audited, zero vulnerabilities |
| `npm run build` | Passed, strict TypeScript compilation |
| `npm run lint` | Passed, 11 source/test/script files, no warnings |
| `npm run format:check` | Passed, 14 files |
| `npm run forge -- fmt --check` | Passed, no diff |
| `npm run forge -- build` | Passed; timestamp-comparison lint warnings retained |
| `npm test` | 17 tests passed, zero failed/skipped |
| `npm run forge -- test` | 21 tests passed, zero failed/skipped; includes three 10,000-case fuzz tests and 256 invariant runs/depth 64, 16,384 calls, zero reverts |
| `FOUNDRY_PROFILE=extended npm run forge -- test --match-contract OracleInvariantTest` | Passed, 1,024 runs/depth 128, 131,072 calls, zero reverts |
| `npm run test:integration` | Passed, actual disposable loopback Anvil, four separate signers, typed finalizations, replay/refusal checks and simulated reorg; approximately 8.4 seconds |
| `npm run forge -- test --match-contract OracleTest --gas-report` | Passed, all 18 contract tests; measured local method/deployment gas |
| `npm run forge -- snapshot --no-match-test testFuzz --no-match-contract OracleInvariantTest` | Passed; 17 deterministic unit-test snapshots in `oracle/.gas-snapshot` |
| `npm run forge -- snapshot --check --no-match-test testFuzz --no-match-contract OracleInvariantTest` | Passed; 17 snapshot checks |
| `npm audit --audit-level=high` | Zero vulnerabilities |
| `npm audit --omit=dev --audit-level=high` | Zero vulnerabilities |

The original packaged Foundry launcher did not propagate a native formatting
failure's exit code. `scripts/tool.mjs` now resolves the installed native binary
and preserves its exit status. A negative probe, `npm run forge -- invalid-command`,
correctly exited 2. All final Foundry checks above used the corrected launcher.
The test runner starts Anvil's native binary directly and terminates its owned
process. There is no connection to a supplied remote RPC endpoint.

Foundry prints warnings while probing optional invariant hooks absent from the
minimal harness. Its explicit `targetContracts()` selects the handler; the
reported call distribution and zero-revert results verify actual execution.
No fail-on-revert setting was weakened. Setup includes a real successful proposal
and finalization to prevent an entirely vacuous campaign; later randomized
actions can legitimately no-op once disabled or terminal. These counts are
executed handler calls, not a claim of 131,072 distinct state transitions.

Timestamp warnings are expected for deadline-based state transitions and remain
visible; production margins and finality assumptions are unresolved. The gas
report measured deployment at 1,757,445 gas / 8,173 bytes with these settings.
Its function statistics include successful and failed calls; snapshots cover
whole test functions. Neither is a production cost or latency estimate.

### Changed files and isolation

New implementation files are confined to `oracle/`:

- `.gitignore`, `.gas-snapshot`, `package.json`, `package-lock.json`,
  `tsconfig.json`, `biome.json`, `foundry.toml`, `README.md`, `PROTOCOL_R1.md`.
- `contracts/Protocol.sol`, `contracts/RaayoOracle.sol`.
- `src/protocol.ts`, `src/evidence.ts`, `src/operator.ts`,
  `src/operator-process.ts`, `src/consumer.ts`.
- `scripts/tool.mjs`, `scripts/vectors.ts`, `scripts/fixtures.ts`.
- `test/TestBase.sol`, `test/Protocol.t.sol`, `test/Oracle.t.sol`,
  `test/Invariant.t.sol`.
- `test-ts/protocol.test.ts`, `test-ts/evidence.test.ts`,
  `test-ts/local.integration.ts`, `vectors/r1.json`.
- `fixtures/`: 13 canonical synthetic bundles and their 14 signed raw records,
  covering numeric/announcement success, explicit NO/INVALID, missing/conflicting
  data, compromised-source flags, copied reports, recycled media and uncertainty.

The four existing `docs/oracle/*.md` files receive O2 status/binding notes while
preserving O1 research. All other pre-existing files are outside the write scope.
No frontend/API dependency, database migration, fixture, role or behavior changes
are included. Generated dependency/build/cache directories are locally ignored.
Root/API/browser/database tests are not rerun for this isolated package; their
prior results are not claimed as O2 verification. Final byte-hash and diff scope
checks against all 238 files present before O2 must distinguish the subsequent
authorized web-application changes from oracle changes. The first deterministic
fixture/vector regeneration attempt did not execute because automatic approval
review hit its usage limit. On the web-application resume, the local
`node dist/scripts/vectors.js` and `node dist/scripts/fixtures.js` generators
were executed inside a SHA-256 before/after wrapper: exit 0, all 28 files
identical, no changed vectors or fixtures. No external data was fetched.
The contract/operator sources remain untouched by web integration.

### Scope decisions and remaining assumptions

1. Constructor allowlisting replaces O1's future operator-registration/rotation
   workflow. There is one immutable epoch and an irreversible admin disable;
   no dynamic admission, registration proof ceremony, key rotation or governance.
2. Operators accept local harness jobs, not authenticated network requests. They
   verify commitments/evidence but do not independently query chain inclusion.
   A production signer needs admission, on-chain request validation, transport
   authentication, key custody and rate/resource limits.
3. Signed canonical payloads are already structured fixture observations; no
   real HTML/media parser, publisher identity service or source discovery exists.
   All fixtures share a public synthetic publisher key. Corroboration metadata
   does not become proof of independence; all social claims abstain.
4. Journal locks and fsync provide local fail-closed retry behavior, not protection
   against a compromised host or rollback of signing history. Stale locks/pending
   files require deliberate recovery, never automatic history deletion.
5. Consumer reads detect the tested Anvil rollback but have no production
   confirmation policy or atomic multi-call RPC snapshot. The chain can censor
   conflict reports; a colluding quorum can finalize false testimony. Both
   residual risks remain explicit and are not solved by the tests.
6. No numeric decimal/fixed-point feed, external fact, optimistic adjudicator,
   economic mechanism or settlement is implemented. O2 is not independently
   audited and is not production-ready.

Next action is review of this implementation and its acceptance evidence.
Real evidence adapters and optimistic disputes require separate authorization.

## Historical O1 status

Phase O1: architecture and trust-model evaluation documented. This is a
research deliverable, not an implemented oracle or a production security review.
Phase O2 is not started and requires explicit authorization.

The interrupted O1 run had completed repository inspection and source research
but had not written `docs/oracle`. This continuation preserves that research and
adds the requested structured-data, official-announcement and multi-source
social-event profiles. No prior oracle document existed on disk to overwrite.
Existing backend and frontend work remains outside this workstream.

## Deliverables and decisions

| File | Contents |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Three verification profiles; bounded resolvability; canonical requests and typed results; evidence/adapter stages; authority, lifecycle, consumer and versioning contracts |
| [THREAT_MODEL.md](THREAT_MODEL.md) | Assets, trust boundaries, 27 threat scenarios, profile-specific risks, explicit limits and proposed safety properties |
| [TRUST_MODEL_COMPARISON.md](TRUST_MODEL_COMPARISON.md) | Quorum ECDSA versus true threshold signing versus optimistic disputes, using common threats and all three profiles |
| [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) | Research performed, repository boundary, validation record, unresolved decisions and proposed O2 acceptance gate |

Primary recommendation: local 3-of-4 individual ECDSA attestations, not a
shared-key threshold signature, with fixed evidence/profile policies and explicit
no-result paths. This is a prototype choice, not a claim that quorum is best
for all claims. Optimistic adjudication remains a separately configured future
mechanism; true threshold signing remains a possible later optimization.
No hybrid, economic security, live fact verification or automatic settlement
is claimed.

The key product update is epistemic separation: insufficient evidence is not
NO, missing numeric data is not zero, and operator agreement is not factual
truth. Social popularity, repeated articles and AI confidence never substitute
for independent corroboration. All three profiles share an envelope/result
interface while retaining distinct, immutable evidence and uncertainty policies.

## Repository inspection

The actual checkout is `/Users/uniprocenergies/PersistenceLabs/raayo`; the older
environment path `/Users/uniprocenergies/raayo` does not exist. Inspection used
the actual checkout. No repository move or configuration change was made.

Read the existing working-tree status and full tracked diff, file inventory,
backend implementation status/domain model/repository audit, schema and identity
contracts, publication contract, migrations and relevant identity, publication
and market-lifecycle implementation. Important boundaries found:

- Four SQL migrations exist: foundation, catalog, identity and publication.
  O1 adds none and does not change their checks, privileges or history.
- Markets require events and explicit outcomes. Published definitions and
  resolution rules have immutability safeguards; actual oracle resolution and
  settlement are not implemented.
- Supabase verification, account eligibility, transaction-local identity and
  restricted-role RLS are backend identity mechanisms, not oracle authority.
- Category/event publication is separately controlled, versioned and audited.
  Neither publication nor a moderator role proves real-world evidence.
- Six development draft candidates and fifteen review-required fixture records
  are not oracle-ready source material. No fixture was promoted or reused as
  purported real-world truth.
- The backend's centralized MVP resolution direction and no-real-money boundary
  remain unchanged. Hosted Supabase and hosted CI retain their existing release
  gates; O1 did not reverify them.

Pre-existing Git state was eight modified tracked files (`.gitignore`, root
`ARCHITECTURE.md`, `BACKEND_PLAN.md`, `README.md`, both root package files,
`playwright.config.ts`, `vite.config.ts`) plus untracked `.github/`, `docs/` and
`services/`. The tracked diff was 66 insertions and 24 deletions. A SHA-256
baseline covered all 234 existing tracked and nonignored untracked files, since
ordinary `git diff` alone would not protect the untracked backend work.

## Research performed

Primary sources consulted on 20 October 2026. External descriptions inform the
comparison; the proposed Raayo protocol, profile rules and prototype parameters
are design decisions, not endorsements or externally proven guarantees.

| Source | What was examined and how it was used |
| --- | --- |
| [Ethereum oracle guidance](https://ethereum.org/developers/docs/oracles/) | Off-chain trust, availability and oracle design categories; no example contract copied |
| [EIP-712](https://eips.ethereum.org/EIPS/eip-712) | Typed signing/domain separation and explicit application responsibility for replay protection |
| [Solidity ABI specification](https://docs.soliditylang.org/en/latest/abi-spec.html) | Canonical word encoding and the need to avoid ambiguous packed representations |
| [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785) | Canonical JSON; stricter Raayo string/numeric/schema restrictions proposed separately |
| [RFC 9591](https://www.rfc-editor.org/rfc/rfc9591.html) | FROST as a true threshold-signature reference, distinct from a bundle of ECDSA signatures |
| [Chainlink OCR architecture](https://docs.chain.link/architecture-overview/off-chain-reporting) | Off-chain coordination/report batching as background, not a dependency or implementation claim |
| [UMA oracle overview](https://docs.uma.xyz/protocol-overview/how-does-umas-oracle-work) | Optimistic proposal, challenge and arbitration model |
| [UMA OOv3 escalation managers](https://docs.uma.xyz/developers/optimistic-oracle-v3/escalation-managers) | Participation and arbitration configuration as additional trust assumptions |
| [UMA OOv3 source](https://github.com/UMAprotocol/protocol/blob/master/packages/core/contracts/optimistic-oracle-v3/implementation/OptimisticOracleV3.sol) | Public source/search excerpts for assertion/bond/liveness structure; not a complete contract audit, pinned deployment review or copied implementation |
| [OpenZeppelin cryptography utilities](https://docs.openzeppelin.com/contracts/5.x/api/utils) | Maintained-library candidate for later review; no version selected or package installed |
| [C2PA explainer, version 2.2](https://spec.c2pa.org/specifications/specifications/2.2/explainer/Explainer.html) | Provenance/authentication versus factual truth; cited version is a research reference, not a latest-version claim or implementation target |
| [Berkeley Protocol project](https://humanrights.berkeley.edu/projects/developing-the-berkeley-protocol-on-digital-open-source-investigations/) | Digital-source collection, preservation, verification and analysis methodology; not a legal-compliance assessment or complete forensic standard implementation |
| [Foundry invariant testing](https://getfoundry.sh/forge/invariant-testing?highlight=invariant) | Official indexed documentation on randomized sequences, handlers, configuration and coverage; direct page fetch failed during research, indexed official content was available |
| [Foundry replay testing](https://getfoundry.sh/forge/replay-testing) | Counterexample replay as a planned regression technique |
| [Foundry gas snapshots](https://getfoundry.sh/reference/cheatcodes/gas-snapshots/) | Reproducible future measurements, not a gas estimate performed in O1 |

No actual NIFTY observation, public announcement or protest was investigated.
No source account, external API, commercial dataset or adjudication provider was
integrated. No current deployed UMA parameters, attack-cost estimates or gas
prices are asserted. Mutable documentation is not a pinned implementation;
toolchain/standards versions require a fresh review before O2.

## O1 validation record

Commands/checks for this documentation-only slice:

- `git status --short`: inspected before editing and after writing the documents.
- `git diff` and `git diff --stat`: reviewed the pre-existing tracked changes;
  ordinary tracked diff alone does not show the new untracked documentation.
- `rg --files services/api/src services/api/migrations docs/backend .github`:
  inspected existing contracts and the migration/runtime boundary.
- `rg --files docs/oracle`: confirmed the interrupted run had not yet written
  the directory, then used the new file inventory for final scope verification.
- A read-only Node script used `git ls-files --cached --others --exclude-standard
  -z` and SHA-256 file hashes to compare the final tree with the 234-file baseline.
- A read-only Node documentation check validated local Markdown link targets,
  intended file inventory, text encoding, whitespace and absence of implementation
  code blocks in the four documents.
- `git diff --check` plus individual `git diff --no-index --check /dev/null`
  checks covered tracked content and each new documentation file.

Executed scope/text-check results:

- All four documents passed local-link, ASCII, trailing-whitespace, final-newline
  and implementation-code-block checks.
- `git diff --check` exited 0. Each new-file `git diff --no-index --check` emitted
  no diagnostics; exit 1 indicated the expected file addition, not a whitespace
  failure.
- SHA-256 comparison found zero modified or deleted baseline files and exactly
  the four intended `docs/oracle/*.md` additions. All 234 pre-existing files,
  including uncommitted backend work and lockfiles, retained their exact bytes.
- Final review covered the new-document diff, profile/uncertainty consistency,
  source citations and credential-like patterns; no credentials or executable
  additions were found.

API, PostgreSQL, frontend, browser, dependency audits, Solidity tests, simulations and
gas benchmarks are deliberately not run for O1: no executable code or dependency
changed, and this phase authorizes research only. Historical backend test results
are not represented as verification of an oracle implementation. Hosted CI was
not triggered or verified. No push or deployment was performed.

## Proposed Phase O2 acceptance gate

Everything in this section is future work, not executed evidence. Authorize a
separate local-only package first. Start by freezing exact type IDs, hash tags,
EIP-712 type strings, field order and cross-language test vectors. Pin reviewed
Solidity/Foundry/Node/library versions without changing existing API dependencies.

### Smallest meaningful demonstration

- One immutable operator epoch, four ephemeral EOA keys, threshold three,
  emergency disable and no result override; rotation remains a later extension.
- ENUM3 and UINT128 only. A signed synthetic announcement and structured integer
  fixture demonstrate typed resolution. Decimal financial observations wait for
  FIXED128 and real source/calendar/revision policies.
- Local-file evidence adapters only, with preserved bytes, authentication status,
  source lineage, parser versions, rule citations and contradiction diagnostics.
- Four signer processes verify the same request and evidence; an unprivileged
  relayer submits the quorum report; a pull-only consumer verifies final state.
- Social-event test fixtures explicitly cover copied articles, recycled media,
  uncertain location/time and contradictory accounts. Unverifiable cases must
  abstain/expire, not become NO. No autonomous real-event judgment or LLM service.
- No bonds, staking, token, custody, payments, real funds, hosted service, live
  API connection or Raayo settlement. Anvil balances are disposable test data.

### Unit, scenario, fuzz and invariant plan

| Group | Required evidence before claiming O2 complete |
| --- | --- |
| Encoding | Identical TypeScript/Solidity golden request/report/result digests; Unicode, duplicate keys, decimal canonicalization, overflow, exact lengths, enum bounds and unit/schema mismatches |
| Signatures | Valid quorum; insufficient, duplicated, unordered, wrong-epoch, malformed, high-s and wrong-domain signatures rejected; registration signatures cannot act as reports |
| Identity/replay | Changed chain/address/deployment/requester/nonce/spec/profile fails; used nonce cannot create another request; identical retry has no duplicate state/event |
| Evidence profiles | Wrong instrument/session, provisional correction, missing numeric data, compromised announcement, copied reporting, weak capture time/geolocation and contradictory evidence fail as prescribed |
| Negative evidence | Empty collection, outage, hidden/deleted posts and unknown independence cannot establish NO; numeric absence cannot become zero |
| State machine | All authorized and forbidden transitions; P/F/W exact boundaries; no late proposal; deadline terminalization; revocation ordering; conflicting certs before and after finalization |
| Recovery | Signer restart persists anti-equivocation; aggregator cannot mix manifest signatures; no quorum terminates without fabricated result |
| Consumer | Proposal is not final; incorrect schema/epoch refused; INVALID is distinct from unresolved; chain reorg/indexer inconsistency does not produce an assumed final value |
| Limits | Synthetic malicious quorum can produce a false but cryptographically valid result, demonstrating the trust boundary rather than hiding it |

Use Foundry handler-based invariant tests with bounded actions and ghost state
tracking requests, accepted certificates and terminal events. Assert immutable
commitments, at most one terminal outcome, authorized distinct quorum, no result
on failure states, and no in-place authority change. Mix request, propose,
conflict, warp, finalize, expire and disable operations. Model both valid and
adversarial call sequences; expected reverts must be checked explicitly.

Suggested local starting budget: 256 invariant runs at depth 64, then 1,024 at
depth 128 with saved seeds/counterexample replay. Fuzz encoding and boundary
functions with at least 10,000 cases. These are proposed test budgets, not proof
of coverage or completed runs. Track successful handler calls and transition
coverage so an all-reverting suite cannot vacuously pass. Separate valid-action
handlers that fail on unexpected revert from adversarial negative tests.
Review Foundry defaults and configure them explicitly rather than relying on
reverts being ignored. [Foundry invariant testing](https://getfoundry.sh/forge/invariant-testing?highlight=invariant).

After authorization, intended commands include `forge fmt --check`, `forge build`,
`forge test`, an explicitly configured invariant/fuzz run, saved failure replay,
`forge test --gas-report` and snapshots, plus package-specific TypeScript build,
lint and unit tests. Exact scripts and toolchain are not yet created. Measure
request/proposal/finalization and conflict gas under identical compiler/EVM
settings; do not present simulated timings or gas as production operating costs.

## Unresolved decisions and release limits

1. Production operator admission, genuine organizational/source independence,
   key custody, governance, rotation and emergency accountability.
2. Per-profile claim-admission standards, negative-evidence sufficiency and which
   social/political claims must be refused outright. No universal source count
   or AI score can settle this.
3. Licensed authoritative data sources, exact NIFTY instrument/session/revision
   rules, decimal precision and correction handling. No provider selected.
4. Authentication of real publication channels, compromise recovery and evidence
   retention/access sufficient for independent challenge without privacy harm.
5. Legitimate, available arbitration and evidence access for a future optimistic
   mechanism; challenger incentives, exposure limits and fully specified bonds
   would require separate scope and review.
6. Production chain/finality assumptions, timeout lengths, allowable extensions,
   source cutoff windows and consumer fallback/void policies. O2 has no extensions.
7. Fixed-point, timestamp, custom enum and content-digest result types after the
   first two types pass cross-language tests. No arbitrary-bytes truth interface.
8. Independent security review and failure drills before real consequences.
   No simulated network establishes decentralization, economic security or
   trustworthy resolution of actual public events.

No question blocks documenting O1. These are implementation/release decisions,
not reasons to add unauthorized infrastructure now. Stop here and obtain explicit
Phase O2 authorization before writing contracts or services.
