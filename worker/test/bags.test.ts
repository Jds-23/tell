import { describe, expect, it } from "vite-plus/test";
import { addBuy, applySell, bagKey, entryUsd, pnl, reconcile, sellAmount, type Bags } from "../../shared/bags.ts";
import type { BuyQuote, SellQuote } from "../../shared/types.ts";

const CA = "NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump";
const W = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const K = bagKey(W, CA);

const buy = (outAmount: string, priceUsdJup: number, inLamports = "10000000"): BuyQuote => ({
  ca: CA, symbol: "NV2", inLamports, outAmount, outUi: Number(outAmount) / 1e6, decimals: 6,
  priceUsdJup, priceUsdMarket: null, overMarketPct: null, requestId: "r", transaction: null, quotedAt: 0,
});
const sell = (inAmount: string, outUsd: number): SellQuote => ({
  ca: CA, symbol: "NV2", inAmount, inUi: Number(inAmount) / 1e6, decimals: 6, outLamports: "1", outSol: 0, outUsd,
  priceUsdJup: null, priceUsdMarket: null, overMarketPct: null, requestId: "r", transaction: null, quotedAt: 0,
});

describe("bags", () => {
  it("records a buy with its cost and entry", () => {
    const b = addBuy({}, W, buy("300000000", 0.002), "s1", 9)[K];
    expect(b).toMatchObject({ amountRaw: "300000000", costSol: 0.01, realizedUsd: 0, boughtAt: 9, lastSig: "s1" });
    expect(b.costUsd).toBeCloseTo(0.6, 9);
    expect(entryUsd(b)).toBeCloseTo(0.002, 12);
  });

  it("averages the entry over two buys", () => {
    let bags: Bags = addBuy({}, W, buy("100000000", 0.002), "s1");
    bags = addBuy(bags, W, buy("100000000", 0.004), "s2");
    expect(bags[K].amountRaw).toBe("200000000");
    expect(entryUsd(bags[K])).toBeCloseTo(0.003, 12);
    expect(bags[K].costSol).toBeCloseTo(0.02, 12);
  });

  it("computes unrealised profit", () => {
    const b = addBuy({}, W, buy("100000000", 0.002), "s")[K]; // 100 tokens, cost $0.2
    const p = pnl(b, 0.003);
    expect(p.valueUsd).toBeCloseTo(0.3, 9);
    expect(p.pnlUsd).toBeCloseTo(0.1, 9);
    expect(p.pnlPct).toBeCloseTo(50, 9);
    expect(pnl(b, null)).toEqual({ valueUsd: null, pnlUsd: null, pnlPct: null });
  });

  it("partial sell keeps the entry and books realised profit", () => {
    let bags = addBuy({}, W, buy("100000000", 0.002), "s"); // cost $0.2
    const half = sellAmount(bags[K], 50);
    expect(half).toBe("50000000");
    bags = applySell(bags, W, sell(half, 0.15), "x"); // sold half (cost $0.1) for $0.15
    expect(bags[K].amountRaw).toBe("50000000");
    expect(entryUsd(bags[K])).toBeCloseTo(0.002, 12);
    expect(bags[K].realizedUsd).toBeCloseTo(0.05, 9);
  });

  it("selling everything removes the bag", () => {
    const bags = addBuy({}, W, buy("100000000", 0.002), "s");
    expect(applySell(bags, W, sell(sellAmount(bags[K], 100), 0.1), "x")).toEqual({});
  });

  it("keeps bags per wallet", () => {
    const bags = addBuy(addBuy({}, W, buy("1", 1), "a"), "OtherWa11etxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", buy("2", 1), "b");
    expect(Object.keys(bags)).toHaveLength(2);
  });
});

describe("reconcile with the wallet's real balance", () => {
  const old = (amountRaw = "100000000") => ({ ...addBuy({}, W, buy(amountRaw, 0.002), "s", 0)[K], updatedAt: 0 });
  const LATER = 10 * 60_000;

  it("same balance: unchanged", () => {
    const b = old();
    expect(reconcile(b, "100000000", LATER)).toEqual({ bag: b, held: "same" });
  });

  it("not read: unchanged", () => {
    expect(reconcile(old(), null, LATER).held).toBe("unknown");
  });

  it("less: shrinks to the real amount and keeps the entry", () => {
    const { bag, held } = reconcile(old(), "25000000", LATER);
    expect(held).toBe("less");
    expect(bag.amountRaw).toBe("25000000");
    expect(entryUsd(bag)).toBeCloseTo(0.002, 12);
    expect(bag.costUsd).toBeCloseTo(0.05, 9);
  });

  it("none: zero bag", () => {
    const r = reconcile(old(), "0", LATER);
    expect([r.held, r.bag.amountRaw]).toEqual(["none", "0"]);
  });

  it("more: keeps Tell's part", () => {
    const b = old();
    expect(reconcile(b, "500000000", LATER)).toEqual({ bag: b, held: "more" });
  });

  it("ignores a lower balance right after a trade (RPC lag)", () => {
    const b = { ...old(), updatedAt: LATER - 5_000 };
    expect(reconcile(b, "0", LATER)).toEqual({ bag: b, held: "unknown" });
  });
});
