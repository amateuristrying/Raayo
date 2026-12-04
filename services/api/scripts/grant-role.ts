// Audited role administration. Roles are never granted through the HTTP API.
// Usage (operator only, migration credentials):
//   node --env-file=.env --import tsx scripts/grant-role.ts <profile-id> <USER|MODERATOR|ADMIN> "<reason>"
// Every change is recorded in raayo.role_changes with the reason and the
// database session user. The profile must already exist (sign in once first).
import pg from "pg";
import { z } from "zod";
import { loadConfig, migrationUrl } from "../src/config.js";

const args = z
  .tuple([
    z.uuid(),
    z.enum(["USER", "MODERATOR", "ADMIN"]),
    z.string().trim().min(5).max(1000),
  ])
  .safeParse(process.argv.slice(2));
if (!args.success) {
  process.stderr.write(
    'Usage: grant-role.ts <profile-id> <USER|MODERATOR|ADMIN> "<reason, 5+ characters>"\n',
  );
  process.exit(2);
}
const [profileId, role, reason] = args.data;
const config = loadConfig(process.env);
const client = new pg.Client({
  connectionString: migrationUrl(process.env),
  ssl:
    config.DATABASE_TLS === "verify-full"
      ? { rejectUnauthorized: true }
      : false,
  connectionTimeoutMillis: 5000,
  statement_timeout: 5000,
});
try {
  await client.connect();
  await client.query("BEGIN");
  await client.query("SELECT set_config('raayo.role_change_reason',$1,true)", [
    reason,
  ]);
  const result = await client.query(
    "UPDATE raayo.profiles SET role=$1 WHERE id=$2 AND account_status='ACTIVE' RETURNING role",
    [role, profileId],
  );
  if (result.rowCount !== 1) {
    await client.query("ROLLBACK");
    process.stderr.write(
      "ROLE_CHANGE_FAILED: no active profile with that id\n",
    );
    process.exitCode = 1;
  } else {
    await client.query("COMMIT");
    process.stdout.write(`${JSON.stringify({ profileId, role })}\n`);
  }
} catch {
  await client.query("ROLLBACK").catch(() => {});
  process.stderr.write("ROLE_CHANGE_FAILED: check migration credentials\n");
  process.exitCode = 1;
} finally {
  await client.end();
}
