import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import type pg from "pg";
import { z } from "zod";
import { ApiError, errorSchema } from "../errors.js";
import { trustedPrincipal } from "../identity/routes.js";
import { changePublication } from "../catalog/publication.js";
import { loadBooks, roundProbability } from "./book.js";
import { MICRO } from "./lmsr.js";
import { withIdentity, withPublic } from "./session.js";
import * as dto from "./dto.js";

type Hook = (request: FastifyRequest) => Promise<void>;
const iso = (value: unknown) =>
  value instanceof Date ? value.toISOString() : String(value);
const int = (value: unknown) => Number(value);
const suffix = () => randomBytes(3).toString("hex");
const defaults = {
  ambiguityPolicy:
    "If the primary source is unclear or contradictory, reviewers may extend resolution or void the market.",
  cancellationPolicy:
    "If the event is cancelled, the market is voided and every prediction is refunded.",
  postponementPolicy:
    "If the event is postponed beyond the resolution deadline, the market is voided and refunded.",
  voidRefundPolicy:
    "Voided markets refund the points each participant spent. Points have no cash value.",
};

export function registerTradingRoutes(
  instance: FastifyInstance,
  access: Hook,
  pool?: pg.Pool,
) {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  const errors = {
    400: errorSchema,
    401: errorSchema,
    403: errorSchema,
    404: errorSchema,
    409: errorSchema,
    429: errorSchema,
    500: errorSchema,
    503: errorSchema,
  };
  const secured = { security: [{ bearerAuth: [] }] };

  // ── Public pricing ──
  app.post(
    "/markets/:slug/quote",
    {
      schema: {
        tags: ["Predictions"],
        params: dto.slugParams,
        body: dto.quoteBody,
        response: { ...errors, 200: dto.quoteDto },
      },
    },
    async (req) =>
      withPublic(pool, async (c) => {
        const row = (
          await c.query(
            "SELECT raayo.quote_prediction(m.id,$2,$3) AS quote FROM raayo.markets m WHERE m.slug=$1",
            [req.params.slug, req.body.outcomeId, req.body.points],
          )
        ).rows[0];
        if (!row) throw new ApiError(404, "NOT_FOUND", "Record not found");
        return dto.quoteDto.parse({
          ...row.quote,
          probabilityBefore: roundProbability(row.quote.probabilityBefore),
          probabilityAfter: roundProbability(row.quote.probabilityAfter),
        });
      }),
  );

  // ── Account ──
  app.get(
    "/me/wallet",
    {
      onRequest: access,
      schema: {
        tags: ["Account"],
        ...secured,
        querystring: dto.emptyQuery,
        response: { ...errors, 200: dto.walletDto },
      },
    },
    async (req) =>
      withIdentity(pool, trustedPrincipal(req), async (c) => {
        const wallet = (await c.query("SELECT raayo.ensure_wallet() AS w"))
          .rows[0].w;
        return { balance: int(wallet.balance) };
      }),
  );

  app.get(
    "/me/portfolio",
    {
      onRequest: access,
      schema: {
        tags: ["Account"],
        ...secured,
        querystring: dto.emptyQuery,
        response: { ...errors, 200: dto.portfolioDto },
      },
    },
    async (req) =>
      withIdentity(pool, trustedPrincipal(req), async (c) => {
        const wallet = (await c.query("SELECT raayo.ensure_wallet() AS w"))
          .rows[0].w;
        const rows = (
          await c.query(
            `SELECT p.market_id AS "marketId", m.slug AS "marketSlug", m.question, m.status AS "marketStatus",
               m.locks_at AS "locksAt", p.outcome_id AS "outcomeId", o.label AS "outcomeLabel",
               p.shares::text AS shares, p.cost::text AS cost, r.kind AS "resolutionKind", r.outcome_id AS "resolutionOutcomeId"
             FROM raayo.positions p
             JOIN raayo.markets m ON m.id=p.market_id
             JOIN raayo.market_outcomes o ON o.market_id=p.market_id AND o.id=p.outcome_id
             LEFT JOIN raayo.market_resolutions r ON r.market_id=p.market_id
             WHERE p.profile_id=raayo.current_profile_id()
             ORDER BY p.updated_at DESC LIMIT 200`,
          )
        ).rows;
        const books = await loadBooks(c, [
          ...new Set(rows.map((r) => r.marketId as string)),
        ]);
        let invested = 0,
          estimated = 0,
          settled = 0,
          open = 0;
        const positions = rows.map((r) => {
          const shares = int(r.shares),
            costPaid = int(r.cost);
          const resolution = r.resolutionKind
            ? {
                kind: r.resolutionKind,
                outcomeId: r.resolutionOutcomeId,
                payout:
                  r.resolutionKind === "VOID"
                    ? costPaid
                    : r.resolutionOutcomeId === r.outcomeId
                      ? Math.floor(shares / MICRO)
                      : 0,
              }
            : null;
          const probability = resolution
            ? null
            : (books.get(r.marketId)?.probabilities.get(r.outcomeId) ?? null);
          const value =
            probability === null
              ? null
              : Math.round((shares / MICRO) * probability * 100) / 100;
          if (resolution) settled += resolution.payout;
          else {
            open += 1;
            invested += costPaid;
            estimated += value ?? 0;
          }
          return {
            marketId: r.marketId,
            marketSlug: r.marketSlug,
            question: r.question,
            marketStatus: r.marketStatus,
            locksAt: iso(r.locksAt),
            outcomeId: r.outcomeId,
            outcomeLabel: r.outcomeLabel,
            shares,
            cost: costPaid,
            probability:
              probability === null ? null : roundProbability(probability),
            estimatedValue: value,
            resolution,
          };
        });
        return {
          balance: int(wallet.balance),
          positions,
          summary: {
            openPositions: open,
            invested,
            estimatedValue: Math.round(estimated * 100) / 100,
            settledPayout: settled,
          },
        };
      }),
  );

  app.get(
    "/me/activity",
    {
      onRequest: access,
      schema: {
        tags: ["Account"],
        ...secured,
        querystring: dto.activityQuery,
        response: { ...errors, 200: dto.activityDto },
      },
    },
    async (req) =>
      withIdentity(pool, trustedPrincipal(req), async (c) => {
        await c.query("SELECT raayo.ensure_wallet()");
        const rows = (
          await c.query(
            `SELECT t.id, t.sequence::text AS sequence, t.kind, p.amount::text AS amount, t.created_at AS "createdAt",
               m.slug AS "marketSlug", m.question, o.label AS "outcomeLabel", pr.shares::text AS shares
             FROM raayo.ledger_postings p
             JOIN raayo.ledger_accounts a ON a.id=p.account_id AND a.kind='USER_POINTS' AND a.profile_id=raayo.current_profile_id()
             JOIN raayo.ledger_transactions t ON t.id=p.transaction_id
             LEFT JOIN raayo.markets m ON m.id=t.market_id
             LEFT JOIN raayo.predictions pr ON pr.ledger_transaction_id=t.id
             LEFT JOIN raayo.market_outcomes o ON o.market_id=pr.market_id AND o.id=pr.outcome_id
             WHERE ($1::bigint IS NULL OR t.sequence < $1)
             ORDER BY t.sequence DESC LIMIT $2`,
            [req.query.before ?? null, req.query.limit + 1],
          )
        ).rows;
        const items = rows.slice(0, req.query.limit).map((r) => ({
          id: r.id,
          sequence: int(r.sequence),
          kind: r.kind,
          amount: int(r.amount),
          createdAt: iso(r.createdAt),
          market: r.marketSlug
            ? { slug: r.marketSlug, question: r.question }
            : null,
          outcomeLabel: r.outcomeLabel ?? null,
          shares: r.shares === null ? null : int(r.shares),
        }));
        return {
          items,
          nextBefore:
            rows.length > req.query.limit ? items.at(-1)!.sequence : null,
        };
      }),
  );

  // ── Predictions ──
  app.post(
    "/predictions",
    {
      onRequest: access,
      schema: {
        tags: ["Predictions"],
        ...secured,
        headers: dto.idempotencyHeaders,
        body: dto.predictionBody,
        response: { ...errors, 200: dto.predictionDto },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) => {
          const b = req.body;
          const result = (
            await c.query(
              "SELECT raayo.place_prediction($1,$2,$3,$4,$5) AS r",
              [
                b.marketId,
                b.outcomeId,
                b.points,
                b.minShares,
                req.headers["idempotency-key"],
              ],
            )
          ).rows[0].r;
          return dto.predictionDto.parse({
            ...result,
            probabilityBefore: roundProbability(result.probabilityBefore),
            probabilityAfter: roundProbability(result.probabilityAfter),
            createdAt: new Date(result.createdAt).toISOString(),
          });
        },
        { unavailable: "PREDICTIONS_UNAVAILABLE" },
      ),
  );

  // ── Saved items: bookmarks (markets) and watchlist (events, categories) ──
  app.get(
    "/me/saved",
    {
      onRequest: access,
      schema: {
        tags: ["Account"],
        ...secured,
        querystring: dto.savedQuery,
        response: { ...errors, 200: dto.savedDto },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) => {
          const rows = (
            await c.query(
              `SELECT s.item_type AS type, s.item_id AS id, s.created_at AS "savedAt",
               coalesce(m.slug,e.slug,cat.slug) AS slug, coalesce(m.question,e.title,cat.name) AS title, m.status
             FROM raayo.saved_items s
             LEFT JOIN raayo.markets m ON s.item_type='market' AND m.id=s.item_id
             LEFT JOIN raayo.events e ON s.item_type='event' AND e.id=s.item_id AND e.publication_state='PUBLISHED'
             LEFT JOIN raayo.categories cat ON s.item_type='category' AND cat.id=s.item_id AND cat.publication_state='PUBLISHED'
             WHERE s.profile_id=raayo.current_profile_id() AND ($1::text IS NULL OR s.item_type=$1)
               AND coalesce(m.id,e.id,cat.id) IS NOT NULL
             ORDER BY s.created_at DESC LIMIT 500`,
              [req.query.type ?? null],
            )
          ).rows;
          return {
            items: rows.map((r) => ({
              ...r,
              status: r.status ?? null,
              savedAt: iso(r.savedAt),
            })),
          };
        },
        { readOnly: true },
      ),
  );
  app.put(
    "/me/saved/:type/:id",
    {
      onRequest: access,
      schema: {
        tags: ["Account"],
        ...secured,
        params: dto.savedParams,
        response: { ...errors, 200: dto.savedState },
      },
    },
    async (req) =>
      withIdentity(pool, trustedPrincipal(req), async (c) => {
        await c.query(
          "INSERT INTO raayo.saved_items(profile_id,item_type,item_id) VALUES(raayo.current_profile_id(),$1,$2) ON CONFLICT DO NOTHING",
          [req.params.type, req.params.id],
        );
        return { saved: true };
      }),
  );
  app.delete(
    "/me/saved/:type/:id",
    {
      onRequest: access,
      schema: {
        tags: ["Account"],
        ...secured,
        params: dto.savedParams,
        response: { ...errors, 200: dto.savedState },
      },
    },
    async (req) =>
      withIdentity(pool, trustedPrincipal(req), async (c) => {
        await c.query(
          "DELETE FROM raayo.saved_items WHERE profile_id=raayo.current_profile_id() AND item_type=$1 AND item_id=$2",
          [req.params.type, req.params.id],
        );
        return { saved: false };
      }),
  );

  // ── Market drafts and review ──
  app.post(
    "/market-drafts",
    {
      onRequest: access,
      schema: {
        tags: ["Markets"],
        ...secured,
        body: dto.draftBody,
        response: { ...errors, 200: dto.createdDto },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) => {
          const d = req.body;
          const slug = dto.slugify(d.question, suffix());
          const outcomes = d.outcomes ?? ["Yes", "No"];
          const id = (
            await c.query(
              "SELECT raayo.create_market_draft($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) AS id",
              [
                d.eventId,
                slug,
                d.question,
                d.marketType,
                outcomes,
                d.opensAt ?? new Date().toISOString(),
                d.locksAt,
                d.resolutionDeadline,
                d.timezone,
                d.criteria,
                d.ambiguityPolicy ?? defaults.ambiguityPolicy,
                d.cancellationPolicy ?? defaults.cancellationPolicy,
                d.postponementPolicy ?? defaults.postponementPolicy,
                d.voidRefundPolicy ?? defaults.voidRefundPolicy,
                d.source.authority,
                d.source.url,
              ],
            )
          ).rows[0].id as string;
          if (d.submit)
            await c.query(
              "SELECT raayo.review_market($1,'SUBMIT','DRAFT','Submitted for review',NULL)",
              [id],
            );
          return { id, slug };
        },
        { unavailable: "MARKETS_UNAVAILABLE" },
      ),
  );
  app.get(
    "/me/markets",
    {
      onRequest: access,
      schema: {
        tags: ["Markets"],
        ...secured,
        querystring: dto.emptyQuery,
        response: { ...errors, 200: dto.myMarketsDto },
      },
    },
    async (req) =>
      withIdentity(pool, trustedPrincipal(req), async (c) => ({
        items: (await c.query("SELECT raayo.my_markets() AS m")).rows[0].m,
      })),
  );
  app.post(
    "/markets/:id/review",
    {
      onRequest: access,
      schema: {
        tags: ["Markets"],
        ...secured,
        params: dto.idParams,
        body: dto.reviewBody,
        response: { ...errors, 200: dto.reviewResult },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) =>
          (
            await c.query("SELECT raayo.review_market($1,$2,$3,$4,$5) AS r", [
              req.params.id,
              req.body.action,
              req.body.expectedStatus,
              req.body.reason,
              req.body.liquidity ?? null,
            ])
          ).rows[0].r,
        { unavailable: "MARKETS_UNAVAILABLE" },
      ),
  );

  // ── Reviewer-only ──
  app.get(
    "/review/queue",
    {
      onRequest: access,
      schema: {
        tags: ["Review"],
        ...secured,
        querystring: dto.emptyQuery,
        response: { ...errors, 200: dto.reviewQueueDto },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) =>
          (await c.query("SELECT raayo.review_queue() AS q")).rows[0].q,
        { unavailable: "REVIEW_UNAVAILABLE" },
      ),
  );
  app.post(
    "/review/markets/:id/resolve",
    {
      onRequest: access,
      schema: {
        tags: ["Review"],
        ...secured,
        params: dto.idParams,
        body: dto.resolveBody,
        response: { ...errors, 200: dto.resolveResult },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) => {
          const r = (
            await c.query("SELECT raayo.resolve_market($1,$2,$3,$4) AS r", [
              req.params.id,
              req.body.outcomeId,
              req.body.reason,
              req.body.evidenceUrl,
            ])
          ).rows[0].r;
          return { ...r, totalPaid: int(r.totalPaid) };
        },
        { unavailable: "REVIEW_UNAVAILABLE" },
      ),
  );
  app.post(
    "/review/categories",
    {
      onRequest: access,
      schema: {
        tags: ["Review"],
        ...secured,
        body: dto.categoryBody,
        response: { ...errors, 200: dto.createdDto },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) => {
          const slug = req.body.slug ?? dto.slugify(req.body.name, suffix());
          const id = (
            await c.query("SELECT raayo.create_category($1,$2) AS id", [
              slug,
              req.body.name,
            ])
          ).rows[0].id;
          return { id, slug };
        },
        { unavailable: "REVIEW_UNAVAILABLE" },
      ),
  );
  app.post(
    "/review/events",
    {
      onRequest: access,
      schema: {
        tags: ["Review"],
        ...secured,
        body: dto.eventBody,
        response: { ...errors, 200: dto.createdDto },
      },
    },
    async (req) =>
      withIdentity(
        pool,
        trustedPrincipal(req),
        async (c) => {
          const e = req.body;
          const slug = e.slug ?? dto.slugify(e.title, suffix());
          const id = (
            await c.query(
              "SELECT raayo.create_event($1,$2,$3,$4,$5,$6,$7) AS id",
              [
                slug,
                e.title,
                e.scheduledDate ?? null,
                e.startsAt ?? null,
                e.endsAt ?? null,
                e.timezone ?? null,
                e.categoryIds,
              ],
            )
          ).rows[0].id;
          return { id, slug };
        },
        { unavailable: "REVIEW_UNAVAILABLE" },
      ),
  );
  app.post(
    "/review/publication",
    {
      onRequest: access,
      schema: {
        tags: ["Review"],
        ...secured,
        body: dto.publicationBody,
        response: { ...errors, 200: dto.publicationResult },
      },
    },
    async (req) => {
      if (!pool)
        throw new ApiError(
          503,
          "REVIEW_UNAVAILABLE",
          "Service is not available",
        );
      return changePublication(pool, trustedPrincipal(req), req.body);
    },
  );
}

export type TradingRoutes = z.infer<typeof dto.portfolioDto>;
