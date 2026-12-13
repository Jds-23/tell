import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { SOL_MINT, parseSol } from "../../shared/types.ts";
import { BuyFailure, execute, mapJupiterError, overMarketPct, priceUsdJup, quote, sellQuote, toUi } from "../src/buy.ts";

const CA = "NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump";
const TAKER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const KEYS = { jupiterKey: "jup-secret", coingeckoKey: "cg-secret" };

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const order = (over: Record<string, unknown> = {}) => ({
  inAmount: "10000000",
  outAmount: "305260823",
  requestId: "req-1",
  transaction: null,
  inUsdValue: 0.6,
  router: "metis",
  ...over,
});

const cgTok = (attrs: Record<string, unknown>) => ({ data: { attributes: attrs } });

type Route = (url: URL, init?: RequestInit) => Response | Promise<Response>;

function mockFetch(routes: { jup?: Route; cg?: Route }) {
  const calls: { url: URL; init?: RequestInit }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push({ url, init });
    if (url.hostname === "api.jup.ag" && routes.jup) return routes.jup(url, init);
    if (url.hostname === "pro-api.coingecko.com" && routes.cg) return routes.cg(url, init);
    throw new Error(`unexpected fetch ${url.href}`);
  });
  return calls;
}

async function failure(p: Promise<unknown>): Promise<BuyFailure> {
  try {
    await p;
  } catch (e) {
    if (e instanceof BuyFailure) return e;
    throw e;
  }
  throw new Error("expected a BuyFailure");
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("pure helpers", () => {
  it("converts raw amounts with decimals", () => {
    expect(toUi("305260823", 6)).toBeCloseTo(305.260823, 9);
    expect(toUi("1000000000", 9)).toBe(1);
  });

  it("prices the route per token", () => {
    expect(priceUsdJup(0.6, 300)).toBeCloseTo(0.002, 12);
    expect(priceUsdJup(null, 300)).toBeNull();
    expect(priceUsdJup(0.6, 0)).toBeNull();
  });

  it("overMarketPct is positive when paying above market", () => {
    expect(overMarketPct(1.05, 1)).toBeCloseTo(5, 9);
  });

  it("overMarketPct is negative when paying below market", () => {
    expect(overMarketPct(0.98, 1)).toBeCloseTo(-2, 9);
  });

  it("overMarketPct is null when an input is missing or zero", () => {
    expect(overMarketPct(null, 1)).toBeNull();
    expect(overMarketPct(1, null)).toBeNull();
    expect(overMarketPct(1, 0)).toBeNull();
  });
});

describe("mapJupiterError", () => {
  it("maps no route", () => {
    expect(mapJupiterError(400, { error: "Failed to get quotes" })).toMatchObject({ status: 404, body: { code: "no_route" } });
    expect(mapJupiterError(400, { error: "Could not find any route" })).toMatchObject({ status: 404, body: { code: "no_route" } });
  });
  it("maps slippage", () => {
    expect(mapJupiterError(200, { status: "Failed", code: 6001, error: "x" })).toMatchObject({ status: 409, body: { code: "slippage" } });
    expect(mapJupiterError(400, { error: "Slippage tolerance exceeded" })).toMatchObject({ status: 409, body: { code: "slippage" } });
  });
  it("maps expired", () => {
    expect(mapJupiterError(400, { code: -1, error: "Missing cached order" })).toMatchObject({ status: 410, body: { code: "expired" } });
    expect(mapJupiterError(200, { status: "Failed", code: -1005, error: "x" })).toMatchObject({ status: 410, body: { code: "expired" } });
    expect(mapJupiterError(400, { error: "Blockhash not found" })).toMatchObject({ status: 410, body: { code: "expired" } });
    expect(mapJupiterError(404, { error: "Request not found" })).toMatchObject({ status: 410, body: { code: "expired" } });
  });
  it("maps validation errors to bad_request", () => {
    expect(mapJupiterError(400, { error: "Invalid taker" })).toEqual({ status: 400, body: { code: "bad_request", error: "Invalid taker" } });
  });
  it("maps everything else to upstream", () => {
    expect(mapJupiterError(500, "oops")).toMatchObject({ status: 502, body: { code: "upstream" } });
    expect(mapJupiterError(429, { error: "Rate limited" })).toMatchObject({ status: 502, body: { code: "upstream" } });
  });
});

describe("quote", () => {
  it("parses the order into a BuyQuote with ui amounts and overpay", async () => {
    const calls = mockFetch({
      jup: () => jsonRes(order({ outAmount: "300000000" })), // 300 tokens at 6 decimals
      cg: () => jsonRes(cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.0019" })),
    });
    const q = await quote(new URLSearchParams({ ca: CA, sol: "0.01" }), KEYS, 123);
    expect(q).toMatchObject({
      ca: CA,
      symbol: "NV2",
      inLamports: "10000000",
      outAmount: "300000000",
      outUi: 300,
      decimals: 6,
      priceUsdMarket: 0.0019,
      requestId: "req-1",
      transaction: null,
      quotedAt: 123,
    });
    expect(q.priceUsdJup).toBeCloseTo(0.002, 12);
    expect(q.overMarketPct).toBeCloseTo((0.002 / 0.0019 - 1) * 100, 9);

    const j = calls.find((c) => c.url.hostname === "api.jup.ag")!;
    expect(j.url.pathname).toBe("/swap/v2/order");
    expect(j.url.searchParams.get("inputMint")).toBe(SOL_MINT);
    expect(j.url.searchParams.get("outputMint")).toBe(CA);
    expect(j.url.searchParams.get("amount")).toBe("10000000");
    expect(j.url.searchParams.has("taker")).toBe(false);
    expect((j.init!.headers as Record<string, string>)["x-api-key"]).toBe("jup-secret");
  });

  it("passes the taker and returns the transaction", async () => {
    const calls = mockFetch({
      jup: () => jsonRes(order({ transaction: "AQID" })),
      cg: () => jsonRes(cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.002" })),
    });
    const q = await quote(new URLSearchParams({ ca: CA, sol: "0.01", taker: TAKER }), KEYS);
    expect(q.transaction).toBe("AQID");
    expect(calls.find((c) => c.url.hostname === "api.jup.ag")!.url.searchParams.get("taker")).toBe(TAKER);
    expect(q.txError).toBeUndefined();
  });

  it("reports why no transaction was built for the taker", async () => {
    mockFetch({
      jup: () => jsonRes(order({ transaction: "", errorCode: 1, errorMessage: "Insufficient funds" })),
      cg: () => jsonRes(cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.002" })),
    });
    const q = await quote(new URLSearchParams({ ca: CA, sol: "0.01", taker: TAKER }), KEYS);
    expect(q.transaction).toBeNull();
    expect(q.txError).toBe("Insufficient funds");
  });

  it("falls back to CoinGecko SOL price when Jupiter has no inUsdValue", async () => {
    mockFetch({
      jup: () => jsonRes(order({ inUsdValue: undefined, outAmount: "1000000000" })), // 1000 tokens
      cg: (url) =>
        jsonRes(
          url.pathname.endsWith(SOL_MINT)
            ? cgTok({ symbol: "SOL", decimals: 9, price_usd: "200" })
            : cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.002" }),
        ),
    });
    const q = await quote(new URLSearchParams({ ca: CA, sol: "0.01" }), KEYS);
    expect(q.priceUsdJup).toBeCloseTo(0.002, 12); // 0.01 * 200 / 1000
    expect(q.overMarketPct).toBeCloseTo(0, 9);
  });

  it("returns null price fields when market price is missing", async () => {
    mockFetch({
      jup: () => jsonRes(order()),
      cg: () => jsonRes(cgTok({ symbol: "NV2", decimals: 6, price_usd: null })),
    });
    const q = await quote(new URLSearchParams({ ca: CA, sol: "0.01" }), KEYS);
    expect(q.priceUsdMarket).toBeNull();
    expect(q.overMarketPct).toBeNull();
  });

  it("maps a Jupiter no-route error", async () => {
    mockFetch({
      jup: () => jsonRes({ error: "Failed to get quotes" }, 400),
      cg: () => jsonRes(cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.002" })),
    });
    const e = await failure(quote(new URLSearchParams({ ca: CA, sol: "0.01" }), KEYS));
    expect([e.code, e.status]).toEqual(["no_route", 404]);
    expect(e.message).not.toContain("jup-secret");
  });

  it.each([
    [{ sol: "0.01" }],
    [{ ca: "abc", sol: "0.01" }],
    [{ ca: SOL_MINT, sol: "0.01" }],
    [{ ca: CA }],
    [{ ca: CA, sol: "0" }],
    [{ ca: CA, sol: "-1" }],
    [{ ca: CA, sol: "0.0009" }],
    [{ ca: CA, sol: "10.5" }],
    [{ ca: CA, sol: "abc" }],
    [{ ca: CA, sol: "0.01", taker: "not-a-wallet" }],
  ])("rejects bad params %j with 400", async (params) => {
    const spy = mockFetch({});
    const e = await failure(quote(new URLSearchParams(params as Record<string, string>), KEYS));
    expect([e.code, e.status]).toEqual(["bad_request", 400]);
    expect(spy).toHaveLength(0);
  });
});

describe("sellQuote", () => {
  it("quotes token -> SOL and prices the token from the SOL out", async () => {
    const calls = mockFetch({
      jup: () => jsonRes(order({ inAmount: "300000000", outAmount: "10000000", outUsdValue: 0.6, transaction: "AQID" })),
      cg: () => jsonRes(cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.0021" })),
    });
    const q = await sellQuote(new URLSearchParams({ ca: CA, amount: "300000000", taker: TAKER }), KEYS, 5);
    expect(q).toMatchObject({ ca: CA, symbol: "NV2", inAmount: "300000000", inUi: 300, outLamports: "10000000", outSol: 0.01, outUsd: 0.6, transaction: "AQID", quotedAt: 5 });
    expect(q.priceUsdJup).toBeCloseTo(0.002, 12);
    expect(q.overMarketPct).toBeLessThan(0); // selling under market
    const j = calls.find((c) => c.url.hostname === "api.jup.ag")!.url;
    expect([j.searchParams.get("inputMint"), j.searchParams.get("outputMint"), j.searchParams.get("amount"), j.searchParams.get("taker")]).toEqual([CA, SOL_MINT, "300000000", TAKER]);
  });

  it("falls back to CoinGecko SOL price when Jupiter has no outUsdValue", async () => {
    mockFetch({
      jup: () => jsonRes(order({ outAmount: "10000000" })),
      cg: (url) => jsonRes(url.pathname.endsWith(SOL_MINT) ? cgTok({ decimals: 9, price_usd: "200" }) : cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.002" })),
    });
    const q = await sellQuote(new URLSearchParams({ ca: CA, amount: "1000000000" }), KEYS);
    expect(q.outUsd).toBeCloseTo(2, 9);
    expect(q.priceUsdJup).toBeCloseTo(0.002, 12);
  });

  it("reports why no transaction was built (e.g. tokens already sold)", async () => {
    mockFetch({
      jup: () => jsonRes(order({ outAmount: "10000000", errorMessage: "Insufficient funds" })),
      cg: () => jsonRes(cgTok({ symbol: "NV2", decimals: 6, price_usd: "0.002" })),
    });
    const q = await sellQuote(new URLSearchParams({ ca: CA, amount: "1000", taker: TAKER }), KEYS);
    expect(q.transaction).toBeNull();
    expect(q.txError).toBe("Insufficient funds");
  });

  it.each([[{ amount: "1" }], [{ ca: SOL_MINT, amount: "1" }], [{ ca: CA }], [{ ca: CA, amount: "0" }], [{ ca: CA, amount: "1.5" }], [{ ca: CA, amount: "-3" }], [{ ca: CA, amount: "5", taker: "nope" }]])(
    "rejects bad params %j with 400",
    async (params) => {
      const spy = mockFetch({});
      const e = await failure(sellQuote(new URLSearchParams(params as Record<string, string>), KEYS));
      expect([e.code, e.status]).toEqual(["bad_request", 400]);
      expect(spy).toHaveLength(0);
    },
  );
});

describe("execute", () => {
  const body = { requestId: "req-1", signedTransaction: "AQID" };

  it("returns the signature on success", async () => {
    const calls = mockFetch({ jup: () => jsonRes({ status: "Success", signature: "sig123", code: 0 }) });
    await expect(execute(body, KEYS)).resolves.toEqual({ signature: "sig123", status: "Success" });
    expect(calls[0].url.pathname).toBe("/swap/v2/execute");
    expect(calls[0].init?.method).toBe("POST");
    expect(JSON.parse(calls[0].init?.body as string)).toEqual(body);
  });

  it("maps a failed transaction to tx_failed 422 with Jupiter's message", async () => {
    mockFetch({ jup: () => jsonRes({ status: "Failed", signature: "sig", code: -1000, error: "Failed to land" }) });
    const e = await failure(execute(body, KEYS));
    expect([e.code, e.status]).toEqual(["tx_failed", 422]);
    expect(e.message).toContain("Failed to land");
  });

  it("maps a failed slippage transaction to slippage", async () => {
    mockFetch({ jup: () => jsonRes({ status: "Failed", code: 6001, error: "Slippage" }) });
    const e = await failure(execute(body, KEYS));
    expect([e.code, e.status]).toEqual(["slippage", 409]);
  });

  it("maps an expired order to expired", async () => {
    mockFetch({ jup: () => jsonRes({ code: -1, error: "Missing cached order" }, 400) });
    const e = await failure(execute(body, KEYS));
    expect([e.code, e.status]).toEqual(["expired", 410]);
  });

  it.each([[null], [{}], [{ requestId: "r" }], [{ requestId: "r", signedTransaction: "not base64!" }]])(
    "rejects bad body %j with 400",
    async (b) => {
      const calls = mockFetch({});
      const e = await failure(execute(b, KEYS));
      expect([e.code, e.status]).toEqual(["bad_request", 400]);
      expect(calls).toHaveLength(0);
    },
  );
});

describe("parseSol (custom amount)", () => {
  it.each([
    ["0.001", 0.001],
    ["0,5", 0.5],
    [" 2 ", 2],
    ["10", 10],
    [".25", 0.25],
  ])("accepts %j", (t, n) => expect(parseSol(t)).toBe(n));
  it.each(["", "0", "0.0009", "10.01", "1e-3", "abc", "1.2.3", "-1"])("rejects %j", (t) => expect(parseSol(t)).toBeNull());
});
