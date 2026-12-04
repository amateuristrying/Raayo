import pg from "pg";
import { z } from "zod";
import { loadConfig, migrationUrl } from "../src/config.js";
import {
  decisions,
  fixtureId,
  FixtureError,
  loadInventory,
  requireDraft,
  sourceData,
} from "./fixture-inventory.js";

export function validateSeedEnvironment(env: NodeJS.ProcessEnv) {
  const config = loadConfig(env);
  const url = new URL(migrationUrl(env));
  if (
    !["development", "test"].includes(config.NODE_ENV) ||
    env.SEED_DEVELOPMENT !== "1" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !/^\/raayo_(dev|test)(_[a-z0-9]+)?$/.test(url.pathname)
  ) {
    throw new FixtureError(
      "SEED_TARGET_DENIED: explicit SEED_DEVELOPMENT=1, non-production mode and loopback raayo_dev/raayo_test database required",
    );
  }
  return { config, url: url.toString() };
}
const named = z.object({ id: z.string(), name: z.string() }).passthrough();
const eventRow = z.object({ id: z.string(), title: z.string() }).passthrough();
const provenance = { provenance: "development_fixture" };
type SeedTable =
  | "categories"
  | "entities"
  | "events"
  | "markets"
  | "market_outcomes"
  | "category_events"
  | "category_entities"
  | "event_entities";

// Keys are internal column names; values are always SQL parameters. A repeat
// verifies existing values rather than overwriting user edits or published data.
async function insertExact(
  client: pg.Client,
  table: SeedTable,
  values: Record<string, string | number | null>,
  keys = ["id"],
) {
  const columns = Object.keys(values);
  const params = Object.values(values);
  await client.query(
    `INSERT INTO raayo.${table} (${columns.join(",")}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(",")}) ON CONFLICT DO NOTHING`,
    params,
  );
  const result = await client.query(
    `SELECT ${columns.map((k) => (k === "scheduled_date" ? "scheduled_date::text AS scheduled_date" : k)).join(",")} FROM raayo.${table} WHERE ${keys.map((k, i) => `${k}=$${i + 1}`).join(" AND ")}`,
    keys.map((k) => values[k]),
  );
  if (
    result.rows.length !== 1 ||
    columns.some((k) => result.rows[0][k] !== values[k])
  )
    throw new FixtureError(
      `SEED_CONFLICT: ${table}:${keys.map((k) => values[k]).join("/")}; existing data differs, nothing overwritten`,
    );
}

export async function seedDevelopment(
  env: NodeJS.ProcessEnv,
  selected?: string[],
) {
  const { config, url } = validateSeedEnvironment(env);
  const inventory = await loadInventory();
  const drafts = (
    selected ?? decisions.filter((d) => d[2] !== null).map((d) => d[0])
  ).map(requireDraft);
  if (new Set(drafts.map((d) => d.id)).size !== drafts.length)
    throw new FixtureError("DUPLICATE_SEED_SELECTION");
  const categories = z
    .object({ all: z.array(named) })
    .parse(await sourceData("categoriesPage")).all;
  const homeCategories = z.array(named).parse(await sourceData("categories"));
  // Keep distinct taxonomy IDs distinct; no broad Finance/Economy or Movies/Bollywood merge.
  const categoryRows = [
    ...categories,
    ...homeCategories.filter(
      (c) =>
        !["all", "following"].includes(c.id) &&
        !categories.some((r) => r.id === c.id),
    ),
  ];
  const categoryNames: Record<string, string> = {
    politics: "Politics",
    cricket: "Cricket",
    sports: "Sports",
    movies: "Movies",
    entertainment: "Entertainment",
    celebrities: "Celebrities",
    markets: "Markets",
    economy: "Economy",
    technology: "Technology",
    business: "Business",
    "science-space": "Science & Space",
    mobility: "Mobility",
    world: "World",
    education: "Education",
    weather: "Weather",
    "festivals-culture": "Festivals & Culture",
    gaming: "Gaming",
    ipl: "IPL",
    bollywood: "Bollywood",
    finance: "Finance",
    tech: "Tech",
    startups: "Startups",
    science: "Science",
  };
  if (
    categoryRows.length !== 23 ||
    new Set(categoryRows.map((c) => c.id)).size !== 23 ||
    categoryRows.some((c) => categoryNames[c.id] !== c.name)
  )
    throw new FixtureError(
      "CATEGORY_MAPPING_CHANGED: review taxonomy before import",
    );
  const clusters = z.array(eventRow).parse(await sourceData("events"));
  const explore = z
    .object({
      entities: z.array(named.extend({ type: z.string() })),
      featuredEvents: z.array(eventRow.extend({ date: z.string() })),
      graph: z.array(named.extend({ type: z.string() })),
      rail: z.object({ recommendedEntities: z.array(named) }),
    })
    .parse(await sourceData("explore"));
  const events = [
    "lok-sabha-2024",
    "lok-sabha-2029",
    "ipl-2027",
    "union-budget-2028",
  ].map((id) => {
    const record = [...clusters, ...explore.featuredEvents].find(
      (e) => e.id === id,
    );
    const expected = {
      "lok-sabha-2024": "2024 Lok Sabha Elections",
      "lok-sabha-2029": "2029 Lok Sabha Elections",
      "ipl-2027": "IPL 2027",
      "union-budget-2028": "Union Budget 2028",
    }[id];
    if (!record || record.title !== expected)
      throw new FixtureError(`EVENT_MAPPING_CHANGED: ${id}`);
    return record;
  });
  if (
    explore.featuredEvents.find((e) => e.id === "union-budget-2028")?.date !==
    "1 Feb 2028"
  )
    throw new FixtureError("EVENT_DATE_CHANGED: union-budget-2028");
  const entityDecisions = [
    ["virat-kohli", "Virat Kohli", "person", "cricket"],
    ["narendra-modi", "Narendra Modi", "person", "politics"],
    ["rbi", "RBI", "organization", "economy"],
    ["tesla", "Tesla", "company", "business"],
    ["shah-rukh-khan", "Shah Rukh Khan", "person", "movies"],
    ["bcci", "BCCI", "organization", "cricket"],
    ["champions-trophy", "ICC Champions Trophy", "competition", "cricket"],
    ["rohit-sharma", "Rohit Sharma", "person", "cricket"],
    ["elon-musk", "Elon Musk", "person", "business"],
    ["bjp", "BJP", "organization", "politics"],
    ["openai", "OpenAI", "company", "technology"],
  ] as const;
  const entities = entityDecisions.map(([id, name, type, category]) => {
    const found = [
      ...explore.entities,
      ...explore.graph,
      ...explore.rail.recommendedEntities,
    ].find((e) => e.id === id);
    if (!found || found.name !== name)
      throw new FixtureError(`ENTITY_MAPPING_CHANGED: ${id}`);
    return { id, name, type, category };
  });
  const client = new pg.Client({
    connectionString: url,
    ssl:
      config.DATABASE_TLS === "verify-full"
        ? { rejectUnauthorized: true }
        : false,
    connectionTimeoutMillis: 3000,
    query_timeout: 10000,
    statement_timeout: 10000,
  });
  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(18271, 2)");
    for (const c of categoryRows)
      await insertExact(client, "categories", {
        id: fixtureId("category", c.id),
        slug: c.id,
        name: c.name,
        ...provenance,
        fixture_key: c.id,
      });
    for (const e of entities) {
      await insertExact(client, "entities", {
        id: fixtureId("entity", e.id),
        slug: e.id,
        name: e.name,
        entity_type: e.type,
        ...provenance,
        fixture_key: e.id,
      });
      await insertExact(
        client,
        "category_entities",
        {
          category_id: fixtureId("category", e.category),
          entity_id: fixtureId("entity", e.id),
        },
        ["category_id", "entity_id"],
      );
    }
    for (const e of events) {
      // Date-only source stays date-only. No invented start time or timezone.
      await insertExact(client, "events", {
        id: fixtureId("event", e.id),
        slug: e.id,
        title: e.title,
        status: "unknown",
        scheduled_date: e.id === "union-budget-2028" ? "2028-02-01" : null,
        starts_at: null,
        ends_at: null,
        timezone: null,
        ...provenance,
        fixture_key: e.id,
      });
      const category = e.id.startsWith("lok-sabha")
        ? "politics"
        : e.id === "ipl-2027"
          ? "cricket"
          : "economy";
      await insertExact(
        client,
        "category_events",
        {
          category_id: fixtureId("category", category),
          event_id: fixtureId("event", e.id),
        },
        ["category_id", "event_id"],
      );
    }
    for (const draft of drafts) {
      await insertExact(client, "markets", {
        id: fixtureId("market", draft.id),
        slug: `demo-${draft.id.replace(/--/g, "-")}`,
        event_id: fixtureId("event", draft.event),
        question: draft.title,
        market_type: "binary",
        status: "DRAFT",
        active_rule_version: null,
        opens_at: null,
        locks_at: null,
        resolution_deadline: null,
        creator_id: null,
        ...provenance,
        fixture_key: draft.id,
      });
      for (const [position, identifier] of ["yes", "no"].entries())
        await insertExact(client, "market_outcomes", {
          id: fixtureId("outcome", `${draft.id}:${identifier}`),
          market_id: fixtureId("market", draft.id),
          identifier,
          label: identifier === "yes" ? "Yes" : "No",
          position,
        });
    }
    await client.query("COMMIT");
    return {
      inventory: inventory.length,
      drafts: drafts.length,
      excluded: decisions.filter((d) => d[2] === null).length,
      categories: categoryRows.length,
      entities: entities.length,
      events: events.length,
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}
