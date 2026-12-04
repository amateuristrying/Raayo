import { randomUUID } from "node:crypto";
import { mkdtemp, cp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createLogger } from "../src/logging.js";
import { requireRole } from "../src/identity/policy.js";
import {
  authenticationHook,
  trustedPrincipal,
} from "../src/identity/routes.js";
import { createAuthenticator } from "../src/identity/auth.js";
import { ownProfile } from "../src/identity/profiles.js";
import { disposableDatabase } from "../scripts/disposable-database.js";
import { migrate } from "../scripts/migration-runner.js";
import { seedDevelopment } from "../scripts/development-seed.js";
import { controlledIdentity } from "./identity-provider.js";

let database: Awaited<ReturnType<typeof disposableDatabase>>;
let provider: Awaited<ReturnType<typeof controlledIdentity>>;
let app: Awaited<ReturnType<typeof buildApp>>;
let owner: pg.Pool;
let runtime: pg.Pool;
const logs: string[] = [];
beforeAll(async () => {
  database = await disposableDatabase();
  await migrate(database.env);
  provider = await controlledIdentity();
  const config = loadConfig({
    ...database.env,
    ...provider.env,
    LOG_LEVEL: "info",
    RATE_LIMIT_MAX: "1000",
  });
  owner = new pg.Pool({
    connectionString: database.env.MIGRATION_DATABASE_URL,
  });
  runtime = new pg.Pool({
    connectionString: database.env.DATABASE_URL,
    max: 1,
  });
  app = await buildApp(config, {
    logger: createLogger(config, { write: (line) => logs.push(line) }),
  });
  // Test-only protected route exercises the same hook, DB role and policy used by future modules.
  app.get(
    "/test-admin",
    { onRequest: authenticationHook(createAuthenticator(config)) },
    async (req) => {
      const profile = await ownProfile(runtime, trustedPrincipal(req));
      requireRole(profile.role, ["ADMIN"]);
      return { permitted: true };
    },
  );
});
afterAll(async () => {
  await app?.close();
  await runtime?.end();
  await owner?.end();
  await provider?.close();
  await database?.close();
});
const headers = (token: string) => ({ authorization: `Bearer ${token}` });
async function createUser() {
  const subject = randomUUID();
  const token = await provider.issue(subject, {
    app_metadata: { role: "ADMIN" },
    user_metadata: { role: "ADMIN" },
  });
  const response = await app.inject({
    url: "/api/v1/me",
    headers: headers(token),
  });
  expect(response.statusCode, response.body).toBe(200);
  return { subject, token, profile: response.json() };
}
async function asIdentity<T>(
  subject: string,
  action: (client: pg.PoolClient) => Promise<T>,
) {
  const client = await runtime.connect();
  await client.query("BEGIN");
  try {
    await client.query(
      "SELECT set_config('raayo.identity_issuer',$1,true),set_config('raayo.identity_subject',$2,true)",
      [provider.issuer, subject],
    );
    return await action(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

it("creates a missing profile from verified identity without trusting metadata", async () => {
  const { subject, profile } = await createUser();
  expect(profile.id).not.toBe(subject);
  expect(profile.role).toBe("USER");
  expect(profile.displayName).toBeNull();
  expect(Object.keys(profile).sort()).toEqual([
    "bio",
    "createdAt",
    "displayName",
    "id",
    "role",
    "updatedAt",
  ]);
  expect(
    (
      await owner.query(
        "SELECT provider,provider_user_id FROM raayo.profiles WHERE id=$1",
        [profile.id],
      )
    ).rows[0],
  ).toEqual({ provider: "supabase", provider_user_id: subject });
});
it("synchronizes concurrently without duplicate profiles or timestamp churn", async () => {
  const subject = randomUUID();
  const token = await provider.issue(subject);
  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      app.inject({ url: "/api/v1/me", headers: headers(token) }),
    ),
  );
  expect(results.every((r) => r.statusCode === 200)).toBe(true);
  expect(new Set(results.map((r) => r.body)).size).toBe(1);
  expect(
    (
      await owner.query(
        "SELECT count(*) FROM raayo.profiles WHERE provider_user_id=$1",
        [subject],
      )
    ).rows[0].count,
  ).toBe("1");
});
it("persists only allowlisted updates and handles explicit nulls", async () => {
  const { token, profile } = await createUser();
  const result = await app.inject({
    method: "PATCH",
    url: "/api/v1/me",
    headers: headers(token),
    payload: { displayName: "  Raayo User  ", bio: "A prediction enthusiast" },
  });
  expect(result.statusCode, result.body).toBe(200);
  expect(result.json()).toMatchObject({
    id: profile.id,
    displayName: "Raayo User",
    bio: "A prediction enthusiast",
    role: "USER",
  });
  expect(
    (await app.inject({ url: "/api/v1/me", headers: headers(token) })).json(),
  ).toEqual(result.json());
  const cleared = await app.inject({
    method: "PATCH",
    url: "/api/v1/me",
    headers: headers(token),
    payload: { bio: null },
  });
  expect(cleared.json()).toMatchObject({
    bio: null,
    displayName: "Raayo User",
  });
});
it.each([
  "role",
  "accountStatus",
  "id",
  "userId",
  "provider",
  "providerUserId",
  "providerIssuer",
  "points",
  "createdAt",
  "auditHistory",
])("rejects protected field %s without mutation", async (field) => {
  const { token, profile } = await createUser();
  const response = await app.inject({
    method: "PATCH",
    url: "/api/v1/me",
    headers: headers(token),
    payload: { displayName: "Injected", [field]: "ADMIN" },
  });
  expect(response.statusCode).toBe(400);
  expect(
    (await app.inject({ url: "/api/v1/me", headers: headers(token) })).json(),
  ).toEqual(profile);
});
it.each([
  {},
  { displayName: " " },
  { bio: "x".repeat(501) },
  { displayName: 4 },
])("rejects invalid editable content %j", async (payload) => {
  const { token } = await createUser();
  expect(
    (
      await app.inject({
        method: "PATCH",
        url: "/api/v1/me",
        headers: headers(token),
        payload,
      })
    ).statusCode,
  ).toBe(400);
});
it("does not accept cross-user IDs in URLs, queries or headers", async () => {
  const a = await createUser();
  const b = await createUser();
  expect(
    (
      await app.inject({
        url: `/api/v1/me/${b.profile.id}`,
        headers: headers(a.token),
      })
    ).statusCode,
  ).toBe(404);
  expect(
    (
      await app.inject({
        url: `/api/v1/me?userId=${b.subject}`,
        headers: headers(a.token),
      })
    ).statusCode,
  ).toBe(400);
  const result = await app.inject({
    url: "/api/v1/me",
    headers: { ...headers(a.token), "x-user-id": b.subject, "x-role": "ADMIN" },
  });
  expect(result.json().id).toBe(a.profile.id);
  expect(result.json().role).toBe("USER");
});
it.each(["DISABLED", "DELETED"])(
  "refuses %s profiles without recreating them",
  async (status) => {
    const { token, profile } = await createUser();
    await owner.query(
      "UPDATE raayo.profiles SET account_status=$1 WHERE id=$2",
      [status, profile.id],
    );
    for (const method of ["GET", "PATCH"] as const) {
      const result = await app.inject({
        method,
        url: "/api/v1/me",
        headers: headers(token),
        ...(method === "PATCH" ? { payload: { bio: "Forbidden" } } : {}),
      });
      expect(result.statusCode).toBe(403);
      expect(result.json().error.code).toBe("ACCOUNT_DISABLED");
    }
    expect(
      (
        await owner.query("SELECT count(*) FROM raayo.profiles WHERE id=$1", [
          profile.id,
        ])
      ).rows[0].count,
    ).toBe("1");
  },
);
it.each(["deleted-provider", "banned-provider", "unconfirmed-provider"])(
  "refuses %s even with an existing signed credential",
  async (mode) => {
    const { token, subject } = await createUser();
    if (mode === "deleted-provider") provider.users.delete(subject);
    else
      Object.assign(
        provider.users.get(subject)!,
        mode === "banned-provider"
          ? { banned_until: "2099-01-01T00:00:00Z" }
          : { email_confirmed_at: null },
      );
    expect(
      (await app.inject({ url: "/api/v1/me", headers: headers(token) }))
        .statusCode,
    ).toBe(mode === "deleted-provider" ? 401 : 403);
  },
);
it.each(["missing", "malformed", "expired", "signature", "issuer", "audience"])(
  "rejects %s credentials before profile synchronization",
  async (mode) => {
    const before = (await owner.query("SELECT count(*) FROM raayo.profiles"))
      .rows[0].count;
    const token =
      mode === "malformed"
        ? "secret-invalid-token"
        : await provider.issue(
            randomUUID(),
            mode === "expired"
              ? { exp: 1 }
              : mode === "issuer"
                ? { iss: "https://other.invalid/auth/v1" }
                : mode === "audience"
                  ? { aud: "other" }
                  : {},
            0,
            mode === "signature",
          );
    const response = await app.inject({
      url: "/api/v1/me",
      headers: mode === "missing" ? {} : headers(token),
    });
    expect(response.statusCode).toBe(401);
    expect(response.body).not.toContain(token);
    expect(
      (await owner.query("SELECT count(*) FROM raayo.profiles")).rows[0].count,
    ).toBe(before);
  },
);
it("fails closed without configuration while health and OpenAPI stay public", async () => {
  const unconfigured = await buildApp(loadConfig(database.env));
  try {
    expect((await unconfigured.inject("/api/v1/me")).statusCode).toBe(503);
    for (const url of ["/health/live", "/health/ready", "/api/v1/openapi.json"])
      expect(
        (
          await unconfigured.inject({
            url,
            headers: { authorization: "Bearer malformed" },
          })
        ).statusCode,
      ).toBe(200);
  } finally {
    await unconfigured.close();
  }
});
it("returns sanitized provider failure responses and never logs tokens", async () => {
  const token = await provider.issue();
  provider.state.userStatus = 500;
  try {
    const response = await app.inject({
      url: "/api/v1/me",
      headers: { ...headers(token), cookie: "private-cookie" },
    });
    expect(response.statusCode).toBe(503);
    expect(response.body).not.toMatch(
      /private-provider-error|private-cookie|stack/i,
    );
    expect(logs.join("")).not.toContain(token);
    expect(logs.join("")).not.toContain("private-cookie");
    expect(logs.join("")).not.toContain("sb_publishable_controlled_test");
  } finally {
    provider.state.userStatus = 200;
  }
});
it("enforces server roles independently of token metadata and checks every request", async () => {
  const { token, profile } = await createUser();
  expect(
    (await app.inject({ url: "/test-admin", headers: headers(token) }))
      .statusCode,
  ).toBe(403);
  await owner.query("UPDATE raayo.profiles SET role='MODERATOR' WHERE id=$1", [
    profile.id,
  ]);
  expect(
    (await app.inject({ url: "/test-admin", headers: headers(token) }))
      .statusCode,
  ).toBe(403);
  await owner.query("UPDATE raayo.profiles SET role='ADMIN' WHERE id=$1", [
    profile.id,
  ]);
  expect(
    (await app.inject({ url: "/test-admin", headers: headers(token) }))
      .statusCode,
  ).toBe(200);
  await owner.query("UPDATE raayo.profiles SET role='USER' WHERE id=$1", [
    profile.id,
  ]);
  expect(
    (await app.inject({ url: "/test-admin", headers: headers(token) }))
      .statusCode,
  ).toBe(403);
});
it("enforces actual RLS against the restricted runtime role, with no pooled identity leakage", async () => {
  const a = await createUser();
  const b = await createUser();
  await ownProfile(runtime, {
    issuer: provider.issuer,
    subject: a.subject,
    sessionId: randomUUID(),
  });
  expect(
    (await runtime.query("SELECT * FROM raayo.profiles")).rows,
  ).toHaveLength(0);
  await asIdentity(a.subject, async (c) => {
    expect((await c.query("SELECT id FROM raayo.profiles")).rows).toEqual([
      { id: a.profile.id },
    ]);
    expect(
      (
        await c.query(
          "UPDATE raayo.profiles SET bio='Forbidden' WHERE id=$1 RETURNING id",
          [b.profile.id],
        )
      ).rows,
    ).toHaveLength(0);
    await expect(
      c.query(
        "INSERT INTO raayo.profiles(provider_issuer,provider_user_id) VALUES($1,$2)",
        [provider.issuer, randomUUID()],
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });
  expect(
    (await runtime.query("SELECT * FROM raayo.profiles")).rows,
  ).toHaveLength(0);
  await asIdentity(b.subject, async (c) =>
    expect((await c.query("SELECT id FROM raayo.profiles")).rows).toEqual([
      { id: b.profile.id },
    ]),
  );
});
it.each([
  "UPDATE raayo.profiles SET role='ADMIN' WHERE id=$1",
  "UPDATE raayo.profiles SET account_status='ACTIVE' WHERE id=$1",
  "UPDATE raayo.profiles SET provider_user_id=gen_random_uuid() WHERE id=$1",
  "DELETE FROM raayo.profiles WHERE id=$1",
  "INSERT INTO raayo.profiles(provider_issuer,provider_user_id,role) VALUES('https://fake.invalid/auth/v1',$1,'ADMIN')",
])("denies runtime protected-column mutation: %s", async (sql) => {
  const user = await createUser();
  await expect(
    asIdentity(user.subject, (c) => c.query(sql, [user.profile.id])),
  ).rejects.toMatchObject({ code: "42501" });
});
it("denies runtime DDL, migration access, role grants and RLS bypass", async () => {
  for (const sql of [
    "ALTER TABLE raayo.profiles DISABLE ROW LEVEL SECURITY",
    "CREATE TABLE raayo.forbidden(id int)",
    "SELECT * FROM raayo_migrations.versions",
    "CREATE ROLE forbidden",
  ])
    await expect(runtime.query(sql)).rejects.toMatchObject({ code: "42501" });
  const acl = async () =>
    (
      await owner.query(
        "SELECT relacl::text FROM pg_class WHERE oid='raayo.profiles'::regclass",
      )
    ).rows;
  const before = await acl();
  // PostgreSQL GRANT can warn and do nothing rather than throw when no grant
  // option is held. Verify the actual ACL, not just the statement return code.
  await runtime.query("GRANT ALL ON raayo.profiles TO PUBLIC");
  expect(await acl()).toEqual(before);
  const privileges = await runtime.query(
    "SELECT rolsuper,rolbypassrls,rolcreaterole,rolcreatedb FROM pg_roles WHERE rolname=current_user",
  );
  expect(privileges.rows[0]).toEqual({
    rolsuper: false,
    rolbypassrls: false,
    rolcreaterole: false,
    rolcreatedb: false,
  });
  expect(
    (
      await owner.query(
        "SELECT relrowsecurity,pg_get_userbyid(relowner)=current_user AS owned FROM pg_class WHERE oid='raayo.profiles'::regclass",
      )
    ).rows[0],
  ).toEqual({ relrowsecurity: true, owned: true });
});
it("refuses privileged identity connections rather than silently bypassing RLS", async () => {
  const user = await createUser();
  await expect(
    ownProfile(owner, {
      issuer: provider.issuer,
      subject: user.subject,
      sessionId: randomUUID(),
    }),
  ).rejects.toMatchObject({ status: 503, code: "DATABASE_ROLE_UNSAFE" });
  const misconfigured = await buildApp(
    loadConfig({
      ...database.env,
      ...provider.env,
      DATABASE_URL: database.env.MIGRATION_DATABASE_URL,
    }),
  );
  try {
    const response = await misconfigured.inject({
      url: "/api/v1/me",
      headers: headers(user.token),
    });
    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe("DATABASE_ROLE_UNSAFE");
  } finally {
    await misconfigured.close();
  }
});
it("keeps provider mapping unique and immutable and retains deletion tombstones", async () => {
  const { subject, profile } = await createUser();
  await expect(
    owner.query(
      "INSERT INTO raayo.profiles(provider_issuer,provider_user_id) VALUES($1,$2)",
      [provider.issuer, subject],
    ),
  ).rejects.toMatchObject({ code: "23505" });
  await expect(
    owner.query("UPDATE raayo.profiles SET provider_user_id=$1 WHERE id=$2", [
      randomUUID(),
      profile.id,
    ]),
  ).rejects.toMatchObject({ code: "23514" });
  await expect(
    owner.query("DELETE FROM raayo.profiles WHERE id=$1", [profile.id]),
  ).rejects.toMatchObject({ code: "23514" });
  await owner.query(
    "UPDATE raayo.profiles SET account_status='DELETED' WHERE id=$1",
    [profile.id],
  );
  await expect(
    owner.query(
      "UPDATE raayo.profiles SET account_status='ACTIVE' WHERE id=$1",
      [profile.id],
    ),
  ).rejects.toMatchObject({ code: "23514" });
});
it("adds validated application-profile FKs to all four creator/actor columns", async () => {
  const result = await owner.query(
    "SELECT conname,convalidated FROM pg_constraint WHERE confrelid='raayo.profiles'::regclass AND conrelid IN ('raayo.markets'::regclass,'raayo.market_rule_versions'::regclass,'raayo.market_status_history'::regclass,'raayo.catalog_publication_history'::regclass) ORDER BY conname",
  );
  expect(result.rows).toEqual(
    [
      "catalog_publication_history_actor_id_fkey",
      "history_actor_fk",
      "markets_actor_fk",
      "markets_creator_fk",
      "rules_creator_fk",
    ].map((conname) => ({ conname, convalidated: true })),
  );
  const e = randomUUID();
  await owner.query(
    "INSERT INTO raayo.events(id,slug,title) VALUES($1,$2,'Identity FK test')",
    [e, `test-${e}`],
  );
  await expect(
    owner.query(
      "INSERT INTO raayo.markets(slug,event_id,question,market_type,creator_id) VALUES($1,$2,'Test?','binary',$3)",
      [`test-${randomUUID()}`, e, randomUUID()],
    ),
  ).rejects.toMatchObject({ code: "23503" });
});
it("upgrades populated Phase 2 data and recovers from invalid legacy references without rewriting history", async () => {
  const isolated = await disposableDatabase();
  const dir = await mkdtemp(join(tmpdir(), "raayo-identity-upgrade-"));
  const db = new pg.Client({
    connectionString: isolated.env.MIGRATION_DATABASE_URL,
  });
  try {
    for (const name of [
      "1781800000000_foundation.sql",
      "1792281600000_catalog.sql",
    ])
      await cp(
        fileURLToPath(new URL(`../migrations/${name}`, import.meta.url)),
        join(dir, name),
      );
    expect(await migrate(isolated.env, dir)).toHaveLength(2);
    await seedDevelopment({ ...isolated.env, SEED_DEVELOPMENT: "1" });
    await db.connect();
    const snapshot = async () =>
      (
        await db.query(
          "SELECT id,event_id,question,status,active_rule_version FROM raayo.markets ORDER BY id",
        )
      ).rows;
    const before = await snapshot();
    const id = before[0].id;
    // This synthetic orphan models an unvalidated Phase 2 actor. Migration must
    // stop atomically; it must never invent a profile or erase the reference.
    await db.query("UPDATE raayo.markets SET creator_id=$1 WHERE id=$2", [
      randomUUID(),
      id,
    ]);
    await expect(migrate(isolated.env)).rejects.toMatchObject({
      code: "23503",
    });
    expect(
      (await db.query("SELECT to_regclass('raayo.profiles') AS profiles"))
        .rows[0].profiles,
    ).toBeNull();
    expect(
      (await db.query("SELECT count(*) FROM raayo_migrations.versions")).rows[0]
        .count,
    ).toBe("2");
    expect(
      (await db.query("SELECT creator_id FROM raayo.markets WHERE id=$1", [id]))
        .rows[0].creator_id,
    ).not.toBeNull();
    // Explicit repair of this disposable test fixture only, never production.
    await db.query("UPDATE raayo.markets SET creator_id=NULL WHERE id=$1", [
      id,
    ]);
    expect(await migrate(isolated.env)).toHaveLength(5);
    expect(await migrate(isolated.env)).toHaveLength(0);
    expect(await snapshot()).toEqual(before);
    expect(
      (await db.query("SELECT count(*) FROM raayo.profiles")).rows[0].count,
    ).toBe("0");
    expect(
      (await db.query("SELECT count(*) FROM raayo_migrations.versions")).rows[0]
        .count,
    ).toBe("7");
  } finally {
    await db.end();
    await isolated.close();
    await rm(dir, { recursive: true, force: true });
  }
});
