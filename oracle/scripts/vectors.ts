import { writeFileSync, mkdirSync } from "node:fs";
import { id, toBeHex, TypedDataEncoder, Wallet } from "ethers";
import {
  configHash,
  constraints,
  digest,
  domain,
  envelope,
  POLICY,
  requestId,
  resultHash,
  type Params,
  type Report,
} from "../src/protocol.js";

const operators = [1, 2, 3, 4]
  .map((n) => new Wallet(toBeHex(n, 32)))
  .sort((a, b) =>
    a.address.toLowerCase().localeCompare(b.address.toLowerCase()),
  );
const p: Params = {
  specHash: id("test-spec"),
  questionHash: id("test-question"),
  rulesHash: id("test-rules"),
  schemaHash: id("test-schema"),
  profilePolicyHash: id("test-profile"),
  resultType: 3,
  minimum: 0n,
  maximum: 1000n,
  profileId: 1,
  observationStart: 100n,
  observationEnd: 200n,
  sourceCutoff: 300n,
  proposalDeadline: 400n,
  reviewDelay: 10n,
  finalDeadline: 500n,
};
const d = domain(
  31337n,
  "0x0000000000000000000000000000000000001000",
  id("test-deployment"),
);
const requester = "0x0000000000000000000000000000000000002000";
const configuration = configHash(operators.map((w) => w.address));
const r: Report = {
  requestId: requestId(p, d, requester, 0n, configuration),
  specHash: p.specHash,
  schemaHash: p.schemaHash,
  profilePolicyHash: p.profilePolicyHash,
  mechanismPolicyHash: POLICY,
  configHash: configuration,
  epoch: 1,
  resultType: 3,
  encodingVersion: 1,
  value: toBeHex(42, 32),
  evidenceHash: id("test-evidence"),
  sourceCutoff: p.sourceCutoff,
};
const vector = {
  domain: d,
  params: p,
  requester,
  nonce: "0",
  operators: operators.map((w) => w.address),
  report: r,
  expected: {
    configuration,
    separator: TypedDataEncoder.hashDomain(d),
    constraints: constraints(p),
    envelope: envelope(p, d, requester, 0n, configuration),
    requestId: r.requestId,
    result: resultHash(r),
    digest: digest(d, r),
    signatures: operators.map(
      (w) => w.signingKey.sign(digest(d, r)).serialized,
    ),
  },
};
mkdirSync("vectors", { recursive: true });
writeFileSync(
  "vectors/r1.json",
  `${JSON.stringify(vector, (_, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2)}\n`,
);
