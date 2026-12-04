import assert from "node:assert/strict";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { id, toBeHex, Wallet } from "ethers";
import { evaluate, loadBundle, parameters } from "../src/evidence.js";
import { attest, type Job } from "../src/operator.js";
import { canonical, configHash, domain, requestId } from "../src/protocol.js";

for (const [name, value] of [
  ["numeric", 42],
  ["announcement", 1],
  ["announcement-no", 0],
  ["announcement-invalid", 2],
] as const) {
  test(`${name}: signed policy-compliant determination`, () => {
    const b = loadBundle("fixtures", name);
    assert.equal(evaluate(b, "fixtures").value, toBeHex(value, 32));
  });
}
for (const name of [
  "numeric-missing",
  "numeric-conflict",
  "announcement-compromised",
  "social-copies",
  "social-contradiction",
  "social-recycled",
  "social-missing-location",
  "social-missing-time",
  "social-empty",
]) {
  test(`${name}: abstention never becomes NO or zero`, () => {
    assert.equal(
      evaluate(loadBundle("fixtures", name), "fixtures").value,
      undefined,
    );
  });
}
test("source authentication, raw integrity, windows and policy binding", () => {
  const b = loadBundle("fixtures", "numeric"),
    r = b.records[0];
  assert.ok(r);
  const forged = structuredClone(b);
  assert.ok(forged.records[0]);
  forged.records[0].authentication.signature = `0x${"00".repeat(65)}`;
  assert.throws(() => evaluate(forged, "fixtures"));
  const wrong = structuredClone(b);
  wrong.spec.sourcePolicy.instrument = "other";
  assert.equal(evaluate(wrong, "fixtures").value, undefined);
  const time = structuredClone(b);
  time.spec.procedurePolicy.observationStart = "160";
  assert.equal(evaluate(time, "fixtures").value, undefined);
  const policy = structuredClone(b);
  policy.spec.rules.criteria = "signed-announcement";
  assert.throws(() => parameters(policy.spec));
  const temp = mkdtempSync(join(tmpdir(), "raayo-evidence-"));
  try {
    cpSync("fixtures", temp, { recursive: true });
    writeFileSync(join(temp, `${r.identifier}.raw.json`), "{}");
    assert.throws(() => evaluate(b, temp), /integrity/);
    writeFileSync(join(temp, `${r.identifier}.raw.json`), Buffer.from([0xff]));
    assert.throws(() => evaluate(b, temp), /encoded data/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  assert.throws(() => loadBundle("fixtures", "../outside"));
});
test("operator restart, durable anti-equivocation and unsafe jobs fail closed", () => {
  const temp = mkdtempSync(join(tmpdir(), "raayo-journal-"));
  try {
    const b = loadBundle("fixtures", "numeric"),
      p = parameters(b.spec),
      key = toBeHex(1, 32);
    const ops = [1, 2, 3, 4]
      .map((n) => new Wallet(toBeHex(n, 32)).address)
      .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
    const d = domain(
      31337n,
      "0x0000000000000000000000000000000000001000",
      id("operator-test"),
    );
    const job: Job = {
      fixture: "numeric",
      chainId: "31337",
      instance: d.verifyingContract,
      salt: d.salt,
      requester: d.verifyingContract,
      nonce: "0",
      operators: ops,
      expectedRequestId: requestId(
        p,
        d,
        d.verifyingContract,
        0n,
        configHash(ops),
      ),
    };
    const one = attest(job, "fixtures", temp, key);
    assert.deepEqual(attest(job, "fixtures", temp, key), one);
    const alternate = join(temp, "alternate-fixtures");
    cpSync("fixtures", alternate, { recursive: true });
    const altered = structuredClone(b);
    assert.ok(altered.records[0]);
    altered.records[0].retrievedAt = "251";
    writeFileSync(join(alternate, "numeric.json"), canonical(altered));
    assert.throws(() => attest(job, alternate, temp, key), /Equivocation/);
    assert.throws(() =>
      attest(
        { ...job, expectedRequestId: id("forged") },
        "fixtures",
        temp,
        key,
      ),
    );
    assert.throws(() =>
      attest({ ...job, role: "ADMIN" } as Job, "fixtures", temp, key),
    );
    assert.throws(() => attest(job, "fixtures", temp, toBeHex(999, 32)));
    const path = join(temp, `${job.expectedRequestId}.json`);
    const saved = JSON.parse(readFileSync(path, "utf8")) as {
      digest: string;
      signature: string;
    };
    writeFileSync(
      path,
      JSON.stringify({ ...saved, digest: id("another-report") }),
    );
    assert.throws(() => attest(job, "fixtures", temp, key), /Equivocation/);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
