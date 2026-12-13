import { describe, expect, it } from "vite-plus/test";
import { decide, rankCandidates } from "../src/resolve.ts";
import { tickerFromHref } from "../../shared/tickers.ts";

function search(pools: Array<{ ca: string; symbol: string; name?: string; liq: number; vol?: number }>) {
  const included = new Map<string, any>();
  const data = pools.map((p, k) => {
    included.set(`solana_${p.ca}`, {
      id: `solana_${p.ca}`,
      type: "token",
      attributes: { address: p.ca, symbol: p.symbol, name: p.name ?? p.symbol },
    });
    return {
      id: `solana_pool${k}`,
      type: "pool",
      attributes: { reserve_in_usd: String(p.liq), volume_usd: { h24: String(p.vol ?? 0) } },
      relationships: { base_token: { data: { id: `solana_${p.ca}`, type: "token" } } },
    };
  });
  return { data, included: [...included.values()] };
}

describe("rankCandidates", () => {
  it("keeps only exact symbol matches (case-insensitive) and sums liquidity per token", () => {
    const r = rankCandidates(
      search([
        { ca: "A", symbol: "Punch", liq: 300 },
        { ca: "A", symbol: "Punch", liq: 100 },
        { ca: "B", symbol: "PUNCH", liq: 50 },
        { ca: "C", symbol: "PunchFund", liq: 9999 },
      ]),
      "punch",
    );
    expect(r.map((c) => [c.ca, c.liquidityUsd])).toEqual([
      ["A", 400],
      ["B", 50],
    ]);
  });

  it("breaks liquidity ties with 24h volume", () => {
    const r = rankCandidates(search([{ ca: "A", symbol: "X", liq: 10, vol: 1 }, { ca: "B", symbol: "X", liq: 10, vol: 5 }]), "X");
    expect(r[0].ca).toBe("B");
  });

  it("decodes HTML entities in names", () => {
    const r = rankCandidates(search([{ ca: "A", symbol: "DJT", name: "Trump Media &amp; Tech", liq: 1 }]), "DJT");
    expect(r[0].name).toBe("Trump Media & Tech");
  });
});

describe("decide", () => {
  const c = (ca: string, liq: number) => ({ ca, symbol: "X", name: ca, liquidityUsd: liq, volume24hUsd: 0 });

  it("is confident with a single token", () => {
    expect(decide([c("A", 10)]).confident).toBe(true);
  });

  it("picks the top token when it clearly dominates the runner-up", () => {
    const d = decide([c("A", 1_000_000), c("B", 100)]);
    expect(d.confident).toBe(true);
    expect(d.top?.ca).toBe("A");
    expect(decide([c("A", 100_000), c("B", 10_000)]).confident).toBe(true); // exactly 10x
    expect(decide([c("A", 200_000), c("B", 20_000), c("C", 5)]).confident).toBe(true);
  });

  it("asks when the top tokens are close", () => {
    expect(decide([c("A", 50_000), c("B", 10_000)]).confident).toBe(false); // 5x
    expect(decide([c("A", 499), c("B", 100)]).confident).toBe(false);
  });

  it("asks when even the top token is too thin to trust", () => {
    expect(decide([c("A", 5_000), c("B", 1)]).confident).toBe(false);
  });

  it("has no top token when nothing matched", () => {
    expect(decide([]).top).toBeNull();
  });
});

describe("tickerFromHref", () => {
  it("reads the ticker from a smart tag link", () => {
    expect(tickerFromHref("/search?q=%24Punch+OR+solana%3ANV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump&src=smarttag_click")).toBe("PUNCH");
  });
  it("reads the ticker from a classic cashtag link", () => {
    expect(tickerFromHref("/search?q=%24WIF&src=cashtag_click")).toBe("WIF");
  });
  it("ignores non-cashtag links", () => {
    expect(tickerFromHref("/0x_abu/status/2131344996871647273")).toBeNull();
  });
});
