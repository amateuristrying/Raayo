// Local, disposable Raayo stack for app and web development:
//   - a throwaway PostgreSQL 17 (embedded) with all migrations,
//   - the API on 127.0.0.1:3001,
//   - a stand-in for Supabase Auth on 127.0.0.1:3002 (phone code is always
//     123456; "Continue with Google" signs in a dev account),
//   - published sample categories, events and markets with simulated trading
//     history, and one pending proposal for the review queue.
// Phone +91 99999 99999 is a reviewer. Everything is deleted on Ctrl-C.
// The Android emulator reaches these as 10.0.2.2. Never point this at real data.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { disposableDatabase } from "./disposable-database.js";
import { migrate } from "./migration-runner.js";
import { buildApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db.js";
import { changePublication } from "../src/catalog/publication.js";
import { controlledIdentity } from "../test/identity-provider.js";

if (process.env.NODE_ENV === "production")
  throw new Error("DEV_STACK_REFUSES_PRODUCTION");
const API_PORT = Number(process.env.DEV_API_PORT ?? 3001);
const AUTH_PORT = Number(process.env.DEV_AUTH_PORT ?? 3002);

const database = await disposableDatabase();
const identity = await controlledIdentity({ port: AUTH_PORT });
const config = loadConfig({
  ...database.env,
  ...identity.env,
  NODE_ENV: "development",
  LOG_LEVEL: "warn",
  DATABASE_TIMEOUT_MS: "4000",
  RATE_LIMIT_MAX: "2000",
  HOST: "127.0.0.1",
  PORT: String(API_PORT),
  CORS_ORIGINS: "http://127.0.0.1:5178,http://localhost:5178",
});
const owner = new pg.Pool({
  connectionString: database.env.MIGRATION_DATABASE_URL,
});
const runtime = createPool(config);
let app: Awaited<ReturnType<typeof buildApp>> | undefined;
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await app?.close();
  await runtime.end();
  await owner.end();
  await identity.close();
  await database.close();
  process.stdout.write("Dev stack stopped and deleted.\n");
}
process.once("SIGINT", () => void stop());
process.once("SIGTERM", () => void stop());

// One clock reading, so a market and its rule version share exact timestamps.
const NOW = Date.now();
const days = (n: number) => new Date(NOW + n * 86_400_000).toISOString();

async function profile(subject: string, role = "USER", name?: string) {
  const id = (
    await owner.query(
      "INSERT INTO raayo.profiles(provider_issuer,provider_user_id,role,display_name) VALUES($1,$2,$3,$4) RETURNING id",
      [identity.issuer, subject, role, name ?? null],
    )
  ).rows[0].id as string;
  return id;
}

async function as<T>(subject: string, work: (c: pg.PoolClient) => Promise<T>) {
  const c = await runtime.connect();
  try {
    await c.query("BEGIN");
    await c.query(
      "SELECT set_config('raayo.identity_issuer',$1,true),set_config('raayo.identity_subject',$2,true)",
      [identity.issuer, subject],
    );
    const r = await work(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}

const CATEGORIES = [
  ["politics", "Politics"],
  ["cricket", "Cricket"],
  ["finance", "Finance"],
  ["movies", "Movies"],
  ["technology", "Technology"],
  ["startups", "Startups"],
  ["science", "Science"],
] as const;
const EVENTS = [
  ["india-vs-england-first-test", "India vs England, 1st Test", "cricket", 6],
  ["ipl-2027", "IPL 2027 season", "cricket", 110],
  [
    "up-assembly-election-2027",
    "Uttar Pradesh Assembly Election 2027",
    "politics",
    80,
  ],
  ["rbi-policy-february", "RBI monetary policy, February", "finance", 60],
  ["union-budget-2027", "Union Budget 2027", "finance", 58],
  ["box-office-early-2027", "Box office: early 2027 releases", "movies", 30],
  ["gaganyaan-crewed", "Gaganyaan crewed mission", "science", 200],
] as const;
const MARKETS: {
  slug: string;
  q: string;
  event: string;
  outcomes: string[];
  target: number[];
  closes: number;
  criteria: string;
  authority: string;
  url: string;
}[] = [
  {
    slug: "india-win-first-test",
    q: "Will India win the 1st Test against England?",
    event: "india-vs-england-first-test",
    outcomes: ["Yes", "No"],
    target: [0.62, 0.38],
    closes: 6,
    criteria:
      "Resolves Yes if India wins the match as recorded on the official scorecard. A draw, tie or abandonment resolves No.",
    authority: "BCCI",
    url: "https://www.bcci.tv",
  },
  {
    slug: "first-test-150-plus",
    q: "Will any batter score 150+ in the 1st Test?",
    event: "india-vs-england-first-test",
    outcomes: ["Yes", "No"],
    target: [0.34, 0.66],
    closes: 6,
    criteria:
      "Resolves Yes if any batter from either side scores 150 or more in a single innings of the match.",
    authority: "BCCI",
    url: "https://www.bcci.tv",
  },
  {
    slug: "ipl-2027-winner",
    q: "Which team will win IPL 2027?",
    event: "ipl-2027",
    outcomes: ["Mumbai", "Chennai", "Bengaluru", "Kolkata", "Another team"],
    target: [0.22, 0.2, 0.18, 0.16, 0.24],
    closes: 110,
    criteria:
      "Resolves to the team that wins the IPL 2027 final as announced by the league.",
    authority: "IPL",
    url: "https://www.iplt20.com",
  },
  {
    slug: "up-single-party-majority",
    q: "Will one party win a majority in the UP Assembly election?",
    event: "up-assembly-election-2027",
    outcomes: ["Yes", "No"],
    target: [0.58, 0.42],
    closes: 78,
    criteria:
      "Resolves Yes if a single party wins at least 202 of 403 seats in the official results.",
    authority: "Election Commission of India",
    url: "https://results.eci.gov.in",
  },
  {
    slug: "rbi-cut-february",
    q: "Will the RBI cut the repo rate in February?",
    event: "rbi-policy-february",
    outcomes: ["Yes", "No"],
    target: [0.41, 0.59],
    closes: 59,
    criteria:
      "Resolves Yes if the Monetary Policy Committee announces a reduction in the policy repo rate at its February meeting.",
    authority: "Reserve Bank of India",
    url: "https://www.rbi.org.in",
  },
  {
    slug: "budget-tax-slabs",
    q: "Will Budget 2027 change income tax slabs?",
    event: "union-budget-2027",
    outcomes: ["Yes", "No"],
    target: [0.48, 0.52],
    closes: 57,
    criteria:
      "Resolves Yes if the budget changes any income tax slab boundary or rate under the new regime.",
    authority: "Ministry of Finance",
    url: "https://www.indiabudget.gov.in",
  },
  {
    slug: "q1-release-500cr",
    q: "Will an early-2027 Hindi release cross ₹500 cr worldwide?",
    event: "box-office-early-2027",
    outcomes: ["Yes", "No"],
    target: [0.39, 0.61],
    closes: 120,
    criteria:
      "Resolves Yes if any Hindi film released between 1 January and 31 March 2027 reports worldwide gross above ₹500 crore by 30 June.",
    authority: "Producer announcements",
    url: "https://www.boxofficeindia.com",
  },
  {
    slug: "gaganyaan-2027",
    q: "Will Gaganyaan's first crewed flight launch in 2027?",
    event: "gaganyaan-crewed",
    outcomes: ["Yes", "No"],
    target: [0.31, 0.69],
    closes: 300,
    criteria:
      "Resolves Yes if ISRO launches a crewed Gaganyaan mission before 31 December 2027.",
    authority: "ISRO",
    url: "https://www.isro.gov.in",
  },
];

try {
  await migrate(database.env);
  const seedReviewer = randomUUID();
  await profile(seedReviewer, "MODERATOR", "Raayo team");
  const reviewer = {
    issuer: identity.issuer,
    subject: seedReviewer,
    sessionId: randomUUID(),
  };
  // Dev reviewer account for the app: +91 99999 99999.
  const devReviewer = randomUUID();
  identity.accounts.set("phone:919999999999", devReviewer);
  await profile(devReviewer, "MODERATOR", "Dev reviewer");

  const cats = new Map<string, string>();
  for (const [slug, name] of CATEGORIES) {
    const id = (
      await owner.query(
        "INSERT INTO raayo.categories(slug,name) VALUES($1,$2) RETURNING id",
        [slug, name],
      )
    ).rows[0].id;
    await changePublication(runtime, reviewer, {
      recordType: "category",
      recordId: id,
      action: "PUBLISH",
      expectedVersion: 0,
      reason: "Dev seed",
    });
    cats.set(slug, id);
  }
  const events = new Map<string, string>();
  for (const [slug, title, cat, inDays] of EVENTS) {
    const id = (
      await owner.query(
        "INSERT INTO raayo.events(slug,title,status,scheduled_date,timezone) VALUES($1,$2,'scheduled',$3::date,'Asia/Kolkata') RETURNING id",
        [slug, title, days(inDays).slice(0, 10)],
      )
    ).rows[0].id;
    await owner.query(
      "INSERT INTO raayo.category_events(category_id,event_id) VALUES($1,$2)",
      [cats.get(cat), id],
    );
    await changePublication(runtime, reviewer, {
      recordType: "event",
      recordId: id,
      action: "PUBLISH",
      expectedVersion: 0,
      reason: "Dev seed",
    });
    events.set(slug, id);
  }

  const markets: { id: string; outcomes: string[]; target: number[] }[] = [];
  for (const m of MARKETS) {
    const id = randomUUID();
    const c = await owner.connect();
    try {
      await c.query("BEGIN");
      await c.query(
        "INSERT INTO raayo.markets(id,slug,event_id,question,market_type) VALUES($1,$2,$3,$4,$5)",
        [
          id,
          m.slug,
          events.get(m.event),
          m.q,
          m.outcomes.length === 2 ? "binary" : "multi_outcome",
        ],
      );
      for (const [i, label] of m.outcomes.entries())
        await c.query(
          "INSERT INTO raayo.market_outcomes(market_id,identifier,label,position) VALUES($1,$2,$3,$4)",
          [
            id,
            m.outcomes.length === 2
              ? i === 0
                ? "yes"
                : "no"
              : `outcome-${i + 1}`,
            label,
            i,
          ],
        );
      await c.query(
        `INSERT INTO raayo.market_rule_versions(market_id,version,criteria,resolution_deadline,timezone,ambiguity_policy,cancellation_policy,postponement_policy,void_refund_policy)
         VALUES($1,1,$2,$3,'Asia/Kolkata',$4,$5,$6,$7)`,
        [
          id,
          m.criteria,
          days(m.closes + 3),
          "If the source is unclear or contradictory, reviewers may extend resolution or void the market.",
          "If the event is cancelled, the market is voided and every prediction is refunded.",
          "If the event is postponed beyond the deadline, the market is voided and refunded.",
          "Voided markets refund the points each participant spent. Points have no cash value.",
        ],
      );
      await c.query(
        "INSERT INTO raayo.market_rule_sources(market_id,rule_version,authority,source_url) VALUES($1,1,$2,$3)",
        [id, m.authority, m.url],
      );
      await c.query(
        "UPDATE raayo.markets SET active_rule_version=1,opens_at=$2,locks_at=$3,resolution_deadline=$4,status='PENDING_REVIEW' WHERE id=$1",
        [id, days(-20), days(m.closes), days(m.closes + 3)],
      );
      await c.query("UPDATE raayo.markets SET status='LIVE' WHERE id=$1", [id]);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
    const outcomes = (
      await owner.query(
        "SELECT id FROM raayo.market_outcomes WHERE market_id=$1 ORDER BY position",
        [id],
      )
    ).rows.map((r) => r.id as string);
    markets.push({ id, outcomes, target: m.target });
  }

  // Simulated traders nudge each market towards its target, leaving a price history.
  const bots = Array.from({ length: 14 }, () => randomUUID());
  for (const [i, b] of bots.entries()) {
    await profile(b, "USER", `Trader ${i + 1}`);
    await as(b, (c) => c.query("SELECT raayo.ensure_wallet()"));
  }
  let seed = 11;
  const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  for (const m of markets) {
    for (let t = 0; t < 26; t++) {
      const probs = (
        await owner.query(
          "SELECT probabilities FROM raayo.market_price_points WHERE market_id=$1 ORDER BY version DESC LIMIT 1",
          [m.id],
        )
      ).rows[0].probabilities as number[];
      const gaps = m.target.map(
        (p, i) => p - probs[i]! + (rand() - 0.5) * 0.08,
      );
      const k = gaps.indexOf(Math.max(...gaps));
      const bot = bots[Math.floor(rand() * bots.length)]!;
      await as(bot, (c) =>
        c.query("SELECT raayo.place_prediction($1,$2,$3,1,$4)", [
          m.id,
          m.outcomes[k],
          15 + Math.floor(rand() * 45),
          `seed_${randomUUID().replaceAll("-", "")}`,
        ]),
      ).catch(() => {});
    }
  }

  // One pending proposal from a trader, for the review queue.
  await as(bots[0]!, async (c) => {
    const draft = (
      await c.query(
        "SELECT raayo.create_market_draft($1,$2,$3,'binary',ARRAY['Yes','No'],$4,$5,$6,'Asia/Kolkata',$7,'A','C','P','V','MoSPI','https://mospi.gov.in') AS id",
        [
          events.get("union-budget-2027"),
          "gdp-above-7",
          "Will India's Q3 GDP growth print above 7%?",
          days(0),
          days(70),
          days(73),
          "Resolves Yes if the first advance estimate for Q3 real GDP growth published by MoSPI is above 7.0%.",
        ],
      )
    ).rows[0].id;
    await c.query(
      "SELECT raayo.review_market($1,'SUBMIT','DRAFT','Submitted for review',NULL)",
      [draft],
    );
  });

  app = await buildApp(config);
  await app.listen({ host: "127.0.0.1", port: API_PORT });
  process.stdout.write(
    [
      "",
      "Raayo dev stack is running (disposable; Ctrl-C deletes everything).",
      `  API:  http://127.0.0.1:${API_PORT}   (emulator: http://10.0.2.2:${API_PORT})`,
      `  Auth: http://127.0.0.1:${AUTH_PORT}   (emulator: http://10.0.2.2:${AUTH_PORT})`,
      "  Publishable key: sb_publishable_controlled_test",
      "  Phone sign-in code: 123456   Reviewer phone: +91 99999 99999",
      `  Seeded ${CATEGORIES.length} categories, ${EVENTS.length} events, ${MARKETS.length} markets, 1 pending proposal.`,
      "",
    ].join("\n"),
  );
} catch (error) {
  process.stderr.write(
    `Dev stack failed to start: ${(error as Error).message}\n`,
  );
  await stop();
  process.exitCode = 1;
}
