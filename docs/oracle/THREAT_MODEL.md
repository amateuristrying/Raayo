# Raayo Oracle Threat Model

Updated: 20 October 2026. Design review only. Mitigations below are requirements
for a proposed prototype or later production design, not implemented controls.
Read alongside [architecture](ARCHITECTURE.md) and
[trust-model comparison](TRUST_MODEL_COMPARISON.md).

O2 update, 20 October 2026: selected protocol controls and adversarial cases are
implemented and locally tested; see [the acceptance ledger](IMPLEMENTATION_STATUS.md).
This O1 register remains a threat model, not a claim that every mitigation is
implemented. In particular, source independence, real publisher compromise,
human interpretation, production admission, semantic arbitration, durable key
custody and chain-finality policy remain outside the local prototype. Social
fixtures always abstain; signed fixture flags are not media-forensics evidence.

## 1. Security objective and limits

Protect immutable questions and verification policies, correctly typed results,
unambiguous request identity, evidence integrity, operator keys, authority
configuration, auditable transitions and consumers' ability to detect a
no-result outcome. Protect evidence subjects from avoidable disclosure and harm.
O2 would hold no user funds, but consumers of a later oracle could expose assets
and important decisions far beyond the oracle's own balance.

Separate five claims:

1. A hash matches particular bytes: integrity, not origin, truth or availability.
2. A signature verifies for a key: key authorization and message binding, not
   whether the key was uncompromised or the signer was honest.
3. An artifact authenticates to a source: provenance under a trust policy, not
   factual correctness. Official sources and signed media can be wrong.
4. A quorum or arbitrator approved a result: policy-bound authority, not proof
   of independent evidence or objective truth.
5. A chain finalized the record: consistency under chain assumptions, not a
   guarantee that its off-chain interpretation is correct.

HTTPS, social badges, search rank, AI confidence, URL counts and agreement among
operators must not be promoted into stronger claims. A single shared source is
still a single factual failure domain even when many operators read it.

## 2. Attackers and trust boundaries

Attackers include a misleading requester; one malicious operator; a colluding
quorum; compromised operator/publisher/admin keys; a biased or unavailable
arbitrator; source owners, propagandists and coordinated account networks;
malicious relayers/RPCs/indexers; transaction censurers; dependency maintainers;
and consumers intentionally misrepresenting a result's assurance.

Important boundaries:

- Request text -> canonical spec -> immutable envelope -> consumer interpretation.
- Internet bytes -> authenticated snapshot -> normalized observations -> factual
  determination. Each step must retain provenance and uncertainty.
- Evidence synthesis -> authorized operator signature. No web page or AI output
  may issue signing instructions.
- Certificate -> contract validation -> proposal -> final state. Signatures
  do not bypass schema, authority, time or request-state checks.
- Operator/governance admission -> immutable epoch. Existing Raayo Supabase
  roles, database credentials and publication capabilities have no authority here.
- On-chain result -> application action. This last boundary is not implemented
  or authorized; downstream settlement requires an independent review.

The initial quorum model assumes at most one Byzantine operator, non-equivocation
by honest operators, correct verifier code and sufficiently available chain
inclusion. Factual correctness additionally assumes adequate source policy and
careful independent assessment. These are different assumptions. Four local
processes cannot establish organizational independence. An optimistic model
instead depends critically on effective challengers and honest adjudication;
these are not implied by permissionless access or a nominal bond.

## 3. Threat register

Test IDs refer to proposed O2 acceptance work, not executed tests.

| ID | Attack / failure | Required control or behavior | Residual risk and proposed test |
| --- | --- | --- | --- |
| T01 | One operator signs false data or withholds | Three distinct authorized signatures; bounded no-quorum path; no lowering quorum | Other signers can share the same mistake. Test one forged result never qualifies alone; two unavailable operators cause expiry |
| T02 | Quorum colludes or all honest operators trust bad data | Independent admission, evidence provenance, consumer-pinned authority and incident process | Valid false quorum can finalize. Deliberately demonstrate this limit with synthetic evidence rather than asserting cryptography prevents it |
| T03 | Signing key stolen, signer state lost, nonce misuse | Separate signing service/custody; durable anti-equivocation journal; canonical library signing; epoch disable | Theft may be used before detection. Test restart/resend, conflicting journal entry refusal and pending epoch revocation |
| T04 | Replay across requests/chains/contracts/deployments or message types | EIP-712 domain, deployment salt, requester nonce, full commitments, separate message types | Identical chain forks require finality policy. Test every changed domain field and consumed nonce |
| T05 | Requester rewrites question, source order, scale or evidence criteria | Immutable tagged commitments; closed schema; independent spec/envelope verification | A bad original rule remains bad. Test mutation invalidates report; do not permit admin "clarification" |
| T06 | Ambiguous canonical encoding or numeric overflow | Strict ABI lengths, JCS profile, canonical integer strings, signed bounds, exact scale/unit | Parser inconsistencies may survive superficial tests. Cross-language golden vectors, boundary fuzzing, duplicate-key and Unicode cases |
| T07 | Incorrect upstream data, delayed correction or wrong instrument/session | Exact provider/instrument/time/revision rules; cutoff; no silent source substitution | Authoritative releases can be wrong. Test provisional/final disagreement, holiday, stale sample and missing value never becomes zero |
| T08 | Official website/account or publisher key compromised | Pinned identity, signature scope/revocation checks, predefined independent-channel and compromise policy | Valid signed lies remain possible. Test valid signature with contradictory recovery announcement yields no determination under fixture policy |
| T09 | Many copied reports masquerade as independent sources | Observation-lineage graph, shared ownership/witness tracking; unknown independence stays unknown | Hidden coordination may evade discovery. Test ten copies of one article/clip cannot satisfy independent corroboration |
| T10 | Old/edited/generated media, wrong location or time | Original artifacts where possible, capture/upload distinction, time/place corroboration and contradiction review | Metadata and convincing imagery can be falsified. Test reused footage, ambiguous landmarks and publication time mistaken for capture time |
| T11 | No reports found interpreted as NO | Separate negative-evidence standard; insufficient evidence -> no determination | Broad negative claims may be impossible to verify. Test empty search, outage and deleted posts never yield NO |
| T12 | Conflicting accounts cherry-picked or hidden | Preserve admissible contradictory evidence; record rejection reasons; explicit precedence, otherwise abstain | Reviewer bias and inaccessible evidence remain. Test contradictory qualifying observations block final determination |
| T13 | Social popularity, Sybil accounts or AI score becomes authority | Separate source independence from count; no score-to-finality rule; accountable human judgment for interpretation | Human reviewers may still be influenced. Test duplicate/social engagement fields and AI annotations cannot supply a missing predicate |
| T14 | AI prompt injection or hallucinated source | Treat text as data; source hashes/rule citations mandatory; no AI signing/finalization permission | Human overreliance remains. O2 uses no LLM; synthetic annotations must not alter deterministic eligibility |
| T15 | Malicious URL, SSRF, oversized file, parser exploit | Allowlisted sources, redirect/DNS policy, private-network blocking in future live adapters, strict size/time/type bounds, isolation | Parsing libraries and infrastructure can fail. O2 accepts only local fixture identifiers, not arbitrary URLs |
| T16 | Evidence deleted, substituted or selectively withheld | Preserve exact-byte snapshots and manifests; verify content hashes and review access before signing | Hashes do not guarantee retention or lawful access. Test missing bytes/hash mismatch causes refusal, not blind attestation |
| T17 | Aggregator equivocates or supplies inconsistent manifests | Operators independently verify shared manifest; durable single-report commitment; no aggregator authority | Honest signers can split and lose liveness. Test different candidate manifests do not combine into one certificate |
| T18 | Two valid conflicting quorum reports | Before finalization, complete conflicting certificate enters dispute then unresolved; retain both commitments | Proof may be censored or arrive after finalization. Test both transaction orders and never silently rewrite a final result |
| T19 | Missing nodes or failed quorum | Finite deadlines, permissionless expiry/unresolved, no admin-picked substitute | Requires eventual inclusion; chain outage can delay terminalization. Test no proposal, partial signatures and offline nodes |
| T20 | Unavailable optimistic challengers or unaffordable disputes | Future watcher incentives/access and challenge duration must be justified | Unchallenged false report can finalize. Analyze p approaching zero; no claim that a bond guarantees truth |
| T21 | Arbitrator unavailable, corrupt or ambiguous ruling | Pinned authority, exact typed decision, bounded deadline, unresolved on failure | Honest arbitration remains social trust. Future policy tests must reject silence-as-approval and automatic inversion of false claims |
| T22 | Censorship, timestamp edge or delayed transaction | Generous committed windows, strict boundary semantics, permissionless relaying, consumer finality policy | No protocol guarantees inclusion. Warp boundary tests and delayed conflict/challenge scenarios; exact finalization race acknowledged |
| T23 | Admin compromise or hostile governance | Immutable request epochs/policies, no result override, narrowly bounded disable, consumer config allowlist | Admin can censor pending work and poison future epochs. Test no edit of existing authority and no finalized-result mutation |
| T24 | Finalization race, duplicate execution or reentrancy | Single terminal transition, checks before effects, no external calls/callbacks/transfers in O2 | Later consumer integrations add risk. Fuzz call order and repeated finalization; verify no duplicate terminal events |
| T25 | Consumer reads proposal, wrong schema or unresolved as zero | Pull final state with request/schema/authority/time checks; explicit result availability flag/state | Consumer can deliberately ignore checks. Test enum INVALID vs unresolved, schema mismatch and indexer-only lies |
| T26 | Privacy harm, doxxing or evidence licensing conflict | Minimize public data, restrict sensitive evidence, assess admissibility/access before commitment | Public hashes/locators can still leak information. Do not admit claims requiring unsafe identification or unreviewable evidence |
| T27 | Financial exposure exceeds authority security | No funds/settlement in prototype; later explicit consumer exposure and risk review | External bets/bribes can exceed any bond or operator incentives. No production economic security claimed |

## 4. Profile-specific failure analysis

### Structured observations

Authentication of a provider response does not prove the provider used the right
methodology. Exact instruments, session calendars, final-release definitions
and revisions are part of the request, not adapter heuristics. Two commercial
feeds may both redistribute the same upstream. Numeric tolerance cannot be used
to hide a wrong date or choose an advantageous point within an interval.
Record disagreements and fail under the policy; do not substitute zero, the
previous close or an average unless that exact rule was committed beforehand.

### Official announcements

An authenticated announcement proves at most that a source made a statement
under the relevant authentication assumptions. Its subject may never happen.
The issuer, act of announcing, future occurrence, effective date and retraction
are separate predicates. Account recovery notices and contradictory official
channels may invalidate source confidence. Two news articles quoting the same
release do not repair a compromised primary account. A policy incapable of
handling this situation should not admit the request.

### Social and political events

Selection bias, censorship, restricted internet access and unequal reporting
can make a real event hard to establish. Conversely, coordinated reposting can
make a nonexistent event appear widely corroborated. A quorum of similar
operators can amplify these errors. Media provenance may help identify origins
but cannot prove the scene, place, time or interpretation. A photograph of a
crowd does not itself establish a specifically defined protest.

Evidence thresholds must be operational, not slogans such as "widely reported"
or "high AI confidence". Require independent observation clusters and explicit
time/location checks under a reviewed policy. Preserve serious contradictions.
Avoid collecting identifiable participant details where a bounded public-event
claim can be assessed without them. Some claims should be declined entirely.
NO is not the default when affirmative evidence is missing; the correct result
may remain unknown even after a deadline.

## 5. Disputes, finality and emergency behavior

O2's quorum mechanism handles only cryptographically demonstrable certificate
conflicts on-chain. It does not offer an open semantic challenge, paid arbiter
or automatic web-fact correction. A valid different-result certificate can
halt finalization only if included in time. Once final, records are not edited;
incident disclosures and a fresh request do not erase the original audit trail.

The optimistic alternative admits evidence disputes but needs an explicit,
legitimate adjudicator and active watchers. If arbitration fails, no result is
returned. Neither a majority of URLs nor an admin's revised question resolves
the ambiguity. Extensions, if ever supported, must be pre-bounded, auditable
and unable to expand criteria. O2 allows none.

Emergency epoch disable favors safety over availability and affects pending
requests only. There is no emergency truth setter. Consumers must separately
decide how to react to compromised historical authority; the oracle cannot
promise both immutable finality and retroactive factual correction.

## 6. Proposed safety properties

- Exactly one terminal state and at most one final typed value per request.
- Immutable request/spec/profile/schema/authority commitments.
- No successful result without a valid certificate or the explicitly selected
  future mechanism's authorization; a certificate's validity is not truth.
- No duplicate signer, cross-domain replay or out-of-schema value accepted.
- No result on EXPIRED/UNRESOLVED; INVALID requires its own valid determination.
- No policy weakening on timeout, failed quorum, source outage or admin action.
- Known duplicate/correlated evidence cannot satisfy an independent-source rule.
- No missing evidence, unavailable source or empty search inferred as NO/zero.
- All accepted evidence manifests retain relevant contradictions and rule-based
  dispositions; cryptography cannot prove that an operator disclosed everything.
- Consumers can identify the exact authority and evidence policy they trusted.

These properties require tests and review; they are not proved in O1. The
[implementation status](IMPLEMENTATION_STATUS.md) defines proposed fuzz,
invariant and scenario tests and the remaining production research gates.
