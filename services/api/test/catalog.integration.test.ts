import { randomUUID } from "node:crypto";
import { mkdtemp, cp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { disposableDatabase } from "../scripts/disposable-database.js";
import { migrate } from "../scripts/migration-runner.js";
import { seedDevelopment } from "../scripts/development-seed.js";
import { fixtureId, loadInventory } from "../scripts/fixture-inventory.js";
import { transitionMarket } from "../src/markets/lifecycle.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";

let database: Awaited<ReturnType<typeof disposableDatabase>>;
let pool: pg.Pool;
beforeAll(async () => {
  database = await disposableDatabase();
  expect(await migrate(database.env)).toHaveLength(7);
  pool = new pg.Pool({
    connectionString: database.env.MIGRATION_DATABASE_URL,
    max: 4,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000,
  });
});
afterAll(async () => {
  await pool?.end();
  await database?.close();
});
async function transaction<T>(
  action: (c: pg.PoolClient) => Promise<T>,
  commit = false,
) {
  const c = await pool.connect();
  await c.query("BEGIN");
  try {
    const result = await action(c);
    await c.query("SET CONSTRAINTS ALL IMMEDIATE");
    if (commit) await c.query("COMMIT");
    return result;
  } finally {
    await c.query("ROLLBACK");
    c.release();
  }
}
async function event(c: pg.PoolClient) {
  const id = randomUUID();
  await c.query("INSERT INTO raayo.events(id,slug,title) VALUES($1,$2,$3)", [
    id,
    `test-${id}`,
    "Synthetic integration-test event",
  ]);
  return id;
}
async function market(
  c: pg.PoolClient,
  complete = false,
  type = "binary",
  fixture = false,
) {
  const id = randomUUID();
  const eventId = await event(c);
  await c.query(
    "INSERT INTO raayo.markets(id,slug,event_id,question,market_type,provenance,fixture_key) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [
      id,
      `test-${id}`,
      eventId,
      "Synthetic test question?",
      type,
      fixture ? "development_fixture" : "production",
      fixture ? `test-${id}` : null,
    ],
  );
  for (const [i, key] of (type === "binary"
    ? ["yes", "no"]
    : ["alpha", "beta", "other"]
  ).entries())
    await c.query(
      "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,$2,$2,$3)",
      [id, key, i],
    );
  if (complete) {
    await c.query(
      `INSERT INTO raayo.market_rule_versions(market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy)
      VALUES($1,1,'Synthetic test criterion','2099-01-02Z','Asia/Kolkata','Test review policy','Test cancellation policy','Test postponement policy','Test void policy')`,
      [id],
    );
    await c.query(
      "INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES($1,1,'Synthetic test authority','https://example.invalid/test')",
      [id],
    );
    await c.query(
      "UPDATE raayo.markets SET active_rule_version=1, opens_at='2020-01-01Z', locks_at='2099-01-01Z', resolution_deadline='2099-01-02Z' WHERE id=$1",
      [id],
    );
  }
  return id;
}
async function transition(
  c: pg.PoolClient,
  id: string,
  from: string,
  to: string,
) {
  await c.query(
    "UPDATE raayo.markets SET status=$1,change_reason=$2 WHERE id=$3 AND status=$4",
    [to, "Synthetic test transition", id, from],
  );
}
async function published(c: pg.PoolClient) {
  const id = await market(c, true);
  await transition(c, id, "DRAFT", "PENDING_REVIEW");
  await transition(c, id, "PENDING_REVIEW", "LIVE");
  return id;
}

describe("catalog integrity on real PostgreSQL", () => {
  it("records exact ordered migration history and replays without change", async () => {
    expect(await migrate(database.env)).toHaveLength(0);
    expect(
      (
        await pool.query(
          "SELECT name FROM raayo_migrations.versions ORDER BY id",
        )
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
  });
  it.each([null, randomUUID()])(
    "requires a valid event relationship (%s)",
    async (eventId) => {
      await expect(
        transaction(async (c) => {
          await c.query(
            "INSERT INTO raayo.markets(slug,event_id,question,market_type) VALUES('orphan',$1,'Question?','binary')",
            [eventId],
          );
        }),
      ).rejects.toMatchObject({ code: eventId === null ? "23502" : "23503" });
    },
  );
  it("rejects committed markets without outcomes", async () => {
    await expect(
      transaction(async (c) => {
        const e = await event(c);
        await c.query(
          "INSERT INTO raayo.markets(slug,event_id,question,market_type) VALUES('no-outcomes',$1,'Question?','binary')",
          [e],
        );
      }),
    ).rejects.toMatchObject({ code: "23514" });
  });
  it.each([
    "duplicate-key",
    "duplicate-position",
    "negative-position",
    "bad-key",
    "one-outcome",
    "binary-other",
    "move-outcome",
  ])("rejects invalid outcomes: %s", async (mode) => {
    await expect(
      transaction(async (c) => {
        const id = await market(c);
        if (mode === "one-outcome")
          await c.query(
            "DELETE FROM raayo.market_outcomes WHERE market_id=$1 AND identifier='no'",
            [id],
          );
        else if (mode === "binary-other")
          await c.query(
            "UPDATE raayo.market_outcomes SET identifier='maybe' WHERE market_id=$1 AND identifier='no'",
            [id],
          );
        else if (mode === "move-outcome") {
          const other = await market(c);
          await c.query(
            "UPDATE raayo.market_outcomes SET market_id=$2 WHERE market_id=$1 AND identifier='no'",
            [id, other],
          );
        } else
          await c.query(
            "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,$2,$3,$4)",
            [
              id,
              mode === "duplicate-key"
                ? "yes"
                : mode === "bad-key"
                  ? "BAD KEY"
                  : "other",
              "Test",
              mode === "negative-position"
                ? -1
                : mode === "duplicate-position"
                  ? 0
                  : 2,
            ],
          );
      }),
    ).rejects.toMatchObject({
      code: mode.startsWith("duplicate") ? "23505" : "23514",
    });
  });
  it("supports explicit multi-outcome definitions", async () => {
    await transaction(async (c) => {
      const id = await market(c, true, "multi_outcome");
      await transition(c, id, "DRAFT", "PENDING_REVIEW");
      expect(
        (
          await c.query(
            "SELECT identifier FROM raayo.market_outcomes WHERE market_id=$1 ORDER BY position",
            [id],
          )
        ).rows.map((r) => r.identifier),
      ).toEqual(["alpha", "beta", "other"]);
    });
  });
  it.each(["event_entities", "category_events", "category_entities"])(
    "rejects duplicate %s relations and invalid FKs",
    async (table) => {
      await expect(
        transaction(async (c) => {
          const e = await event(c);
          const category = randomUUID();
          const entity = randomUUID();
          await c.query(
            "INSERT INTO raayo.categories(id,slug,name) VALUES($1,$2,'Test')",
            [category, `test-${category}`],
          );
          await c.query(
            "INSERT INTO raayo.entities(id,slug,name,entity_type) VALUES($1,$2,'Test','company')",
            [entity, `test-${entity}`],
          );
          const sql =
            table === "event_entities"
              ? `INSERT INTO raayo.event_entities VALUES($1,$2,'participant')`
              : table === "category_events"
                ? "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2)"
                : "INSERT INTO raayo.category_entities(category_id,entity_id) VALUES($1,$2)";
          const values =
            table === "event_entities"
              ? [e, entity]
              : table === "category_events"
                ? [category, e]
                : [category, entity];
          await c.query(sql, values);
          await c.query(sql, values);
        }),
      ).rejects.toMatchObject({ code: "23505" });
      await expect(
        transaction(async (c) => {
          const sql =
            table === "event_entities"
              ? "INSERT INTO raayo.event_entities(event_id,entity_id,relationship) VALUES($1,$2,'participant')"
              : table === "category_events"
                ? "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2)"
                : "INSERT INTO raayo.category_entities(category_id,entity_id) VALUES($1,$2)";
          await c.query(sql, [randomUUID(), randomUUID()]);
        }),
      ).rejects.toMatchObject({ code: "23503" });
    },
  );
  it("rejects invalid event timezone, chronology and cancellation without explanation", async () => {
    for (const query of [
      "UPDATE raayo.events SET timezone='Not/AZone' WHERE id=$1",
      "UPDATE raayo.events SET starts_at='2099-01-02Z', ends_at='2099-01-01Z',timezone='Asia/Kolkata' WHERE id=$1",
      "UPDATE raayo.events SET status='cancelled' WHERE id=$1",
    ])
      await expect(
        transaction(async (c) => {
          const id = await event(c);
          await c.query(query, [id]);
        }),
      ).rejects.toMatchObject({ code: "23514" });
  });
  it("event postponement does not change market status or frozen market deadlines", async () => {
    await transaction(async (c) => {
      const id = await published(c);
      await c.query(
        "UPDATE raayo.events SET status='postponed',status_note='Synthetic postponement' WHERE id=(SELECT event_id FROM raayo.markets WHERE id=$1)",
        [id],
      );
      expect(
        (await c.query("SELECT status FROM raayo.markets WHERE id=$1", [id]))
          .rows[0].status,
      ).toBe("LIVE");
    });
  });
  it.each(["no-rules", "no-source", "wrong-deadline", "wrong-rules-market"])(
    "rejects review with incomplete definitions: %s",
    async (mode) => {
      await expect(
        transaction(async (c) => {
          const id = await market(c, mode !== "no-rules");
          if (mode === "no-source")
            await c.query(
              "DELETE FROM raayo.market_rule_sources WHERE market_id=$1",
              [id],
            );
          if (mode === "wrong-deadline")
            await c.query(
              "UPDATE raayo.markets SET resolution_deadline='2099-01-03Z' WHERE id=$1",
              [id],
            );
          if (mode === "wrong-rules-market")
            await c.query(
              "UPDATE raayo.markets SET active_rule_version=2 WHERE id=$1",
              [id],
            );
          await transition(c, id, "DRAFT", "PENDING_REVIEW");
        }),
      ).rejects.toMatchObject({ code: "23514" });
    },
  );
  it("rejects invalid direct-SQL transitions and direct published inserts", async () => {
    await expect(
      transaction(async (c) => {
        const id = await market(c, true);
        await transition(c, id, "DRAFT", "LIVE");
      }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      transaction(async (c) => {
        const e = await event(c);
        await c.query(
          "INSERT INTO raayo.markets(slug,event_id,question,market_type,status) VALUES('already-live',$1,'Test?','binary','LIVE')",
          [e],
        );
      }),
    ).rejects.toMatchObject({ code: "23514" });
  });
  it("records append-only history for valid commands and rejects stale commands", async () => {
    await transaction(async (c) => {
      const id = await market(c, true);
      await transitionMarket(c, {
        marketId: id,
        expectedStatus: "DRAFT",
        targetStatus: "PENDING_REVIEW",
        reason: "Submitted test",
        actorId: null,
      });
      await expect(
        transitionMarket(c, {
          marketId: id,
          expectedStatus: "DRAFT",
          targetStatus: "PENDING_REVIEW",
          reason: "Duplicate test",
          actorId: null,
        }),
      ).rejects.toThrow("STALE");
      await transition(c, id, "PENDING_REVIEW", "LIVE");
      await transition(c, id, "LIVE", "LOCKED");
      await transition(c, id, "LOCKED", "RESOLVING");
      expect(
        (
          await c.query(
            "SELECT to_status FROM raayo.market_status_history WHERE market_id=$1 ORDER BY sequence",
            [id],
          )
        ).rows.map((r) => r.to_status),
      ).toEqual(["DRAFT", "PENDING_REVIEW", "LIVE", "LOCKED", "RESOLVING"]);
    });
  });
  it("does not enable resolution or reopening without later-phase proof", async () => {
    for (const to of ["DRAFT", "RESOLVED"])
      await expect(
        transaction(async (c) => {
          const id = await published(c);
          await transition(c, id, "LIVE", "LOCKED");
          await transition(c, id, "LOCKED", "RESOLVING");
          await transition(c, id, "RESOLVING", to);
        }),
      ).rejects.toMatchObject({ code: "23514" });
  });
  it("allows review return and prepublication cancellation", async () => {
    await transaction(async (c) => {
      const id = await market(c, true);
      await transition(c, id, "DRAFT", "PENDING_REVIEW");
      await transition(c, id, "PENDING_REVIEW", "DRAFT");
      await transition(c, id, "DRAFT", "CANCELLED");
    });
  });
  it("versions rules instead of rewriting them and requires a market-scoped active version", async () => {
    await transaction(async (c) => {
      const id = await market(c, true);
      await c.query(
        "INSERT INTO raayo.market_rule_versions SELECT market_id,2,'Revised test criterion',resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy,created_by,now() FROM raayo.market_rule_versions WHERE market_id=$1 AND version=1",
        [id],
      );
      await c.query(
        "INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES($1,2,'Test authority','https://example.invalid/v2')",
        [id],
      );
      await c.query(
        "UPDATE raayo.markets SET active_rule_version=2 WHERE id=$1",
        [id],
      );
      await transition(c, id, "DRAFT", "PENDING_REVIEW");
      expect(
        (
          await c.query(
            "SELECT version FROM raayo.market_rule_versions WHERE market_id=$1 ORDER BY version",
            [id],
          )
        ).rows.map((r) => r.version),
      ).toEqual([1, 2]);
    });
    await expect(
      transaction(async (c) => {
        const id = await market(c);
        const other = await market(c, true);
        expect(other).not.toBe(id);
        await c.query(
          "UPDATE raayo.markets SET active_rule_version=1 WHERE id=$1",
          [id],
        );
      }),
    ).rejects.toMatchObject({ code: "23503" });
  });
  it("does not publish closed windows or relabel fixture provenance", async () => {
    await expect(
      transaction(async (c) => {
        const id = await market(c, true);
        await c.query(
          "UPDATE raayo.markets SET locks_at='2021-01-01Z' WHERE id=$1",
          [id],
        );
        await transition(c, id, "DRAFT", "PENDING_REVIEW");
        await transition(c, id, "PENDING_REVIEW", "LIVE");
      }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      transaction(async (c) => {
        const id = await market(c);
        await c.query(
          "UPDATE raayo.markets SET provenance='development_fixture',fixture_key='fake-demo' WHERE id=$1",
          [id],
        );
      }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      transaction(async (c) => {
        const id = await market(c, true, "binary", true);
        await transition(c, id, "DRAFT", "PENDING_REVIEW");
        await transition(c, id, "PENDING_REVIEW", "LIVE");
      }),
    ).rejects.toMatchObject({ code: "23514" });
  });
  it.each([
    "UPDATE raayo.market_outcomes SET label='Changed' WHERE market_id=$1",
    "DELETE FROM raayo.market_outcomes WHERE market_id=$1",
    "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,'extra','Extra',3)",
    "UPDATE raayo.market_rule_versions SET criteria='Changed' WHERE market_id=$1",
    "DELETE FROM raayo.market_rule_versions WHERE market_id=$1",
    "UPDATE raayo.market_rule_sources SET source_url='https://changed.invalid' WHERE market_id=$1",
    "DELETE FROM raayo.market_rule_sources WHERE market_id=$1",
    "UPDATE raayo.markets SET active_rule_version=NULL WHERE id=$1",
    "UPDATE raayo.markets SET published_at=NULL WHERE id=$1",
    "UPDATE raayo.markets SET question='Changed?' WHERE id=$1",
    "UPDATE raayo.market_status_history SET reason='Changed' WHERE market_id=$1",
    "DELETE FROM raayo.market_status_history WHERE market_id=$1",
    "INSERT INTO raayo.market_status_history(market_id,to_status,reason) VALUES($1,'RESOLVED','Fake')",
  ])("protects published and audit definitions: %s", async (sql) => {
    await expect(
      transaction(async (c) => {
        const id = await published(c);
        await c.query(sql, [id]);
      }),
    ).rejects.toMatchObject({ code: "23514" });
  });
  it("blocks TRUNCATE bypasses", async () => {
    await expect(
      transaction(async (c) => {
        await c.query("TRUNCATE raayo.markets CASCADE");
      }),
    ).rejects.toMatchObject({ code: "23514" });
  });
  it("serializes publication against a concurrent outcome edit", async () => {
    const id = await transaction(async (c) => {
      const value = await market(c, true);
      await transition(c, value, "DRAFT", "PENDING_REVIEW");
      return value;
    }, true);
    const a = await pool.connect();
    const b = await pool.connect();
    try {
      await a.query("BEGIN");
      await b.query("BEGIN");
      await transition(a, id, "PENDING_REVIEW", "LIVE");
      const pid = (await b.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
      const attempted = b.query(
        "UPDATE raayo.market_outcomes SET label='Concurrent edit' WHERE market_id=$1",
        [id],
      );
      const assertion = expect(attempted).rejects.toMatchObject({
        code: "23514",
      });
      let blocked = false;
      for (let attempt = 0; attempt < 50; attempt++) {
        blocked =
          (
            await pool.query(
              "SELECT wait_event_type='Lock' AS blocked FROM pg_stat_activity WHERE pid=$1",
              [pid],
            )
          ).rows[0]?.blocked === true;
        if (blocked) break;
        await delay(10);
      }
      expect(blocked).toBe(true);
      await a.query("COMMIT");
      await assertion;
    } finally {
      await a.query("ROLLBACK");
      await b.query("ROLLBACK");
      a.release();
      b.release();
    }
    expect(
      (
        await pool.query(
          "SELECT label FROM raayo.market_outcomes WHERE market_id=$1 ORDER BY position",
          [id],
        )
      ).rows.map((r) => r.label),
    ).toEqual(["yes", "no"]);
  });
  it("imports all six reviewed drafts deterministically without publishing or overwriting them", async () => {
    const env = { ...database.env, SEED_DEVELOPMENT: "1" };
    const first = await seedDevelopment(env);
    expect(first).toEqual({
      inventory: 21,
      drafts: 6,
      excluded: 15,
      categories: 23,
      entities: 11,
      events: 4,
    });
    const snapshot = async () =>
      (
        await pool.query(
          "SELECT to_jsonb(m) AS record FROM raayo.markets m WHERE provenance='development_fixture' ORDER BY id",
        )
      ).rows;
    const before = await snapshot();
    expect(await seedDevelopment(env)).toEqual(first);
    expect(await snapshot()).toEqual(before);
    expect(
      before.every(
        (r) =>
          r.record.status === "DRAFT" &&
          r.record.active_rule_version === null &&
          r.record.creator_id === null &&
          r.record.published_at === null,
      ),
    ).toBe(true);
    expect(
      (
        await pool.query(
          "SELECT scheduled_date::text AS date, starts_at, timezone FROM raayo.events WHERE fixture_key='union-budget-2028'",
        )
      ).rows[0],
    ).toEqual({ date: "2028-02-01", starts_at: null, timezone: null });
    const id = fixtureId("market", "lok-sabha-2024--nda-to-get-majority");
    await expect(
      transaction(async (c) => {
        await transition(c, id, "DRAFT", "PENDING_REVIEW");
      }),
    ).rejects.toMatchObject({ code: "23514" });
    await pool.query(
      "UPDATE raayo.markets SET question='User-edited draft' WHERE id=$1",
      [id],
    );
    await expect(seedDevelopment(env)).rejects.toThrow("SEED_CONFLICT");
    expect(
      (await pool.query("SELECT question FROM raayo.markets WHERE id=$1", [id]))
        .rows[0].question,
    ).toBe("User-edited draft");
  });
  it("rejects ambiguous or unknown seed selections without partial writes", async () => {
    const before = await pool.query("SELECT count(*) FROM raayo.markets");
    await expect(
      seedDevelopment({ ...database.env, SEED_DEVELOPMENT: "1" }, [
        "delhi-assembly-elections--top",
      ]),
    ).rejects.toThrow("REVIEW_REQUIRED");
    await expect(
      seedDevelopment({ ...database.env, SEED_DEVELOPMENT: "1" }, [
        "missing-market",
      ]),
    ).rejects.toThrow("UNMAPPED_FIXTURE");
    expect(
      (await pool.query("SELECT count(*) FROM raayo.markets")).rows,
    ).toEqual(before.rows);
    expect(await loadInventory()).toHaveLength(21);
  });
  it("preserves phase 1 health and runtime restrictions after catalog migrations", async () => {
    const app = await buildApp(loadConfig(database.env));
    try {
      expect((await app.inject("/health/ready")).statusCode).toBe(200);
      expect((await app.inject("/health/live")).statusCode).toBe(200);
    } finally {
      await app.close();
    }
    const client = new pg.Client({
      connectionString: database.env.DATABASE_URL,
    });
    await client.connect();
    try {
      await expect(
        client.query("SELECT * FROM raayo.markets"),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await client.end();
    }
  });
  it("rolls back a failed new migration and can recover without resetting phase 1", async () => {
    const isolated = await disposableDatabase();
    const dir = await mkdtemp(join(tmpdir(), "raayo-migration-"));
    const client = new pg.Client({
      connectionString: isolated.env.MIGRATION_DATABASE_URL,
    });
    try {
      await cp(
        fileURLToPath(
          new URL(
            "../migrations/1781800000000_foundation.sql",
            import.meta.url,
          ),
        ),
        join(dir, "1781800000000_foundation.sql"),
      );
      expect(await migrate(isolated.env, dir)).toHaveLength(1);
      await cp(
        fileURLToPath(
          new URL("../migrations/1792281600000_catalog.sql", import.meta.url),
        ),
        join(dir, "1792281600000_catalog.sql"),
      );
      const broken = join(dir, "1792281600001_failure.sql");
      await writeFile(
        broken,
        "-- Up Migration\nCREATE TABLE raayo.must_rollback(id int);\nSELECT 1/0;\n",
      );
      await expect(migrate(isolated.env, dir)).rejects.toThrow();
      await client.connect();
      expect(
        (await client.query("SELECT count(*) FROM raayo_migrations.versions"))
          .rows[0].count,
      ).toBe("1");
      expect(
        (
          await client.query(
            "SELECT to_regclass('raayo.markets') AS markets, to_regclass('raayo.must_rollback') AS partial",
          )
        ).rows[0],
      ).toEqual({ markets: null, partial: null });
      expect(await migrate(isolated.env)).toHaveLength(6);
      expect(await migrate(isolated.env)).toHaveLength(0);
    } finally {
      await client.end();
      await isolated.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
