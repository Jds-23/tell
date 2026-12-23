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

/**
 * Ticker auto-picked while another token with the same ticker is close in liquidity.
 * caution: picked token has 3x to <5x the runner-up's liquidity. high: 2x to <3x.
 */
export interface Lookalike {
  level: "caution" | "high";
  ratio: number; // picked token's liquidity / runner-up's liquidity
  ca: string; // runner-up
  name: string;
}

/** How the post was matched to a token. */
export interface Resolution {
  via: "address" | "ticker";
  ticker?: string;
  candidates: number; // distinct Solana tokens using the ticker
  confident: boolean;
  alternatives?: { ca: string; name: string; liquidityUsd: number }[];
  lookalike?: Lookalike;
}

/** Close prices from the top pool, oldest first, covering about as long before the post as after. */
export interface PriceChart {
  points: [t: number, closeUsd: number][]; // unix seconds
  tf: string; // candle size, e.g. "5m", "1h"
}

export interface CheckResult {
  kind?: "check";
  resolution?: Resolution;
  token: { ca: string; symbol: string; name: string; image: string | null };
  since: number; // unix seconds, post time
  asOf: number; // unix seconds
  price: { atPost: number | null; now: number; changePct: number | null };
  chart?: PriceChart | null; // price before and after the post; missing on old results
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
    fakePool?: { liquidityUsd: number; buyers24h: number } | null; // the main pool's size isn't believable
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

// ---- Buy (GET /buy/quote, POST /buy/execute) ----

/** Fixed SOL amounts in the buy box; the third slot is an editable amount (BUY_CUSTOM_DEFAULT). */
export const BUY_PRESETS_SOL = [0.05, 0.1] as const;

/** The custom amount field: starts at the minimum, accepts BUY_MIN_SOL..BUY_MAX_SOL. */
export const BUY_MIN_SOL = 0.001;
export const BUY_MAX_SOL = 10;
export const BUY_CUSTOM_DEFAULT = "0.001";

/** Parses a typed SOL amount; null when it isn't a number in range. */
export function parseSol(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= BUY_MIN_SOL && n <= BUY_MAX_SOL ? n : null;
}

/** A quote is stale after this long; the panel re-fetches before buying. */
export const QUOTE_MAX_AGE_MS = 20_000;

export const SOL_MINT = "So11111111111111111111111111111111111111112";

/** GET /buy/quote?ca=<mint>&sol=<amount>&taker=<wallet?> */
export interface BuyQuote {
  ca: string;
  symbol: string;
  inLamports: string; // SOL in, raw
  outAmount: string; // token out, raw (smallest units)
  outUi: number; // token out, human units
  decimals: number;
  priceUsdJup: number | null; // effective USD per token from this route
  priceUsdMarket: number | null; // CoinGecko onchain price
  overMarketPct: number | null; // (jup / market - 1) * 100
  requestId: string; // Jupiter order id, needed for /buy/execute
  transaction: string | null; // base64 unsigned tx; null when no taker was given
  txError?: string; // taker given but no tx built, e.g. "Insufficient funds"
  quotedAt: number; // ms epoch
}

/** GET /sell/quote?ca=<mint>&amount=<raw token units>&taker=<wallet?>: token -> SOL. */
export interface SellQuote {
  ca: string;
  symbol: string;
  inAmount: string; // token in, raw
  inUi: number; // token in, human units
  decimals: number;
  outLamports: string; // SOL out, raw
  outSol: number;
  outUsd: number | null; // USD value of the SOL out
  priceUsdJup: number | null; // effective USD per token on this route
  priceUsdMarket: number | null;
  overMarketPct: number | null; // negative: selling under market
  requestId: string; // pass to /buy/execute (same Jupiter /execute)
  transaction: string | null;
  txError?: string;
  quotedAt: number;
}

/** One token the wallet holds (GET /holdings): CoinGecko wallet balances joined with wallet PnL. */
export interface Holding {
  ca: string;
  symbol: string;
  name: string;
  decimals: number;
  amountRaw: string; // held, raw units
  priceUsd: number | null;
  valueUsd: number | null;
  // From CoinGecko wallet PnL; null when it has no trades for this token (airdrop, transfer) or PnL failed.
  avgBuyUsd: number | null;
  unrealizedUsd: number | null;
  realizedUsd: number | null;
}

/** GET /holdings?owner=<wallet> */
export interface HoldingsRes {
  owner: string;
  sol: { raw: string; usd: number | null } | null; // native SOL, kept out of holdings
  holdings: Holding[]; // biggest value first
  pnl: boolean; // false: PnL call failed, so the PnL fields are all null
  asOf: number;
}

/** POST /buy/execute body */
export interface BuyExecuteReq {
  requestId: string;
  signedTransaction: string; // base64
}

export interface BuyExecuteRes {
  signature: string;
  status: "Success" | "Failed";
}

export type BuyErrorCode = "bad_request" | "no_route" | "slippage" | "expired" | "upstream" | "tx_failed";

export interface BuyError {
  error: string;
  code: BuyErrorCode;
}
