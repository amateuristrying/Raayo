import type pg from "pg";
import { z } from "zod";
import type { Principal } from "../identity/auth.js";
import { requireActive, requireRole, roles } from "../identity/policy.js";
import { ApiError } from "../errors.js";

export const publicationCommand = z
  .object({
    recordType: z.enum(["category", "event"]),
    recordId: z.uuid(),
    action: z.enum(["PUBLISH", "WITHDRAW"]),
    expectedVersion: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER - 1),
    reason: z.string().trim().min(1).max(1000),
  })
  .strict();

export function requirePublicationCapability(role: (typeof roles)[number]) {
  requireRole(role, ["MODERATOR", "ADMIN"]);
}

// Internal command only. Callers must obtain principal from the existing JWT +
// account-status verifier, never a body/header ID. No HTTP route ships in 4A.
export async function changePublication(
  pool: pg.Pool,
  principal: Principal,
  command: unknown,
) {
  const parsed = publicationCommand.safeParse(command);
  if (!parsed.success)
    throw new ApiError(400, "INVALID_REQUEST", "Request validation failed");
  const input = parsed.data;
  const table = input.recordType === "category" ? "categories" : "events";
  const target = input.action === "PUBLISH" ? "PUBLISHED" : "WITHDRAWN";
  let client: pg.PoolClient | undefined;
  let failed = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL statement_timeout='2000ms'");
    await client.query("SET LOCAL lock_timeout='1000ms'");
    await client.query(
      "SET LOCAL idle_in_transaction_session_timeout='5000ms'",
    );
    const access = await client.query(`SELECT
      NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb)
      AND bool_and(NOT pg_has_role(current_user,t.relowner,'MEMBER') AND t.relrowsecurity)
      AND NOT has_column_privilege(current_user,'raayo.profiles','role','UPDATE')
      AND NOT has_column_privilege(current_user,'raayo.profiles','account_status','UPDATE')
      AND NOT has_table_privilege(current_user,'raayo.catalog_publication_history','INSERT') AS safe
      FROM pg_roles r CROSS JOIN pg_class t WHERE r.rolname=current_user
      AND t.oid IN ('raayo.profiles'::regclass,'raayo.categories'::regclass,'raayo.events'::regclass)
      GROUP BY r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb`);
    if (access.rows[0]?.safe !== true)
      throw new ApiError(
        503,
        "DATABASE_ROLE_UNSAFE",
        "Publication storage is not available",
      );
    await client.query(
      "SELECT set_config('raayo.identity_issuer',$1,true),set_config('raayo.identity_subject',$2,true)",
      [principal.issuer, principal.subject],
    );
    // Lock the actor before the target so revocation cannot race an authorization decision.
    const profile = (
      await client.query(
        "SELECT role,account_status FROM raayo.profiles WHERE provider='supabase' AND provider_issuer=$1 AND provider_user_id=$2 FOR SHARE",
        [principal.issuer, principal.subject],
      )
    ).rows[0];
    requireActive(profile?.account_status ?? "UNAVAILABLE");
    requirePublicationCapability(
      roles.includes(profile.role) ? profile.role : "USER",
    );
    const result = await client.query(
      `UPDATE raayo.${table} SET publication_state=$1,publication_reason=$2
       WHERE id=$3 AND publication_version=$4 AND publication_state<>$1
       RETURNING id,publication_state AS state,publication_version AS version`,
      [target, input.reason, input.recordId, input.expectedVersion],
    );
    if (result.rowCount !== 1)
      throw new ApiError(
        409,
        "PUBLICATION_CONFLICT",
        "Publication state changed or record is unavailable",
      );
    const row = result.rows[0]!;
    await client.query("COMMIT");
    return {
      recordType: input.recordType,
      recordId: row.id as string,
      state: row.state as "PUBLISHED" | "WITHDRAWN",
      version: Number(row.version),
    };
  } catch (error) {
    failed = true;
    await client?.query("ROLLBACK").catch(() => {});
    if (error instanceof ApiError) throw error;
    const code = (error as { code?: string }).code;
    if (code === "42501")
      throw new ApiError(403, "FORBIDDEN", "Permission denied");
    if (code === "23514" || code === "23505")
      throw new ApiError(
        409,
        "PUBLICATION_CONFLICT",
        "Publication transition is not allowed",
      );
    throw new ApiError(
      503,
      "PUBLICATION_UNAVAILABLE",
      "Publication storage is not available",
    );
  } finally {
    client?.release(failed);
  }
}
