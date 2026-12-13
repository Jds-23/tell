// Positions bought through Tell ("bags"), kept in chrome.storage.local under "bags".
// Amounts are raw token units as strings (BigInt math), so nothing is lost to float rounding.
import type { BuyQuote, SellQuote } from "./types.ts";

export interface Bag {
  ca: string;
  wallet: string; // the wallet that holds it
  symbol: string;
  decimals: number;
  amountRaw: string; // tokens still held, raw
  costUsd: number | null; // what the tokens still held cost, USD (null: unknown price at buy)
  costSol: number; // what the tokens still held cost, SOL
  realizedUsd: number; // profit/loss already taken by selling through Tell
  boughtAt: number; // ms, first buy
  lastSig: string;
}

export type Bags = Record<string, Bag>; // key: bagKey(wallet, ca)

export const bagKey = (wallet: string, ca: string) => `${wallet}:${ca}`;

const LAMPORTS = 1e9;

export function uiAmount(b: Pick<Bag, "amountRaw" | "decimals">): number {
  return Number(b.amountRaw) / 10 ** b.decimals;
}

/** Average entry price per token in USD. */
export function entryUsd(b: Bag): number | null {
  const ui = uiAmount(b);
  return b.costUsd != null && ui > 0 ? b.costUsd / ui : null;
}

/** Value now and unrealised profit at `priceUsd`. */
export function pnl(b: Bag, priceUsd: number | null): { valueUsd: number | null; pnlUsd: number | null; pnlPct: number | null } {
  const valueUsd = priceUsd != null ? uiAmount(b) * priceUsd : null;
  const pnlUsd = valueUsd != null && b.costUsd != null ? valueUsd - b.costUsd : null;
  const pnlPct = pnlUsd != null && b.costUsd ? (pnlUsd / b.costUsd) * 100 : null;
  return { valueUsd, pnlUsd, pnlPct };
}

/** Adds a filled buy. Several buys of one token average the entry. */
export function addBuy(bags: Bags, wallet: string, q: BuyQuote, sig: string, now = Date.now()): Bags {
  const key = bagKey(wallet, q.ca);
  const price = q.priceUsdJup ?? q.priceUsdMarket;
  const usd = price != null ? price * q.outUi : null;
  const sol = Number(q.inLamports) / LAMPORTS;
  const prev = bags[key];
  const next: Bag = prev
    ? {
        ...prev,
        symbol: q.symbol || prev.symbol,
        amountRaw: (BigInt(prev.amountRaw) + BigInt(q.outAmount)).toString(),
        costUsd: prev.costUsd != null && usd != null ? prev.costUsd + usd : null,
        costSol: prev.costSol + sol,
        lastSig: sig,
      }
    : {
        ca: q.ca,
        wallet,
        symbol: q.symbol,
        decimals: q.decimals,
        amountRaw: q.outAmount,
        costUsd: usd,
        costSol: sol,
        realizedUsd: 0,
        boughtAt: now,
        lastSig: sig,
      };
  return { ...bags, [key]: next };
}

/** Raw amount for selling `pct` percent of a bag (100 sells everything). */
export function sellAmount(b: Bag, pct: number): string {
  if (pct >= 100) return b.amountRaw;
  return ((BigInt(b.amountRaw) * BigInt(Math.round(pct * 100))) / 10000n).toString();
}

/** Takes a filled sell off the bag. Cost goes down in proportion, so the entry price stays. Empty bags are removed. */
export function applySell(bags: Bags, wallet: string, q: SellQuote, sig: string): Bags {
  const key = bagKey(wallet, q.ca);
  const prev = bags[key];
  if (!prev) return bags;
  const held = BigInt(prev.amountRaw);
  const sold = BigInt(q.inAmount) > held ? held : BigInt(q.inAmount);
  const left = held - sold;
  const frac = held > 0n ? Number(sold) / Number(held) : 1;
  const costOut = prev.costUsd != null ? prev.costUsd * frac : null;
  const realized = q.outUsd != null && costOut != null ? q.outUsd - costOut : 0;
  const { [key]: _, ...rest } = bags;
  if (left === 0n) return rest;
  return {
    ...rest,
    [key]: {
      ...prev,
      amountRaw: left.toString(),
      costUsd: prev.costUsd != null ? prev.costUsd - (costOut ?? 0) : null,
      costSol: prev.costSol * (1 - frac),
      realizedUsd: prev.realizedUsd + realized,
      lastSig: sig,
    },
  };
}
