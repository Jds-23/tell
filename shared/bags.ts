// Helpers for "My bags": the connected wallet's holdings from GET /holdings (CoinGecko balances + PnL).
import type { Holding } from "./types.ts";

export function uiAmount(raw: string, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

/** Raw amount for selling `pct` percent of a holding (100 sells everything). */
export function sellAmount(amountRaw: string, pct: number): string {
  if (pct >= 100) return amountRaw;
  return ((BigInt(amountRaw) * BigInt(Math.round(pct * 100))) / 10000n).toString();
}

/** Below this a holding counts as dust, hidden while "Hide balances under $0.01" is on. */
export const DUST_USD = 0.01;

/** Dust: worth less than DUST_USD, or no price at all (mostly spam airdrops). */
export function isDust(h: Holding): boolean {
  return h.valueUsd == null || h.valueUsd < DUST_USD;
}

/** Unrealised profit in percent of what the tokens still held cost. Null without an entry price. */
export function pnlPct(h: Holding): number | null {
  if (h.unrealizedUsd == null || h.avgBuyUsd == null) return null;
  const cost = h.avgBuyUsd * uiAmount(h.amountRaw, h.decimals);
  return cost > 0 ? (h.unrealizedUsd / cost) * 100 : null;
}

/** Totals over every holding: worth now, and profit over the ones with an entry price. */
export function totals(hs: Holding[]): { valueUsd: number; unrealizedUsd: number | null; pct: number | null } {
  let value = 0;
  let unreal = 0;
  let cost = 0;
  let any = false;
  for (const h of hs) {
    value += h.valueUsd ?? 0;
    if (h.unrealizedUsd != null && h.avgBuyUsd != null) {
      any = true;
      unreal += h.unrealizedUsd;
      cost += h.avgBuyUsd * uiAmount(h.amountRaw, h.decimals);
    }
  }
  return { valueUsd: value, unrealizedUsd: any ? unreal : null, pct: any && cost > 0 ? (unreal / cost) * 100 : null };
}
