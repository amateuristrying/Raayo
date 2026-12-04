import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { id, toBeHex, TypedDataEncoder, Wallet } from "ethers";
import {
  canonical,
  configHash,
  constraints,
  digest,
  domain,
  envelope,
  parseCanonical,
  POLICY,
  requestId,
  resultHash,
  type Params,
  type Report,
} from "../src/protocol.js";

test("frozen shared TypeScript/Solidity golden vector", () => {
  const v = JSON.parse(readFileSync("vectors/r1.json", "utf8")) as {
    expected: Record<string, string | string[]>;
  };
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
  const wallets = [1, 2, 3, 4]
    .map((n) => new Wallet(toBeHex(n, 32)))
    .sort((a, b) =>
      a.address.toLowerCase().localeCompare(b.address.toLowerCase()),
    );
  const cfg = configHash(wallets.map((w) => w.address)),
    rid = requestId(p, d, requester, 0n, cfg);
  const r: Report = {
    requestId: rid,
    specHash: p.specHash,
    schemaHash: p.schemaHash,
    profilePolicyHash: p.profilePolicyHash,
    mechanismPolicyHash: POLICY,
    configHash: cfg,
    epoch: 1,
    resultType: 3,
    encodingVersion: 1,
    value: toBeHex(42, 32),
    evidenceHash: id("test-evidence"),
    sourceCutoff: 300n,
  };
  assert.equal(cfg, v.expected.configuration);
  assert.equal(TypedDataEncoder.hashDomain(d), v.expected.separator);
  assert.equal(constraints(p), v.expected.constraints);
  assert.equal(envelope(p, d, requester, 0n, cfg), v.expected.envelope);
  assert.equal(rid, v.expected.requestId);
  assert.equal(resultHash(r), v.expected.result);
  assert.equal(digest(d, r), v.expected.digest);
  assert.deepEqual(
    wallets.map((w) => w.signingKey.sign(digest(d, r)).serialized),
    v.expected.signatures,
  );
  for (const changed of [
    { ...d, chainId: 1n },
    { ...d, salt: id("other") },
    { ...d, verifyingContract: requester },
    { ...d, version: "2" },
  ])
    assert.notEqual(digest(changed, r), digest(d, r));
});
test("canonical input rejects ambiguity and unsupported numbers", () => {
  assert.equal(canonical({ b: "2", a: "1" }), '{"a":"1","b":"2"}');
  assert.deepEqual(parseCanonical('{"a":"1"}'), { a: "1" });
  for (const value of [
    '{"a":"1","a":"2"}',
    ' {"a":"1"}',
    '{"a":1}',
    '{"a":-0}',
    '{"a":"\\u0061"}',
    "\ufeff{}",
  ])
    assert.throws(() => parseCanonical(value));
  assert.throws(() => canonical({ text: "e\u0301" }));
  assert.throws(() => canonical({ n: NaN }));
  assert.throws(() => canonical({ text: "\ud800" }));
  assert.throws(() => parseCanonical(`"${"a".repeat(65537)}"`));
});
