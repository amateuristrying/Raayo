import { type Contract, TypedDataEncoder } from "ethers";
import type { Domain, Params } from "./protocol.js";

// Pin the expected commitments; never let a proposal or an indexer choose the consumer's policy.
export async function readVerifiedResult(
  oracle: Contract,
  expected: {
    requestId: string;
    params: Params;
    configuration: string;
    domain: Domain;
  },
): Promise<
  | { available: false; state: number }
  | {
      available: true;
      state: 4;
      type: number;
      value: string;
      evidenceHash: string;
    }
> {
  if (
    (await oracle.getAddress()).toLowerCase() !==
      expected.domain.verifyingContract.toLowerCase() ||
    (await oracle.getFunction("domainSeparator")()) !==
      TypedDataEncoder.hashDomain(expected.domain) ||
    (await oracle.getFunction("configHash")()) !== expected.configuration
  )
    throw new Error("Unexpected oracle authority or domain");
  const r = await oracle.getFunction("getRequest")(expected.requestId);
  if (r.state === 0n) throw new Error("Unknown request");
  for (const [key, value] of Object.entries(expected.params)) {
    if (String(r.params[key]).toLowerCase() !== String(value).toLowerCase())
      throw new Error("Request schema or policy mismatch");
  }
  if (r.state !== 4n) return { available: false, state: Number(r.state) };
  const result = await oracle.getFunction("result")(expected.requestId);
  if (
    !result[0] ||
    Number(result[1]) !== expected.params.resultType ||
    BigInt(result[2]) < expected.params.minimum ||
    BigInt(result[2]) > expected.params.maximum ||
    BigInt(result[3]) === 0n
  )
    throw new Error("Invalid final result");
  return {
    available: true,
    state: 4,
    type: Number(result[1]),
    value: String(result[2]),
    evidenceHash: String(result[3]),
  };
}
