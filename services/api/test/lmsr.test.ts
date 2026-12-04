import { describe, expect, it } from "vitest";
import { buy, cost, MICRO, prices, subsidy } from "../src/trading/lmsr.js";
import { slugify } from "../src/trading/dto.js";

describe("LMSR_V1 reference model", () => {
  it("starts uniform and keeps probabilities summing to one", () => {
    expect(prices([0, 0], 1000)).toEqual([0.5, 0.5]);
    const p = prices([120, 40, 7.5, 0], 300);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
    expect(p[0]).toBeGreaterThan(p[1]!);
  });

  it("never charges more than the budget and always rounds in favour of collateral", () => {
    let q = [0, 0, 0];
    for (const [k, budget] of [
      [0, 1],
      [1, 250],
      [2, 999],
      [0, 37],
      [0, 5000],
      [1, 3],
    ] as const) {
      const r = buy(q, 1000, k, budget);
      expect(r.charged).toBeLessThanOrEqual(budget);
      const next = [...q];
      next[k] = q[k]! + r.shares / MICRO;
      expect(r.charged).toBeGreaterThanOrEqual(
        cost(next, 1000) - cost(q, 1000),
      );
      q = next;
    }
  });

  it("bounds worst-case loss by the opening subsidy", () => {
    const b = 500;
    const q = [0, 0, 0, 0];
    let paid = 0;
    for (let i = 0; i < 200; i++) {
      const r = buy(q, b, i % 3, 40 + (i % 7));
      q[i % 3]! += r.shares / MICRO;
      paid += r.charged;
    }
    expect(subsidy(4, b) + paid).toBeGreaterThanOrEqual(Math.max(...q));
  });

  it("rejects empty, invalid and overflowing requests", () => {
    expect(buy([0, 0], 1000, 0, 0)).toEqual({ shares: 0, charged: 0 });
    expect(buy([0, 0], 1000, 5, 10)).toEqual({ shares: 0, charged: 0 });
    expect(buy([0, 0], 100, 0, 100000)).toEqual({ shares: 0, charged: 0 });
    expect(prices([1e9, 0], 100)).toEqual([1, 0]);
  });

  it("builds URL-safe slugs", () => {
    expect(slugify("Will India win the 2027 World Cup?", "a1b2c3")).toBe(
      "will-india-win-the-2027-world-cup-a1b2c3",
    );
    expect(slugify("???", "ff00aa")).toBe("ff00aa");
  });
});
