// Ticker -> Solana token resolution from /onchain/search/pools. Pure logic, unit tested.
import type { Lookalike } from "../../shared/types.ts";
export { NATIVE, NOT_CHECKABLE } from "../../shared/tickers.ts";

export interface Candidate {
  ca: string;
  symbol: string;
  name: string;
  liquidityUsd: number; // summed over the token's pools in the results
  volume24hUsd: number;
  listed: boolean; // CoinGecko has a coin page for this token
  fake: boolean; // the pool size it reports isn't believable, see looksFake
}

export interface Decision {
  confident: boolean;
  top: Candidate | null;
  candidates: Candidate[]; // ranked
  lookalike: Lookalike | null; // set when the pick was confident but the runner-up is close enough to warn about
}

const num = (s: unknown) => {
  const v = Number(s);
  return Number.isFinite(v) ? v : 0;
};

/** Pools below this are too small to be worth faking. */
export const FAKE_MIN_LIQ_USD = 100_000;
/** Reported liquidity per wallet that bought in the last 24 h, above which the size isn't believable. */
export const FAKE_USD_PER_BUYER = 100_000;

/**
 * Copycat tokens put their own supply in a pool at a made-up price, so it reports millions in liquidity
 * with only a few wallets trading it. Real pools seen so far stay under about $55k per daily buyer; fakes
 * are at $700k and up. Tokens CoinGecko lists are trusted. Unknown buyers (null): no call.
 */
export function looksFake(liquidityUsd: number, buyers24h: number | null, listed: boolean): boolean {
  if (listed || buyers24h == null || liquidityUsd < FAKE_MIN_LIQ_USD) return false;
  return liquidityUsd / Math.max(1, buyers24h) > FAKE_USD_PER_BUYER;
}

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Group search results by base token whose symbol equals the ticker (dogwifhat's symbol is "$WIF", so skip a leading $); rank by liquidity, then 24h volume, fakes last. */
export function rankCandidates(search: any, ticker: string): Candidate[] {
  const want = ticker.toUpperCase();
  const tokens = new Map<string, any>();
  for (const t of search?.included ?? []) if (t.type === "token") tokens.set(t.id, t.attributes);

  const byToken = new Map<string, Candidate>();
  const buyers = new Map<string, number>();
  for (const p of search?.data ?? []) {
    const base = tokens.get(p.relationships?.base_token?.data?.id);
    if (!base || String(base.symbol).replace(/^\$/, "").toUpperCase() !== want) continue;
    const c = byToken.get(base.address) ?? {
      ca: base.address,
      symbol: String(base.symbol).replace(/^\$/, ""),
      name: decodeEntities(String(base.name ?? "")),
      liquidityUsd: 0,
      volume24hUsd: 0,
      listed: Boolean(base.coingecko_coin_id),
      fake: false,
    };
    c.liquidityUsd += num(p.attributes?.reserve_in_usd);
    c.volume24hUsd += num(p.attributes?.volume_usd?.h24);
    byToken.set(base.address, c);
    const n = p.attributes?.transactions?.h24?.buyers;
    if (n != null) buyers.set(c.ca, (buyers.get(c.ca) ?? 0) + num(n));
  }
  for (const c of byToken.values()) c.fake = looksFake(c.liquidityUsd, buyers.get(c.ca) ?? null, c.listed);
  return [...byToken.values()].sort((a, b) => Number(a.fake) - Number(b.fake) || b.liquidityUsd - a.liquidityUsd || b.volume24hUsd - a.volume24hUsd);
}

/** Top token needs at least this much liquidity itself, so dust tokens never win by default. */
export const MIN_LIQ_USD = 10_000;
/** Liquidity ratio (top / runner-up) at or above which the pick is clear: no lookalike warning. */
export const CLEAR_RATIO = 5;
/** Ratio at or above which the pick stands with a "caution" lookalike warning (below CLEAR_RATIO). */
export const CAUTION_RATIO = 3;
/** Ratio at or above which the pick stands with a "high" lookalike warning (below CAUTION_RATIO); below it the user picks. */
export const PICK_RATIO = 2;

/**
 * Confident when exactly one token uses the ticker. Otherwise compares the top token's liquidity
 * with the runner-up's (ratio; runner-up at 0 counts as infinite):
 * - top < MIN_LIQ_USD, or ratio < PICK_RATIO: not confident, the user picks.
 * - ratio >= CLEAR_RATIO: confident, no lookalike.
 * - CAUTION_RATIO <= ratio < CLEAR_RATIO: confident, lookalike "caution".
 * - PICK_RATIO <= ratio < CAUTION_RATIO: confident, lookalike "high".
 * The lookalike names the runner-up.
 * Fakes don't count as the runner-up; if every token looks fake, the user picks. A token CoinGecko doesn't
 * list never wins over a listed one with MIN_LIQ_USD: the user picks.
 */
export function decide(candidates: Candidate[]): Decision {
  const top = candidates[0];
  const second = candidates.slice(1).find((c) => !c.fake);
  if (!top) return { confident: false, top: null, candidates, lookalike: null };
  const ask = { confident: false, top, candidates, lookalike: null };
  if (top.fake && candidates.length > 1) return ask;
  if (!top.listed && candidates.some((c) => c.listed && c.liquidityUsd >= MIN_LIQ_USD)) return ask;
  if (!second) return { confident: true, top, candidates, lookalike: null };
  const ratio = second.liquidityUsd > 0 ? top.liquidityUsd / second.liquidityUsd : Infinity;
  if (top.liquidityUsd < MIN_LIQ_USD || ratio < PICK_RATIO) return ask;
  if (ratio >= CLEAR_RATIO) return { confident: true, top, candidates, lookalike: null };
  const level = ratio >= CAUTION_RATIO ? "caution" : "high";
  return { confident: true, top, candidates, lookalike: { level, ratio, ca: second.ca, name: second.name } };
}
