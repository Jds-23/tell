import { describe, expect, it } from "vite-plus/test";
import { analyze, sellImpactPct, verdict, type AnalyzeInput, type RawTrade } from "../src/analyze.ts";
import type { CheckResult, Lookalike } from "../../shared/types.ts";

const CA = "Tok1111111111111111111111111111111111111pump";
const SOL = "So11111111111111111111111111111111111111112";

function buy(wallet: string, usd: number, price: number, ts = "2026-12-13T06:00:00Z"): RawTrade {
  return {
    tx_from_address: wallet,
    kind: "buy",
    block_timestamp: ts,
    from_token_address: SOL,
    to_token_address: CA,
    from_token_amount: "1",
    to_token_amount: String(usd / price),
    price_from_in_usd: "100",
    price_to_in_usd: String(price),
    volume_in_usd: String(usd),
  };
}

function sell(wallet: string, usd: number, price: number, ts = "2026-12-13T06:05:00Z"): RawTrade {
  return {
    tx_from_address: wallet,
    kind: "sell",
    block_timestamp: ts,
    from_token_address: CA,
    to_token_address: SOL,
    from_token_amount: String(usd / price),
    to_token_amount: "1",
    price_from_in_usd: String(price),
    price_to_in_usd: "100",
    volume_in_usd: String(usd),
  };
}

function input(trades: RawTrade[], over: Partial<AnalyzeInput> = {}): AnalyzeInput {
  return {
    ca: CA,
    since: 1797141600,
    asOf: 1797145200,
    token: { symbol: "TOK", name: "Tok", image: null, priceUsd: 1 },
    info: { mintAuthority: false, freezeAuthority: false, honeypot: false, devHoldingPct: 0 },
    topPool: { address: "pool", liquidityUsd: 1_000_000 },
    candleAtPost: null,
    trades,
    complete: true,
    traders: new Map(),
    ...over,
  };
}

describe("analyze", () => {
  it("counts post-buyers whose average entry is above today's price as underwater", () => {
    const trades = [
      ...Array.from({ length: 7 }, (_, k) => buy(`loser${k}`, 100, 2)), // entry 2 > now 1
      ...Array.from({ length: 3 }, (_, k) => buy(`winner${k}`, 100, 0.5)), // entry 0.5 < now 1
      ...Array.from({ length: 10 }, (_, k) => buy(`filler${k}`, 10, 0.9)),
    ];
    const r = analyze(input(trades));
    expect(r.buyers.count).toBe(20);
    expect(r.buyers.underwater).toBe(7);
    expect(r.buyers.underwaterPct).toBe(35);
  });

  it("excludes bot-like wallets from buyers and lists them last among sellers", () => {
    const bot = Array.from({ length: 20 }, () => sell("bot", 1000, 1));
    const r = analyze(input([...bot, sell("human", 50, 1), buy("b", 10, 2)]));
    expect(r.coverage.botsExcluded).toBe(1);
    expect(r.sellers[0].wallet).toBe("human");
    expect(r.sellers.at(-1)?.botLike).toBe(true);
  });

  it("flags early holders dumping into post buyers as red", () => {
    const trades = [
      ...Array.from({ length: 10 }, (_, k) => buy(`b${k}`, 100, 1)),
      sell("early", 5000, 1), // no buys in window -> held before the post
      ...Array.from({ length: 10 }, (_, k) => sell(`s${k}`, 1, 1)),
    ];
    const r = analyze(input(trades));
    expect(r.earlySellUsd).toBe(5010); // "early" + ten $1 sellers with no buys in window
    expect(r.verdict.level).toBe("red");
    expect(r.verdict.headline).toContain("before this post");
  });

  it("only counts sellers as early when their entry is verified or coverage is complete", () => {
    const trades = [sell("unknown", 900, 1), sell("cheap", 500, 1), sell("pricey", 400, 1)];
    const traders = new Map([
      ["cheap", { avgBuyUsd: 0.2, avgSellUsd: 1, realizedUsd: 400 }],
      ["pricey", { avgBuyUsd: 5, avgSellUsd: 1, realizedUsd: -1600 }],
    ]);
    const r = analyze(input(trades, { traders, complete: false, candleAtPost: 1 }));
    expect(r.earlySellUsd).toBe(500);
  });

  it("uses lifetime trader stats for the seller multiple", () => {
    const traders = new Map([["early", { avgBuyUsd: 0.1, avgSellUsd: 3, realizedUsd: 9000 }]]);
    const r = analyze(input([sell("early", 500, 1)], { traders }));
    expect(r.sellers[0].multiple).toBeCloseTo(30);
  });

  it("says almost everyone instead of 10 in 10", () => {
    const trades = Array.from({ length: 20 }, (_, k) => buy(`l${k}`, 100, 3));
    const r = analyze(input(trades));
    expect(r.verdict.headline).toBe("Almost everyone who bought since this post is losing money.");
  });

  it("gives a verdict with an early note when there are few trades", () => {
    const r = analyze(input([buy("a", 10, 1)]));
    expect(r.verdict.level).toBe("green");
    expect(r.verdict.headline).toBe("No warning signs so far, but it's early: only 1 trade since this post.");
    expect(r.verdict.reasons).toEqual([]);
  });

  it("says no trades yet instead of 0 trades", () => {
    const r = analyze(input([]));
    expect(r.verdict.headline).toBe("No warning signs so far, but it's early: no trades yet since this post.");
  });

  it("does not warn on a price drop alone", () => {
    const trades = Array.from({ length: 20 }, (_, k) => buy(`b${k}`, 100, 1));
    const r = analyze(input(trades, { candleAtPost: 2 }));
    expect(r.price.changePct).toBe(-50);
    expect(r.verdict.level).toBe("green");
    expect(r.verdict.reasons.join(" ")).not.toContain("Price is down");
  });

  it("warns on an extreme price drop", () => {
    const trades = Array.from({ length: 20 }, (_, k) => buy(`b${k}`, 100, 1));
    const r = analyze(input(trades, { candleAtPost: 2.5 }));
    expect(r.price.changePct).toBe(-60);
    expect(r.verdict.level).toBe("yellow");
    expect(r.verdict.headline).toBe("Price is down 60% since this post.");
  });

  it("leads with a real warning on thin data and lists the early note", () => {
    const info = { mintAuthority: false, freezeAuthority: false, honeypot: false, devHoldingPct: 20 };
    const r = analyze(input([buy("a", 10, 1), buy("b", 10, 1)], { info }));
    expect(r.verdict.level).toBe("yellow");
    expect(r.verdict.headline).toBe("The creator still holds 20% of the supply.");
    expect(r.verdict.reasons).toContain("It's early: only 2 trades since this post, so the buyer and seller numbers may change.");
  });

  it("red-flags mint authority regardless of trade count", () => {
    const r = analyze(input([], { info: { mintAuthority: true, freezeAuthority: false, honeypot: false, devHoldingPct: 0 } }));
    expect(r.verdict.level).toBe("red");
  });

  it("falls back to the earliest trade price when there is no candle", () => {
    const r = analyze(input([buy("a", 10, 4, "2026-12-13T06:10:00Z"), buy("b", 10, 2, "2026-12-13T06:01:00Z")]));
    expect(r.price.atPost).toBe(2);
    expect(r.price.changePct).toBe(-50);
  });
});

describe("verdict copycat", () => {
  it("is red, first, when the pool size isn't believable", () => {
    const r = analyze(input([buy("a", 100, 1)], { fakePool: { liquidityUsd: 162_024_503, buyers24h: 3 } }));
    expect(r.verdict.level).toBe("red");
    expect(r.verdict.headline).toBe("This may be a copycat: its pool claims $162.0M, but only 3 wallets bought it in the last day.");
    const none = analyze(input([], { fakePool: { liquidityUsd: 1e6, buyers24h: 0 } }));
    expect(none.verdict.headline).toContain("but nobody bought it in the last day.");
  });
});

describe("verdict lookalike", () => {
  const HIGH = "Two $TOK tokens are close in size: the other is only 2.4x smaller. Check the address before you buy.";
  const CAUTION = "Another $TOK token is a similar size (3.6x smaller). Make sure this is the one you mean.";

  // 20 buyers at today's price: enough trades, nobody underwater -> green on its own.
  const greenTrades = () => Array.from({ length: 20 }, (_, k) => buy(`b${k}`, 100, 1));

  function withLookalike(r: CheckResult, lookalike?: Lookalike): CheckResult["verdict"] {
    return verdict({ ...r, resolution: { via: "ticker", ticker: "TOK", candidates: 2, confident: true, lookalike } });
  }

  it("leaves the verdict unchanged without a lookalike", () => {
    const r = analyze(input(greenTrades()));
    expect(r.verdict.level).toBe("green");
    expect(withLookalike(r)).toEqual(r.verdict);
  });

  it("makes a high lookalike the red headline", () => {
    const r = analyze(input(greenTrades()));
    const v = withLookalike(r, { level: "high", ratio: 2.4, ca: "Other", name: "Other" });
    expect(v.level).toBe("red");
    expect(v.headline).toBe(HIGH);
  });

  it("puts a high lookalike ahead of sell-side reds", () => {
    const trades = [...greenTrades(), sell("early", 5000, 1)];
    const v = withLookalike(analyze(input(trades)), { level: "high", ratio: 2.44, ca: "Other", name: "Other" });
    expect(v.headline).toBe(HIGH);
    expect(v.reasons.some((x) => x.includes("before this post"))).toBe(true);
  });

  it("turns otherwise green data yellow on a caution lookalike", () => {
    const v = withLookalike(analyze(input(greenTrades())), { level: "caution", ratio: 3.6, ca: "Other", name: "Other" });
    expect(v.level).toBe("yellow");
    expect(v.headline).toBe(CAUTION);
  });

  it("keeps the sell signal as headline with a caution lookalike", () => {
    const trades = [...greenTrades(), sell("early", 5000, 1)];
    const v = withLookalike(analyze(input(trades)), { level: "caution", ratio: 3.6, ca: "Other", name: "Other" });
    expect(v.level).toBe("red");
    expect(v.headline).toContain("before this post");
    expect(v.reasons).toContain(CAUTION);
  });
});

describe("sellImpactPct", () => {
  it("matches constant-product impact", () => {
    // $10k pool -> $5k per side; selling $500 -> 500/5500 = 9.09%
    expect(sellImpactPct(500, 10_000)).toBeCloseTo(9.09, 1);
  });
});
