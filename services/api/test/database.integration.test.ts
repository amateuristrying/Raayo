import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import {
  disposableDatabase,
  availablePort,
} from "../scripts/disposable-database.js";
import { migrate } from "../scripts/migration-runner.js";
import { loadConfig } from "../src/config.js";
import { createPool, databaseFromPool } from "../src/db.js";
import { buildApp } from "../src/app.js";

let database: Awaited<ReturnType<typeof disposableDatabase>>;
beforeAll(async () => {
  database = await disposableDatabase();
});
afterAll(async () => {
  await database?.close();
});

describe("real disposable PostgreSQL", () => {
  it("connects to PostgreSQL 17, runs migrations explicitly and repeatably", async () => {
    const client = new pg.Client({
      connectionString: database.env.MIGRATION_DATABASE_URL,
    });
    await client.connect();
    try {
      const version = await client.query("SHOW server_version");
      expect(version.rows[0].server_version).toMatch(/^17\./);
      const before = await client.query(
        "SELECT to_regnamespace('raayo') AS schema",
      );
      expect(before.rows[0].schema).toBeNull();
      const app = await buildApp(loadConfig(database.env));
      try {
        expect((await app.inject("/health/ready")).statusCode).toBe(200);
        expect(
          (await client.query("SELECT to_regnamespace('raayo') AS schema"))
            .rows[0].schema,
        ).toBeNull();
      } finally {
        await app.close();
      }
      expect(await migrate(database.env)).toHaveLength(7);
      expect(await migrate(database.env)).toHaveLength(0);
      expect(
        (await client.query("SELECT count(*) FROM raayo_migrations.versions"))
          .rows[0].count,
      ).toBe("7");
    } finally {
      await client.end();
    }
  });
  it("gives the application no DDL or migration-history access", async () => {
    const client = new pg.Client({
      connectionString: database.env.DATABASE_URL,
    });
    await client.connect();
    try {
      for (const query of [
        "CREATE TABLE public.forbidden(id int)",
        "CREATE TABLE raayo.forbidden(id int)",
        "CREATE SCHEMA forbidden",
        "SELECT * FROM raayo_migrations.versions",
      ]) {
        await expect(client.query(query)).rejects.toMatchObject({
          code: "42501",
        });
      }
      const privileges = await client.query(
        "SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user",
      );
      expect(privileges.rows[0]).toEqual({
        rolsuper: false,
        rolcreatedb: false,
        rolcreaterole: false,
      });
    } finally {
      await client.end();
    }
  });
  it("returns bounded 503 for unavailable and invalid-credential databases while liveness stays healthy", async () => {
    for (const mode of ["unavailable", "wrong-password"]) {
      const url = new URL(database.env.DATABASE_URL);
      if (mode === "unavailable") url.port = String(await availablePort());
      else url.password = "wrong-secret";
      const app = await buildApp(
        loadConfig({ ...database.env, DATABASE_URL: url.toString() }),
      );
      try {
        const started = performance.now();
        const response = await app.inject("/health/ready");
        expect(response.statusCode).toBe(503);
        expect(performance.now() - started).toBeLessThan(2000);
        expect(response.body).not.toContain("secret");
        expect((await app.inject("/health/live")).statusCode).toBe(200);
      } finally {
        await app.close();
      }
    }
  });
  it("bounds pool starvation and SQL execution, then recovers", async () => {
    const pool = createPool(
      loadConfig({ ...database.env, DATABASE_POOL_MAX: "1" }),
    );
    const dependency = databaseFromPool(pool);
    const held = await pool.connect();
    try {
      const started = performance.now();
      expect(await dependency.ready()).toBe(false);
      expect(performance.now() - started).toBeLessThan(2000);
      await expect(held.query("SELECT pg_sleep(10)")).rejects.toThrow();
    } finally {
      held.release(true);
    }
    try {
      expect(await dependency.ready()).toBe(true);
    } finally {
      await dependency.close();
    }
  });
  it.each(["SIGTERM", "SIGINT"] as const)(
    "starts the compiled server and shuts down on %s",
    async (signal) => {
      const port = await availablePort();
      const child = spawn(process.execPath, ["dist/server.js"], {
        env: { ...process.env, ...database.env, PORT: String(port) },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      child.stdout.on("data", (chunk) => {
        output += String(chunk);
      });
      child.stderr.on("data", (chunk) => {
        output += String(chunk);
      });
      const exited = once(child, "exit");
      try {
        let ready = false;
        for (let attempt = 0; attempt < 60; attempt++) {
          try {
            ready = (
              await fetch(`http://127.0.0.1:${port}/health/ready`, {
                signal: AbortSignal.timeout(500),
              })
            ).ok;
          } catch {
            /* Wait for startup. */
          }
          if (ready || child.exitCode !== null) break;
          await delay(50);
        }
        expect(ready).toBe(true);
        child.kill(signal);
        const [code, exitSignal] = await Promise.race([
          exited,
          delay(4000).then(() => {
            throw new Error("Shutdown exceeded test deadline");
          }),
        ]);
        expect(code).toBe(0);
        expect(exitSignal).toBeNull();
        expect(output).not.toContain(
          new URL(database.env.DATABASE_URL).password,
        );
        await expect(
          fetch(`http://127.0.0.1:${port}/health/live`),
        ).rejects.toThrow();
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
          await exited;
        }
      }
    },
  );
  it("fails invalid startup safely", async () => {
    const child = spawn(process.execPath, ["dist/server.js"], {
      env: { ...process.env, ...database.env, DATABASE_URL: "invalid-secret" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
    });
    const [code] = await once(child, "exit");
    expect(code).toBe(1);
    expect(output).toContain("DATABASE_URL");
    expect(output).not.toContain("secret");
    expect(output).not.toContain(" at ");
  });
  it("becomes unready after established PostgreSQL connections are lost", async () => {
    const app = await buildApp(loadConfig(database.env));
    try {
      expect((await app.inject("/health/ready")).statusCode).toBe(200);
      await database.disconnectClients();
      expect((await app.inject("/health/ready")).statusCode).toBe(503);
      expect((await app.inject("/health/live")).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
