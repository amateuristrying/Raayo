import type pg from "pg";
import { z } from "zod";
import type { Principal } from "./auth.js";
import { roles, requireActive } from "./policy.js";
import { ApiError } from "../errors.js";

export const profilePatch = z
  .object({
    displayName: z.string().trim().min(1).max(80).nullable().optional(),
    bio: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);
export const profileDto = z.object({
  id: z.uuid(),
  displayName: z.string().nullable(),
  bio: z.string().nullable(),
  role: z.enum(roles),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
type ProfilePatch = z.infer<typeof profilePatch>;
const columns =
  'id, display_name AS "displayName", bio, role, account_status AS "accountStatus", created_at AS "createdAt", updated_at AS "updatedAt"';

export async function ownProfile(
  pool: pg.Pool,
  principal: Principal,
  patch?: ProfilePatch,
) {
  const input = patch === undefined ? undefined : profilePatch.parse(patch);
  const client = await pool.connect();
  let failed = false;
  try {
    await client.query("BEGIN");
    // RLS is not a boundary for owners/BYPASSRLS roles. Refuse unsafe runtime
    // credentials even if the operator accidentally configures a privileged pool.
    const access = await client.query(`SELECT
      NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb)
      AND NOT pg_has_role(current_user,t.relowner,'MEMBER')
      AND t.relrowsecurity
      AND NOT has_column_privilege(current_user,'raayo.profiles','role','UPDATE')
      AND NOT has_column_privilege(current_user,'raayo.profiles','account_status','UPDATE') AS safe
      FROM pg_roles r CROSS JOIN pg_class t WHERE r.rolname=current_user AND t.oid='raayo.profiles'::regclass`);
    if (access.rows[0]?.safe !== true)
      throw new ApiError(
        503,
        "DATABASE_ROLE_UNSAFE",
        "Identity storage is not available",
      );
    await client.query(
      "SELECT set_config('raayo.identity_issuer',$1,true), set_config('raayo.identity_subject',$2,true)",
      [principal.issuer, principal.subject],
    );
    await client.query(
      "INSERT INTO raayo.profiles(provider_issuer,provider_user_id) VALUES($1,$2) ON CONFLICT(provider,provider_issuer,provider_user_id) DO NOTHING",
      [principal.issuer, principal.subject],
    );
    const result = await client.query(
      `SELECT ${columns} FROM raayo.profiles WHERE provider='supabase' AND provider_issuer=$1 AND provider_user_id=$2 FOR UPDATE`,
      [principal.issuer, principal.subject],
    );
    let row = result.rows[0];
    // UPDATE RLS also applies to SELECT FOR UPDATE: disabled rows may be hidden.
    // Never recreate an existing identity or turn that denial into an internal error.
    requireActive(row?.accountStatus ?? "UNAVAILABLE");
    if (input) {
      const updated = await client.query(
        `UPDATE raayo.profiles SET display_name=CASE WHEN $3 THEN $4 ELSE display_name END, bio=CASE WHEN $5 THEN $6 ELSE bio END WHERE id=$1 AND provider_issuer=$2 AND provider_user_id=$7 RETURNING ${columns}`,
        [
          row.id,
          principal.issuer,
          Object.hasOwn(input, "displayName"),
          input.displayName ?? null,
          Object.hasOwn(input, "bio"),
          input.bio ?? null,
          principal.subject,
        ],
      );
      row = updated.rows[0];
      if (!row) throw new Error("PROFILE_UPDATE_FAILED");
    }
    const dto = profileDto.parse({
      ...row,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    });
    await client.query("COMMIT");
    return dto;
  } catch (error) {
    failed = true;
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release(failed);
  }
}
