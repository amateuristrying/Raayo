# Oracle Trust Model Comparison

Updated: 20 October 2026. Phase O1 research; no mechanism implemented,
benchmarked, deployed or independently audited.

Historical O1 comparison. O2 subsequently implemented and measured the local
A1 prototype only; see [actual results](IMPLEMENTATION_STATUS.md). The optimistic
and true-threshold alternatives remain research options. Anvil execution does
not establish source truth, organizational independence, economic security or
production readiness, and this comparison's production assumptions remain open.

## 1. Common evaluation basis

Both mechanisms must implement the same immutable request, typed result and
evidence commitments described in [ARCHITECTURE.md](ARCHITECTURE.md). Both must
distinguish NO, semantic INVALID and procedural inability to establish a result.
Neither may change source policy after observing an inconvenient answer.

Evaluation assumes adversarial requesters, potentially correlated sources,
untrusted relayers, finite submission deadlines and a blockchain with delayed
or censored inclusion and possible reorganization. There is no assumption that
an official source always tells the truth or that all relevant evidence is online.
The oracle's users may have external incentives larger than any visible stake.

Ethereum's oracle guidance frames off-chain correctness, availability and trust
as distinct concerns. Moving a report on-chain does not eliminate dependence
on those producing it. [Ethereum oracle guidance](https://ethereum.org/developers/docs/oracles/).

## 2. A: Threshold-quorum attestation network

### A1. Individual ECDSA signatures, recommended for O2

Four admitted operator keys; three distinct signatures on an identical,
domain-separated report. On-chain verification counts authorized signatures,
not observations or URLs. Operators independently verify evidence under the
request's profile before signing. Permissionless relaying avoids one transmitter
being indispensable, but does not solve blockchain censorship.

The N=3f+1, q=2f+1 choice with f=1 has an intersecting honest signer between
two quorums if honest operators never equivocate. It supports agreement on a
certificate, not correctness of the underlying claim. A malicious single
operator cannot manufacture quorum; two unavailable or disagreeing operators
can prevent progress. Honest disagreement about a social event is not necessarily
malicious behavior and must not be hidden by lowering the threshold.

Admission must assess organizational control, key custody, upstream dependencies
and conflicts of interest. Four accounts controlled by one company are one
administrative failure domain. Key-possession checks prevent registering a key
one cannot control, but do not establish independent organizations. No staking
or economic Sybil resistance is assumed in this prototype.

Epochs bind operator membership and quorum at request creation. Rotation creates
a new epoch; revocation can disable pending old-epoch finalization but cannot
retroactively remove an old signature from a finalized result. Durable
anti-equivocation records, isolated signing keys, restricted signing APIs and
explicit incident response are required. A stolen quorum is catastrophic for
factual integrity; an administrator cannot recover truth by choosing a result.

The proposed review delay only permits detection of contradictory valid quorum
certificates. It is not a general evidence challenge or an economic guarantee.
Any such detected conflict fails closed. No conflict appearing on-chain is not
proof that operators or sources were honest.

### A2. True cryptographic threshold signatures

A true threshold scheme has a group public key and distributed key shares,
producing a signature without assembling an ordinary list of independent ECDSA
signatures. FROST, for example, specifies a two-round Schnorr threshold signing
protocol. It is not a drop-in Ethereum ECDSA quorum implementation.
[RFC 9591](https://www.rfc-editor.org/rfc/rfc9591.html).

Potential benefit: a compact group certificate and possibly lower on-chain
verification/calldata costs. Costs depend on the scheme, curve, precompiles and
target chain; constant-size does not automatically mean cheaper or supported.
Key generation, authenticated participant communication, nonce safety, share
refresh, resharing and recovery add operational complexity. Signer attribution
may require additional transcripts; a group signature alone may not identify
which members participated. Compromised shares, threshold collusion and source
correlation remain problems. A correct threshold signing implementation does
not implement factual verification or consensus over which message to sign.

Threshold ECDSA, Schnorr/FROST and BLS-based designs must be evaluated separately
before selection. Do not invent a custom cryptographic scheme. A1 is a deliberate
prototype simplification, not a claim to have implemented A2. Chainlink's OCR
architecture is a reference for off-chain observation/report coordination and
batched submission, not evidence that Raayo implements OCR or its security.
[Chainlink OCR architecture](https://docs.chain.link/architecture-overview/off-chain-reporting).

## 3. B: Optimistic proposal and dispute

A proposer commits a typed result and evidence with a bond. An eligible disputer
can challenge before a fixed deadline, normally with a counter-bond. An
unchallenged proposal becomes eligible for finalization; a challenged proposal
goes to the request's pinned arbitration policy. A false Boolean assertion does
not automatically establish its inverse, and a false numeric assertion does
not supply the correct value. Arbitration must explicitly determine a permitted
result under the original schema or return unresolved.

UMA is an established research reference: its optimistic model uses proposals,
challenges and arbitration rather than assuming every assertion is independently
verified on-chain. OOv3 escalation managers can configure participation and
arbitration, so the deployed configuration matters, not just the label "UMA".
[UMA overview](https://docs.uma.xyz/protocol-overview/how-does-umas-oracle-work),
[OOv3 escalation managers](https://docs.uma.xyz/developers/optimistic-oracle-v3/escalation-managers).

For a future Raayo optimistic policy, specify eligible proposers/disputers,
allowlists if any, bond asset/amount, challenge duration, evidence availability,
arbitrator authority, arbitration deadline and every bond disposition. A
permissionless disputer policy reduces exclusion but does not create capable,
independent watchers. An allowlist creates censorship and admission risk. A
local single-admin arbitrator would be centralized trust, not decentralization.

At arbitration timeout, the factual result remains unresolved. Timeout must
not resurrect the challenged value as true. Principal return, costs and rewards
would need a separate complete accounting design; naive refunds can make
griefing cheap. Dispute loops and extensions must be bounded in the original
policy. No bond transfer or arbitration implementation is authorized in O1/O2.

### Economics are assumptions, not a bond-size slogan

Let G be a successful false report's benefit across all consuming applications,
B the attacker's actually forfeitable bond, p the joint probability of detection,
timely included challenge and honest effective arbitration, and C attack costs.
A deliberately simplified attack payoff is `(1 - p) * G - p * B - C`.
This is a sensitivity model, not a security proof or a complete game model.
If p is near zero because nobody watches or transactions are censored, a large
nominal B may do little. External positions and bribes can make G unbounded
relative to the oracle's own visible volume.

Honest watchers need expected rewards greater than monitoring, evidence analysis,
gas, capital lockup and loss risk. Complex social claims can be expensive to
dispute, and good-faith disagreement makes expected rewards uncertain. Arbitrator
capture and correlated beliefs can make a true challenge lose. Total token
supply, market capitalization or an advertised bond is not a measured attack
cost. Production economics need concrete exposure limits and stress scenarios.

## 4. Same threats, different failure modes

| Scenario | A1 quorum attestations | B optimistic proposals/disputes |
| --- | --- | --- |
| One malicious participant | Cannot finalize alone with q=3; can withhold, submit noise or try to split honest signers | One malicious proposer can finalize a false claim if no effective challenge arrives |
| Colluding authority | A signing quorum can attest falsely; cryptography accepts valid signatures | Captured arbitration or colluding proposer/watchers can defeat challenges; broader arbitration trust still matters |
| Compromised key | One key stays below threshold; emergency revocation trades liveness for safety | Compromised proposer can risk a bond; compromised arbiter/admin may decide outcomes or censor |
| Correlated sources | Independent keys reading the same bad feed are not independent factual checks | Watchers and arbitrators can inherit the same erroneous article/feed |
| Official account compromised | Authenticated false announcement can convince honest quorum unless policy catches compromise | False announcement may be unchallenged or accepted by arbitration; challenge duration helps only if evidence emerges in time |
| Source Sybils and copied articles | URL/account count must not become quorum or corroboration | Popularity can overwhelm challengers socially; monetary bonds do not authenticate sources |
| Operator/challenger outage | Less than three agreeing operators means no quorum and eventual no-result state | No challengers can mean a false result finalizes; no arbitrator after dispute means unresolved |
| Conflicting evidence | Operators abstain or fail to agree; conflicting valid certificates fail closed if timely included | Dispute can surface nuance, but a competent accountable arbitrator is essential |
| Censorship/inclusion delay | Censor proposal/finalization to cause timeout; censor conflict proof to hide equivocation | Censor challenge through its deadline to finalize a false claim; retry does not restore lost challenge rights |
| Replay or encoding confusion | Domain/nonce/schema checks required despite valid signatures | Same requirements; bond or arbitration does not fix a misbound request |
| Unavailable evidence | Signers should refuse; on-chain verifier cannot retrieve evidence itself | An unchallenged opaque claim is dangerous; evidence-access requirements and sufficient review time are mandatory |
| Admin compromise | Poison future epochs or disable pending ones; immutable existing rules prevent arbitrary rewrite | Changeable allowlists/arbitrators/bonds can silently change trust unless pinned per request |
| Ambiguous original question | Quorum cannot repair its meaning; reject or unresolved/defined INVALID | Arbitration cannot legitimately invent new rules after publication |
| Failed authority | No threshold lowering or new admin answer; terminal unresolved path | No automatic acceptance after failed arbitration; terminal unresolved and explicit future bond treatment |

Both depend on a functioning chain, honest-enough authority under their chosen
policy, accessible evidence and correct code. Neither solves internet truth by
itself. A consumer with a smaller tolerable error rate than either trust model
provides must decline the request, not rely on stronger marketing language.

## 5. Suitability by verification profile

| Profile | A1 assessment | B assessment | Recommendation and limit |
| --- | --- | --- | --- |
| Structured data | Good initial fit for reproducible parsing, exact observation and deterministic source precedence; same-feed errors still propagate | Useful for infrequent observations where data is independently checkable and watchers are active; latency and bonds may be unnecessary overhead | Prototype A1 with synthetic integers. Real financial data requires licensed authority, decimal and revision policy before use |
| Official announcements | Practical where authorized sources and qualifying statements are precise; human review needed for context/compromise | Challenge period can admit retractions or contrary primary evidence; requires clear cutoff and competent arbitration | Prototype A1 with a signed test publication, not an actual announcement. B remains a candidate when evidence disputes are material |
| Multi-source social events | More operators do not remove ambiguity. Independent investigation is expensive; agreement may correlate politically or editorially | Challenges can expose contradictions and missing context, but inactivity, affordability, bias and adjudicator legitimacy are serious risks | Neither is automatically suitable. Demonstrate uncertainty handling locally; defer consequential production use pending claim-specific admission and accountable review |

The selection is not "threshold is best for everything". A1 is the smallest
way to exercise the shared protocol without pretending to have solved incentive
design. Social events may ultimately need a carefully governed optimistic
process, may remain explicit human-reviewed attestations, or may be ineligible.
That decision cannot be replaced by an LLM confidence threshold or a count of
posts. Some claims are inherently unsuitable for bounded on-chain resolution.

Alternative verification policies can share the interface because a request
pins profile/version, source/corroboration policy and mechanism/version
separately. Consumers allowlist the combinations they accept. Sharing an ABI
does not make their assurance levels interchangeable. A mechanism cannot be
changed in place or used as a fallback after another mechanism fails.

## 6. Latency, costs and operating burden

| Dimension | A1 quorum | B optimistic |
| --- | --- | --- |
| Expected uncontested latency | Evidence availability + collection/agreement + proposal inclusion + review delay + finalization inclusion + consumer finality | Evidence availability + proposal inclusion + complete challenge period + finalization inclusion + consumer finality |
| Disputed latency | Cryptographic conflict ends unresolved; no semantic adjudication in O2 | Adds arbitration and evidence-review time, bounded by explicit no-result deadline |
| On-chain work | Request storage, O(q) signature verification/calldata, proposal and finalization; conflicts add another certificate | Request/proposal/settlement plus bond accounting; disputes add transactions and arbitration-system costs |
| Off-chain burden | Independent operators, reproducible adapters, evidence retention, key custody, coordinated signing, anti-equivocation recovery | Continuous watchers, evidence analysis, capital/liquidity, arbitration governance and dispute operations |
| Liveness condition | Sufficient eligible operators agree and transactions land before deadlines | Proposer and chain availability; correctness additionally needs active challengers; disputed liveness needs arbitrator |
| Emergency recovery | Disable compromised epoch, unresolved pending requests, new request under new authority | Follow pinned emergency/arbitration/timeout policy; never silently make contested answer true |

No numeric gas, dollar-cost or latency benchmark was run. A1 uses two post-request
transactions in the ordinary path (proposal and finalization); a true threshold
scheme might reduce signature bytes but adds coordination and verification
considerations. B's apparent constant-size fast path excludes ongoing watcher
costs and potentially expensive disputes. Measurements must use the same chain,
compiler, payload sizes and storage assumptions. Neither design guarantees
inclusion during chain outages or censorship.

## 7. Decision and future option

Recommend A1 for a local-only, result-only O2: four ephemeral operators, 3-of-4
ECDSA, immutable request/profile/schema commitments, deterministic fixture
adapters, explicit no-result paths and no funds. Review failure cases at least
as seriously as the successful demo. It proves software properties, not
independent governance or factual truth.

Keep B as a separate future mechanism once concrete watcher coverage,
adjudication legitimacy, evidence access, economic exposure and dispute funding
are specified. Keep A2 as a potential signing optimization only after scale
measurements justify its complexity. No hybrid is recommended now: combining
quorum, bonds and arbitration would add independent failure assumptions without
a demonstrated prototype need.
