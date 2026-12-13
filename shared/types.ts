// Shape of GET /check — shared by worker, extension and web page.

export type Level = "red" | "yellow" | "green" | "unknown";

export interface Seller {
  wallet: string;
  soldUsd: number; // sold since the post
  trades: number; // trades since the post
  boughtBeforePost: boolean; // sold since post but no buys in the window
  avgBuyUsd: number | null; // lifetime, from CoinGecko top traders / wallet PnL
  avgSellUsd: number | null;
  multiple: number | null; // avgSell / avgBuy
  realizedUsd: number | null;
  botLike: boolean;
}

/** How the post was matched to a token. */
export interface Resolution {
  via: "address" | "ticker";
  ticker?: string;
  candidates: number; // distinct Solana tokens using the ticker
  confident: boolean;
  alternatives?: { ca: string; name: string; liquidityUsd: number }[];
}

export interface CheckResult {
  kind?: "check";
  resolution?: Resolution;
  token: { ca: string; symbol: string; name: string; image: string | null };
  since: number; // unix seconds, post time
  asOf: number; // unix seconds
  price: { atPost: number | null; now: number; changePct: number | null };
  buyers: { count: number; underwater: number; underwaterPct: number | null };
  sellers: Seller[]; // top sellers since post, bots excluded first
  earlySellUsd: number; // sold since post by (non-bot) wallets that held before the post
  volume: { buyUsd: number; sellUsd: number };
  coverage: { trades: number; complete: boolean; botsExcluded: number };
  safety: {
    mintAuthority: boolean | null;
    freezeAuthority: boolean | null;
    honeypot: boolean | null;
    devHoldingPct: number | null;
    liquidityUsd: number | null;
    topPool: string | null;
  };
  verdict: { level: Level; headline: string; reasons: string[] };
}

/** Ticker-only post where several tokens share the ticker: no numbers, just the candidates. */
export interface AmbiguousResult {
  kind: "ambiguous";
  ticker: string;
  since: number;
  resolution: Resolution; // confident: false, alternatives = top candidates
  verdict: { level: "unknown"; headline: string; reasons: string[] };
}

export type CheckResponse = CheckResult | AmbiguousResult;

export interface CheckError {
  error: string;
  code: "bad_request" | "too_old" | "not_found" | "not_solana" | "upstream";
}
