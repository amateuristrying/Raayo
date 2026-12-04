# Raayo Oracle: local O2 prototype

An isolated, result-only EVM prototype. Nothing here connects to Raayo's API,
database, frontend, trading or settlement. No public-chain deployment script is
provided. No live sources, AI, bonds, tokens, staking or real funds.

## Run locally

Use Node 22 and npm. From this directory:

```sh
npm ci --no-fund
npm run build
npm run lint
npm run format:check
npm run forge -- fmt --check
npm run forge -- build
npm test
npm run forge -- test
FOUNDRY_PROFILE=extended npm run forge -- test --match-contract OracleInvariantTest
npm run test:integration
npm audit --audit-level=high
npm audit --omit=dev --audit-level=high
```

The lockfile pins Foundry/Anvil 1.7.1, TypeScript 5.9.3, ethers 6.17.0,
OpenZeppelin Contracts 5.6.1, canonicalize 5.1.0 and Zod 4.6.7. Foundry downloads
Solidity 0.8.30 on first use. Cancun EVM, optimizer 200, via-IR are pinned in
`foundry.toml`. Supported platform-specific native packages must be available;
the acceptance run used macOS arm64. The package launcher calls the native tool
directly and propagates its exit status, including nonzero formatting failures.

`test:integration` owns a temporary loopback-only Anvil process with chain ID
31337, deploys a disposable contract there, starts four separate signer
processes, and stops Anvil afterward. It uses a new deployment salt each run.
It has no configurable remote RPC target. Never reuse test keys, identities or
Anvil balances for anything valuable. No server is left running after success.

## Contents

- `contracts/Protocol.sol`: frozen hash, request, report and result encoding.
- `contracts/RaayoOracle.sol`: immutable 3-of-4 operator epoch, bounded request
  state machine, certificate checking and explicit terminal no-result states.
- `src/protocol.ts`: matching encoding and strict canonical document handling.
- `src/evidence.ts`: local-only signed fixture retrieval, byte integrity,
  closed-schema validation, supported rule evaluation and abstention.
- `src/operator.ts`, `src/operator-process.ts`: individual verification/signing,
  exclusive per-request locks, durable journal and safe retry/refusal behavior.
- `src/consumer.ts`: expected-domain/authority/schema checks and final-only reads.
- `vectors/r1.json`: frozen TypeScript/Solidity golden hashes and signatures.
- `fixtures/`: synthetic bundles and signed raw records, not actual market data.
- `test/`, `test-ts/`: unit, fuzz, stateful invariant and actual Anvil tests.
- `PROTOCOL_R1.md`: exact binding and narrowed prototype scope.

`npm run vectors:generate` and `node dist/scripts/fixtures.js` are explicit
maintainer generators, not part of normal test runs. Do not regenerate golden
vectors to conceal a mismatch. Fixture generation is deterministic and cannot
publish anything to Raayo or a network. Its publisher key is the public test
integer 101; operator test keys are integers 1 through 4. These are intentionally
non-secret synthetic identities, not a key provisioning design.

## What is demonstrated

Structured integer 42 and signed announcement YES finalize from four separately
verified attestations; unit tests also cover explicit NO and semantic INVALID.
Copied reporting, contradictions, recycled media, missing place/time evidence,
empty evidence and missing numeric data do not become NO or zero. Three distinct
signatures are required; malformed, duplicated, replayed or mismatched reports
are rejected. A second valid conflicting certificate fails closed before
finalization. Expiry, revocation and finalization timeout return no result.

The consumer rereads state after a local Anvil snapshot rollback and no longer
considers the orphaned finalization final. This is a reorg regression test, not
a production finality implementation or atomic multi-call RPC snapshot.

## Important limits

- Four processes are not four independent organizations. Constructor allowlisting
  replaces a production admission/registration system; rotation is not implemented.
- The fixture evaluator verifies signed, structured statements and committed
  rules. It does not independently establish real-world truth, infer human
  intent, detect manipulated media, authenticate real official channels or
  discover publisher compromise. Fixture flags model those conditions.
- Social-event requests always abstain in O2. There is no autonomous social
  investigator or positive social-event adjudication. This prevents premature
  claims of verification; supporting such claims needs separate policy work.
- Local operator jobs and fixture directories are trusted harness inputs, not an
  authenticated network service. Operators recompute all commitments and inspect
  evidence, but do not independently query chain inclusion/consumer admission.
  Contract verification and the integration harness bind the actual request.
- The journal must live on durable, non-rollback storage. A stale `.lock` or
  `.pending` file fails closed; do not clear it without checking the signing
  history. Compromised storage/backups or signing keys can defeat this guard.
- The contract cannot authenticate evidence, guarantee retention or prevent a
  colluding quorum from attesting falsely. One test intentionally demonstrates
  this limit. The review delay detects only timely conflicting certificates,
  not arbitrary semantic disputes or censored reports.
- Admin disable can censor pending requests but cannot rewrite final results.
  Consumer reads require a separate production confirmation/reorg policy before
  real consequences. Deadline checks use chain time, not verified wall-clock time.

Gas regression commands:

```sh
npm run forge -- test --match-contract OracleTest --gas-report
npm run forge -- snapshot --no-match-test testFuzz --no-match-contract OracleInvariantTest
npm run forge -- snapshot --check --no-match-test testFuzz --no-match-contract OracleInvariantTest
```

Snapshots measure complete test functions, not standalone transaction fees.
The gas-report method table mixes successful, reverted and repeated calls; do
not convert its median into a production cost forecast. Foundry's timestamp lint
warnings are retained. Its optional invariant-hook probes warn because the
minimal harness supplies only the target-contract hook; actual handler call
counts and `fail_on_revert=true` confirm the campaign executed.

See [acceptance evidence](../docs/oracle/IMPLEMENTATION_STATUS.md) and the
[threat model](../docs/oracle/THREAT_MODEL.md). Local acceptance is not an
independent security audit or production readiness. Stop for implementation
review before adding real evidence adapters or optimistic arbitration.
