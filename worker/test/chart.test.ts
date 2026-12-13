import { describe, expect, it } from "vite-plus/test";
import { analyze, type AnalyzeInput } from "../src/analyze.ts";
import { chartFrame, fetchChart } from "../src/fetchCheck.ts";
import { priceChart, renderPanel } from "../../shared/panel.ts";
import type { PriceChart } from "../../shared/types.ts";

const SINCE = 1797141600;
const H = 3600;

describe("chartFrame", () => {
  it("looks back as long as the post is old, at least an hour", () => {
    expect(chartFrame(SINCE, SINCE + 3 * H).from).toBe(SINCE - 3 * H);
    expect(chartFrame(SINCE, SINCE + 600).from).toBe(SINCE - H);
  });

  it("picks the smallest candle that keeps the chart under 150 points", () => {
    expect(chartFrame(SINCE, SINCE + 600)).toMatchObject({ tf: "minute", aggregate: 1 }); // 70 min
    expect(chartFrame(SINCE, SINCE + 3 * H)).toMatchObject({ tf: "minute", aggregate: 5 }); // 6 h
    expect(chartFrame(SINCE, SINCE + 12 * H)).toMatchObject({ tf: "minute", aggregate: 15 }); // 24 h
    expect(chartFrame(SINCE, SINCE + 3 * 24 * H)).toMatchObject({ tf: "hour", aggregate: 1 }); // 6 days
    expect(chartFrame(SINCE, SINCE + 30 * 24 * H)).toMatchObject({ tf: "hour", aggregate: 12 }); // 60 days
  });

  it("asks for enough candles to cover the window, never over 1000", () => {
    for (const age of [600, 3 * H, 24 * H, 7 * 24 * H, 30 * 24 * H]) {
      const f = chartFrame(SINCE, SINCE + age);
      expect(f.limit * f.step).toBeGreaterThanOrEqual(SINCE + age - f.from);
      expect(f.limit).toBeLessThanOrEqual(1000);
    }
  });
});

describe("fetchChart", () => {
  const asOf = SINCE + 3 * H;

  it("returns close prices oldest first and asks the pool OHLCV endpoint", async () => {
    let path = "";
    let params: Record<string, string | number> = {};
    const list = [
      [asOf - 300, 1, 1, 1, 0.6, 10],
      [SINCE, 1, 1, 1, 1, 10],
      [SINCE - 2 * H, 1, 1, 1, 0.4, 10],
    ];
    const chart = await fetchChart(
      async (p, q) => {
        path = p;
        params = q ?? {};
        return { data: { attributes: { ohlcv_list: list } } };
      },
      "pool1",
      SINCE,
      asOf,
    );
    expect(path).toBe("/onchain/networks/solana/pools/pool1/ohlcv/minute");
    expect(params).toMatchObject({ aggregate: 5, before_timestamp: asOf, currency: "usd", token: "base" });
    expect(chart).toEqual({
      tf: "5m",
      points: [
        [SINCE - 2 * H, 0.4],
        [SINCE, 1],
        [asOf - 300, 0.6],
      ],
    });
  });

  it("is null when CoinGecko fails or has too few candles", async () => {
    expect(await fetchChart(async () => Promise.reject(new Error("429")), "p", SINCE, asOf)).toBeNull();
    const two = { data: { attributes: { ohlcv_list: [[SINCE, 1, 1, 1, 1, 1], [SINCE + 60, 1, 1, 1, 1, 1]] } } };
    expect(await fetchChart(async () => two, "p", SINCE, asOf)).toBeNull();
  });
});

function result(chart: PriceChart | null) {
  const i: AnalyzeInput = {
    ca: "Tok1111111111111111111111111111111111111pump",
    since: SINCE,
    asOf: SINCE + 3 * H,
    token: { symbol: "TOK", name: "Tok", image: null, priceUsd: 0.6 },
    info: { mintAuthority: false, freezeAuthority: false, honeypot: false, devHoldingPct: 0 },
    topPool: { address: "pool", liquidityUsd: 1_000_000 },
    candleAtPost: 1,
    chart,
    trades: [],
    complete: true,
    traders: new Map(),
  };
  return analyze(i);
}

const PUMP_DUMP: PriceChart = {
  tf: "5m",
  points: [
    [SINCE - 3 * H, 0.4],
    [SINCE - H, 0.7],
    [SINCE + H, 0.8],
    [SINCE + 2 * H, 0.65],
  ],
};

describe("priceChart", () => {
  it("draws both sides of the post with a marker and each side's change", () => {
    const html = priceChart(result(PUMP_DUMP));
    expect(html).toContain("<svg");
    expect(html).toContain('class="post"');
    expect(html).toContain('class="before"');
    expect(html).toContain('class="after"');
    expect(html).toContain('data-dir="up">+150%'); // 0.4 -> 1 before the post
    expect(html).toContain('data-dir="down">-40%'); // 1 -> 0.6 since
    expect(html).toContain('aria-label="Price rose 150% in the 3 h before the post, fell 40% since."');
  });

  it("is in the panel only when there is a chart with data before the post", () => {
    expect(renderPanel(result(PUMP_DUMP))).toContain('<section class="chart">');
    expect(renderPanel(result(null))).not.toContain('class="chart"');
    const afterOnly: PriceChart = { tf: "5m", points: PUMP_DUMP.points.slice(2).concat([[SINCE + 150 * 60, 0.6]]) };
    expect(priceChart(result(afterOnly))).toBe("");
  });
});
