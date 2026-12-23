import { describe, expect, it } from "vite-plus/test";
import { renderPanel, pct, pctDir } from "../../shared/panel.ts";
import type { CheckResult, Resolution } from "../../shared/types.ts";

function check(resolution?: Resolution): CheckResult {
  return {
    resolution,
    token: { ca: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk", image: null },
    since: 1735310764,
    asOf: 1735314364,
    price: { atPost: 1, now: 1, changePct: 0 },
    buyers: { count: 0, underwater: 0, underwaterPct: null },
    sellers: [],
    earlySellUsd: 0,
    volume: { buyUsd: 0, sellUsd: 0 },
    coverage: { trades: 0, complete: true, botsExcluded: 0 },
    safety: { mintAuthority: false, freezeAuthority: false, honeypot: false, devHoldingPct: null, liquidityUsd: null, topPool: null },
    verdict: { level: "green", headline: "Fine", reasons: [] },
  };
}

describe("renderPanel match note", () => {
  it("says 'the only' when one token uses the ticker", () => {
    const html = renderPanel(check({ via: "ticker", ticker: "BONK", candidates: 1, confident: true }));
    expect(html).toContain("No address in this post. Matched to the only $BONK on Solana.");
  });

  it("says 'the biggest of N' when several tokens share the ticker", () => {
    const html = renderPanel(check({ via: "ticker", ticker: "BONK", candidates: 4, confident: true }));
    expect(html).toContain("No address in this post. Matched to the biggest of 4 $BONK tokens on Solana.");
    expect(html).not.toContain("the only");
  });

  it("escapes the ticker", () => {
    const html = renderPanel(check({ via: "ticker", ticker: "<b>", candidates: 2, confident: true }));
    expect(html).toContain("the biggest of 2 $&lt;b&gt; tokens");
  });

  it("has no note when the post had an address", () => {
    const html = renderPanel(check({ via: "address", candidates: 1, confident: true }));
    expect(html).not.toContain('class="match"');
  });
});

describe("percent changes", () => {
  it("shows a flat price as 0.0% with no colour", () => {
    expect([pct(-0.01), pct(0), pct(0.04)]).toEqual(["0.0%", "0.0%", "0.0%"]);
    expect([pctDir(-0.01), pctDir(-0.2), pctDir(0.2)]).toEqual(["", "down", "up"]);
    expect([pct(-0.2), pct(13)]).toEqual(["-0.2%", "+13%"]);
  });
});
