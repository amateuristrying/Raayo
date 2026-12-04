// Reference implementation of pricing model LMSR_V1. The database functions
// raayo.lmsr_* are authoritative for every executed prediction; this module
// derives displayed probabilities from published inventory and lets tests
// cross-check the SQL. Quantities are shares (micro-shares / 1e6), b is the
// liquidity parameter and budgets are whole points.

export const MICRO = 1_000_000;

function shifted(q: readonly number[], b: number) {
  const m = Math.max(...q) / b;
  const terms = q.map((v) => {
    const x = v / b - m;
    return x > -700 ? Math.exp(x) : 0;
  });
  return { m, terms, sum: terms.reduce((a, t) => a + t, 0) };
}

export function cost(q: readonly number[], b: number): number {
  const { m, sum } = shifted(q, b);
  return b * (m + Math.log(sum));
}

export function prices(q: readonly number[], b: number): number[] {
  const { terms, sum } = shifted(q, b);
  return terms.map((t) => t / sum);
}

/** Largest micro-share quantity of outcome k whose rounded-up cost fits the budget. */
export function buy(
  q: readonly number[],
  b: number,
  k: number,
  budget: number,
): { shares: number; charged: number } {
  const none = { shares: 0, charged: 0 };
  if (budget < 1 || k < 0 || k >= q.length || budget / b > 600) return none;
  const { m, terms, sum } = shifted(q, b);
  const target = sum * Math.exp(budget / b) - (sum - terms[k]!);
  let delta = Math.floor((b * (m + Math.log(target)) - q[k]!) * MICRO);
  const base = cost(q, b);
  let step = 1;
  for (let i = 0; i < 64; i++) {
    if (delta <= 0) return none;
    const next = [...q];
    next[k] = q[k]! + delta / MICRO;
    const c = cost(next, b) - base;
    if (Math.ceil(c) <= budget)
      return { shares: delta, charged: Math.max(Math.ceil(c), 1) };
    delta -= step;
    step *= 2;
  }
  return none;
}

/** Worst-case loss the platform subsidises when a market opens. */
export function subsidy(outcomes: number, b: number): number {
  return Math.ceil(b * Math.log(outcomes));
}
