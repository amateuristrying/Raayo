import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { changePublication } from "../src/catalog/publication.js";
import * as lmsr from "../src/trading/lmsr.js";
import { disposableDatabase } from "../scripts/disposable-database.js";
import { migrate } from "../scripts/migration-runner.js";
import { controlledIdentity } from "./identity-provider.js";

let database: Awaited<ReturnType<typeof disposableDatabase>>;
let provider: Awaited<ReturnType<typeof controlledIdentity>>;
let app: Awaited<ReturnType<typeof buildApp>>;
let owner: pg.Pool;
let runtime: pg.Pool;
let moderator: User;
let secondModerator: User;
let eventId: string;
let eventSlug: string;
let categoryId: string;

interface User {
  subject: string;
  token: string;
  id: string;
}
const auth = (u: User, extra: Record<string, string> = {}) => ({
  authorization: `Bearer ${u.token}`,
  ...extra,
});
const key = () => `k_${randomUUID().replaceAll("-", "")}`;

beforeAll(async () => {
  database = await disposableDatabase();
  expect(await migrate(database.env)).toHaveLength(7);
  provider = await controlledIdentity();
  const config = loadConfig({
    ...database.env,
    ...provider.env,
    RATE_LIMIT_MAX: "10000",
    DATABASE_TIMEOUT_MS: "4000",
    DATABASE_POOL_MAX: "10",
  });
  owner = new pg.Pool({
    connectionString: database.env.MIGRATION_DATABASE_URL,
  });
  runtime = new pg.Pool({
    connectionString: database.env.DATABASE_URL,
    max: 2,
  });
  app = await buildApp(config);
  moderator = await user("MODERATOR");
  secondModerator = await user("MODERATOR");
  const principal = {
    issuer: provider.issuer,
    subject: moderator.subject,
    sessionId: randomUUID(),
  };
  categoryId = randomUUID();
  eventId = randomUUID();
  eventSlug = `event-${eventId}`;
  await owner.query(
    "INSERT INTO raayo.categories(id,slug,name) VALUES($1,$2,'Trading category')",
    [categoryId, `cat-${categoryId}`],
  );
  await owner.query(
    "INSERT INTO raayo.events(id,slug,title) VALUES($1,$2,'Trading event')",
    [eventId, eventSlug],
  );
  await owner.query(
    "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2)",
    [categoryId, eventId],
  );
  for (const [recordType, recordId] of [
    ["category", categoryId],
    ["event", eventId],
  ] as const)
    await changePublication(runtime, principal, {
      recordType,
      recordId,
      action: "PUBLISH",
      expectedVersion: 0,
      reason: "Synthetic trading test",
    });
});
afterAll(async () => {
  await app?.close();
  await runtime?.end();
  await owner?.end();
  await provider?.close();
  await database?.close();
});

async function user(role: "USER" | "MODERATOR" = "USER"): Promise<User> {
  const subject = randomUUID();
  const token = await provider.issue(subject);
  const me = await app.inject({
    url: "/api/v1/me",
    headers: { authorization: `Bearer ${token}` },
  });
  expect(me.statusCode, me.body).toBe(200);
  const id = me.json().id as string;
  if (role !== "USER") {
    const c = await owner.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "SELECT set_config('raayo.role_change_reason','Synthetic reviewer for tests',true)",
      );
      await c.query("UPDATE raayo.profiles SET role=$1 WHERE id=$2", [
        role,
        id,
      ]);
      await c.query("COMMIT");
    } finally {
      c.release();
    }
  }
  return { subject, token, id };
}

/** A LIVE market created by the owner pool, exactly like the catalog tests. */
async function liveMarket(
  outcomes = ["yes", "no"],
  creator: string | null = null,
) {
  const id = randomUUID();
  const c = await owner.connect();
  try {
    await c.query("BEGIN");
    await c.query(
      "INSERT INTO raayo.markets(id,slug,event_id,question,market_type,creator_id) VALUES($1,$2,$3,'Synthetic trading question?',$4,$5)",
      [
        id,
        `m-${id}`,
        eventId,
        outcomes.length === 2 && outcomes[0] === "yes"
          ? "binary"
          : "multi_outcome",
        creator,
      ],
    );
    for (const [i, o] of outcomes.entries())
      await c.query(
        "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,$2,$3,$4)",
        [id, o, o.toUpperCase(), i],
      );
    await c.query(
      "INSERT INTO raayo.market_rule_versions(market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy) VALUES($1,1,'Synthetic criterion','2099-01-02Z','Asia/Kolkata','A','C','P','V')",
      [id],
    );
    await c.query(
      "INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES($1,1,'Synthetic','https://example.invalid/s')",
      [id],
    );
    await c.query(
      "UPDATE raayo.markets SET active_rule_version=1,opens_at='2020-01-01Z',locks_at='2099-01-01Z',resolution_deadline='2099-01-02Z',status='PENDING_REVIEW' WHERE id=$1",
      [id],
    );
    await c.query("UPDATE raayo.markets SET status='LIVE' WHERE id=$1", [id]);
    await c.query("COMMIT");
  } catch (error) {
    await c.query("ROLLBACK");
    throw error;
  } finally {
    c.release();
  }
  const outcomeIds = (
    await owner.query(
      "SELECT id FROM raayo.market_outcomes WHERE market_id=$1 ORDER BY position",
      [id],
    )
  ).rows.map((r) => r.id as string);
  return { id, slug: `m-${id}`, outcomes: outcomeIds };
}

async function quote(slug: string, outcomeId: string, points: number) {
  const r = await app.inject({
    method: "POST",
    url: `/api/v1/markets/${slug}/quote`,
    payload: { outcomeId, points },
  });
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
}
async function predict(
  u: User,
  marketId: string,
  outcomeId: string,
  points: number,
  minShares = 1,
  idem = key(),
) {
  return app.inject({
    method: "POST",
    url: "/api/v1/predictions",
    headers: auth(u, { "idempotency-key": idem }),
    payload: { marketId, outcomeId, points, minShares },
  });
}
async function wallet(u: User) {
  const r = await app.inject({ url: "/api/v1/me/wallet", headers: auth(u) });
  expect(r.statusCode, r.body).toBe(200);
  return r.json().balance as number;
}
const reconciles = async () =>
  (await owner.query("SELECT raayo.ledger_reconciles() AS ok")).rows[0].ok;

describe("points wallet", () => {
  it("grants 1,000 points exactly once, even under concurrent first requests", async () => {
    const u = await user();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => wallet(u)),
    );
    expect(results).toEqual(Array(6).fill(1000));
    const grants = await owner.query(
      "SELECT count(*)::int AS n FROM raayo.ledger_transactions WHERE kind='SIGNUP_GRANT' AND profile_id=$1",
      [u.id],
    );
    expect(grants.rows[0].n).toBe(1);
    expect(await reconciles()).toBe(true);
  });

  it("requires authentication", async () => {
    expect((await app.inject("/api/v1/me/wallet")).statusCode).toBe(401);
    expect((await app.inject("/api/v1/me/portfolio")).statusCode).toBe(401);
  });
});

describe("pricing", () => {
  it("opens new markets at uniform prices with a b·ln(n) subsidy", async () => {
    const m = await liveMarket(["a", "b", "c"]);
    const detail = (await app.inject(`/api/v1/markets/${m.slug}`)).json();
    for (const o of detail.outcomes)
      expect(o.probability).toBeCloseTo(1 / 3, 6);
    const collateral = await owner.query(
      "SELECT balance::int FROM raayo.ledger_accounts WHERE kind='MARKET_COLLATERAL' AND market_id=$1",
      [m.id],
    );
    expect(collateral.rows[0].balance).toBe(lmsr.subsidy(3, 1000));
  });

  it("quotes exactly what the TypeScript reference model computes", async () => {
    const m = await liveMarket();
    const buyer = await user();
    await wallet(buyer);
    for (const [k, points] of [
      [0, 1],
      [0, 250],
      [1, 500],
      [0, 37],
    ] as const) {
      const book = (
        await owner.query(
          "SELECT array_agg(i.quantity ORDER BY o.position) AS q FROM raayo.market_inventory i JOIN raayo.market_outcomes o ON o.id=i.outcome_id WHERE i.market_id=$1",
          [m.id],
        )
      ).rows[0].q.map((v: string) => Number(v) / lmsr.MICRO);
      const expected = lmsr.buy(book, 1000, k, points);
      const q = await quote(m.slug, m.outcomes[k]!, points);
      expect(q.shares).toBe(expected.shares);
      expect(q.points).toBe(expected.charged);
      expect(q.points).toBeLessThanOrEqual(points);
      const placed = await predict(
        buyer,
        m.id,
        m.outcomes[k]!,
        points,
        q.shares,
      );
      expect(placed.statusCode, placed.body).toBe(200);
      expect(placed.json().shares).toBe(q.shares);
    }
  });

  it("records a price point at opening and after every prediction", async () => {
    const m = await liveMarket();
    const u = await user();
    await wallet(u);
    const a = (await predict(u, m.id, m.outcomes[0]!, 200)).json();
    const b = (await predict(u, m.id, m.outcomes[1]!, 50)).json();
    const r = await app.inject(`/api/v1/markets/${m.slug}/history`);
    expect(r.statusCode, r.body).toBe(200);
    const h = r.json();
    expect(h.outcomes.map((o: { id: string }) => o.id)).toEqual(m.outcomes);
    expect(h.points.map((p: { version: number }) => p.version)).toEqual([
      0, 1, 2,
    ]);
    expect(h.points[0].probabilities).toEqual([0.5, 0.5]);
    expect(h.points[1].probabilities[0]).toBeCloseTo(a.probabilityAfter, 5);
    expect(h.points[2].probabilities[1]).toBeCloseTo(b.probabilityAfter, 5);
    for (const p of h.points)
      expect(p.probabilities[0] + p.probabilities[1]).toBeCloseTo(1, 9);
    const list = (await app.inject(`/api/v1/markets/${m.slug}`)).json();
    expect(list).toMatchObject({
      eventTitle: "Trading event",
      category: { name: "Trading category" },
    });
    const thin = (
      await app.inject(`/api/v1/markets/${m.slug}/history?points=2`)
    ).json();
    expect(thin.points.map((p: { version: number }) => p.version)).toEqual([
      0, 2,
    ]);
    expect((await app.inject("/api/v1/markets/nope/history")).statusCode).toBe(
      404,
    );
  });

  it("rejects quotes for unknown outcomes and unpublished markets", async () => {
    const m = await liveMarket();
    const bad = await app.inject({
      method: "POST",
      url: `/api/v1/markets/${m.slug}/quote`,
      payload: { outcomeId: randomUUID(), points: 10 },
    });
    expect(bad.statusCode).toBe(400);
    const missing = await app.inject({
      method: "POST",
      url: "/api/v1/markets/no-such-market/quote",
      payload: { outcomeId: randomUUID(), points: 10 },
    });
    expect(missing.statusCode).toBe(404);
  });
});

describe("predictions", () => {
  it("debits points, moves the price, and replays an identical retry", async () => {
    const m = await liveMarket();
    const u = await user();
    expect(await wallet(u)).toBe(1000);
    const q = await quote(m.slug, m.outcomes[0]!, 250);
    const idem = key();
    const first = await predict(u, m.id, m.outcomes[0]!, 250, q.shares, idem);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json()).toMatchObject({
      points: q.points,
      shares: q.shares,
      balance: 1000 - q.points,
      replayed: false,
    });
    expect(first.json().probabilityAfter).toBeGreaterThan(
      first.json().probabilityBefore,
    );
    const again = await predict(u, m.id, m.outcomes[0]!, 250, q.shares, idem);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual({ ...first.json(), replayed: true });
    expect(await wallet(u)).toBe(1000 - q.points);
    const changed = await predict(u, m.id, m.outcomes[0]!, 300, 1, idem);
    expect(changed.statusCode).toBe(409);
    expect(changed.json().error.code).toBe("IDEMPOTENCY_CONFLICT");
    const detail = (await app.inject(`/api/v1/markets/${m.slug}`)).json();
    expect(detail.outcomes[0].probability).toBeCloseTo(
      first.json().probabilityAfter,
      5,
    );
    expect(detail.book).toMatchObject({
      volume: q.points,
      tradeCount: 1,
      version: 1,
    });
  });

  it("requires a valid idempotency key and rejects slippage beyond minShares", async () => {
    const m = await liveMarket();
    const u = await user();
    await wallet(u);
    const noKey = await app.inject({
      method: "POST",
      url: "/api/v1/predictions",
      headers: auth(u),
      payload: {
        marketId: m.id,
        outcomeId: m.outcomes[0],
        points: 10,
        minShares: 1,
      },
    });
    expect(noKey.statusCode).toBe(400);
    const q = await quote(m.slug, m.outcomes[0]!, 100);
    const moved = await predict(u, m.id, m.outcomes[0]!, 100, q.shares + 1);
    expect(moved.statusCode).toBe(409);
    expect(moved.json().error.code).toBe("PRICE_MOVED");
    expect(await wallet(u)).toBe(1000);
  });

  it("never overspends under concurrent predictions from one account", async () => {
    const m = await liveMarket();
    const u = await user();
    await wallet(u);
    const responses = await Promise.all(
      Array.from({ length: 16 }, (_, i) =>
        predict(u, m.id, m.outcomes[i % 2]!, 100),
      ),
    );
    const ok = responses.filter((r) => r.statusCode === 200);
    const refused = responses.filter((r) => r.statusCode !== 200);
    for (const r of refused)
      expect(r.json().error.code, r.body).toMatch(/INSUFFICIENT_POINTS|BUSY/);
    const spent = ok.reduce((sum, r) => sum + (r.json().points as number), 0);
    expect(spent).toBeLessThanOrEqual(1000);
    expect(await wallet(u)).toBe(1000 - spent);
    const versions = ok
      .map((r) => r.json().pricingVersion as number)
      .sort((a, b) => a - b);
    expect(versions).toEqual(versions.map((_, i) => i + 1));
    expect(await reconciles()).toBe(true);
  });

  it("refuses trading once a reviewer locks the market, and the runtime cannot write the ledger", async () => {
    const m = await liveMarket();
    const u = await user();
    await wallet(u);
    const lock = await app.inject({
      method: "POST",
      url: `/api/v1/markets/${m.id}/review`,
      headers: auth(moderator),
      payload: {
        action: "LOCK",
        expectedStatus: "LIVE",
        reason: "Event started",
      },
    });
    expect(lock.statusCode, lock.body).toBe(200);
    const late = await predict(u, m.id, m.outcomes[0]!, 50);
    expect(late.statusCode).toBe(409);
    expect(late.json().error.code).toBe("MARKET_NOT_TRADING");
    for (const sql of [
      "INSERT INTO raayo.ledger_transactions(kind) VALUES('SIGNUP_GRANT')",
      "UPDATE raayo.ledger_accounts SET balance=1000000",
      "UPDATE raayo.market_inventory SET quantity=0",
      "INSERT INTO raayo.positions(profile_id,market_id,outcome_id,shares,cost) VALUES(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),1,1)",
      "SELECT raayo.open_market_pricing(gen_random_uuid(),1000)",
    ])
      await expect(runtime.query(sql)).rejects.toMatchObject({ code: "42501" });
  });
});

describe("settlement", () => {
  it("pays winners one point per whole share, returns leftover subsidy and cannot settle twice", async () => {
    const creator = await user();
    const m = await liveMarket(["yes", "no"], creator.id);
    const yes = await user(),
      no = await user();
    await wallet(yes);
    await wallet(no);
    const a = (await predict(yes, m.id, m.outcomes[0]!, 400)).json();
    const b = (await predict(no, m.id, m.outcomes[1]!, 300)).json();
    const early = await app.inject({
      method: "POST",
      url: `/api/v1/review/markets/${m.id}/resolve`,
      headers: auth(moderator),
      payload: {
        outcomeId: m.outcomes[0],
        reason: "Official result",
        evidenceUrl: "https://example.invalid/result",
      },
    });
    expect(early.json().error.code).toBe("TRADING_OPEN");
    await app.inject({
      method: "POST",
      url: `/api/v1/markets/${m.id}/review`,
      headers: auth(moderator),
      payload: {
        action: "LOCK",
        expectedStatus: "LIVE",
        reason: "Event underway",
      },
    });
    const byUser = await app.inject({
      method: "POST",
      url: `/api/v1/review/markets/${m.id}/resolve`,
      headers: auth(yes),
      payload: {
        outcomeId: m.outcomes[0],
        reason: "Official result",
        evidenceUrl: "https://example.invalid/result",
      },
    });
    expect(byUser.statusCode).toBe(403);
    const resolved = await app.inject({
      method: "POST",
      url: `/api/v1/review/markets/${m.id}/resolve`,
      headers: auth(moderator),
      payload: {
        outcomeId: m.outcomes[0],
        reason: "Official result",
        evidenceUrl: "https://example.invalid/result",
      },
    });
    expect(resolved.statusCode, resolved.body).toBe(200);
    const payout = Math.floor(a.shares / lmsr.MICRO);
    expect(resolved.json()).toMatchObject({
      kind: "OUTCOME",
      totalPaid: payout,
      recipients: 1,
    });
    expect(await wallet(yes)).toBe(1000 - a.points + payout);
    expect(await wallet(no)).toBe(1000 - b.points);
    const collateral = await owner.query(
      "SELECT balance::int FROM raayo.ledger_accounts WHERE market_id=$1",
      [m.id],
    );
    expect(collateral.rows[0].balance).toBe(0);
    const portfolio = (
      await app.inject({ url: "/api/v1/me/portfolio", headers: auth(yes) })
    ).json();
    expect(portfolio.positions[0]).toMatchObject({
      marketStatus: "RESOLVED",
      resolution: { kind: "OUTCOME", payout },
    });
    expect(portfolio.summary.settledPayout).toBe(payout);
    const again = await app.inject({
      method: "POST",
      url: `/api/v1/review/markets/${m.id}/resolve`,
      headers: auth(secondModerator),
      payload: {
        outcomeId: m.outcomes[1],
        reason: "Retry",
        evidenceUrl: "https://example.invalid/result",
      },
    });
    expect(again.statusCode).toBe(409);
    const detail = (await app.inject(`/api/v1/markets/${m.slug}`)).json();
    expect(detail.resolution).toMatchObject({
      kind: "OUTCOME",
      outcomeId: m.outcomes[0],
    });
    expect(await reconciles()).toBe(true);
  });

  it("voids by refunding every participant's cost", async () => {
    const m = await liveMarket();
    const u = await user();
    await wallet(u);
    await predict(u, m.id, m.outcomes[0]!, 120);
    await predict(u, m.id, m.outcomes[1]!, 80);
    await app.inject({
      method: "POST",
      url: `/api/v1/markets/${m.id}/review`,
      headers: auth(moderator),
      payload: {
        action: "LOCK",
        expectedStatus: "LIVE",
        reason: "Event cancelled",
      },
    });
    const voided = await app.inject({
      method: "POST",
      url: `/api/v1/review/markets/${m.id}/resolve`,
      headers: auth(moderator),
      payload: {
        outcomeId: null,
        reason: "Event cancelled",
        evidenceUrl: "https://example.invalid/cancelled",
      },
    });
    expect(voided.statusCode, voided.body).toBe(200);
    expect(await wallet(u)).toBe(1000);
    const activity = (
      await app.inject({ url: "/api/v1/me/activity", headers: auth(u) })
    ).json();
    expect(activity.items.map((i: { kind: string }) => i.kind)).toEqual([
      "REFUND",
      "PREDICTION",
      "PREDICTION",
      "SIGNUP_GRANT",
    ]);
    expect(
      activity.items.reduce(
        (s: number, i: { amount: number }) => s + i.amount,
        0,
      ),
    ).toBe(1000);
    expect(await reconciles()).toBe(true);
  });

  it("keeps collateral above the worst-case payout across many random trades", async () => {
    const m = await liveMarket(["a", "b", "c", "d"]);
    const traders = await Promise.all(Array.from({ length: 4 }, () => user()));
    for (const t of traders) await wallet(t);
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
    for (let i = 0; i < 40; i++) {
      const t = traders[i % traders.length]!;
      await predict(
        t,
        m.id,
        m.outcomes[Math.floor(rand() * 4)]!,
        1 + Math.floor(rand() * 60),
      );
    }
    const state = (
      await owner.query(
        `SELECT (SELECT balance FROM raayo.ledger_accounts WHERE market_id=$1)::bigint AS collateral,
           (SELECT max(div(quantity,1000000)) FROM raayo.market_inventory WHERE market_id=$1)::bigint AS worst`,
        [m.id],
      )
    ).rows[0];
    expect(Number(state.collateral)).toBeGreaterThanOrEqual(
      Number(state.worst),
    );
  });
});

describe("market drafts and review", () => {
  it("lets a user draft and submit, forbids self-approval, and a second reviewer publishes", async () => {
    const author = await user();
    const draft = await app.inject({
      method: "POST",
      url: "/api/v1/market-drafts",
      headers: auth(author),
      payload: {
        eventId,
        question: "Will the synthetic index close higher this week?",
        marketType: "binary",
        locksAt: "2098-12-01T00:00:00Z",
        resolutionDeadline: "2098-12-05T00:00:00Z",
        timezone: "Asia/Kolkata",
        criteria:
          "Resolves YES if the official synthetic index closes above its opening level.",
        source: {
          authority: "Synthetic exchange",
          url: "https://example.invalid/index",
        },
        submit: true,
      },
    });
    expect(draft.statusCode, draft.body).toBe(200);
    const { id, slug } = draft.json();
    const mine = (
      await app.inject({ url: "/api/v1/me/markets", headers: auth(author) })
    ).json();
    expect(mine.items[0]).toMatchObject({
      id,
      status: "PENDING_REVIEW",
      eventTitle: "Trading event",
    });
    expect((await app.inject(`/api/v1/markets/${slug}`)).statusCode).toBe(404);
    const userApproves = await app.inject({
      method: "POST",
      url: `/api/v1/markets/${id}/review`,
      headers: auth(author),
      payload: {
        action: "APPROVE",
        expectedStatus: "PENDING_REVIEW",
        reason: "Looks good",
      },
    });
    expect(userApproves.statusCode).toBe(403);
    expect(
      (await app.inject({ url: "/api/v1/review/queue", headers: auth(author) }))
        .statusCode,
    ).toBe(403);
    const queue = (
      await app.inject({
        url: "/api/v1/review/queue",
        headers: auth(moderator),
      })
    ).json();
    expect(queue.markets.map((x: { id: string }) => x.id)).toContain(id);
    const approve = await app.inject({
      method: "POST",
      url: `/api/v1/markets/${id}/review`,
      headers: auth(moderator),
      payload: {
        action: "APPROVE",
        expectedStatus: "PENDING_REVIEW",
        reason: "Clear criteria and source",
        liquidity: 500,
      },
    });
    expect(approve.statusCode, approve.body).toBe(200);
    const live = (await app.inject(`/api/v1/markets/${slug}`)).json();
    expect(live).toMatchObject({ status: "LIVE", book: { liquidity: 500 } });
    const stale = await app.inject({
      method: "POST",
      url: `/api/v1/markets/${id}/review`,
      headers: auth(moderator),
      payload: {
        action: "APPROVE",
        expectedStatus: "PENDING_REVIEW",
        reason: "Twice",
      },
    });
    expect(stale.json().error.code).toBe("STALE_STATUS");
  });

  it("forbids a reviewer from approving their own market", async () => {
    const draft = await app.inject({
      method: "POST",
      url: "/api/v1/market-drafts",
      headers: auth(moderator),
      payload: {
        eventId,
        question: "Will the synthetic reviewer test resolve yes?",
        marketType: "multi_outcome",
        outcomes: ["Alpha", "Beta", "Gamma"],
        locksAt: "2098-12-01T00:00:00Z",
        resolutionDeadline: "2098-12-05T00:00:00Z",
        timezone: "Asia/Kolkata",
        criteria:
          "Resolves to the outcome named in the synthetic announcement.",
        source: { authority: "Synthetic", url: "https://example.invalid/a" },
        submit: true,
      },
    });
    expect(draft.statusCode, draft.body).toBe(200);
    const self = await app.inject({
      method: "POST",
      url: `/api/v1/markets/${draft.json().id}/review`,
      headers: auth(moderator),
      payload: {
        action: "APPROVE",
        expectedStatus: "PENDING_REVIEW",
        reason: "Mine",
      },
    });
    expect(self.json().error.code).toBe("SELF_REVIEW");
  });

  it("validates drafts before touching the database", async () => {
    const author = await user();
    const bad = await app.inject({
      method: "POST",
      url: "/api/v1/market-drafts",
      headers: auth(author),
      payload: {
        eventId,
        question: "Too soon?",
        marketType: "binary",
        locksAt: new Date(Date.now() + 60000).toISOString(),
        resolutionDeadline: "2098-12-05T00:00:00Z",
        timezone: "Asia/Kolkata",
        criteria: "short",
        source: { authority: "X", url: "http://insecure.invalid" },
      },
    });
    expect(bad.statusCode).toBe(400);
  });

  it("lets reviewers author and publish categories and events", async () => {
    const cat = await app.inject({
      method: "POST",
      url: "/api/v1/review/categories",
      headers: auth(moderator),
      payload: { name: "Monsoon" },
    });
    expect(cat.statusCode, cat.body).toBe(200);
    const ev = await app.inject({
      method: "POST",
      url: "/api/v1/review/events",
      headers: auth(moderator),
      payload: {
        title: "Monsoon onset over Kerala",
        scheduledDate: "2099-06-01",
        categoryIds: [cat.json().id],
      },
    });
    expect(ev.statusCode, ev.body).toBe(200);
    const publish = await app.inject({
      method: "POST",
      url: "/api/v1/review/publication",
      headers: auth(moderator),
      payload: {
        recordType: "event",
        recordId: ev.json().id,
        action: "PUBLISH",
        expectedVersion: 0,
        reason: "Ready",
      },
    });
    expect(publish.statusCode, publish.body).toBe(200);
    expect(
      (await app.inject(`/api/v1/events/${ev.json().slug}`)).statusCode,
    ).toBe(200);
    const plain = await user();
    expect(
      (
        await app.inject({
          method: "POST",
          url: "/api/v1/review/categories",
          headers: auth(plain),
          payload: { name: "Nope" },
        })
      ).statusCode,
    ).toBe(403);
  });
});

describe("saved items and roles", () => {
  it("keeps bookmarks and watchlist private to their owner and only for published records", async () => {
    const m = await liveMarket();
    const a = await user(),
      b = await user();
    expect(
      (
        await app.inject({
          method: "PUT",
          url: `/api/v1/me/saved/market/${m.id}`,
          headers: auth(a),
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: `/api/v1/me/saved/event/${eventId}`,
          headers: auth(a),
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "PUT",
          url: `/api/v1/me/saved/market/${m.id}`,
          headers: auth(a),
        })
      ).statusCode,
    ).toBe(200);
    const hidden = await app.inject({
      method: "PUT",
      url: `/api/v1/me/saved/category/${randomUUID()}`,
      headers: auth(a),
    });
    expect(hidden.statusCode).toBe(404);
    const mine = (
      await app.inject({ url: "/api/v1/me/saved", headers: auth(a) })
    ).json();
    expect(mine.items.map((i: { type: string }) => i.type).sort()).toEqual([
      "event",
      "market",
    ]);
    expect(
      (await app.inject({ url: "/api/v1/me/saved", headers: auth(b) })).json()
        .items,
    ).toEqual([]);
    await app.inject({
      method: "DELETE",
      url: `/api/v1/me/saved/market/${m.id}`,
      headers: auth(a),
    });
    const after = (
      await app.inject({
        url: "/api/v1/me/saved?type=market",
        headers: auth(a),
      })
    ).json();
    expect(after.items).toEqual([]);
  });

  it("audits every role change", async () => {
    const rows = (
      await owner.query(
        "SELECT to_role, reason FROM raayo.role_changes WHERE profile_id=$1",
        [moderator.id],
      )
    ).rows;
    expect(rows).toEqual([
      { to_role: "MODERATOR", reason: "Synthetic reviewer for tests" },
    ]);
    await expect(
      owner.query("DELETE FROM raayo.role_changes"),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
