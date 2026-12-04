import canonicalize from "canonicalize";
import { AbiCoder, id, keccak256, toUtf8Bytes, TypedDataEncoder } from "ethers";

export const coder = AbiCoder.defaultAbiCoder();
export const POLICY = id("RAAYO_O2_QUORUM_3_OF_4_NO_EXTENSIONS_V1");
export const reportTypes = {
  Report: [
    { name: "requestId", type: "bytes32" },
    { name: "specHash", type: "bytes32" },
    { name: "schemaHash", type: "bytes32" },
    { name: "profilePolicyHash", type: "bytes32" },
    { name: "mechanismPolicyHash", type: "bytes32" },
    { name: "configHash", type: "bytes32" },
    { name: "epoch", type: "uint64" },
    { name: "resultType", type: "uint16" },
    { name: "encodingVersion", type: "uint16" },
    { name: "value", type: "bytes32" },
    { name: "evidenceHash", type: "bytes32" },
    { name: "sourceCutoff", type: "uint64" },
  ],
};
export interface Params {
  specHash: string;
  questionHash: string;
  rulesHash: string;
  schemaHash: string;
  profilePolicyHash: string;
  resultType: number;
  minimum: bigint;
  maximum: bigint;
  profileId: number;
  observationStart: bigint;
  observationEnd: bigint;
  sourceCutoff: bigint;
  proposalDeadline: bigint;
  reviewDelay: bigint;
  finalDeadline: bigint;
}
export interface Domain {
  name: string;
  version: string;
  chainId: bigint;
  verifyingContract: string;
  salt: string;
}
export interface Report {
  requestId: string;
  specHash: string;
  schemaHash: string;
  profilePolicyHash: string;
  mechanismPolicyHash: string;
  configHash: string;
  epoch: number;
  resultType: number;
  encodingVersion: number;
  value: string;
  evidenceHash: string;
  sourceCutoff: bigint;
}
export function canonical(value: unknown): string {
  function validate(v: unknown): void {
    if (typeof v === "string") {
      if (
        v.normalize("NFC") !== v ||
        /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(
          v,
        )
      )
        throw new Error("Noncanonical Unicode");
    } else if (Array.isArray(v)) v.forEach(validate);
    else if (v !== null && typeof v === "object") {
      if (Object.getPrototypeOf(v) !== Object.prototype)
        throw new Error("Plain JSON required");
      for (const [key, item] of Object.entries(v)) {
        validate(key);
        validate(item);
      }
    } else if (v !== null && typeof v !== "boolean")
      throw new Error("Use decimal strings, not JSON numbers");
  }
  validate(value);
  const encoded = canonicalize(value);
  if (encoded === undefined) throw new Error("Invalid canonical JSON");
  return encoded;
}
// Accept only canonical bytes: duplicate keys, alternate escaping and BOM cannot survive this equality check.
export function parseCanonical(raw: string): unknown {
  if (Buffer.byteLength(raw) > 65536) throw new Error("Document too large");
  const value: unknown = JSON.parse(raw);
  if (canonical(value) !== raw) throw new Error("Noncanonical document");
  return value;
}
export function documentHash(tag: string, value: unknown): string {
  return keccak256(
    coder.encode(
      ["bytes32", "bytes32"],
      [id(`RAAYO_${tag}_R1`), keccak256(toUtf8Bytes(canonical(value)))],
    ),
  );
}
export function domain(
  chainId: bigint,
  verifyingContract: string,
  salt: string,
): Domain {
  return {
    name: "RaayoOracle",
    version: "1",
    chainId,
    verifyingContract,
    salt,
  };
}
export function configHash(operators: string[]): string {
  return keccak256(
    coder.encode(
      ["bytes32", "uint64", "uint8", "address[4]"],
      [id("RAAYO_CONFIG_R1"), 1, 3, operators],
    ),
  );
}
export function constraints(p: Params): string {
  return keccak256(
    coder.encode(
      ["bytes32", "uint16", "uint128", "uint128"],
      [id("RAAYO_CONSTRAINTS_R1"), p.resultType, p.minimum, p.maximum],
    ),
  );
}
export function envelope(
  p: Params,
  d: Domain,
  requester: string,
  nonce: bigint,
  configuration: string,
): string {
  return keccak256(
    coder.encode(
      [
        "bytes32",
        "uint16",
        "uint16",
        "uint256",
        "address",
        "bytes32",
        "address",
        "uint256",
        "bytes32",
        "bytes32",
        "bytes32",
        "bytes32",
        "bytes32",
        "uint16",
        "bytes32",
        "uint16",
        "uint16",
        "uint16",
        "bytes32",
        "uint64",
        "bytes32",
        "uint64",
        "uint64",
        "uint64",
        "uint64",
        "uint64",
        "uint64",
      ],
      [
        id("RAAYO_ENVELOPE_R1"),
        1,
        1,
        d.chainId,
        d.verifyingContract,
        d.salt,
        requester,
        nonce,
        p.specHash,
        p.questionHash,
        p.rulesHash,
        p.schemaHash,
        p.profilePolicyHash,
        p.resultType,
        constraints(p),
        p.profileId,
        1,
        1,
        POLICY,
        1,
        configuration,
        p.observationStart,
        p.observationEnd,
        p.sourceCutoff,
        p.proposalDeadline,
        p.reviewDelay,
        p.finalDeadline,
      ],
    ),
  );
}
export function requestId(
  p: Params,
  d: Domain,
  requester: string,
  nonce: bigint,
  configuration: string,
): string {
  return keccak256(
    coder.encode(
      ["bytes32", "bytes32", "address", "uint256", "bytes32"],
      [
        id("RAAYO_REQUEST_R1"),
        TypedDataEncoder.hashDomain(d),
        requester,
        nonce,
        envelope(p, d, requester, nonce, configuration),
      ],
    ),
  );
}
export function resultHash(r: Report): string {
  return keccak256(
    coder.encode(
      ["bytes32", "uint16", "uint16", "bytes32", "bytes32"],
      [
        id("RAAYO_RESULT_R1"),
        r.resultType,
        r.encodingVersion,
        r.schemaHash,
        r.value,
      ],
    ),
  );
}
export function digest(d: Domain, r: Report): string {
  return TypedDataEncoder.hash(d, reportTypes, r);
}
