import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db.js";
import { publicCatalog, listEvents } from "../src/catalog/reads.js";
import { changePublication } from "../src/catalog/publication.js";
import { disposableDatabase } from "../scripts/disposable-database.js";
import { migrate } from "../scripts/migration-runner.js";
import { seedDevelopment } from "../scripts/development-seed.js";
import type { Principal } from "../src/identity/auth.js";

let database: Awaited<ReturnType<typeof disposableDatabase>>;
let app: Awaited<ReturnType<typeof buildApp>>;
let owner: pg.Pool;
let runtime: pg.Pool;
const principal: Principal = {
  issuer: "http://localhost:1234/auth/v1",
  subject: randomUUID(),
  sessionId: randomUUID(),
};
let category: string,
  event: string,
  hiddenCategory: string,
  hiddenEvent: string,
  market: string,
  hiddenMarket: string,
  draft: string;
beforeAll(async () => {
  database = await disposableDatabase();
  expect(await migrate(database.env)).toHaveLength(7);
  const config = loadConfig({ ...database.env, RATE_LIMIT_MAX: "1000" });
  owner = new pg.Pool({
    connectionString: database.env.MIGRATION_DATABASE_URL,
  });
  runtime = createPool(config);
  app = await buildApp(config);
  await owner.query(
    "INSERT INTO raayo.profiles(provider_issuer,provider_user_id,role) VALUES($1,$2,'MODERATOR')",
    [principal.issuer, principal.subject],
  );
  category = await record("category", true);
  hiddenCategory = await record("category");
  event = await record("event", true);
  hiddenEvent = await record("event");
  await owner.query(
    "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2),($3,$2),($1,$4)",
    [category, event, hiddenCategory, hiddenEvent],
  );
  market = await makeMarket(event, true);
  hiddenMarket = await makeMarket(hiddenEvent, true);
  draft = await makeMarket(event, false);
  await seedDevelopment({ ...database.env, SEED_DEVELOPMENT: "1" });
});
afterAll(async () => {
  await app?.close();
  await runtime?.end();
  await owner?.end();
  await database?.close();
});
async function publish(
  kind: "category" | "event",
  id: string,
  action = "PUBLISH",
  version = 0,
) {
  return changePublication(runtime, principal, {
    recordType: kind,
    recordId: id,
    action,
    expectedVersion: version,
    reason: "Synthetic catalog visibility test",
  });
}
async function record(kind: "category" | "event", published = false) {
  const id = randomUUID();
  await owner.query(
    `INSERT INTO raayo.${kind === "category" ? "categories" : "events"}(id,slug,${kind === "category" ? "name" : "title"}) VALUES($1,$2,'Same label')`,
    [id, `test-${id}`],
  );
  if (published) await publish(kind, id);
  return id;
}
async function makeMarket(eventId: string, published: boolean) {
  const id = randomUUID();
  const c = await owner.connect();
  try {
    await c.query("BEGIN");
    await c.query(
      "INSERT INTO raayo.markets(id,slug,event_id,question,market_type) VALUES($1,$2,$3,'Synthetic question?','binary')",
      [id, `test-${id}`, eventId],
    );
    await c.query(
      "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,'yes','Yes',0),($1,'no','No',1)",
      [id],
    );
    if (published) {
      await c.query(
        "INSERT INTO raayo.market_rule_versions(market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy) VALUES($1,1,'Synthetic criterion','2099-01-02Z','Asia/Kolkata','No determination','Cancel','Postpone','Void')",
        [id],
      );
      await c.query(
        "INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES($1,1,'Synthetic authority','https://example.invalid/test')",
        [id],
      );
      await c.query(
        "UPDATE raayo.markets SET active_rule_version=1,opens_at='2020-01-01Z',locks_at='2099-01-01Z',resolution_deadline='2099-01-02Z',status='PENDING_REVIEW' WHERE id=$1",
        [id],
      );
      await c.query("UPDATE raayo.markets SET status='LIVE' WHERE id=$1", [id]);
    }
    await c.query("COMMIT");
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
  return id;
}
it("exposes only independently published production records, including through relationships", async () => {
  for (const [kind, id] of [
    ["categories", category],
    ["events", event],
    ["markets", market],
  ]) {
    const response = await app.inject(`/api/v1/${kind}`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().items.map((r: { id: string }) => r.id)).toEqual([
      id,
    ]);
    expect(response.json().nextCursor).toBeNull();
    expect(response.body).not.toMatch(
      /fixture|provenance|publication_reason|creator|actor|status_note/,
    );
  }
  const detail = await app.inject(`/api/v1/events/test-${event}`);
  expect(detail.json().categories.map((r: { id: string }) => r.id)).toEqual([
    category,
  ]);
  expect(
    (await app.inject(`/api/v1/events?category=test-${hiddenCategory}`)).json()
      .items,
  ).toEqual([]);
  expect(
    (await app.inject(`/api/v1/markets?event=test-${hiddenEvent}`)).json()
      .items,
  ).toEqual([]);
  expect(
    (await app.inject(`/api/v1/markets?category=test-${category}`)).json()
      .items,
  ).toHaveLength(1);
});
it("returns explicit outcomes, rules/sources and only book-derived probabilities", async () => {
  const response = await app.inject(`/api/v1/markets/test-${market}`);
  expect(response.statusCode, response.body).toBe(200);
  expect(
    response.json().outcomes.map((r: { identifier: string }) => r.identifier),
  ).toEqual(["yes", "no"]);
  expect(response.json().rules.criteria).toBe("Synthetic criterion");
  expect(response.json().sources).toEqual([
    {
      authority: "Synthetic authority",
      url: "https://example.invalid/test",
      primary: true,
    },
  ]);
  // Probabilities come only from the opened LMSR book (uniform at launch).
  expect(response.json().book).toMatchObject({
    model: "LMSR_V1",
    volume: 0,
    tradeCount: 0,
  });
  expect(
    response.json().outcomes.map((r: { probability: number }) => r.probability),
  ).toEqual([0.5, 0.5]);
  expect(response.json().resolution).toBeNull();
  expect(response.body).not.toMatch(
    /balance|created_by|change_reason|creator|actor|subsidy|quantity/,
  );
});
it.each(["categories", "events", "markets"])(
  "makes hidden and nonexistent %s indistinguishable",
  async (kind) => {
    const id =
      kind === "categories"
        ? hiddenCategory
        : kind === "events"
          ? hiddenEvent
          : hiddenMarket;
    for (const target of [
      id,
      randomUUID(),
      ...(kind === "markets" ? [draft] : []),
    ]) {
      const response = await app.inject(`/api/v1/${kind}/test-${target}`);
      expect(response.statusCode).toBe(404);
      expect(response.json().error.code).toBe("NOT_FOUND");
    }
  },
);
it.each([
  "?limit=0",
  "?limit=51",
  "?limit=1.5",
  "?after=invalid",
  "?sort=id",
  "?category=x%27%20OR%201=1",
  "?limit=1&limit=2",
])("rejects malformed filters without leaking internals: %s", async (query) => {
  const response = await app.inject(`/api/v1/events${query}`);
  expect(response.statusCode).toBe(400);
  expect(response.body).not.toMatch(/SELECT|postgres|stack/);
});
it("treats SQL-like search as literal text and returns a predictable empty page", async () => {
  const response = await app.inject("/api/v1/markets?q=%27%20OR%201%3D1--");
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ items: [], nextCursor: null });
});
it("paginates tied labels by immutable unique IDs without duplicates, including empty boundaries", async () => {
  const added = await Promise.all([
    record("category", true),
    record("category", true),
  ]);
  const expected = [category, ...added].sort();
  const seen: string[] = [];
  let cursor: string | null = null;
  do {
    const url: string = `/api/v1/categories?limit=1${cursor ? `&after=${cursor}` : ""}`;
    const response = await app.inject(url);
    expect(response.statusCode).toBe(200);
    seen.push(...response.json().items.map((r: { id: string }) => r.id));
    cursor = response.json().nextCursor;
  } while (cursor);
  expect(seen).toEqual(expected);
  expect(
    (await app.inject(`/api/v1/categories?after=${expected.at(-1)}`)).json(),
  ).toEqual({ items: [], nextCursor: null });
  expect(
    (await app.inject("/api/v1/categories?limit=50")).json().items,
  ).toHaveLength(3);
});
it("enforces public visibility and private-column/write permissions through the actual runtime role", async () => {
  expect(
    (await runtime.query("SELECT id FROM raayo.markets")).rows.map((r) => r.id),
  ).toEqual([market]);
  expect(
    (
      await runtime.query(
        "SELECT id FROM raayo.market_outcomes WHERE market_id=$1",
        [hiddenMarket],
      )
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await runtime.query(
        "SELECT criteria FROM raayo.market_rule_versions WHERE market_id=$1",
        [hiddenMarket],
      )
    ).rowCount,
  ).toBe(0);
  for (const sql of [
    "SELECT publication_reason FROM raayo.events",
    "SELECT status_note FROM raayo.events",
    "SELECT creator_id FROM raayo.markets",
    "SELECT created_by FROM raayo.market_rule_versions",
    "SELECT * FROM raayo.catalog_publication_history",
    "UPDATE raayo.markets SET status='LIVE'",
    "DELETE FROM raayo.category_events",
    "ALTER TABLE raayo.markets DISABLE ROW LEVEL SECURITY",
  ])
    await expect(runtime.query(sql)).rejects.toMatchObject({ code: "42501" });
  await expect(
    publicCatalog(owner, (c) => listEvents(c, { limit: 20 })),
  ).rejects.toMatchObject({ code: "DATABASE_ROLE_UNSAFE" });
});
it("clears pooled identity context for public reads even if a connection had reviewer claims", async () => {
  const config = loadConfig({ ...database.env, DATABASE_POOL_MAX: "1" });
  const pool = createPool(config);
  try {
    await pool.query(
      "SELECT set_config('raayo.identity_issuer',$1,false),set_config('raayo.identity_subject',$2,false)",
      [principal.issuer, principal.subject],
    );
    const rows = await publicCatalog(pool, (c) => listEvents(c, { limit: 50 }));
    expect(rows.items.map((r) => r.id)).toEqual([event]);
  } finally {
    await pool.end();
  }
});
it("withdrawal hides dependent projections on the next request, not unrelated published records", async () => {
  await publish("category", category, "WITHDRAW", 1);
  expect(
    (await app.inject(`/api/v1/categories/test-${category}`)).statusCode,
  ).toBe(404);
  expect(
    (await app.inject(`/api/v1/events/test-${event}`)).json().categories,
  ).toEqual([]);
  expect((await app.inject(`/api/v1/markets/test-${market}`)).statusCode).toBe(
    200,
  );
  await publicCatalog(runtime, async (c) => {
    expect(
      (await listEvents(c, { limit: 50 })).items.map((r) => r.id),
    ).toContain(event);
    await publish("event", event, "WITHDRAW", 1);
    // In-flight response observes one snapshot; the next request must hide it.
    expect(
      (await listEvents(c, { limit: 50 })).items.map((r) => r.id),
    ).toContain(event);
  });
  expect((await app.inject(`/api/v1/events/test-${event}`)).statusCode).toBe(
    404,
  );
  expect((await app.inject(`/api/v1/markets/test-${market}`)).statusCode).toBe(
    404,
  );
  expect(
    (
      await runtime.query(
        "SELECT id FROM raayo.market_outcomes WHERE market_id=$1",
        [market],
      )
    ).rowCount,
  ).toBe(0);
  await publish("event", event, "PUBLISH", 2);
  expect((await app.inject(`/api/v1/markets/test-${market}`)).statusCode).toBe(
    200,
  );
  expect(
    (await app.inject(`/api/v1/categories/test-${category}`)).statusCode,
  ).toBe(404);
});
it("fails migration atomically on populated data, recovers, replays, and preserves fixture privacy", async () => {
  const isolated = await disposableDatabase();
  const dir = await mkdtemp(join(tmpdir(), "raayo-reads-upgrade-"));
  const db = new pg.Client({
    connectionString: isolated.env.MIGRATION_DATABASE_URL,
  });
  try {
    for (const name of [
      "1781800000000_foundation.sql",
      "1792281600000_catalog.sql",
      "1792368000000_identity.sql",
      "1792454400000_publication.sql",
    ])
      await cp(
        fileURLToPath(new URL(`../migrations/${name}`, import.meta.url)),
        join(dir, name),
      );
    expect(await migrate(isolated.env, dir)).toHaveLength(4);
    await seedDevelopment({ ...isolated.env, SEED_DEVELOPMENT: "1" });
    await db.connect();
    const before = (
      await db.query(
        "SELECT to_jsonb(c) AS row FROM raayo.categories c ORDER BY id",
      )
    ).rows;
    await db.query(
      "CREATE INDEX categories_public_id_idx ON raayo.categories(name)",
    );
    await expect(migrate(isolated.env)).rejects.toMatchObject({
      code: "42P07",
    });
    expect(
      (await db.query("SELECT count(*) FROM raayo_migrations.versions")).rows[0]
        .count,
    ).toBe("4");
    expect(
      (
        await db.query(
          "SELECT count(*) FROM pg_policies WHERE policyname='category_public_read'",
        )
      ).rows[0].count,
    ).toBe("0");
    await db.query("DROP INDEX raayo.categories_public_id_idx");
    expect(await migrate(isolated.env)).toHaveLength(3);
    expect(await migrate(isolated.env)).toHaveLength(0);
    expect(
      (
        await db.query(
          "SELECT to_jsonb(c) AS row FROM raayo.categories c ORDER BY id",
        )
      ).rows,
    ).toEqual(before);
    const api = await buildApp(loadConfig(isolated.env));
    try {
      for (const kind of ["categories", "events", "markets"])
        expect((await api.inject(`/api/v1/${kind}`)).json()).toEqual({
          items: [],
          nextCursor: null,
        });
      expect((await api.inject("/health/ready")).statusCode).toBe(200);
    } finally {
      await api.close();
    }
  } finally {
    await db.end();
    await isolated.close();
    await rm(dir, { recursive: true, force: true });
  }
});
