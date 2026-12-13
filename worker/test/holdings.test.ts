import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { SOL_MINT } from "../../shared/types.ts";
import { makeCg } from "../src/fetchCheck.ts";
import { HoldingsFailure, holdings } from "../src/holdings.ts";

const OWNER = "9E2PBFhSnTSwyUS8sCt27LrDhZS9NazfXTm2xvennhqj";
const MIHAO = "4CxjZyMNoF1p6eXHXHv1TWpS2X47CuUmLwtGe18spump";
const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const cg = makeCg("k");

// Shapes copied from live CoinGecko responses for this wallet (2026-12-13).
const balances = {
  data: {
    attributes: {
      balances: [
        { address: "11111111111111111111111111111111", token_type: "native", symbol: "SOL", decimals: 9, balance_raw: "25483208", price_usd: "57.46", value_usd: "1.464" },
        { address: USDT, token_type: "spl", name: "Tether USD", symbol: "USDT", decimals: 6, balance_raw: "357425", price_usd: "0.9968", value_usd: "0.3563" },
        { address: MIHAO, token_type: "spl", name: "ni hao cat", symbol: "mihao", decimals: 6, balance_raw: "17316994", price_usd: "0.003197", value_usd: "0.05536" },
        { address: SOL_MINT, token_type: "spl", symbol: "SOL", decimals: 9, balance_raw: "5", value_usd: "0" },
        { address: "Zero1111111111111111111111111111111111111", token_type: "spl", symbol: "Z", decimals: 6, balance_raw: "0" },
      ],
    },
  },
};
const pnl = {
  data: {
    attributes: {
      token_stats: [
        { address: MIHAO, average_buy_price_usd: "0.003341", unrealized_pnl_usd: "-0.00232", realized_pnl_usd: "0.0", total_buy_count: 1 },
        { address: SOL_MINT, average_buy_price_usd: "0.0", realized_pnl_usd: "0.0578", total_buy_count: 0 },
      ],
    },
  },
};

function mock(opts: { pnlStatus?: number; balStatus?: number } = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith("/balances")) return new Response(JSON.stringify(balances), { status: opts.balStatus ?? 200 });
    if (url.pathname.endsWith("/pnl")) return new Response(JSON.stringify(pnl), { status: opts.pnlStatus ?? 200 });
    throw new Error(`unexpected ${url}`);
  });
}

afterEach(() => vi.restoreAllMocks());

describe("holdings", () => {
  it("joins balances with PnL, splits out SOL, drops wSOL and empty accounts, biggest first", async () => {
    const spy = mock();
    const r = await holdings(new URLSearchParams({ owner: OWNER }), cg, 9);
    expect(r.sol).toEqual({ raw: "25483208", usd: 1.464 });
    expect(r.pnl).toBe(true);
    expect(r.asOf).toBe(9);
    expect(r.holdings.map((h) => h.symbol)).toEqual(["USDT", "mihao"]);
    expect(r.holdings[1]).toEqual({
      ca: MIHAO, symbol: "mihao", name: "ni hao cat", decimals: 6, amountRaw: "17316994", priceUsd: 0.003197, valueUsd: 0.05536,
      avgBuyUsd: 0.003341, unrealizedUsd: -0.00232, realizedUsd: 0,
    });
    // USDT came in by transfer: no buys, so no entry price.
    expect(r.holdings[0]).toMatchObject({ avgBuyUsd: null, unrealizedUsd: null, realizedUsd: null });
    const urls = spy.mock.calls.map((c) => new URL(String(c[0])));
    expect(urls.every((u) => u.searchParams.get("networks") === "solana")).toBe(true);
    expect(urls.map((u) => u.pathname).sort()).toEqual([`/api/v3/onchain/wallets/${OWNER}/balances`, `/api/v3/onchain/wallets/${OWNER}/pnl`]);
  });

  it("still returns holdings when PnL fails", async () => {
    mock({ pnlStatus: 500 });
    const r = await holdings(new URLSearchParams({ owner: OWNER }), cg);
    expect(r.pnl).toBe(false);
    expect(r.holdings).toHaveLength(2);
    expect(r.holdings.every((h) => h.avgBuyUsd == null && h.unrealizedUsd == null)).toBe(true);
  });

  it("fails with 502 when balances fail", async () => {
    mock({ balStatus: 500 });
    await expect(holdings(new URLSearchParams({ owner: OWNER }), cg)).rejects.toMatchObject({ status: 502 });
  });

  it.each([[""], ["nope"]])("rejects owner %j", async (owner) => {
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(holdings(new URLSearchParams({ owner }), cg)).rejects.toBeInstanceOf(HoldingsFailure);
    expect(spy).not.toHaveBeenCalled();
  });
});
