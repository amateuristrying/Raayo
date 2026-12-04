import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import pg from "pg";
import EmbeddedPostgres from "embedded-postgres";

export async function availablePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("PORT_ALLOCATION_FAILED");
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return address.port;
}

export async function disposableDatabase(
  serviceUrl = process.env.TEST_DATABASE_URL,
) {
  const suffix = randomBytes(8).toString("hex");
  const name = `raayo_test_${suffix}`;
  const appRole = `app_${suffix}`;
  const migrationRole = `migrate_${suffix}`;
  const appPassword = randomBytes(24).toString("hex");
  const migrationPassword = randomBytes(24).toString("hex");
  let embedded: EmbeddedPostgres | undefined;
  let directory: string | undefined;
  let base: URL;
  if (serviceUrl) {
    base = new URL(serviceUrl);
    if (
      !["postgres:", "postgresql:"].includes(base.protocol) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) ||
      !/^\/raayo_test(?:_[a-z0-9]+)?$/.test(base.pathname) ||
      base.search ||
      base.hash
    ) {
      throw new Error(
        "TEST_DATABASE_URL must name a loopback raayo_test database",
      );
    }
  } else {
    directory = await mkdtemp(join(tmpdir(), "raayo-pg-"));
    const port = await availablePort();
    const password = randomBytes(24).toString("hex");
    embedded = new EmbeddedPostgres({
      databaseDir: join(directory, "data"),
      user: "postgres",
      password,
      port,
      persistent: false,
      createPostgresUser: false,
      authMethod: "scram-sha-256",
      postgresFlags: [
        "-c",
        "listen_addresses=127.0.0.1",
        "-c",
        `unix_socket_directories=${directory}`,
      ],
      onLog: () => {},
      onError: () => {},
    });
    try {
      await embedded.initialise();
      await embedded.start();
    } catch {
      await embedded.stop().catch(() => {});
      await rm(directory, { recursive: true, force: true });
      throw new Error(
        "LOCAL_POSTGRES_START_FAILED: use a loopback TEST_DATABASE_URL service instead",
      );
    }
    base = new URL(
      `postgresql://postgres:${password}@127.0.0.1:${port}/postgres`,
    );
  }
  const admin = new pg.Client({
    connectionString: base.toString(),
    connectionTimeoutMillis: 3000,
    query_timeout: 5000,
  });
  // Native signal cleanup may stop PostgreSQL while this idle admin client is
  // connected. Queries still reject normally; never print raw driver errors.
  admin.on("error", () => {});
  let connected = false;
  const close = async () => {
    try {
      if (connected) {
        // Identifiers and passwords below are generated hexadecimal strings, never caller input.
        await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
        await admin.query(`DROP ROLE IF EXISTS "${appRole}"`);
        await admin.query(`DROP ROLE IF EXISTS "${migrationRole}"`);
      }
    } finally {
      await admin.end();
      if (embedded) await embedded.stop();
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  };
  try {
    await admin.connect();
    connected = true;
    await admin.query(
      `CREATE ROLE "${migrationRole}" LOGIN PASSWORD '${migrationPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`,
    );
    await admin.query(
      `CREATE ROLE "${appRole}" LOGIN PASSWORD '${appPassword}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`,
    );
    await admin.query(`CREATE DATABASE "${name}" OWNER "${migrationRole}"`);
    await admin.query(`REVOKE ALL ON DATABASE "${name}" FROM PUBLIC`);
    await admin.query(`GRANT CONNECT ON DATABASE "${name}" TO "${appRole}"`);
    const url = (user: string, password: string) => {
      const target = new URL(base);
      target.username = user;
      target.password = password;
      target.pathname = name;
      return target.toString();
    };
    return {
      env: {
        NODE_ENV: "test",
        LOG_LEVEL: "silent",
        DATABASE_TLS: "disable",
        DATABASE_URL: url(appRole, appPassword),
        MIGRATION_DATABASE_URL: url(migrationRole, migrationPassword),
        CORS_ORIGINS: "http://127.0.0.1:5178",
        DATABASE_TIMEOUT_MS: "300",
      },
      close,
      async disconnectClients() {
        await admin.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
          [name],
        );
        await admin.query(`ALTER ROLE "${appRole}" NOLOGIN`);
      },
    };
  } catch {
    await close();
    throw new Error("TEST_DATABASE_SETUP_FAILED");
  }
}
