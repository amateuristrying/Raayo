import type pg from "pg";
import { z } from "zod";
import { ApiError } from "../errors.js";
import { loadBooks, roundProbability } from "../trading/book.js";

const slug = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const slugParams = z.object({ slug }).strict();
export const catalogQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    after: z.uuid().optional(),
    q: z.string().trim().min(1).max(120).optional(),
  })
  .strict();
export const eventQuery = catalogQuery.extend({ category: slug.optional() });
export const marketQuery = eventQuery.extend({ event: slug.optional() });
export const categoryDto = z.object({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
});
export const eventDto = z.object({
  id: z.uuid(),
  slug: z.string(),
  title: z.string(),
  status: z.enum([
    "unknown",
    "scheduled",
    "ongoing",
    "completed",
    "postponed",
    "cancelled",
  ]),
  scheduledDate: z.string().nullable(),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  timezone: z.string().nullable(),
});
export const marketDto = z.object({
  id: z.uuid(),
  slug: z.string(),
  eventId: z.uuid(),
  eventSlug: z.string(),
  eventTitle: z.string(),
  category: z.object({ slug: z.string(), name: z.string() }).nullable(),
  question: z.string(),
  marketType: z.enum(["binary", "multi_outcome"]),
  status: z.enum(["LIVE", "LOCKED", "RESOLVING", "RESOLVED", "ARCHIVED"]),
  opensAt: z.iso.datetime(),
  locksAt: z.iso.datetime(),
  resolutionDeadline: z.iso.datetime(),
  pricing: z
    .object({
      volume: z.number().int(),
      tradeCount: z.number().int(),
      top: z
        .array(
          z.object({
            outcomeId: z.uuid(),
            label: z.string(),
            probability: z.number(),
          }),
        )
        .max(3),
    })
    .nullable(),
});
export const eventDetailDto = eventDto.extend({
  categories: z.array(categoryDto).max(50),
  hasMoreCategories: z.boolean(),
});
export const marketDetailDto = marketDto.extend({
  outcomes: z
    .array(
      z.object({
        id: z.uuid(),
        identifier: z.string(),
        label: z.string(),
        position: z.number().int(),
        probability: z.number().nullable(),
      }),
    )
    .min(2)
    .max(100),
  book: z
    .object({
      model: z.literal("LMSR_V1"),
      liquidity: z.number().int(),
      volume: z.number().int(),
      tradeCount: z.number().int(),
      version: z.number().int(),
    })
    .nullable(),
  resolution: z
    .object({
      kind: z.enum(["OUTCOME", "VOID"]),
      outcomeId: z.uuid().nullable(),
      reason: z.string(),
      evidenceUrl: z.string(),
      resolvedAt: z.iso.datetime(),
    })
    .nullable(),
  rules: z.object({
    version: z.number().int(),
    criteria: z.string(),
    resolutionDeadline: z.iso.datetime(),
    timezone: z.string(),
    ambiguityPolicy: z.string(),
    cancellationPolicy: z.string(),
    postponementPolicy: z.string(),
    voidRefundPolicy: z.string(),
  }),
  sources: z
    .array(
      z.object({
        authority: z.string(),
        url: z.string(),
        primary: z.boolean(),
      }),
    )
    .max(50),
  hasMoreSources: z.boolean(),
});
export const categoryPage = z.object({
  items: z.array(categoryDto),
  nextCursor: z.uuid().nullable(),
});
export const eventPage = z.object({
  items: z.array(eventDto),
  nextCursor: z.uuid().nullable(),
});
export const marketPage = z.object({
  items: z.array(marketDto),
  nextCursor: z.uuid().nullable(),
});
type Query = z.infer<typeof marketQuery>;
const eligible = "publication_state='PUBLISHED' AND provenance='production'";
const marketEligible =
  "m.provenance='production' AND m.published_at IS NOT NULL AND m.status IN ('LIVE','LOCKED','RESOLVING','RESOLVED','ARCHIVED')";
const eventColumns = `e.id,e.slug,e.title,e.status,e.scheduled_date::text AS "scheduledDate",
  e.starts_at AS "startsAt",e.ends_at AS "endsAt",e.timezone`;
const marketColumns = `m.id,m.slug,m.event_id AS "eventId",e.slug AS "eventSlug",e.title AS "eventTitle",m.question,m.market_type AS "marketType",
  m.status,m.opens_at AS "opensAt",m.locks_at AS "locksAt",m.resolution_deadline AS "resolutionDeadline",
  (SELECT jsonb_build_object('slug',cat.slug,'name',cat.name) FROM raayo.category_events ce JOIN raayo.categories cat ON cat.id=ce.category_id
    WHERE ce.event_id=e.id AND cat.publication_state='PUBLISHED' AND cat.provenance='production' ORDER BY cat.name LIMIT 1) AS category`;
function dates(row: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      value instanceof Date ? value.toISOString() : value,
    ]),
  );
}
function page<T extends { id: string }>(rows: T[], limit: number) {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? items.at(-1)!.id : null };
}

// A single read-only snapshot prevents withdrawal between a parent and its
// relationships from producing an internally inconsistent response.
export async function publicCatalog<T>(
  pool: pg.Pool | undefined,
  read: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  if (!pool)
    throw new ApiError(503, "CATALOG_UNAVAILABLE", "Catalog is not available");
  let client: pg.PoolClient | undefined;
  let failed = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout='2000ms'");
    await client.query("SET LOCAL lock_timeout='1000ms'");
    await client.query(
      "SELECT set_config('raayo.identity_issuer','',true),set_config('raayo.identity_subject','',true)",
    );
    const access = await client.query(`SELECT
      NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolcreatedb)
      AND count(*)=11 AND bool_and(t.relrowsecurity AND NOT pg_has_role(current_user,t.relowner,'MEMBER')) AS safe
      FROM pg_roles r CROSS JOIN pg_class t WHERE r.rolname=current_user
      AND t.oid IN ('raayo.categories'::regclass,'raayo.events'::regclass,'raayo.category_events'::regclass,
        'raayo.markets'::regclass,'raayo.market_outcomes'::regclass,'raayo.market_rule_versions'::regclass,'raayo.market_rule_sources'::regclass,
        'raayo.market_pricing'::regclass,'raayo.market_inventory'::regclass,'raayo.market_resolutions'::regclass,
        'raayo.market_price_points'::regclass)
      GROUP BY r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb`);
    if (access.rows[0]?.safe !== true)
      throw new ApiError(
        503,
        "DATABASE_ROLE_UNSAFE",
        "Catalog is not available",
      );
    const result = await read(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    failed = true;
    await client?.query("ROLLBACK").catch(() => {});
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, "CATALOG_UNAVAILABLE", "Catalog is not available");
  } finally {
    client?.release(failed);
  }
}
export async function listCategories(c: pg.PoolClient, q: Query) {
  const rows = (
    await c.query(
      `SELECT id,slug,name FROM raayo.categories WHERE ${eligible}
    AND ($1::uuid IS NULL OR id>$1) AND ($2::text IS NULL OR strpos(lower(name),lower($2))>0)
    ORDER BY id LIMIT $3`,
      [q.after ?? null, q.q ?? null, q.limit + 1],
    )
  ).rows;
  return categoryPage.parse(page(rows, q.limit));
}
export async function getCategory(c: pg.PoolClient, value: string) {
  const row = (
    await c.query(
      `SELECT id,slug,name FROM raayo.categories WHERE ${eligible} AND slug=$1`,
      [value],
    )
  ).rows[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Record not found");
  return categoryDto.parse(row);
}
export async function listEvents(c: pg.PoolClient, q: Query) {
  const rows = (
    await c.query(
      `SELECT ${eventColumns} FROM raayo.events e WHERE e.publication_state='PUBLISHED' AND e.provenance='production'
    AND ($1::uuid IS NULL OR e.id>$1) AND ($2::text IS NULL OR strpos(lower(e.title),lower($2))>0)
    AND ($3::text IS NULL OR EXISTS(SELECT 1 FROM raayo.category_events ce JOIN raayo.categories cat ON cat.id=ce.category_id
      WHERE ce.event_id=e.id AND cat.slug=$3 AND cat.publication_state='PUBLISHED' AND cat.provenance='production'))
    ORDER BY e.id LIMIT $4`,
      [q.after ?? null, q.q ?? null, q.category ?? null, q.limit + 1],
    )
  ).rows;
  return eventPage.parse(
    page(rows.map(dates) as z.infer<typeof eventDto>[], q.limit),
  );
}
export async function getEvent(c: pg.PoolClient, value: string) {
  const row = (
    await c.query(
      `SELECT ${eventColumns} FROM raayo.events e WHERE e.publication_state='PUBLISHED' AND e.provenance='production' AND e.slug=$1`,
      [value],
    )
  ).rows[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Record not found");
  const categories = (
    await c.query(
      `SELECT cat.id,cat.slug,cat.name FROM raayo.category_events ce JOIN raayo.categories cat ON cat.id=ce.category_id
    WHERE ce.event_id=$1 AND cat.publication_state='PUBLISHED' AND cat.provenance='production' ORDER BY cat.id LIMIT 51`,
      [row.id],
    )
  ).rows;
  return eventDetailDto.parse({
    ...dates(row),
    categories: categories.slice(0, 50),
    hasMoreCategories: categories.length > 50,
  });
}
export async function listMarkets(c: pg.PoolClient, q: Query) {
  const rows = (
    await c.query(
      `SELECT ${marketColumns} FROM raayo.markets m JOIN raayo.events e ON e.id=m.event_id
    WHERE ${marketEligible} AND e.publication_state='PUBLISHED' AND e.provenance='production'
    AND ($1::uuid IS NULL OR m.id>$1) AND ($2::text IS NULL OR strpos(lower(m.question),lower($2))>0)
    AND ($3::text IS NULL OR e.slug=$3)
    AND ($4::text IS NULL OR EXISTS(SELECT 1 FROM raayo.category_events ce JOIN raayo.categories cat ON cat.id=ce.category_id
      WHERE ce.event_id=e.id AND cat.slug=$4 AND cat.publication_state='PUBLISHED' AND cat.provenance='production'))
    ORDER BY m.id LIMIT $5`,
      [
        q.after ?? null,
        q.q ?? null,
        q.event ?? null,
        q.category ?? null,
        q.limit + 1,
      ],
    )
  ).rows;
  const items = rows.slice(0, q.limit);
  const books = await loadBooks(
    c,
    items.map((r) => r.id as string),
  );
  const labels = new Map<string, string>(
    books.size
      ? (
          await c.query(
            "SELECT id,label FROM raayo.market_outcomes WHERE market_id = ANY($1::uuid[])",
            [[...books.keys()]],
          )
        ).rows.map((r) => [r.id as string, r.label as string])
      : [],
  );
  const withPricing = rows.map((row) => {
    const book = books.get(row.id);
    return {
      ...dates(row),
      pricing: book
        ? {
            volume: book.volume,
            tradeCount: book.tradeCount,
            // Binary markets keep Yes/No order; others lead with the favourites.
            top: [...book.probabilities]
              .sort((a, b) => (row.marketType === "binary" ? 0 : b[1] - a[1]))
              .slice(0, 3)
              .map(([outcomeId, p]) => ({
                outcomeId,
                label: labels.get(outcomeId) ?? "",
                probability: roundProbability(p),
              })),
          }
        : null,
    };
  });
  return marketPage.parse(
    page(withPricing as z.infer<typeof marketDto>[], q.limit),
  );
}
export async function getMarket(c: pg.PoolClient, value: string) {
  const row = (
    await c.query(
      `SELECT ${marketColumns},m.active_rule_version AS version FROM raayo.markets m JOIN raayo.events e ON e.id=m.event_id
    WHERE ${marketEligible} AND e.publication_state='PUBLISHED' AND e.provenance='production' AND m.slug=$1`,
      [value],
    )
  ).rows[0];
  if (!row) throw new ApiError(404, "NOT_FOUND", "Record not found");
  const outcomes = (
    await c.query(
      "SELECT id,identifier,label,position FROM raayo.market_outcomes WHERE market_id=$1 ORDER BY position LIMIT 100",
      [row.id],
    )
  ).rows;
  const rules = (
    await c.query(
      `SELECT version,criteria,resolution_deadline AS "resolutionDeadline",timezone,ambiguity_policy AS "ambiguityPolicy",
    cancellation_policy AS "cancellationPolicy",postponement_policy AS "postponementPolicy",void_refund_policy AS "voidRefundPolicy"
    FROM raayo.market_rule_versions WHERE market_id=$1 AND version=$2`,
      [row.id, row.version],
    )
  ).rows[0];
  if (!rules)
    throw new ApiError(503, "CATALOG_UNAVAILABLE", "Catalog is not available");
  const sources = (
    await c.query(
      `SELECT authority,source_url AS url,is_primary AS "primary" FROM raayo.market_rule_sources
    WHERE market_id=$1 AND rule_version=$2 ORDER BY source_url LIMIT 51`,
      [row.id, row.version],
    )
  ).rows;
  const book = (await loadBooks(c, [row.id])).get(row.id);
  const resolution = (
    await c.query(
      `SELECT kind,outcome_id AS "outcomeId",reason,evidence_url AS "evidenceUrl",created_at AS "resolvedAt"
    FROM raayo.market_resolutions WHERE market_id=$1`,
      [row.id],
    )
  ).rows[0];
  return marketDetailDto.parse({
    ...dates(row),
    pricing: null,
    book: book
      ? {
          model: "LMSR_V1",
          liquidity: book.liquidity,
          volume: book.volume,
          tradeCount: book.tradeCount,
          version: book.version,
        }
      : null,
    resolution: resolution ? dates(resolution) : null,
    outcomes: outcomes.map((o) => ({
      ...o,
      probability:
        resolution || !book
          ? null
          : roundProbability(book.probabilities.get(o.id) ?? 0),
    })),
    rules: dates(rules),
    sources: sources.slice(0, 50),
    hasMoreSources: sources.length > 50,
  });
}

export const historyQuery = z
  .object({ points: z.coerce.number().int().min(2).max(200).default(120) })
  .strict();
export const historyDto = z.object({
  outcomes: z
    .array(z.object({ id: z.uuid(), label: z.string() }))
    .min(2)
    .max(100),
  points: z.array(
    z.object({
      at: z.iso.datetime(),
      version: z.number().int(),
      probabilities: z.array(z.number()),
    }),
  ),
});

/**
 * Probability history for a public market, oldest first, evenly thinned to at
 * most `points` snapshots while always keeping the first and the latest.
 */
export async function getHistory(c: pg.PoolClient, value: string, max: number) {
  const market = (
    await c.query(
      `SELECT m.id FROM raayo.markets m JOIN raayo.events e ON e.id=m.event_id
    WHERE ${marketEligible} AND e.publication_state='PUBLISHED' AND e.provenance='production' AND m.slug=$1`,
      [value],
    )
  ).rows[0];
  if (!market) throw new ApiError(404, "NOT_FOUND", "Record not found");
  const outcomes = (
    await c.query(
      "SELECT id,label FROM raayo.market_outcomes WHERE market_id=$1 ORDER BY position LIMIT 100",
      [market.id],
    )
  ).rows;
  const rows = (
    await c.query(
      `SELECT version::int AS version, probabilities, created_at AS at FROM (
         SELECT *, row_number() OVER (ORDER BY version) AS n, count(*) OVER () AS total
         FROM raayo.market_price_points WHERE market_id=$1) p
       WHERE n=1 OR n=total OR (n-1) % greatest(1, ceil(total::numeric / $2)::int) = 0
       ORDER BY version`,
      [market.id, max],
    )
  ).rows;
  return historyDto.parse({
    outcomes,
    points: rows.map((r) => ({
      at: (r.at as Date).toISOString(),
      version: r.version,
      probabilities: (r.probabilities as number[]).map(
        (p) => Math.round(p * 1e6) / 1e6,
      ),
    })),
  });
}
