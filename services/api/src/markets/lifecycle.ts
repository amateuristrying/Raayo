import type { PoolClient } from "pg";
import { z } from "zod";

export const transitionInput = z
  .object({
    marketId: z.uuid(),
    expectedStatus: z.enum([
      "DRAFT",
      "PENDING_REVIEW",
      "LIVE",
      "LOCKED",
      "RESOLVING",
      "RESOLVED",
      "ARCHIVED",
      "CANCELLED",
    ]),
    targetStatus: z.enum([
      "DRAFT",
      "PENDING_REVIEW",
      "LIVE",
      "LOCKED",
      "RESOLVING",
      "CANCELLED",
    ]),
    reason: z.string().trim().min(1).max(2000),
    actorId: z.uuid().nullable(),
  })
  .strict();

// The caller owns the transaction. Authentication/moderator authority is a
// future boundary: this internal command is deliberately not an HTTP endpoint.
export async function transitionMarket(
  client: PoolClient,
  input: z.input<typeof transitionInput>,
) {
  const command = transitionInput.parse(input);
  if (command.expectedStatus === command.targetStatus)
    throw new Error("STATUS_UNCHANGED");
  const result = await client.query(
    "UPDATE raayo.markets SET status=$1, change_reason=$2, change_actor_id=$3 WHERE id=$4 AND status=$5 RETURNING id,status",
    [
      command.targetStatus,
      command.reason,
      command.actorId,
      command.marketId,
      command.expectedStatus,
    ],
  );
  if (result.rowCount !== 1)
    throw new Error("MARKET_NOT_FOUND_OR_STALE_STATUS");
  return result.rows[0] as { id: string; status: string };
}
