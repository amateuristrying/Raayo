import pg from "pg";
import type { Config } from "./config.js";

export interface Database {
  ready(): Promise<boolean>;
  close(): Promise<void>;
}

export function createPool(config: Config): pg.Pool {
  return new pg.Pool({
    connectionString: config.DATABASE_URL,
    ssl:
      config.DATABASE_TLS === "verify-full"
        ? { rejectUnauthorized: true }
        : false,
    max: config.DATABASE_POOL_MAX,
    connectionTimeoutMillis: config.DATABASE_TIMEOUT_MS,
    query_timeout: config.DATABASE_TIMEOUT_MS,
    statement_timeout: config.DATABASE_TIMEOUT_MS,
    idle_in_transaction_session_timeout: 5000,
    idleTimeoutMillis: 10000,
    application_name: "raayo-api",
  });
}

export function databaseFromPool(pool: pg.Pool): Database {
  return {
    async ready() {
      let client: pg.PoolClient | undefined;
      let failed = false;
      try {
        client = await pool.connect();
        const result = await client.query("SELECT 1 AS ready");
        return result.rows[0]?.ready === 1;
      } catch {
        failed = true;
        return false;
      } finally {
        // Timed-out connections must not return to the pool with queries in flight.
        client?.release(failed);
      }
    },
    close: () => pool.end(),
  };
}
