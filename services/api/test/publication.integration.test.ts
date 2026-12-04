import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db.js";
import { createAuthenticator } from "../src/identity/auth.js";
import {
  authenticationHook,
  trustedPrincipal,
} from "../src/identity/routes.js";
import { changePublication } from "../src/catalog/publication.js";
import { disposableDatabase } from "../scripts/disposable-database.js";
import { migrate } from "../scripts/migration-runner.js";
import { seedDevelopment } from "../scripts/development-seed.js";
import { controlledIdentity } from "./identity-provider.js";

let database: Awaited<ReturnType<typeof disposableDatabase>>;
let provider: Awaited<ReturnType<typeof controlledIdentity>>;
let app: Awaited<ReturnType<typeof buildApp>>;
let owner: pg.Pool;
let runtime: pg.Pool;
type Kind = "category" | "event";
type Actor = { subject: string; token: string; id: string };
let reviewer: Actor;
beforeAll(async () => {
  database = await disposableDatabase();
  expect(await migrate(database.env)).toHaveLength(7);
  provider = await controlledIdentity();
  const config = loadConfig({
    ...database.env,
    ...provider.env,
    DATABASE_TIMEOUT_MS: "3000",
    RATE_LIMIT_MAX: "1000",
  });
  owner = new pg.Pool({
    connectionString: database.env.MIGRATION_DATABASE_URL,
  });
  runtime = createPool(config);
  app = await buildApp(config);
  // This route exists only in tests; production does not register a write API.
  app.post(
    "/test-publication",
    { onRequest: authenticationHook(createAuthenticator(config)) },
    (req) => changePublication(runtime, trustedPrincipal(req), req.body),
  );
  reviewer = await actor("MODERATOR");
});
afterAll(async () => {
  await app?.close();
  await runtime?.end();
  await owner?.end();
  await provider?.close();
  await database?.close();
});
async function actor(role = "USER") {
  const subject = randomUUID();
  const token = await provider.issue(subject, {
    app_metadata: { role: "ADMIN" },
    user_metadata: { role: "ADMIN" },
  });
  const response = await app.inject({
    url: "/api/v1/me",
    headers: { authorization: `Bearer ${token}` },
  });
  expect(response.statusCode).toBe(200);
  const id = response.json().id as string;
  if (role !== "USER")
    await owner.query("UPDATE raayo.profiles SET role=$1 WHERE id=$2", [
      role,
      id,
    ]);
  return { subject, token, id };
}
async function record(kind: Kind, fixture = false) {
  const id = randomUUID();
  const table = kind === "category" ? "categories" : "events";
  const label = kind === "category" ? "name" : "title";
  await owner.query(
    `INSERT INTO raayo.${table}(id,slug,${label},provenance,fixture_key) VALUES($1,$2,'Publication test',$3,$4)`,
    [
      id,
      `test-${id}`,
      fixture ? "development_fixture" : "production",
      fixture ? `test-${id}` : null,
    ],
  );
  return id;
}
function command(
  kind: Kind,
  id: string,
  action = "PUBLISH",
  expectedVersion = 0,
) {
  return {
    recordType: kind,
    recordId: id,
    action,
    expectedVersion,
    reason: "Reviewed source and editorial suitability",
  };
}
async function send(user: Actor, payload: unknown) {
  return app.inject({
    method: "POST",
    url: "/test-publication",
    headers: { authorization: `Bearer ${user.token}` },
    payload: payload as object,
  });
}
async function state(kind: Kind, id: string) {
  return (
    await owner.query(
      `SELECT publication_state AS state,publication_version AS version FROM raayo.${kind === "category" ? "categories" : "events"} WHERE id=$1`,
      [id],
    )
  ).rows[0];
}
async function history(id: string) {
  return (
    await owner.query(
      "SELECT * FROM raayo.catalog_publication_history WHERE record_id=$1 ORDER BY version",
      [id],
    )
  ).rows;
}
async function asIdentity<T>(
  user: Actor,
  fn: (client: pg.PoolClient) => Promise<T>,
) {
  const client = await runtime.connect();
  await client.query("BEGIN");
  try {
    await client.query(
      "SELECT set_config('raayo.identity_issuer',$1,true),set_config('raayo.identity_subject',$2,true)",
      [provider.issuer, user.subject],
    );
    return await fn(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}

it.each(["category", "event"] as const)(
  "defaults every new %s to private and rejects insert-time publication",
  async (kind) => {
    const table = kind === "category" ? "categories" : "events";
    const label = kind === "category" ? "name" : "title";
    for (const fixture of [false, true]) {
      const id = await record(kind, fixture);
      expect(await state(kind, id)).toEqual({ state: "PRIVATE", version: "0" });
      expect(await history(id)).toHaveLength(0);
    }
    await expect(
      owner.query(
        `INSERT INTO raayo.${table}(slug,${label},publication_state) VALUES($1,'Forbidden','PUBLISHED')`,
        [`test-${randomUUID()}`],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      runtime.query(
        `INSERT INTO raayo.${table}(slug,${label}) VALUES($1,'Forbidden')`,
        [`test-${randomUUID()}`],
      ),
    ).rejects.toMatchObject({ code: "42501" });
  },
);
it.each(["category", "event"] as const)(
  "publishes, withdraws and explicitly republishes a %s with exact audit linkage",
  async (kind) => {
    const id = await record(kind);
    for (const [version, action, target] of [
      [0, "PUBLISH", "PUBLISHED"],
      [1, "WITHDRAW", "WITHDRAWN"],
      [2, "PUBLISH", "PUBLISHED"],
    ] as const) {
      const result = await send(reviewer, command(kind, id, action, version));
      expect(result.statusCode, result.body).toBe(200);
      expect(result.json()).toEqual({
        recordType: kind,
        recordId: id,
        state: target,
        version: version + 1,
      });
    }
    const rows = await history(id);
    // Old retries remain stale even after a later withdrawal/re-publication cycle.
    expect((await send(reviewer, command(kind, id))).statusCode).toBe(409);
    expect(
      rows.map((r) => [
        r.action,
        r.from_state,
        r.to_state,
        r.version,
        r.actor_id,
        r.record_type,
      ]),
    ).toEqual([
      ["PUBLISH", "PRIVATE", "PUBLISHED", "1", reviewer.id, kind],
      ["WITHDRAW", "PUBLISHED", "WITHDRAWN", "2", reviewer.id, kind],
      ["PUBLISH", "WITHDRAWN", "PUBLISHED", "3", reviewer.id, kind],
    ]);
    expect(
      rows.every(
        (r) =>
          r.created_at instanceof Date && r.reason === command(kind, id).reason,
      ),
    ).toBe(true);
  },
);
it("also permits an active ADMIN without trusting token role claims", async () => {
  const admin = await actor("ADMIN");
  expect(
    (await send(admin, command("event", await record("event")))).statusCode,
  ).toBe(200);
});
it("keeps a fresh development seed private on every repeat", async () => {
  for (let attempt = 0; attempt < 2; attempt++) {
    await seedDevelopment({ ...database.env, SEED_DEVELOPMENT: "1" });
    for (const table of ["categories", "events"]) {
      const rows = (
        await owner.query(
          `SELECT publication_state,publication_version FROM raayo.${table} WHERE fixture_key NOT LIKE 'test-%' AND provenance='development_fixture'`,
        )
      ).rows;
      expect(rows).toHaveLength(table === "categories" ? 23 : 4);
      expect(
        rows.every(
          (r) =>
            r.publication_state === "PRIVATE" && r.publication_version === "0",
        ),
      ).toBe(true);
    }
  }
});
it("cannot withdraw a published record after reviewer capability is removed", async () => {
  const user = await actor("MODERATOR");
  const id = await record("event");
  expect((await send(user, command("event", id))).statusCode).toBe(200);
  await owner.query("UPDATE raayo.profiles SET role='USER' WHERE id=$1", [
    user.id,
  ]);
  expect(
    (await send(user, command("event", id, "WITHDRAW", 1))).statusCode,
  ).toBe(403);
  await asIdentity(user, async (c) => {
    expect(
      (
        await c.query(
          "UPDATE raayo.events SET publication_state='WITHDRAWN',publication_reason='Forbidden' WHERE id=$1 RETURNING id",
          [id],
        )
      ).rows,
    ).toHaveLength(0);
  });
  expect(await state("event", id)).toEqual({
    state: "PUBLISHED",
    version: "1",
  });
  expect(await history(id)).toHaveLength(1);
});
it("keeps the audit helper trigger-only and rejects owner history mutations with guards intact", async () => {
  expect(
    (
      await runtime.query(
        "SELECT has_function_privilege(current_user,'raayo.audit_catalog_publication()','EXECUTE') AS allowed",
      )
    ).rows[0].allowed,
  ).toBe(false);
  const functionRow = (
    await owner.query(
      "SELECT prosecdef,proconfig FROM pg_proc WHERE oid='raayo.audit_catalog_publication()'::regprocedure",
    )
  ).rows[0];
  expect(functionRow.prosecdef).toBe(true);
  expect(functionRow.proconfig).toContain(
    "search_path=pg_catalog, raayo, pg_temp",
  );
  const id = await record("event");
  expect((await send(reviewer, command("event", id))).statusCode).toBe(200);
  for (const query of [
    "UPDATE raayo.catalog_publication_history SET reason='Tampered' WHERE record_id=$1",
    "DELETE FROM raayo.catalog_publication_history WHERE record_id=$1",
  ])
    await expect(owner.query(query, [id])).rejects.toMatchObject({
      code: "23514",
    });
  await expect(
    owner.query("TRUNCATE raayo.catalog_publication_history"),
  ).rejects.toMatchObject({ code: "23514" });
  expect(await history(id)).toHaveLength(1);
});
it("registers public catalog reads without exposing the test-only publication route", async () => {
  const production = await buildApp(
    loadConfig({ ...database.env, ...provider.env }),
  );
  try {
    for (const url of ["/api/v1/publications", "/test-publication"])
      expect((await production.inject(url)).statusCode).toBe(404);
    for (const url of ["/api/v1/categories", "/api/v1/events"])
      expect((await production.inject(url)).statusCode).toBe(200);
    expect(
      (
        await production.inject({
          method: "POST",
          url: "/api/v1/publications",
          payload: {},
        })
      ).statusCode,
    ).toBe(404);
  } finally {
    await production.close();
  }
});
it.each(["USER", "DISABLED", "DELETED", "missing"])(
  "denies %s profiles without audit or mutation",
  async (mode) => {
    const user =
      mode === "missing"
        ? { subject: randomUUID(), token: "", id: randomUUID() }
        : await actor(mode === "USER" ? "USER" : "MODERATOR");
    if (mode === "missing") user.token = await provider.issue(user.subject);
    if (mode === "DISABLED" || mode === "DELETED")
      await owner.query(
        "UPDATE raayo.profiles SET account_status=$1 WHERE id=$2",
        [mode, user.id],
      );
    const id = await record("event");
    for (const action of ["PUBLISH", "WITHDRAW"])
      expect((await send(user, command("event", id, action))).statusCode).toBe(
        403,
      );
    expect(await state("event", id)).toEqual({
      state: "PRIVATE",
      version: "0",
    });
    expect(await history(id)).toHaveLength(0);
  },
);
it("denies unauthenticated credentials and revoked provider eligibility", async () => {
  const id = await record("event");
  expect(
    (
      await app.inject({
        method: "POST",
        url: "/test-publication",
        payload: command("event", id),
      })
    ).statusCode,
  ).toBe(401);
  const user = await actor("ADMIN");
  provider.users.delete(user.subject);
  expect((await send(user, command("event", id))).statusCode).toBe(401);
  expect(await history(id)).toHaveLength(0);
});
it("rejects protected claims and SQL input without leaking internals", async () => {
  const id = await record("event");
  for (const patch of [
    { actorId: reviewer.id },
    { role: "ADMIN" },
    { recordType: "events;DROP TABLE raayo.events;--" },
    { recordId: "invalid" },
    { reason: " " },
  ]) {
    const response = await send(reviewer, {
      ...command("event", id),
      ...patch,
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).not.toMatch(
      /SELECT|UPDATE|postgres|stack|DROP TABLE/,
    );
  }
  expect(await history(id)).toHaveLength(0);
});
it.each(["category", "event"] as const)(
  "never publishes %s fixtures even through a reviewer",
  async (kind) => {
    const id = await record(kind, true);
    expect((await send(reviewer, command(kind, id))).statusCode).toBe(409);
    expect(await state(kind, id)).toEqual({ state: "PRIVATE", version: "0" });
    expect(await history(id)).toHaveLength(0);
  },
);
it("rejects invalid, missing and repeated transitions without duplicate history", async () => {
  const id = await record("event");
  expect(
    (await send(reviewer, command("event", id, "WITHDRAW"))).statusCode,
  ).toBe(409);
  expect(
    (await send(reviewer, command("event", randomUUID()))).statusCode,
  ).toBe(409);
  expect((await send(reviewer, command("event", id))).statusCode).toBe(200);
  for (const version of [0, 1])
    expect(
      (await send(reviewer, command("event", id, "PUBLISH", version)))
        .statusCode,
    ).toBe(409);
  expect(await history(id)).toHaveLength(1);
});
it("serializes simultaneous repeated commands: one success, seven conflicts", async () => {
  const id = await record("event");
  const results = await Promise.all(
    Array.from({ length: 8 }, () => send(reviewer, command("event", id))),
  );
  expect(results.filter((r) => r.statusCode === 200)).toHaveLength(1);
  expect(results.filter((r) => r.statusCode === 409)).toHaveLength(7);
  expect(await history(id)).toHaveLength(1);
});
it("keeps related category/event/market states independent", async () => {
  const category = await record("category");
  const event = await record("event");
  await owner.query(
    "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2)",
    [category, event],
  );
  const c = await owner.connect();
  const market = randomUUID();
  try {
    await c.query("BEGIN");
    await c.query(
      "INSERT INTO raayo.markets(id,slug,event_id,question,market_type) VALUES($1,$2,$3,'Test?','binary')",
      [market, `test-${market}`, event],
    );
    await c.query(
      "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,'yes','Yes',0),($1,'no','No',1)",
      [market],
    );
    await c.query("COMMIT");
  } finally {
    c.release();
  }
  expect((await send(reviewer, command("event", event))).statusCode).toBe(200);
  expect(await state("category", category)).toEqual({
    state: "PRIVATE",
    version: "0",
  });
  expect((await send(reviewer, command("category", category))).statusCode).toBe(
    200,
  );
  expect(
    (await send(reviewer, command("event", event, "WITHDRAW", 1))).statusCode,
  ).toBe(200);
  expect(await state("category", category)).toEqual({
    state: "PUBLISHED",
    version: "1",
  });
  expect(
    (await owner.query("SELECT status FROM raayo.events WHERE id=$1", [event]))
      .rows[0].status,
  ).toBe("unknown");
  expect(
    (
      await owner.query(
        "SELECT status,published_at FROM raayo.markets WHERE id=$1",
        [market],
      )
    ).rows[0],
  ).toEqual({ status: "DRAFT", published_at: null });
});
it("enforces reviewer RLS without application checks or pooled identity leakage", async () => {
  const id = await record("event");
  const user = await actor();
  expect(
    (await runtime.query("SELECT id FROM raayo.events WHERE id=$1", [id])).rows,
  ).toHaveLength(0);
  await asIdentity(user, async (c) => {
    expect(
      (await c.query("SELECT id FROM raayo.events WHERE id=$1", [id])).rows,
    ).toHaveLength(0);
    expect(
      (
        await c.query(
          "UPDATE raayo.events SET publication_state='PUBLISHED',publication_reason='Forged' WHERE id=$1 RETURNING id",
          [id],
        )
      ).rows,
    ).toHaveLength(0);
  });
  await asIdentity(reviewer, async (c) => {
    expect(
      (
        await c.query(
          "UPDATE raayo.events SET publication_state='PUBLISHED',publication_reason='Reviewed SQL' WHERE id=$1 RETURNING publication_version",
          [id],
        )
      ).rows[0].publication_version,
    ).toBe("1");
  });
  // Helper rolls back: neither state nor its audit may escape the transaction.
  expect(await state("event", id)).toEqual({ state: "PRIVATE", version: "0" });
  expect(await history(id)).toHaveLength(0);
  expect(
    (await runtime.query("SELECT id FROM raayo.events WHERE id=$1", [id])).rows,
  ).toHaveLength(0);
});
it("rejects runtime audit edits, inserts, deletes, truncation, direct trigger calls and protected columns", async () => {
  const id = await record("event");
  for (const sql of [
    "UPDATE raayo.events SET publication_version=10",
    "UPDATE raayo.events SET publication_changed_at=now()",
    "UPDATE raayo.events SET title='Unreviewed'",
    "DELETE FROM raayo.events",
    "TRUNCATE raayo.events",
    "INSERT INTO raayo.catalog_publication_history DEFAULT VALUES",
    "UPDATE raayo.catalog_publication_history SET reason='Edited'",
    "DELETE FROM raayo.catalog_publication_history",
    "TRUNCATE raayo.catalog_publication_history",
    "SELECT * FROM raayo.catalog_publication_history",
    "SELECT raayo.audit_catalog_publication()",
    "ALTER TABLE raayo.events DISABLE ROW LEVEL SECURITY",
  ])
    await expect(
      asIdentity(reviewer, (c) => c.query(sql)),
    ).rejects.toMatchObject({ code: "42501" });
  expect(await history(id)).toHaveLength(0);
});
it("blocks invalid transitions and unauthenticated owner writes in triggers, not only the command service", async () => {
  const id = await record("event");
  await expect(
    owner.query(
      "UPDATE raayo.events SET publication_state='PUBLISHED',publication_reason='No actor' WHERE id=$1",
      [id],
    ),
  ).rejects.toMatchObject({ code: "42501" });
  await expect(
    asIdentity(reviewer, (c) =>
      c.query(
        "UPDATE raayo.events SET publication_state='WITHDRAWN',publication_reason='Invalid' WHERE id=$1",
        [id],
      ),
    ),
  ).rejects.toMatchObject({ code: "23514" });
  await expect(
    owner.query("UPDATE raayo.events SET publication_version=1 WHERE id=$1", [
      id,
    ]),
  ).rejects.toMatchObject({ code: "23514" });
});
it("refuses privileged service pools without silently bypassing RLS", async () => {
  await expect(
    changePublication(
      owner,
      {
        issuer: provider.issuer,
        subject: reviewer.subject,
        sessionId: randomUUID(),
      },
      command("event", await record("event")),
    ),
  ).rejects.toMatchObject({ code: "DATABASE_ROLE_UNSAFE", status: 503 });
});
it("rolls back publication when the audit insertion fails", async () => {
  const id = await record("event");
  // Disposable-only failure injection in an otherwise empty target's audit path.
  await owner.query(
    `ALTER TABLE raayo.catalog_publication_history ADD CONSTRAINT injected_failure CHECK (record_id<>'${id}'::uuid)`,
  );
  try {
    expect((await send(reviewer, command("event", id))).statusCode).toBe(409);
    expect(await state("event", id)).toEqual({
      state: "PRIVATE",
      version: "0",
    });
    expect(await history(id)).toHaveLength(0);
  } finally {
    await owner.query(
      "ALTER TABLE raayo.catalog_publication_history DROP CONSTRAINT injected_failure",
    );
  }
  expect((await send(reviewer, command("event", id))).statusCode).toBe(200);
});
it("serializes role revocation and bounds a blocked target without partial history", async () => {
  const user = await actor("MODERATOR");
  const id = await record("event");
  const c = await owner.connect();
  try {
    await c.query("BEGIN");
    await c.query("UPDATE raayo.profiles SET role='USER' WHERE id=$1", [
      user.id,
    ]);
    const pending = send(user, command("event", id));
    let waiting = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      const locks = await runtime.query(
        "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT role,account_status FROM raayo.profiles%'",
      );
      if (Number(locks.rows[0].count) > 0) {
        waiting = true;
        break;
      }
      await delay(10);
    }
    await c.query("COMMIT");
    expect((await pending).statusCode).toBe(403);
    expect(waiting).toBe(true);
    await c.query("BEGIN");
    await c.query("SELECT id FROM raayo.events WHERE id=$1 FOR UPDATE", [id]);
    const start = performance.now();
    const blocked = await send(reviewer, command("event", id));
    expect(blocked.statusCode).toBe(503);
    expect(performance.now() - start).toBeLessThan(4000);
    expect(blocked.body).not.toMatch(/postgres|SELECT|stack|password/);
  } finally {
    await c.query("ROLLBACK");
    c.release();
  }
  expect(await history(id)).toHaveLength(0);
  expect((await send(reviewer, command("event", id))).statusCode).toBe(200);
});
it("preserves every populated Phase 3 record privately, fails atomically, and recovers/replays", async () => {
  const isolated = await disposableDatabase();
  const dir = await mkdtemp(join(tmpdir(), "raayo-publication-upgrade-"));
  const c = new pg.Client({
    connectionString: isolated.env.MIGRATION_DATABASE_URL,
  });
  try {
    for (const name of [
      "1781800000000_foundation.sql",
      "1792281600000_catalog.sql",
      "1792368000000_identity.sql",
    ])
      await cp(
        fileURLToPath(new URL(`../migrations/${name}`, import.meta.url)),
        join(dir, name),
      );
    expect(await migrate(isolated.env, dir)).toHaveLength(3);
    await seedDevelopment({ ...isolated.env, SEED_DEVELOPMENT: "1" });
    await c.connect();
    await c.query(
      "INSERT INTO raayo.categories(slug,name) VALUES('production-test','Unreviewed production')",
    );
    await c.query(
      "INSERT INTO raayo.events(slug,title,status) VALUES('production-test','Unreviewed production','completed')",
    );
    const eventId = (
      await c.query("SELECT id FROM raayo.events WHERE slug='production-test'")
    ).rows[0].id;
    const categoryId = (
      await c.query(
        "SELECT id FROM raayo.categories WHERE slug='production-test'",
      )
    ).rows[0].id;
    await c.query(
      "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2)",
      [categoryId, eventId],
    );
    // A published child must not backfill approval onto either parent.
    const marketId = randomUUID();
    await c.query("BEGIN");
    await c.query(
      "INSERT INTO raayo.markets(id,slug,event_id,question,market_type) VALUES($1,'published-upgrade-test',$2,'Synthetic upgrade test?','binary')",
      [marketId, eventId],
    );
    await c.query(
      "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,'yes','Yes',0),($1,'no','No',1)",
      [marketId],
    );
    await c.query(
      "INSERT INTO raayo.market_rule_versions(market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy) VALUES($1,1,'Synthetic criterion','2099-01-02Z','Asia/Kolkata','Synthetic ambiguity','Synthetic cancellation','Synthetic postponement','Synthetic void')",
      [marketId],
    );
    await c.query(
      "INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES($1,1,'Synthetic authority','https://example.invalid/test')",
      [marketId],
    );
    await c.query(
      "UPDATE raayo.markets SET active_rule_version=1,opens_at='2020-01-01Z',locks_at='2099-01-01Z',resolution_deadline='2099-01-02Z',status='PENDING_REVIEW' WHERE id=$1",
      [marketId],
    );
    await c.query("UPDATE raayo.markets SET status='LIVE' WHERE id=$1", [
      marketId,
    ]);
    await c.query("COMMIT");
    const marketSnapshot = (
      await c.query("SELECT * FROM raayo.markets ORDER BY id")
    ).rows;
    const snapshot = async () =>
      (
        await c.query(`SELECT * FROM (SELECT 'category' AS kind,to_jsonb(c)-ARRAY['publication_state','publication_version','publication_reason','publication_changed_at'] AS data FROM raayo.categories c
      UNION ALL SELECT 'event',to_jsonb(e)-ARRAY['publication_state','publication_version','publication_reason','publication_changed_at'] FROM raayo.events e) records ORDER BY kind,data->>'id'`)
      ).rows;
    const before = await snapshot();
    // Collision after ALTER TABLE exercises rollback of the actual new migration.
    await c.query(
      "CREATE TABLE raayo.catalog_publication_history(collision int)",
    );
    await expect(migrate(isolated.env)).rejects.toMatchObject({
      code: "42P07",
    });
    expect(
      (await c.query("SELECT count(*) FROM raayo_migrations.versions")).rows[0]
        .count,
    ).toBe("3");
    expect(
      (
        await c.query(
          "SELECT count(*) FROM information_schema.columns WHERE table_schema='raayo' AND column_name='publication_state'",
        )
      ).rows[0].count,
    ).toBe("0");
    expect(await snapshot()).toEqual(before);
    await c.query("DROP TABLE raayo.catalog_publication_history");
    expect(await migrate(isolated.env)).toHaveLength(4);
    expect(await migrate(isolated.env)).toHaveLength(0);
    expect(await snapshot()).toEqual(before);
    expect(
      (await c.query("SELECT * FROM raayo.markets ORDER BY id")).rows,
    ).toEqual(marketSnapshot);
    expect(
      (
        await c.query("SELECT name FROM raayo_migrations.versions ORDER BY id")
      ).rows.map((r) => r.name),
    ).toEqual([
      "1781800000000_foundation",
      "1792281600000_catalog",
      "1792368000000_identity",
      "1792454400000_publication",
      "1792540800000_catalog_reads",
      "1792627200000_trading",
      "1792713600000_price_history",
    ]);
    for (const table of ["categories", "events"]) {
      const rows = (
        await c.query(
          `SELECT publication_state,publication_version FROM raayo.${table}`,
        )
      ).rows;
      expect(rows.length).toBe(table === "categories" ? 24 : 5);
      expect(
        rows.every(
          (r) =>
            r.publication_state === "PRIVATE" && r.publication_version === "0",
        ),
      ).toBe(true);
    }
    expect(
      (await c.query("SELECT count(*) FROM raayo.catalog_publication_history"))
        .rows[0].count,
    ).toBe("0");
    await seedDevelopment({ ...isolated.env, SEED_DEVELOPMENT: "1" });
    expect(await snapshot()).toEqual(before);
  } finally {
    await c.end();
    await isolated.close();
    await rm(dir, { recursive: true, force: true });
  }
});
