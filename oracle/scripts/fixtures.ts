import { mkdirSync, writeFileSync } from "node:fs";
import { Wallet, toBeHex, toUtf8Bytes } from "ethers";
import { canonical } from "../src/protocol.js";
import { type Bundle, type Payload, sha256 } from "../src/evidence.js";

// Public deterministic test key, never a real publisher or operator credential.
const publisher = new Wallet(toBeHex(101, 32));
mkdirSync("fixtures", { recursive: true });
const base: Bundle["spec"] = {
  question: {
    claim: "What is the final synthetic fixture count?",
    subject: "synthetic-launch",
    language: "en",
  },
  rules: {
    criteria: "final-exact-value",
    negativeEvidence: "affirmative-only",
    invalidEvidence: "explicit-cancellation",
    missing: "abstain",
    contradictions: "abstain",
    extensions: "0",
  },
  resultSchema: {
    type: "UINT128",
    minimum: "0",
    maximum: "1000",
    unit: "count",
  },
  verificationProfile: { id: "1", version: "1" },
  sourcePolicy: {
    primarySource: "test-publisher",
    publisher: publisher.address,
    instrument: "fixture-count",
    session: "test-session",
    subject: "synthetic-launch",
    minIndependentOrigins: "1",
  },
  adapterPolicy: { id: "local-fixture", version: "1", parserVersion: "1" },
  procedurePolicy: {
    observationStart: "100",
    observationEnd: "200",
    sourceCutoff: "300",
    proposalDeadline: "1000",
    reviewDelay: "10",
    finalDeadline: "2000",
  },
};
const raw: Payload = {
  kind: "numeric",
  sourceId: "test-publisher",
  publishedAt: "220",
  observedAt: "150",
  instrument: "fixture-count",
  session: "test-session",
  subject: "synthetic-launch",
  value: "42",
  statement: "unknown",
  status: "final",
  originId: "origin-one",
  locationVerified: true,
  timeVerified: true,
  recycled: false,
  contradicts: false,
};
async function save(name: string, spec: Bundle["spec"], payloads: Payload[]) {
  const records: Bundle["records"] = [];
  for (const [i, payload] of payloads.entries()) {
    const identifier = `${name}-${i}`,
      bytes = canonical(payload);
    writeFileSync(`fixtures/${identifier}.raw.json`, bytes);
    records.push({
      id: identifier,
      sourceId: payload.sourceId,
      identifier,
      retrievedAt: "250",
      contentHash: sha256(bytes),
      adapterVersion: "1",
      parserVersion: "1",
      authentication: {
        method: "test-publisher-eip191",
        signer: publisher.address,
        signature: await publisher.signMessage(toUtf8Bytes(bytes)),
      },
    });
  }
  writeFileSync(`fixtures/${name}.json`, canonical({ spec, records }));
}
await save("numeric", base, [raw]);
await save("numeric-missing", base, [{ ...raw, value: null }]);
await save("numeric-conflict", base, [raw, { ...raw, value: "43" }]);
const announcement: Bundle["spec"] = {
  ...base,
  question: {
    ...base.question,
    claim: "Did the test publisher announce the synthetic launch?",
  },
  rules: { ...base.rules, criteria: "signed-announcement" },
  resultSchema: { type: "ENUM3", minimum: "0", maximum: "2", unit: "outcome" },
  verificationProfile: { id: "2", version: "1" },
};
await save("announcement", announcement, [
  { ...raw, kind: "announcement", value: null, statement: "announced" },
]);
await save("announcement-no", announcement, [
  { ...raw, kind: "announcement", value: null, statement: "denied" },
]);
await save("announcement-invalid", announcement, [
  { ...raw, kind: "announcement", value: null, statement: "cancelled" },
]);
await save("announcement-compromised", announcement, [
  {
    ...raw,
    kind: "announcement",
    value: null,
    statement: "announced",
    contradicts: true,
  },
]);
const social: Bundle["spec"] = {
  ...announcement,
  question: {
    ...base.question,
    claim:
      "Did the synthetic gathering occur inside the fixture boundary during the fixed window?",
  },
  rules: { ...base.rules, criteria: "social-corroboration" },
  verificationProfile: { id: "3", version: "1" },
  sourcePolicy: { ...base.sourcePolicy, minIndependentOrigins: "2" },
};
await save("social-copies", social, [
  { ...raw, kind: "social" },
  { ...raw, kind: "social" },
]);
await save("social-contradiction", social, [
  { ...raw, kind: "social", contradicts: true },
]);
await save("social-recycled", social, [
  { ...raw, kind: "social", recycled: true },
]);
await save("social-missing-location", social, [
  { ...raw, kind: "social", locationVerified: false },
]);
await save("social-missing-time", social, [
  { ...raw, kind: "social", timeVerified: false },
]);
await save("social-empty", social, []);
