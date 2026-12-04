import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { toBeHex, toUtf8Bytes, verifyMessage } from "ethers";
import { z } from "zod";
import {
  canonical,
  documentHash,
  parseCanonical,
  type Params,
} from "./protocol.js";

const decimal = z
  .string()
  .regex(/^(0|[1-9][0-9]*)$/)
  .refine((v) => BigInt(v) < 2n ** 128n);
const timestamp = decimal.refine((v) => BigInt(v) < 2n ** 64n);
const name = z.string().regex(/^[a-z0-9-]{1,64}$/);
const hash = z.string().regex(/^0x[0-9a-f]{64}$/);
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
export const specSchema = z.strictObject({
  question: z.strictObject({
    claim: z.string().min(1).max(4096),
    subject: name,
    language: z.literal("en"),
  }),
  rules: z.strictObject({
    criteria: z.enum([
      "final-exact-value",
      "signed-announcement",
      "social-corroboration",
    ]),
    negativeEvidence: z.literal("affirmative-only"),
    invalidEvidence: z.literal("explicit-cancellation"),
    missing: z.literal("abstain"),
    contradictions: z.literal("abstain"),
    extensions: z.literal("0"),
  }),
  resultSchema: z.strictObject({
    type: z.enum(["ENUM3", "UINT128"]),
    minimum: decimal,
    maximum: decimal,
    unit: name,
  }),
  verificationProfile: z.strictObject({
    id: z.enum(["1", "2", "3"]),
    version: z.literal("1"),
  }),
  sourcePolicy: z.strictObject({
    primarySource: name,
    publisher: address,
    instrument: name,
    session: name,
    subject: name,
    minIndependentOrigins: decimal,
  }),
  adapterPolicy: z.strictObject({
    id: z.literal("local-fixture"),
    version: z.literal("1"),
    parserVersion: z.literal("1"),
  }),
  procedurePolicy: z.strictObject({
    observationStart: timestamp,
    observationEnd: timestamp,
    sourceCutoff: timestamp,
    proposalDeadline: timestamp,
    reviewDelay: timestamp,
    finalDeadline: timestamp,
  }),
});
export const payloadSchema = z.strictObject({
  kind: z.enum(["numeric", "announcement", "social"]),
  sourceId: name,
  publishedAt: timestamp,
  observedAt: timestamp,
  instrument: name,
  session: name,
  subject: name,
  value: decimal.nullable(),
  statement: z.enum(["announced", "denied", "cancelled", "unknown"]),
  status: z.enum(["final", "provisional"]),
  originId: name,
  locationVerified: z.boolean(),
  timeVerified: z.boolean(),
  recycled: z.boolean(),
  contradicts: z.boolean(),
});
export const recordSchema = z.strictObject({
  id: name,
  sourceId: name,
  identifier: name,
  retrievedAt: timestamp,
  contentHash: hash,
  adapterVersion: z.literal("1"),
  parserVersion: z.literal("1"),
  authentication: z.strictObject({
    method: z.literal("test-publisher-eip191"),
    signer: address,
    signature: z.string().regex(/^0x[0-9a-f]{130}$/),
  }),
});
export const bundleSchema = z.strictObject({
  spec: specSchema,
  records: z.array(recordSchema).max(16),
});
export type Bundle = z.infer<typeof bundleSchema>;
export type Payload = z.infer<typeof payloadSchema>;
export function sha256(bytes: string | Uint8Array): string {
  return `0x${createHash("sha256").update(bytes).digest("hex")}`;
}
function localDocument(path: string): { bytes: Buffer; text: string } {
  if (statSync(path).size > 65536) throw new Error("Document too large");
  const bytes = readFileSync(path);
  if (bytes.length > 65536) throw new Error("Document too large");
  return {
    bytes,
    text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes,
    ),
  };
}
export function parameters(spec: z.infer<typeof specSchema>): Params {
  const s = specSchema.parse(spec);
  const p: Params = {
    specHash: documentHash("SPEC", s),
    questionHash: documentHash("QUESTION", s.question),
    rulesHash: documentHash("RULES", s.rules),
    schemaHash: documentHash("SCHEMA", s.resultSchema),
    profilePolicyHash: documentHash("PROFILE", {
      verificationProfile: s.verificationProfile,
      sourcePolicy: s.sourcePolicy,
      adapterPolicy: s.adapterPolicy,
    }),
    resultType: s.resultSchema.type === "ENUM3" ? 2 : 3,
    minimum: BigInt(s.resultSchema.minimum),
    maximum: BigInt(s.resultSchema.maximum),
    profileId: Number(s.verificationProfile.id),
    observationStart: BigInt(s.procedurePolicy.observationStart),
    observationEnd: BigInt(s.procedurePolicy.observationEnd),
    sourceCutoff: BigInt(s.procedurePolicy.sourceCutoff),
    proposalDeadline: BigInt(s.procedurePolicy.proposalDeadline),
    reviewDelay: BigInt(s.procedurePolicy.reviewDelay),
    finalDeadline: BigInt(s.procedurePolicy.finalDeadline),
  };
  const expected =
    p.profileId === 1
      ? "final-exact-value"
      : p.profileId === 2
        ? "signed-announcement"
        : "social-corroboration";
  if (
    s.rules.criteria !== expected ||
    p.minimum > p.maximum ||
    p.observationStart >= p.observationEnd ||
    p.observationEnd > p.sourceCutoff ||
    p.sourceCutoff >= p.proposalDeadline ||
    p.reviewDelay === 0n ||
    p.proposalDeadline + p.reviewDelay >= p.finalDeadline ||
    (p.profileId === 1
      ? p.resultType !== 3
      : p.resultType !== 2 || p.minimum !== 0n || p.maximum !== 2n) ||
    s.question.subject !== s.sourcePolicy.subject
  )
    throw new Error("Unsupported or inconsistent policy");
  return p;
}
export function loadBundle(directory: string, identifier: string): Bundle {
  name.parse(identifier);
  return bundleSchema.parse(
    parseCanonical(localDocument(join(directory, `${identifier}.json`)).text),
  );
}
export function evaluate(
  bundle: Bundle,
  directory: string,
): { value?: string; evidenceHash?: string; reason: string } {
  const b = bundleSchema.parse(bundle),
    p = parameters(b.spec),
    s = b.spec.sourcePolicy;
  if (b.records.length === 0) return { reason: "INSUFFICIENT_EVIDENCE" };
  const ids = b.records.map((r) => r.id);
  if (new Set(ids).size !== ids.length || ids.join() !== [...ids].sort().join())
    throw new Error("Noncanonical evidence order");
  const payloads: Payload[] = [];
  for (const r of b.records) {
    const document = localDocument(join(directory, `${r.identifier}.raw.json`));
    const raw = document.text;
    if (sha256(document.bytes) !== r.contentHash)
      throw new Error("Evidence integrity failure");
    const v = payloadSchema.parse(parseCanonical(raw));
    if (
      v.sourceId !== r.sourceId ||
      r.authentication.signer.toLowerCase() !== s.publisher.toLowerCase() ||
      verifyMessage(
        toUtf8Bytes(raw),
        r.authentication.signature,
      ).toLowerCase() !== s.publisher.toLowerCase()
    )
      throw new Error("Source authentication failure");
    if (
      BigInt(v.publishedAt) > p.sourceCutoff ||
      BigInt(v.observedAt) < p.observationStart ||
      BigInt(v.observedAt) >= p.observationEnd ||
      BigInt(r.retrievedAt) < BigInt(v.publishedAt) ||
      BigInt(r.retrievedAt) >= p.proposalDeadline
    )
      return { reason: "OUTSIDE_WINDOW" };
    if (v.status !== "final" || v.contradicts || v.recycled)
      return { reason: "CONFLICTING_OR_UNQUALIFIED_EVIDENCE" };
    payloads.push(v);
  }
  // O2 deliberately has no autonomous social-event fact finder, even for plausible signed testimony.
  if (p.profileId === 3) return { reason: "SOCIAL_REQUIRES_REVIEW" };
  if (
    payloads.some(
      (v) =>
        v.sourceId !== s.primarySource ||
        v.instrument !== s.instrument ||
        v.session !== s.session ||
        v.subject !== s.subject,
    )
  )
    return { reason: "WRONG_SUBJECT" };
  const values = payloads.map((v) => {
    if (p.profileId === 1)
      return v.kind === "numeric" && v.value !== null
        ? BigInt(v.value)
        : undefined;
    if (v.kind !== "announcement") return undefined;
    return v.statement === "announced"
      ? 1n
      : v.statement === "denied"
        ? 0n
        : v.statement === "cancelled"
          ? 2n
          : undefined;
  });
  const value = values[0];
  if (
    value === undefined ||
    values.some((v) => v !== value) ||
    value < p.minimum ||
    value > p.maximum
  )
    return { reason: "INSUFFICIENT_OR_CONFLICTING_EVIDENCE" };
  const manifest = {
    version: "1",
    specHash: p.specHash,
    records: b.records,
    result: toBeHex(value, 32),
    rule: b.spec.rules.criteria,
  };
  canonical(manifest);
  return {
    value: toBeHex(value, 32),
    evidenceHash: documentHash("EVIDENCE", manifest),
    reason: "DETERMINED",
  };
}
