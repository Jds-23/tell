// Ticker -> Solana token resolution from /onchain/search/pools. Pure logic, unit tested.
export { NATIVE, NOT_CHECKABLE } from "../../shared/tickers.ts";

export interface Candidate {
  ca: string;
  symbol: string;
  name: string;
  liquidityUsd: number; // summed over the token's pools in the results
  volume24hUsd: number;
}

export interface Decision {
  confident: boolean;
  top: Candidate | null;
  candidates: Candidate[]; // ranked
}

const num = (s: unknown) => {
  const v = Number(s);
  return Number.isFinite(v) ? v : 0;
};

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Group search results by base token whose symbol equals the ticker; rank by liquidity, then 24h volume. */
export function rankCandidates(search: any, ticker: string): Candidate[] {
  const want = ticker.toUpperCase();
  const tokens = new Map<string, any>();
  for (const t of search?.included ?? []) if (t.type === "token") tokens.set(t.id, t.attributes);

  const byToken = new Map<string, Candidate>();
  for (const p of search?.data ?? []) {
    const base = tokens.get(p.relationships?.base_token?.data?.id);
    if (!base || String(base.symbol).toUpperCase() !== want) continue;
    const c = byToken.get(base.address) ?? {
      ca: base.address,
      symbol: base.symbol,
      name: decodeEntities(String(base.name ?? "")),
      liquidityUsd: 0,
      volume24hUsd: 0,
    };
    c.liquidityUsd += num(p.attributes?.reserve_in_usd);
    c.volume24hUsd += num(p.attributes?.volume_usd?.h24);
    byToken.set(base.address, c);
  }
  return [...byToken.values()].sort((a, b) => b.liquidityUsd - a.liquidityUsd || b.volume24hUsd - a.volume24hUsd);
}

/** Top token must hold at least this many times the runner-up's liquidity to be picked without asking. */
export const DOMINANCE = 10;
/** ...and at least this much liquidity itself, so dust tokens never win by default. */
export const MIN_LIQ_USD = 10_000;

/**
 * Confident when exactly one token uses the ticker, or when the top one is a clear winner
 * (>= DOMINANCE x the runner-up's liquidity and >= MIN_LIQ_USD). Otherwise the user picks.
 */
export function decide(candidates: Candidate[]): Decision {
  const [top, second] = candidates;
  if (!top) return { confident: false, top: null, candidates };
  if (!second) return { confident: true, top, candidates };
  const dominant = top.liquidityUsd >= MIN_LIQ_USD && top.liquidityUsd >= DOMINANCE * second.liquidityUsd;
  return { confident: dominant, top, candidates };
}
