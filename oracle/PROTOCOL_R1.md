# Frozen local prototype binding R1

This is the O2 EVM binding of the O1 conceptual protocol. No production compatibility
is promised. Changing any hash preimage, field order, type ID or policy requires a
new version and new golden vectors, not regeneration to hide a failing test.

## Encoding

- Domain: EIP-712 `RaayoOracle`, version `1`, actual chain ID, contract address,
  constructor deployment salt. Contract reads chain ID on every operation.
- Tags: Keccak-256 of the exact ASCII strings in `contracts/Protocol.sol`.
- All hash preimages use `abi.encode`, except the standard EIP-712 prefix
  `0x1901 || domainSeparator || structHash`. No packed dynamic values.
- `Protocol.Params` and `Protocol.Report` field order is normative. The matching
  TypeScript implementation is `src/protocol.ts`. `vectors/r1.json` contains
  fixed inputs, intermediate hashes, final digest and individual signatures.
- Envelope order is the order in `Protocol.envelope`, including protocol=1,
  encoding=1, profileVersion=1, mechanism=1, epoch=1, fixed mechanism policy,
  canonical constraints hash and operator configuration hash.
- Operator configuration is a strictly ascending array of four distinct nonzero
  addresses, epoch 1 and threshold 3. Admission in this prototype is a constructor
  allowlist, not proof of organizational independence. No dynamic registration
  API or rotation exists; local test signers demonstrate possession by signing.
- Result IDs: 2=ENUM3 (NO=0, YES=1, INVALID=2), 3=UINT128. Everything else rejected.
  Both use exactly one 32-byte unsigned word. ENUM3 bounds must be 0..2;
  UINT128 must fit the specified min/max. Zero is a legitimate numeric value,
  not a missing-data sentinel. Failed requests expose no result.
- Profile IDs: 1=structured integer, 2=official announcement, 3=social-event
  abstention fixtures. Profile 1 requires UINT128; profiles 2/3 require ENUM3.
- Canonical document input must already equal RFC 8785 output byte-for-byte,
  use NFC strings and decimal strings, and have a closed validated schema.
  Duplicate keys, BOM, noncanonical escapes and numeric JSON literals are rejected.

## Request and report semantics

Request nonce equals the caller's next nonce; increments only on successful
creation. Request ID binds full envelope and domain. Hashes may not be zero.
Observation start < end <= cutoff < proposal deadline; review delay > 0;
final deadline > proposal deadline + delay. Proposal requires current time >=
cutoff and < proposal deadline. No extrapolation of future observations.

Report binds request ID, spec/schema/profile/mechanism hashes, epoch/configuration,
result type/version/value, evidence manifest hash and source cutoff. Contract
checks every binding against the immutable request, not just the signature.
Exactly 3 or 4 strictly sorted unique authorized, canonical ECDSA signatures are
accepted. Reports use the exact EIP-712 type string in `Protocol.REPORT_TYPEHASH`.

States: ABSENT=0, REQUESTED=1, PROPOSED=2, DISPUTED=3, FINALIZED=4,
EXPIRED=5, UNRESOLVED=6. Reasons: NONE=0, NO_PROPOSAL=1, AUTHORITY_REVOKED=2,
CONFLICT=3, FINALIZATION_TIMEOUT=4. A report is not a result until FINALIZED.
No-result states always return a false availability flag and zero placeholder;
consumers must never interpret that placeholder as a factual value.

Repeated exact proposal and repeated terminalization are no-ops without events.
A different evidence manifest for the same value is rejected. A complete valid
different-value certificate moves PROPOSED to DISPUTED before finalization/F;
permissionless terminalization then produces UNRESOLVED. Proposals cannot be
replaced. Epoch disable is irreversible and affects pending requests, not finalized
ones. Terminal checks precede revocation; revocation precedes timeouts.

The review delay is only for cryptographic conflicts, not semantic adjudication.
Finalization at/after proposalTime+delay but before finalDeadline is permissionless.
At finalDeadline only timeout is possible. Chain inclusion is required to progress.
No callbacks, token transfers, payable functions, admin outcome override, bonds,
extensions, arbitration, production integration or live source adapters.

## Prototype limits

The contract cannot verify internet facts, JSON semantics, evidence availability
or source independence. Off-chain operators must validate the full committed
specification and fixture evidence. Four local processes share one owner and
machine. Explicit abstention is the only supported social-event evaluation in
O2; actual forensic judgment remains outside this prototype.
