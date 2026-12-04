import {
  mkdirSync,
  openSync,
  closeSync,
  fsyncSync,
  writeFileSync,
  readFileSync,
  renameSync,
  rmdirSync,
} from "node:fs";
import { join } from "node:path";
import { Wallet } from "ethers";
import { evaluate, loadBundle, parameters } from "./evidence.js";
import {
  configHash,
  digest,
  domain,
  POLICY,
  requestId,
  canonical,
  type Report,
} from "./protocol.js";
import { z } from "zod";

const hex = z.string().regex(/^0x[0-9a-fA-F]{64}$/),
  address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const jobSchema = z.strictObject({
  fixture: z.string().regex(/^[a-z0-9-]{1,64}$/),
  chainId: z.literal("31337"),
  instance: address,
  salt: hex,
  requester: address,
  nonce: z.string().regex(/^(0|[1-9][0-9]*)$/),
  operators: z.array(address).length(4),
  expectedRequestId: hex,
});
export type Job = z.infer<typeof jobSchema>;

export function attest(
  jobInput: Job,
  fixtures: string,
  journal: string,
  key: string,
): { report: Report; signature: string; signer: string } {
  const job = jobSchema.parse(jobInput),
    wallet = new Wallet(key);
  const ops = job.operators.map((x) => x.toLowerCase());
  if (
    new Set(ops).size !== 4 ||
    ops.join() !== [...ops].sort().join() ||
    !ops.includes(wallet.address.toLowerCase())
  )
    throw new Error("Unauthorized operator configuration");
  const b = loadBundle(fixtures, job.fixture),
    p = parameters(b.spec),
    d = domain(BigInt(job.chainId), job.instance, job.salt);
  const cfg = configHash(job.operators),
    rid = requestId(p, d, job.requester, BigInt(job.nonce), cfg);
  if (rid !== job.expectedRequestId)
    throw new Error("Request commitment mismatch");
  const determined = evaluate(b, fixtures);
  if (determined.value === undefined || determined.evidenceHash === undefined)
    throw new Error(`ABSTAIN:${determined.reason}`);
  const report: Report = {
    requestId: rid,
    specHash: p.specHash,
    schemaHash: p.schemaHash,
    profilePolicyHash: p.profilePolicyHash,
    mechanismPolicyHash: POLICY,
    configHash: cfg,
    epoch: 1,
    resultType: p.resultType,
    encodingVersion: 1,
    value: determined.value,
    evidenceHash: determined.evidenceHash,
    sourceCutoff: p.sourceCutoff,
  };
  const dg = digest(d, report);
  mkdirSync(journal, { recursive: true, mode: 0o700 });
  const file = join(journal, `${rid}.json`),
    lock = `${file}.lock`;
  mkdirSync(lock, { mode: 0o700 });
  try {
    let previous: { digest: string; signature: string } | undefined;
    try {
      previous = JSON.parse(readFileSync(file, "utf8")) as typeof previous;
    } catch (e) {
      if (!(e instanceof Error && "code" in e && e.code === "ENOENT")) throw e;
    }
    if (previous) {
      if (previous.digest !== dg) throw new Error("Equivocation refused");
      if (wallet.signingKey.sign(dg).serialized !== previous.signature)
        throw new Error("Corrupt signing journal");
      return { report, signature: previous.signature, signer: wallet.address };
    }
    const signature = wallet.signingKey.sign(dg).serialized;
    const pending = `${file}.pending`;
    const fd = openSync(pending, "wx", 0o600);
    try {
      writeFileSync(fd, canonical({ digest: dg, signature }));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(pending, file);
    const directory = openSync(journal, "r");
    try {
      fsyncSync(directory);
    } finally {
      closeSync(directory);
    }
    return { report, signature, signer: wallet.address };
  } finally {
    rmdirSync(lock);
  }
}
