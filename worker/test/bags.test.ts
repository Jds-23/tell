import { describe, expect, it } from "vite-plus/test";
import { isDust, pnlPct, sellAmount, totals } from "../../shared/bags.ts";
import type { Holding } from "../../shared/types.ts";

const h = (over: Partial<Holding> = {}): Holding => ({
  ca: "NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump",
  symbol: "NV2",
  name: "",
  decimals: 6,
  amountRaw: "100000000", // 100 tokens
  priceUsd: 0.003,
  valueUsd: 0.3,
  avgBuyUsd: 0.002, // cost $0.2
  unrealizedUsd: 0.1,
  realizedUsd: 0,
  ...over,
});

describe("bags helpers", () => {
  it("sells a share of the raw amount, All sells everything", () => {
    expect(sellAmount("100000000", 25)).toBe("25000000");
    expect(sellAmount("100000000", 50)).toBe("50000000");
    expect(sellAmount("17316994", 100)).toBe("17316994");
    expect(sellAmount("3", 50)).toBe("1"); // rounds down, never more than held
  });

  it("profit % is unrealised over what the held tokens cost", () => {
    expect(pnlPct(h())).toBeCloseTo(50, 9);
    expect(pnlPct(h({ unrealizedUsd: -0.05 }))).toBeCloseTo(-25, 9);
  });

  it("no entry price, no profit %", () => {
    expect(pnlPct(h({ avgBuyUsd: null, unrealizedUsd: null }))).toBeNull();
    expect(pnlPct(h({ avgBuyUsd: 0 }))).toBeNull();
  });

  it("totals worth over everything and profit over tokens with an entry price", () => {
    const t = totals([h(), h({ ca: "x", valueUsd: 1, avgBuyUsd: null, unrealizedUsd: null })]);
    expect(t.valueUsd).toBeCloseTo(1.3, 9);
    expect(t.unrealizedUsd).toBeCloseTo(0.1, 9);
    expect(t.pct).toBeCloseTo(50, 9);
    expect(totals([h({ avgBuyUsd: null, unrealizedUsd: null })])).toEqual({ valueUsd: 0.3, unrealizedUsd: null, pct: null });
  });

  it("dust is worth under $0.01 or has no price", () => {
    expect(isDust(h({ valueUsd: 0.0099 }))).toBe(true);
    expect(isDust(h({ valueUsd: null }))).toBe(true);
    expect(isDust(h({ valueUsd: 0.01 }))).toBe(false);
    expect(isDust(h({ valueUsd: 0.0558 }))).toBe(false); // $mihao in the test wallet stays visible
  });
});
