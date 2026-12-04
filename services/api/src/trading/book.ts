import type pg from "pg";
import { MICRO, prices } from "./lmsr.js";

export interface MarketBook {
  liquidity: number;
  version: number;
  volume: number;
  tradeCount: number;
  probabilities: Map<string, number>;
}

/**
 * Current LMSR probabilities for the given markets, derived from published
 * inventory. Reads go through RLS, so only publicly visible books appear.
 */
export async function loadBooks(
  client: pg.PoolClient,
  marketIds: readonly string[],
): Promise<Map<string, MarketBook>> {
  const books = new Map<string, MarketBook>();
  if (marketIds.length === 0) return books;
  const rows = (
    await client.query(
      `SELECT i.market_id AS "marketId", i.outcome_id AS "outcomeId", i.quantity::text AS quantity,
        pr.liquidity, pr.version::text AS version, pr.volume::text AS volume, pr.trade_count AS "tradeCount"
       FROM raayo.market_inventory i
       JOIN raayo.market_pricing pr ON pr.market_id=i.market_id
       JOIN raayo.market_outcomes o ON o.market_id=i.market_id AND o.id=i.outcome_id
       WHERE i.market_id = ANY($1::uuid[])
       ORDER BY i.market_id, o.position`,
      [marketIds],
    )
  ).rows as {
    marketId: string;
    outcomeId: string;
    quantity: string;
    liquidity: number;
    version: string;
    volume: string;
    tradeCount: number;
  }[];
  const grouped = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = grouped.get(row.marketId) ?? [];
    list.push(row);
    grouped.set(row.marketId, list);
  }
  for (const [marketId, list] of grouped) {
    const first = list[0]!;
    const p = prices(
      list.map((r) => Number(r.quantity) / MICRO),
      first.liquidity,
    );
    books.set(marketId, {
      liquidity: first.liquidity,
      version: Number(first.version),
      volume: Number(first.volume),
      tradeCount: first.tradeCount,
      probabilities: new Map(list.map((r, i) => [r.outcomeId, p[i]!])),
    });
  }
  return books;
}

/** Rounds a probability for transport without implying false precision. */
export const roundProbability = (p: number) => Math.round(p * 1e6) / 1e6;
