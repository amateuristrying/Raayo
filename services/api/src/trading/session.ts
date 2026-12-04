import type pg from "pg";
import { ApiError } from "../errors.js";
import type { Principal } from "../identity/auth.js";

// Codes raised by the Phase 5 database commands as 'RAAYO:<CODE>'. Only these
// fixed messages ever reach clients; raw database text is never forwarded.
const commandErrors: Record<string, [number, string]> = {
  ACCOUNT_UNAVAILABLE: [403, "Account is not available"],
  FORBIDDEN: [403, "Permission denied"],
  SELF_REVIEW: [403, "Reviewers cannot approve or resolve their own markets"],
  INVALID_REQUEST: [400, "Request validation failed"],
  INVALID_OUTCOME: [400, "That outcome does not belong to this market"],
  AMOUNT_TOO_SMALL: [400, "Amount is too small to buy any shares"],
  NOT_FOUND: [404, "Record not found"],
  IDEMPOTENCY_CONFLICT: [
    409,
    "This request key was already used for a different prediction",
  ],
  MARKET_NOT_TRADING: [409, "This market is not open for predictions"],
  PRICE_MOVED: [409, "The price moved. Review the new quote and try again"],
  WALLET_REQUIRED: [409, "Open your points wallet first"],
  INSUFFICIENT_POINTS: [409, "Not enough points for this prediction"],
  STALE_STATUS: [409, "The market changed. Refresh and try again"],
  EVENT_NOT_PUBLISHED: [
    409,
    "Publish the parent event before approving this market",
  ],
  TRADING_OPEN: [
    409,
    "Lock the market or wait for trading to close before resolving",
  ],
  DRAFT_LIMIT: [409, "You have too many open drafts"],
  SAVED_LIMIT: [409, "You have saved the maximum number of items"],
  COLLATERAL_SHORTFALL: [503, "Settlement is not available"],
};

export function commandError(error: unknown, unavailable: string): ApiError {
  if (error instanceof ApiError) return error;
  const { code, message } = error as { code?: string; message?: string };
  const match = /^RAAYO:([A-Z_]+)$/.exec(message ?? "");
  const known = match ? commandErrors[match[1]!] : undefined;
  if (known) return new ApiError(known[0], match![1]!, known[1]);
  if (code === "42501")
    return new ApiError(403, "FORBIDDEN", "Permission denied");
  if (code === "23505")
    return new ApiError(
      409,
      "CONFLICT",
      "A record with these details already exists",
    );
  if (
    code === "23514" ||
    code === "23503" ||
    code === "22P02" ||
    code === "22007" ||
    code === "22008"
  )
    return new ApiError(
      409,
      "CONFLICT",
      "The request conflicts with the current state",
    );
  if (code === "40P01" || code === "55P03" || code === "57014")
    return new ApiError(503, "BUSY", "Please retry shortly");
  return new ApiError(503, unavailable, "Service is not available");
}

// Runtime credentials must be least-privilege: RLS is not a boundary for
// table owners, superusers or BYPASSRLS roles, and ledger tables must not be
// writable directly. Refuse to operate with an unsafe pool.
const safetyCheck = `SELECT
  NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb)
  AND bool_and(t.relrowsecurity AND NOT pg_has_role(current_user,t.relowner,'MEMBER'))
  AND NOT has_table_privilege(current_user,'raayo.ledger_postings','INSERT')
  AND NOT has_table_privilege(current_user,'raayo.ledger_accounts','UPDATE')
  AND NOT has_table_privilege(current_user,'raayo.positions','UPDATE')
  AND NOT has_column_privilege(current_user,'raayo.profiles','role','UPDATE') AS safe
  FROM pg_roles r CROSS JOIN pg_class t WHERE r.rolname=current_user
  AND t.oid IN ('raayo.profiles'::regclass,'raayo.ledger_accounts'::regclass,'raayo.ledger_postings'::regclass,
    'raayo.positions'::regclass,'raayo.predictions'::regclass,'raayo.saved_items'::regclass,'raayo.markets'::regclass)
  GROUP BY r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb`;

/** Read-only, identity-free transaction for public pricing reads and quotes. */
export async function withPublic<T>(
  pool: pg.Pool | undefined,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  if (!pool)
    throw new ApiError(503, "PRICING_UNAVAILABLE", "Service is not available");
  let client: pg.PoolClient | undefined;
  let failed = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout='2000ms'");
    await client.query(
      "SELECT set_config('raayo.identity_issuer','',true),set_config('raayo.identity_subject','',true)",
    );
    if ((await client.query(safetyCheck)).rows[0]?.safe !== true)
      throw new ApiError(
        503,
        "DATABASE_ROLE_UNSAFE",
        "Service is not available",
      );
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    failed = true;
    await client?.query("ROLLBACK").catch(() => {});
    throw commandError(error, "PRICING_UNAVAILABLE");
  } finally {
    client?.release(failed);
  }
}

/**
 * Runs `work` in one short transaction bound to a verified identity. The
 * caller's profile is created if missing (same rule as GET /me). Identity is
 * transaction-local, so pooled connections never leak it.
 */
export async function withIdentity<T>(
  pool: pg.Pool | undefined,
  principal: Principal,
  work: (client: pg.PoolClient) => Promise<T>,
  options: { unavailable?: string; readOnly?: boolean } = {},
): Promise<T> {
  const unavailable = options.unavailable ?? "ACCOUNT_STORAGE_UNAVAILABLE";
  if (!pool) throw new ApiError(503, unavailable, "Service is not available");
  let client: pg.PoolClient | undefined;
  let failed = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await client.query("SET LOCAL statement_timeout='3000ms'");
    await client.query("SET LOCAL lock_timeout='2000ms'");
    await client.query(
      "SET LOCAL idle_in_transaction_session_timeout='5000ms'",
    );
    if ((await client.query(safetyCheck)).rows[0]?.safe !== true)
      throw new ApiError(
        503,
        "DATABASE_ROLE_UNSAFE",
        "Service is not available",
      );
    await client.query(
      "SELECT set_config('raayo.identity_issuer',$1,true),set_config('raayo.identity_subject',$2,true)",
      [principal.issuer, principal.subject],
    );
    await client.query(
      "INSERT INTO raayo.profiles(provider_issuer,provider_user_id) VALUES($1,$2) ON CONFLICT(provider,provider_issuer,provider_user_id) DO NOTHING",
      [principal.issuer, principal.subject],
    );
    if (options.readOnly) await client.query("SET TRANSACTION READ ONLY");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    failed = true;
    await client?.query("ROLLBACK").catch(() => {});
    throw commandError(error, unavailable);
  } finally {
    client?.release(failed);
  }
}
