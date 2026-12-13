import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { PricesFailure, prices } from "../src/prices.ts";

const A = "NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump";
const B = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

afterEach(() => vi.restoreAllMocks());

describe("prices", () => {
  it("fetches every token in one call and maps missing ones to null", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ data: { attributes: { token_prices: { [A]: "0.0021" } } } })),
    );
    const r = await prices(new URLSearchParams({ ca: `${A},${B},${A}` }), "k", 7);
    expect(r).toEqual({ prices: { [A]: 0.0021, [B]: null }, asOf: 7 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0][0])).toBe(`https://pro-api.coingecko.com/api/v3/onchain/simple/networks/solana/token_price/${A},${B}`);
  });

  it("matches lowercased keys", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ data: { attributes: { token_prices: { [A.toLowerCase()]: "2" } } } })),
    );
    expect((await prices(new URLSearchParams({ ca: A }), "k")).prices[A]).toBe(2);
  });

  it.each([[""], ["abc"], [`${A},nope`]])("rejects bad ca %j", async (ca) => {
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(prices(new URLSearchParams({ ca }), "k")).rejects.toBeInstanceOf(PricesFailure);
    expect(spy).not.toHaveBeenCalled();
  });

  it("maps an upstream error to 502", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("x", { status: 429 }));
    await expect(prices(new URLSearchParams({ ca: A }), "k")).rejects.toMatchObject({ status: 502 });
  });
});
