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

export const CONFIDENCE_RATIO = 5;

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

/** Confident when there is one token, or the top one has >= 5x the liquidity of the next. */
export function decide(candidates: Candidate[]): Decision {
  const [top, next] = candidates;
  if (!top) return { confident: false, top: null, candidates };
  const confident = !next || top.liquidityUsd >= CONFIDENCE_RATIO * next.liquidityUsd;
  return { confident, top, candidates };
}
