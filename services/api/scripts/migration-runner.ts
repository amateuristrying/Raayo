import { fileURLToPath } from "node:url";
import pg from "pg";
import { runner } from "node-pg-migrate";
import { loadConfig, migrationUrl } from "../src/config.js";

export async function migrate(
  env: NodeJS.ProcessEnv,
  directory = fileURLToPath(new URL("../migrations", import.meta.url)),
) {
  const config = loadConfig(env);
  const client = new pg.Client({
    connectionString: migrationUrl(env),
    ssl:
      config.DATABASE_TLS === "verify-full"
        ? { rejectUnauthorized: true }
        : false,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
    query_timeout: 35000,
    lock_timeout: 5000,
    application_name: "raayo-migrations",
  });
  try {
    await client.connect();
    await client.query("SELECT set_config('raayo.runtime_role',$1,false)", [
      decodeURIComponent(new URL(config.DATABASE_URL).username),
    ]);
    return await runner({
      dbClient: client,
      dir: directory,
      direction: "up",
      schema: "raayo",
      createSchema: true,
      migrationsSchema: "raayo_migrations",
      createMigrationsSchema: true,
      migrationsTable: "versions",
      checkOrder: true,
      singleTransaction: true,
      // Migration errors may contain SQL values. The CLI reports only a safe code.
      logger: { info: () => {}, warn: () => {}, error: () => {} },
    });
  } finally {
    await client.end();
  }
}
