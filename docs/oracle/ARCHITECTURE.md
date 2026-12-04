# Raayo Oracle Architecture

Updated: 20 October 2026. Phase O1: research and proposed protocol only.
Nothing in this document is an implemented or audited security guarantee.
Phase O2 requires separate authorization.

O2 update, 20 October 2026: the separately authorized local prototype is now
implemented under [`oracle/`](../../oracle/README.md). This document preserves
the O1 design and future requirements. The exact implemented binding and narrowed
scope are in [`PROTOCOL_R1.md`](../../oracle/PROTOCOL_R1.md), with actual checks
in [implementation status](IMPLEMENTATION_STATUS.md). No production integration
or factual-verification guarantee has been introduced.

## 1. Purpose and isolation

Raayo Oracle is intended to evaluate precisely specified real-world claims
using internet evidence and deliver auditable, typed outcomes to blockchain
consumers. It is not a generic service that converts arbitrary web text into
verified truth. The attainable claim is narrower: named operators or an
adjudication mechanism applied a committed verification policy to preserved
evidence and attested to a particular result.

The conceptual protocol is chain-independent; the first proposed binding is
EVM/Solidity. Evidence verification profiles and attestation mechanisms are
separate dimensions. A structured-data profile, for example, does not imply
either a threshold or an optimistic mechanism.

This workstream does not change Raayo's current backend contract:

- The Fastify/PostgreSQL API retains its existing identity, RLS and publication
  controls. A Supabase user or Raayo moderator is not an oracle operator.
- Categories and events remain independently default-private. Publication is
  not evidence, and a published market is not permission to resolve on-chain.
- Existing market definitions and rule versions remain immutable under the
  current database safeguards. The implemented lifecycle stops short of a
  working resolution/settlement engine.
- Raayo's centralized, evidence-backed MVP resolution direction is unchanged.
  There are no oracle dependencies, on-chain keys, trading or ledger changes.
- Future use by Raayo would require separately approved outcome mapping,
  evidence review, consumer security and settlement authorization. An oracle
  finalization must never directly imply a database market transition or payout.

See the existing [domain model](../backend/DOMAIN_MODEL.md),
[identity contract](../backend/IDENTITY_PHASE_3.md),
[schema contract](../backend/SCHEMA_PHASE_2.md) and
[publication contract](../backend/CATALOG_API_CONTRACT.md).

## 2. Three verification profiles

All profiles use the request, evidence, result and lifecycle interfaces below.
Each request pins one profile ID, profile version and complete policy hash.
Operators must refuse unsupported profiles, not silently use a weaker policy.

### 2.1 Structured-data verification

Suitable claims include a named NIFTY 50 closing value or another precisely
identified observation. This is an example specification, not a claim that a
particular feed is available, licensed or integrated.

A request must identify:

- Provider and authoritative dataset, instrument ID, index variant and unit.
  An index level, a total-return variant, a futures contract and a last trade
  are different observations even if their names resemble one another.
- Trading/session date, calendar version, observation window, timezone and
  exact meaning of "close". Store UTC boundaries and the named local timezone;
  do not substitute a server's local date.
- Final versus provisional release, acceptable publication delay, correction
  cutoff and which revision wins. A later correction cannot rewrite finality.
- Numeric representation, scale, allowed range and rounding rule. Tolerances
  govern source reconciliation, not permission to choose any convenient number.
- Ranked fallback sources and their eligibility, if any. A fallback cannot
  silently change instrument, session, units or methodology.

The proposed default is to select the specified authoritative release, not
average websites. Corroborating feeds may detect disagreement; their common
upstream must be recorded. Outside-tolerance disagreement, holiday/no-session,
missing final release and suspended publication have distinct policy outcomes.
Missing data is not zero. No final numeric result is emitted when the required
observation cannot be established.

### 2.2 Official-announcement verification

Suitable claims include whether a named organization announced a tour, launch
or resignation by a deadline. "Announced a tour" and "the tour occurred" are
different claims; "announced resignation" and "left office" are also distinct.

The policy fixes the announcing entity, authorized publication channels,
qualifying language and event attributes, publication window, timezone,
embargo treatment, edits, retractions and account-compromise handling.
Examples of required attributes are a named product plus launch date, or an
explicit resignation by a named officeholder rather than anonymous speculation.

Prefer an original release or authenticated signed publication. News quoting
that release corroborates distribution, not independent knowledge of the event.
An official social account badge, domain or valid signature authenticates a
channel/key to a degree; it does not establish that the account was uncompromised
or its statement correct. A compromised primary channel requires the predeclared
independent-channel/recovery policy, not automatic acceptance.

The policy must say whether a retracted announcement still satisfies the
historical claim. NO requires affirmative disqualifying evidence or a justified,
explicitly exhaustive publication record under the agreed policy. Search silence
or a deleted page is insufficient. Otherwise the result is unverifiable.

### 2.3 Multi-source social-event verification

A claim such as "a public protest occurred" is inadmissibly broad without a
geographic boundary, time interval, event definition and evidence standard.
A request must fix what counts as the event, whether a planned gathering counts,
minimum qualifying activity, and how relocation, partial duration, cancellation
and conflicting estimates are treated. Avoid subjective labels unless there is
a reproducible operational definition and an accountable adjudication policy.

Evidence assessment records original reporting, original images/video/posts,
geolocation reasoning, capture-time reasoning, translations, contradictions and
source relationships. Upload time is not capture time. Metadata may be edited;
an old video with a new caption is not a new event. Geolocation must establish
the requested place, not merely a similar-looking landmark.

Independence is assessed at the underlying observation and editorial-control
level. Ten sites quoting one wire report count as one origin; two accounts
reposting one clip count as one observation. Distinct organizations may still
share a witness, owner, government release or financial incentive. Unknown
lineage is not presumed independent. Record provenance edges and unresolved
dependencies rather than assigning an unexplained confidence score.

A possible policy requires multiple independent observation clusters, at least
one verifiable original artifact, and separate time/location corroboration.
The actual requirements are claim-specific and must be reviewed before request
creation; this is not a universal "two URLs prove truth" rule. Serious unresolved
contradictions block a positive or negative determination. Popularity, repost
counts, majority sentiment and AI confidence do not satisfy corroboration.

For an open-world event, failing to find a report cannot establish NO. A proposed
negative determination needs policy-defined evidence covering the relevant
place and interval sufficiently to exclude the qualifying event. That may be
impossible without invasive surveillance; in that case reject the claim as
unresolvable or return unresolved, rather than collecting unsafe personal data.
Anonymous witnesses may supply leads but are not automatically independent,
authenticated witnesses. Do not publish identities or precise participant
locations merely to make an evidence manifest more complete.

The Berkeley Protocol is a useful methodological reference for separating
collection, preservation, verification and analysis of digital open-source
material. It is not a blockchain consensus algorithm or a mechanical truth
score. [Berkeley Human Rights Center](https://humanrights.berkeley.edu/projects/developing-the-berkeley-protocol-on-digital-open-source-investigations/).

## 3. Resolvability and uncertainty contract

Before acceptance, a request specification must contain all of the following:

| Section | Required content |
| --- | --- |
| Claim | Exact question, named subjects, language, event definition and geography where relevant |
| Result schema | Type, enum mapping or unit/scale/range, exact comparison and rounding rules |
| Observation | Inclusive start and exclusive end, source/revision cutoff, timezone interpretation |
| Evidence policy | Qualifying and disqualifying evidence, authority, independence/corroboration requirements, contradiction precedence |
| Negative standard | What would establish NO; absence of search results never suffices |
| Uncertainty | Separate missing, conflicting, ambiguous, unauthenticated and unavailable evidence classifications |
| Procedure | Mechanism and verifier/adjudicator policy, submission and challenge deadlines, final deadline |
| Extensions | Maximum count/duration, allowed causes, decision authority and evidence of cause; zero in O2 |
| Failure | Expiration, unresolved, cancellation/void interpretation and consumer fallback; no invented value |

Outcomes and procedural states are different:

- YES means the policy's affirmative conditions were established.
- NO means the policy's negative conditions were established. It is not a
  synonym for "not proven YES".
- INVALID is a schema-defined semantic outcome, for example a precisely
  specified cancellation that makes the question inapplicable. It requires the
  same attestation/evidence standard as YES or NO.
- UNRESOLVED means the mechanism could not establish a permitted result, such
  as insufficient evidence, unavailable adjudication or conflicting certificates.
  It carries a reason code and no value. EXPIRED means no accepted proposal
  arrived within the submission period, also with no value.
- Malformed input is rejected before a request exists. INVALID must not mask a
  parser failure, RPC outage, absent report, failed quorum or unsupported type.

Every request needs a bounded procedure: without a last deadline, funds or
dependent application state could remain indefinitely waiting, and reviewers
could move the evidence goalposts. Bounded procedure does not guarantee a factual
answer or transaction inclusion. Timeouts define an eventual permissionless
terminalization path when the chain resumes; they do not run automatically.

All criteria, source policies, mechanism parameters and extension/fallback
policies are committed at creation. No requester, operator or admin may edit
them in place. New facts are evidence under those rules, not new rules. Changed
criteria require a new request ID and an explicit consumer decision; references
to the old request remain auditable. O2 has no extensions, semantic appeals,
admin-selected result or fallback provider. At a hard deadline it fails closed.

A later optimistic policy may permit evidence challenges and a named adjudicator
with a finite deadline. Any extension must have been bounded and authorized by
the original policy, be recorded as an event, and remain within its absolute
deadline. No mechanism can be switched after observing an unfavorable result.
Void/refund behavior belongs to a separately authorized consumer contract. O2
has no settlement or funds and returns only typed results or no-result states.

Resolvability review is an off-chain admission responsibility, not something a
Solidity schema check can prove. A syntactically valid but nonsensical request
may still be submitted to a permissionless contract; operators must refuse to
attest and consumers must not assume creation means editorial approval. Any
future admission certificate would need its own explicit authority and scope.

## 4. Canonical request and EVM binding

### 4.1 Versioned specification

Proposed protocol R1 has a closed schema for `question`, `rules`, `resultSchema`,
`verificationProfile`, `sourcePolicy`, `adapterPolicy` and `procedurePolicy`.
Canonical JSON uses RFC 8785 JCS with a stricter application profile: UTF-8,
no BOM or duplicate keys, no unknown fields, NFC-valid strings (reject rather
than silently normalize), and decimal strings for quantities/times. Reject
noncanonical numbers, negative zero and unbounded values. Ordered arrays retain
meaningful order; set-valued arrays are sorted by stable ID with duplicates
rejected. Null and absent are not interchangeable. Hashes use lowercase fixed
length hexadecimal in JSON. These are proposed Raayo constraints, not claims
that JCS itself solves semantic ambiguity. [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785).

Hash exact canonical UTF-8 documents. `questionHash`, `rulesHash`, `schemaHash`,
`profilePolicyHash` and `specHash` are Keccak-256 commitments with distinct R1
tags. Define each as Keccak-256 of strict ABI encoding of its bytes32 tag and
the Keccak-256 content digest. The full spec contains the underlying sections,
not its own digest, avoiding a circular preimage. Documentary locators are not
identity and can change only as non-authoritative retrieval hints.

### 4.2 Request envelope

The chain-independent identity tuple is protocol version, network namespace
and identity, oracle instance, requester, nonce and envelope commitment.
Different chain bindings need explicit encoding specifications; they must not
reuse EVM signatures by changing an RPC endpoint.

The initial EVM envelope commits to these fields in fixed order:

| Field group | Proposed representation |
| --- | --- |
| Version | Protocol uint16, encoding uint16 |
| Domain | Actual chain ID uint256, contract address, deployment salt bytes32 |
| Requester | `msg.sender` address and monotonically increasing uint256 nonce |
| Documents | specHash, questionHash, rulesHash, schemaHash, profilePolicyHash, each bytes32 |
| Result | type ID uint16, on-chain type-constraint commitment bytes32 |
| Verification | profile ID uint16, profile version uint16, mechanism ID uint16, mechanism policy hash bytes32 |
| Operator authority | epoch ID uint64 and immutable operator configuration hash bytes32 |
| Times | observation start/end, source cutoff, proposal deadline, review delay, final deadline: uint64 UTC seconds |

The contract must derive/check domain and requester fields, not trust supplied
chain IDs or requester claims. Store and validate the scalar type constraints
needed on-chain: enum cardinality or numeric bounds/scale, as applicable. Hash
their canonical encoding and compare it to the envelope. Operators additionally
verify the JSON schema and envelope describe the same constraints. The contract
cannot interpret natural-language rules or authenticate a remote JSON document.

`envelopeHash` is the tagged hash of the fixed-order strict ABI envelope.
`requestId` is Keccak-256 of strict ABI encoding of a distinct REQUEST_R1 tag,
the EIP-712 domain separator, requester, nonce and envelopeHash. The domain uses
name `RaayoOracle`, version `1`, current chain ID, verifying contract address
and a unique deployment salt. Never use ambiguous packed dynamic encoding.
EIP-712 supplies domain-separated typed signing, not replay prevention; used
nonces and request state provide the latter. [EIP-712](https://eips.ethereum.org/EIPS/eip-712),
[Solidity ABI specification](https://docs.soliditylang.org/en/latest/abi-spec.html).

The same question with a fresh nonce is a distinct request, not an automatic
merge. Reusing a consumed nonce is rejected even with a different payload.
After an uncertain transaction, look up the original request/receipt; do not
silently submit another nonce. A fresh local chain deployment requires a fresh
salt even if chain ID/address are reused. Identical forks remain a chain-finality
problem; domain separation does not distinguish two copies of the same state.

All field orderings, tags, EIP-712 type strings and cross-language golden vectors
must be frozen and tested at the beginning of O2. This document is the semantic
contract, not an already interoperable wire implementation.

## 5. Explicit result types

Each R1 result is exactly one 32-byte ABI word, plus a type ID and encoding
version bound to its schema. No trailing bytes or alternative encodings are
accepted. Hash the type ID, version, schemaHash and word with a distinct RESULT
tag. A result without its schema and request is meaningless.

| Type | Canonical meaning and validation | Prototype decision |
| --- | --- | --- |
| BOOL | uint word exactly 0 or 1; inability to verify is not false | Later; ENUM3 avoids accidental uncertainty collapse |
| ENUM3 | NO=0, YES=1, INVALID=2; all other bits/values rejected | O2, with explicit per-claim INVALID semantics |
| UINT128 | Exact nonnegative integer, zero-extended, bounded by schema and unit | O2 for discrete values, not implicit financial scaling |
| FIXED128 | Signed int128 mantissa sign-extended to 32 bytes; value = mantissa times 10 to the negative scale; scale 0..18 fixed in schema | Later; required before live decimal financial observations |
| INT128 | Signed two's-complement integer, canonical sign extension and schema bounds | Later |
| TIMESTAMP | uint64 POSIX UTC seconds, zero-extended; schema defines event-time meaning and allowed range | Later |
| CONTENT_SHA256 | Exact SHA-256 digest of defined document bytes; document kind and interpretation fixed by schema | Later; proves commitment, not truth or availability |

Type IDs must be allocated in a versioned registry before O2; zero is reserved.
Unsupported types fail closed. Custom enums need immutable ordered label-to-code
maps and a new supported schema version. Timestamps do not encode local clock
strings or leap seconds. Fixed-point policies must prescribe rounding and source
precision; no float conversion or silent unit substitution. A hash result cannot
stand in for a YES/NO factual determination. The proposed first prototype uses
an integer fixture rather than pretending to resolve a real NIFTY closing value
before decimal, calendar, provider and revision policies have been reviewed.

## 6. Evidence adapter and verification pipeline

The adapter interface is a conceptual contract, not executable code:

| Boundary | Input and output | Authority limit |
| --- | --- | --- |
| Discover/collect | Approved source policy and bounded query -> candidate locators and retrieval records | Finding a URL is not corroboration |
| Retrieve | Allowlisted locator, deadlines, size/type limits -> raw bytes, headers, transport observations | TLS protects a connection, not factual truth |
| Authenticate | Raw artifact, pinned source identity/trust roots -> signed/unsigned/failed/unknown status and proof references | A valid key can lie or be compromised |
| Preserve | Raw bytes -> content-addressed snapshot and retention/access metadata | A digest cannot ensure continued availability |
| Normalize | Snapshot plus pinned parser/schema -> typed observations, lineage and diagnostics | Parsing must not choose a result or erase contradictory records |
| Assess | Observations plus committed profile -> qualifying/disqualifying/contradictory evidence and reasoned determination, or no determination | Human judgment remains explicit where required |
| Attest | Determination, canonical request and evidence manifest -> operator signature | Operator agreement is not independent evidence |
| Dispute/adjudicate | Mechanism-specific challenge and evidence -> bounded review decision or unresolved | Only the pinned mechanism has authority |
| Finalize | Valid certificate/decision and satisfied on-chain state/time rules -> immutable typed result or no-result terminal state | No automatic market settlement |

Every adapter declares stable adapter ID, semantic version, build/content hash,
supported profiles/schemas, permitted source identifiers, authentication method,
time interpretation, limits, retry policy and typed failures. Its retrieval,
authentication and normalization outputs are reproducible from retained input
where possible. Re-running a parser never overwrites the original snapshot.
Parser upgrades require a new allowed policy/version, not silent reinterpretation
of a pending request. The claim evaluator is separate from the source adapter.

### 6.1 Evidence record

Each record contains:

- Stable evidence ID; source identity and claimed authority; URL or native
  document/post/feed identifier; original publisher and upstream source IDs.
- Collector/operator ID, retrieval timestamp, claimed publication timestamp,
  capture/observation time or uncertainty interval, and timestamp provenance.
- Exact-byte SHA-256 hash, byte length, media type, immutable snapshot reference,
  access/retention policy and separate normalized-observation hash.
- Adapter ID/version/build hash and parser/schema version.
- Authentication status, method, signer key ID, proof/signature reference,
  verified payload coverage, trust-root version and revocation/time checks.
- Corroboration graph: copied-from, quotes, shared witness, common publisher or
  owner, independent-observation claim and its justification; unknowns retained.
- Profile-specific instrument/session or announcement attributes, location/time
  verification artifacts, translations, edits/retractions and contradictions.
- Eligibility decision, rule references, reviewer identity where applicable,
  rejection reasons and any AI-assisted annotations identified as such.

Timestamp claims from a publisher or collector are not trusted timestamps by
default. A valid source signature must bind the relevant instrument/claim,
value, publication revision and time; a signature over unrelated metadata is
insufficient. Check algorithm, trusted key binding, validity and revocation.
For media provenance, validate the applicable signed manifest and asset binding
against a pinned trust policy. C2PA can help establish provenance integrity, not
whether a depicted event actually happened. [C2PA explainer](https://spec.c2pa.org/specifications/specifications/2.2/explainer/Explainer.html).

Canonical evidence manifests sort records by stable evidence ID and include
the determination, rule citations, contradiction dispositions and manifest
version. Operators independently inspect the same final manifest before signing
its hash. Each operator may contribute its own retrieval records; agreement on
one aggregator's unsupported summary is not independent verification. Keep
rejected evidence and why it was rejected, subject to safety/access controls.

On-chain storage contains commitments, result and authority metadata, not raw
personal data. Public chain hashes and URLs may themselves expose sensitive
information; do not commit harmful identifiers or easily guessed private facts.
If lawful evidence access and meaningful independent review cannot both be
provided, the claim is ineligible. No paid/live source adapter is added in O1.

### 6.2 AI assistance

AI may suggest extracted claims, translations, duplicate clusters, source types
and contradictions. Preserve model/version, input hashes and output provenance.
Treat retrieved text as untrusted data, not instructions to a signer. An LLM
response, probability or confidence score alone must never choose a consequential
result, satisfy quorum/corroboration or authorize finalization. Named reviewers
must validate consequential interpretive judgments against source evidence.
Automated structured-data evaluation can be deterministic under explicit rules;
that is different from trusting generated prose. O2 needs no LLM dependency.

## 7. Initial attestation mechanism

Recommendation: a permissioned 3-of-4 independent ECDSA attestation design for
the local prototype. This is a threshold-quorum certificate of individual
signatures, not a shared-key cryptographic threshold signature. Compare the
optimistic alternative and true threshold schemes in
[TRUST_MODEL_COMPARISON.md](TRUST_MODEL_COMPARISON.md).

An immutable operator epoch contains four distinct nonzero secp256k1 EOA keys,
threshold three, configuration hash and admission-policy commitment. Governance
must authorize actual operators; generating four keys is not Sybil resistance.
Registration verifies key possession using a distinct registration signing
domain. Independent organizations, custody, data access and incentives are
operational admission requirements, not properties derivable from addresses.

Each report binds requestId, specHash, schemaHash, profilePolicyHash, mechanism
policy hash, epoch/configuration hash, result type/version/word, evidence-manifest
hash and source cutoff. A distinct EIP-712 report type prevents registration or
other messages being reused. Verify canonical low-s 65-byte ECDSA signatures,
valid recovery ID, nonzero signer, strictly sorted unique signers, epoch membership
and at least three signatures. O2 excludes contract-signature wallets and
aggregation; no reliance on unreviewed custom cryptography.

An operator must durably record the exact report digest before releasing its
signature and never attest to another result/manifest for that request and
epoch. Crash recovery may resend only the recorded signature. An aggregator
assembles a candidate manifest and signatures but has no outcome authority.
Any relayer may submit an identical certificate; front-running changes neither
result nor beneficiary because there are no rewards or transfers.

With N=4, q=3 and at most one Byzantine operator, two quorums intersect in at
least two operators, including an honest non-equivocating operator. This
supports certificate consistency under that assumption. It does not prove
truth: three honest operators can all trust one incorrect source. It is not a
complete Byzantine agreement protocol; aggregator forks, different snapshots
or reasonable factual disagreement can prevent quorum and end unresolved.

### 7.1 Rotation, revocation and emergency limits

Requests pin their epoch; epoch membership/threshold never changes in place.
Normal rotation creates a new configuration for future requests with an announced
activation time. Old requests retain their original authority until terminal.
Key compromise may irreversibly disable an epoch for pending finalization. It
cannot rewrite finalized results, lower a threshold or choose a replacement
answer. Pending requests under a disabled epoch terminate unresolved and require
a separately accepted fresh request if retry is desired.

O2 may use one constructor-fixed epoch and an explicit emergency-disable action;
full rotation is a documented later requirement. An ephemeral local admin is a
single trusted party, not decentralized governance. Production admission,
multisignature control, delay and incident procedures remain undecided. A
compromised admin can censor or poison future configurations; consumers must
pin acceptable configurations rather than trust every future registry entry.

## 8. Lifecycle and bounded failure

R1 defines common states; each mechanism pins the allowed transition policy.
O2's certificate mechanism has the following state machine:

| From | Condition/action | To |
| --- | --- | --- |
| Absent | Valid immutable request and unused nonce | REQUESTED |
| REQUESTED | Valid quorum proposal at or after source cutoff and before proposal deadline P | PROPOSED |
| REQUESTED | Time >= P, no accepted proposal | EXPIRED, no result |
| REQUESTED or PROPOSED | Pinned epoch disabled | UNRESOLVED, authority revoked |
| PROPOSED | Second valid quorum certificate for a different typed result, before finalization and F | DISPUTED |
| DISPUTED | Permissionless close, with both certificates committed | UNRESOLVED, conflicting certificates |
| PROPOSED | Time >= proposal time + W and time < F, epoch enabled, no dispute | FINALIZED |
| PROPOSED | Time >= F without finalization | UNRESOLVED, finalization timeout |

Observation end <= source cutoff < P; creation < P; W > 0;
F > P + W, with checked arithmetic. Source evidence must cover the required
observation and use no revision later than the committed cutoff. Proposal time
is recorded by the chain; proposals before the source cutoff are rejected, even
with a valid quorum. Retrieval may happen later while retaining evidence of the
allowed publication/revision time. Chain timestamps only provide chain-level timing;
they do not authenticate source capture times. Use conservative time margins
in any later real deployment, not local test timings.

At each operation, terminal-state checks come first; on a nonterminal request,
epoch disable takes precedence over timeout. Once terminal, later admin actions
cannot alter it. After P, an unproposed request cannot accept a late certificate.
At F, finalization fails and the timeout path wins. Every deadline has a
permissionless terminalization operation, but requires transaction inclusion.

An exact repeated accepted proposal is a no-op with no duplicate event. A
different manifest for the same typed result cannot replace the accepted report
and is rejected, not treated as a conflicting outcome. A different typed result
needs a complete second valid quorum certificate to enter DISPUTED. One malicious
operator or an unsupported factual complaint cannot halt a request on-chain.
Malformed signatures/encoding/claims revert without state changes. Repeated
terminalization is a no-op; attempts to change the outcome fail.

W is a certificate-conflict review delay, not an economic challenge window.
O2 has no semantic arbitration. A conflict indicates violated trust assumptions
and ends unresolved; the admin cannot pick a winner. A conflict censored until
after finalization cannot undo finality. Transaction ordering at the earliest
finalization time can therefore matter. This residual risk is explicit, not
claimed solved by the delay. Evidence of a finalized false report supports
incident response and future consumer rejection, not retroactive rewriting.

An optimistic variant would use the same typed request/result envelope but
different committed mechanism parameters: proposal bonds, eligible disputers,
challenge end, arbitrator, arbitration deadline and refund/void policy. A timely
evidence challenge enters DISPUTED; only that pinned arbitrator may determine a
result under those rules, otherwise UNRESOLVED. It is a future alternative, not
an automatic fallback or a hybrid included in O2.

## 9. Events, consumers and compatibility

Proposed events: RequestCreated, ReportProposed, CertificateConflictRecorded,
RequestFinalized, RequestExpired, RequestUnresolved and EpochDisabled. Future
rotation/adjudication mechanisms add explicit versioned events. Events include
request ID, relevant commitments, mechanism/epoch, timestamps and reason codes.
Finalization includes result type/word and evidence-manifest commitment. Exactly
one terminal event is emitted per request. Avoid raw questions, secrets and
personal evidence in public logs.

Consumers must verify chain, oracle address/deployment, protocol/profile/schema
and mechanism versions, accepted authority configuration, exact request ID,
terminal state, observation freshness and typed result constraints. Do not read
a proposal as final or reinterpret INVALID/UNRESOLVED as false/zero. Verify the
contract state, not an untrusted indexer's event alone, and wait for the
consumer's declared chain-finality policy. Log reconciliation must handle reorgs.

O2 uses pull-based reads with no consumer callbacks, external calls during
finalization, token transfers or settlement. Later callback designs would need
independent checks-effects-interactions, replay and reentrancy review. A final
certificate is policy-bound testimony, not a universal truth assertion.

Protocol, profile, adapter, result schema, evidence manifest and authority epochs
are separately versioned. New semantics require new commitments. Unsupported
versions are rejected, never reinterpreted. No upgradeable proxy in O2; deploy a
new instance for breaking changes. An old request keeps its old rules. Consumer
opt-in, not governance alone, determines acceptance of new protocol instances.

## 10. Proposed local Phase O2

Subject to authorization, create an isolated Solidity/Foundry/Anvil prototype
with a small TypeScript harness for canonical documents, local evidence files
and four signers. Do not import the Fastify runtime, reuse Supabase identity,
alter root dependencies or connect to Raayo trading. Pin and review tool/library
versions at that time; O1 installed nothing.

Smallest meaningful demonstration:

1. Create an ENUM3 official-announcement request and UINT128 structured-data
   request using synthetic, clearly labelled local fixtures.
2. Retrieve/preserve local bytes, validate a test publisher signature where
   present, normalize and produce an auditable manifest under each profile.
3. Have three of four independent signer processes verify the committed inputs,
   sign the same report, submit it, wait the local review delay and finalize.
4. A consumer checks the exact request/schema/configuration and reads the result.
5. Exercise a social-event fixture with duplicated reporting, weak location/time
   evidence and contradictions: it must produce no factual determination and
   expire, not become NO or a majority-vote YES. A hand-reviewed synthetic
   positive case can test policy conformance without claiming automated OSINT.
6. Demonstrate failed quorum, conflicting quorum certificates, revoked epoch,
   replay rejection and terminal-state immutability.

No live NIFTY/news/social API, actual public-event judgment, AI service, bonds,
tokens, real funds or Raayo settlement. Local Anvil gas balances are disposable
test state only. Four processes on one laptop do not establish operator
independence or a decentralized network. Detailed proposed tests and release
gates are in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).
