import type { CheckResult, PriceChart } from "../../shared/types.ts";
import { analyze, topSellerWallets, type RawTrade, type TraderStats } from "./analyze.ts";
import { NATIVE, NOT_CHECKABLE, decide, looksFake, rankCandidates, type Decision } from "./resolve.ts";

const BASE = "https://pro-api.coingecko.com/api/v3";
const NET = "solana";
const SLICES = 4; // split the window so the sample covers all of it
const PAGES_PER_SLICE = 2;
const PER_PAGE = 300;
const MIN_TRADE_USD = 1; // drop dust
const MAX_WINDOW = 30 * 24 * 3600; // range endpoint limit

export class CheckFailure extends Error {
  constructor(
    message: string,
    public code: "bad_request" | "too_old" | "not_found" | "not_solana" | "upstream",
    public status: number,
  ) {
    super(message);
  }
}

type Cg = (path: string, params?: Record<string, string | number>) => Promise<any>;

const RESOLVE_TTL_MS = 5 * 60 * 1000;
const resolved = new Map<string, { at: number; decision: Decision }>();

/** Resolve a $TICKER to Solana tokens via CoinGecko onchain search (one page, 20 pools). */
export async function resolveTicker(cg: Cg, raw: string): Promise<Decision> {
  const ticker = raw.replace(/^\$/, "").toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{0,14}$/.test(ticker)) {
    throw new CheckFailure("symbol must be a ticker like PUNCH", "bad_request", 400);
  }
  if (ticker === NATIVE) {
    throw new CheckFailure("SOL is Solana's own coin, not a pool token, so there's nothing to check here.", "not_solana", 422);
  }
  if (NOT_CHECKABLE.has(ticker)) {
    throw new CheckFailure(`$${ticker} isn't a Solana token. Tell looks at Solana tokens.`, "not_solana", 422);
  }
  const hit = resolved.get(ticker);
  if (hit && Date.now() - hit.at < RESOLVE_TTL_MS) return hit.decision;

  const search = await cg(`/onchain/search/pools`, { query: ticker, network: NET, include: "base_token" });
  const decision = decide(rankCandidates(search, ticker));
  if (!decision.top) throw new CheckFailure(`No Solana token found for $${ticker}.`, "not_found", 404);
  if (resolved.size > 500) resolved.clear();
  resolved.set(ticker, { at: Date.now(), decision });
  return decision;
}

export function makeCg(key: string): Cg {
  return async (path, params = {}) => {
    const url = new URL(BASE + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
    const res = await fetch(url, { headers: { "x-cg-pro-api-key": key, accept: "application/json" } });
    if (res.status === 404) throw new CheckFailure("Token not found on CoinGecko", "not_found", 404);
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new CheckFailure(`CoinGecko ${res.status} on ${path}: ${body.slice(0, 200)}`, "upstream", 502);
    }
    return res.json();
  };
}

const num = (s: unknown): number | null => {
  if (s == null || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};

/** CoinGecko returns "yes"/"no" (or booleans) for authority flags. */
const flag = (v: unknown): boolean | null => {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const s = v.toLowerCase();
    if (s === "yes" || s === "true") return true;
    if (s === "no" || s === "false") return false;
  }
  return null;
};

async function fetchSlice(cg: Cg, ca: string, from: number, to: number) {
  const trades: RawTrade[] = [];
  let cursor: string | null = null;
  for (let p = 0; p < PAGES_PER_SLICE; p++) {
    const r: any = await cg(`/onchain/networks/${NET}/tokens/${ca}/trades/range`, {
      from,
      to,
      per_page: PER_PAGE,
      trade_volume_in_usd_greater_than: MIN_TRADE_USD,
      ...(cursor ? { cursor } : {}),
    });
    for (const t of r?.data ?? []) trades.push(t.attributes);
    cursor = r?.meta?.next_cursor ?? null;
    if (!cursor) return { trades, complete: true };
  }
  return { trades, complete: false };
}

async function fetchTrades(cg: Cg, ca: string, since: number, to: number) {
  const step = Math.ceil((to - since) / SLICES);
  const bounds = Array.from({ length: SLICES }, (_, k) => {
    const a = since + k * step;
    return [a, Math.min(to, a + step - 1)] as const;
  }).filter(([a, b]) => b > a);
  const parts = await Promise.all(bounds.map(([a, b]) => fetchSlice(cg, ca, a, b)));
  return {
    trades: parts.flatMap((p) => p.trades),
    complete: parts.every((p) => p.complete),
  };
}

async function fetchTopTraders(cg: Cg, ca: string): Promise<Map<string, TraderStats>> {
  const m = new Map<string, TraderStats>();
  try {
    const r = await cg(`/onchain/networks/${NET}/tokens/${ca}/top_traders`);
    for (const t of r?.data?.attributes?.traders ?? []) {
      m.set(t.address, {
        avgBuyUsd: num(t.average_buy_price_usd) || null,
        avgSellUsd: num(t.average_sell_price_usd) || null,
        realizedUsd: num(t.realized_pnl_usd),
      });
    }
  } catch {
    // optional enrichment
  }
  return m;
}

/** Wallet PnL fallback for sellers missing from top traders (works for older tokens). */
async function fillFromWalletPnl(cg: Cg, ca: string, wallets: string[], into: Map<string, TraderStats>) {
  await Promise.all(
    wallets.map(async (w) => {
      try {
        const r = await cg(`/onchain/wallets/${w}/pnl`, { networks: NET, sort: "total_sell_usd_desc", per_page: 300 });
        const s = (r?.data?.attributes?.token_stats ?? []).find((x: any) => x.address === ca);
        if (s) {
          into.set(w, {
            avgBuyUsd: num(s.average_buy_price_usd) || null,
            avgSellUsd: num(s.average_sell_price_usd) || null,
            realizedUsd: num(s.realized_pnl_usd),
          });
        }
      } catch {
        // optional enrichment
      }
    }),
  );
}

async function candleClose(cg: Cg, pool: string, since: number): Promise<number | null> {
  try {
    const r = await cg(`/onchain/networks/${NET}/pools/${pool}/ohlcv/minute`, {
      aggregate: 1,
      before_timestamp: since + 60,
      limit: 1,
      currency: "usd",
      token: "base",
    });
    const c = r?.data?.attributes?.ohlcv_list?.[0];
    // Only trust a candle from the post's own minute (or the one before).
    if (c && since - c[0] <= 120) return num(c[4]);
  } catch {
    // fall back to first trade price
  }
  return null;
}

// Candle sizes CoinGecko pool OHLCV accepts, smallest first.
const FRAMES = [
  { tf: "minute", aggregate: 1, step: 60, label: "1m" },
  { tf: "minute", aggregate: 5, step: 300, label: "5m" },
  { tf: "minute", aggregate: 15, step: 900, label: "15m" },
  { tf: "hour", aggregate: 1, step: 3600, label: "1h" },
  { tf: "hour", aggregate: 4, step: 14400, label: "4h" },
  { tf: "hour", aggregate: 12, step: 43200, label: "12h" },
  { tf: "day", aggregate: 1, step: 86400, label: "1d" },
] as const;
const CHART_MAX_POINTS = 150;
const CHART_MIN_BEFORE = 3600;

/** Chart window and candle size: as long before the post as since it (at least an hour), ≤ ~150 candles. */
export function chartFrame(since: number, asOf: number) {
  const from = since - Math.max(asOf - since, CHART_MIN_BEFORE);
  const span = asOf - from;
  const f = FRAMES.find((x) => span / x.step <= CHART_MAX_POINTS) ?? FRAMES[FRAMES.length - 1];
  return { ...f, from, limit: Math.min(1000, Math.ceil(span / f.step) + 1) };
}

/** Close prices of the top pool around the post. Null when CoinGecko has none: the chart is optional. */
export async function fetchChart(cg: Cg, pool: string, since: number, asOf: number): Promise<PriceChart | null> {
  const f = chartFrame(since, asOf);
  try {
    const r = await cg(`/onchain/networks/${NET}/pools/${pool}/ohlcv/${f.tf}`, {
      aggregate: f.aggregate,
      before_timestamp: asOf,
      limit: f.limit,
      currency: "usd",
      token: "base",
      include_empty_intervals: "true",
    });
    const list: unknown[][] = r?.data?.attributes?.ohlcv_list ?? [];
    const points = list
      .map((c) => [num(c[0]), num(c[4])] as const)
      .filter((p): p is [number, number] => p[0] != null && p[1] != null && p[1] > 0 && p[0] >= f.from - f.step)
      .sort((a, b) => a[0] - b[0]);
    return points.length >= 3 ? { points, tf: f.label } : null;
  } catch {
    return null;
  }
}

export async function fetchCheck(cg: Cg, ca: string, since: number): Promise<CheckResult> {
  const asOf = Math.floor(Date.now() / 1000) - 30; // range `to` may not be in the future
  if (since > asOf - 60) since = asOf - 60;
  if (asOf - since > MAX_WINDOW) {
    throw new CheckFailure("Post is older than 30 days; Tell only looks at the last 30 days.", "too_old", 422);
  }

  const [tok, info, tradeSet, traders] = await Promise.all([
    cg(`/onchain/networks/${NET}/tokens/${ca}`, { include: "top_pools" }),
    cg(`/onchain/networks/${NET}/tokens/${ca}/info`).catch(() => null),
    fetchTrades(cg, ca, since, asOf),
    fetchTopTraders(cg, ca),
  ]);

  const ta = tok?.data?.attributes ?? {};
  const pools: any[] = (tok?.included ?? []).filter((x: any) => x.type === "pool");
  pools.sort((a, b) => (num(b.attributes?.reserve_in_usd) ?? 0) - (num(a.attributes?.reserve_in_usd) ?? 0));
  const top = pools[0];
  const topPool = top
    ? { address: top.attributes.address as string, liquidityUsd: num(top.attributes.reserve_in_usd) ?? 0 }
    : null;
  const buyers24h = num(top?.attributes?.transactions?.h24?.buyers);
  const fakePool =
    topPool && buyers24h != null && looksFake(topPool.liquidityUsd, buyers24h, Boolean(ta.coingecko_coin_id))
      ? { liquidityUsd: topPool.liquidityUsd, buyers24h }
      : null;

  // Second round: price at post + PnL for top sellers not covered by top traders.
  const missing = topSellerWallets(tradeSet.trades, ca, 5).filter((w) => !traders.has(w));

  const [atPost, chart] = await Promise.all([
    topPool ? candleClose(cg, topPool.address, since) : Promise.resolve(null),
    topPool ? fetchChart(cg, topPool.address, since, asOf) : Promise.resolve(null),
    fillFromWalletPnl(cg, ca, missing, traders),
  ]);

  const ia = info?.data?.attributes ?? {};
  return analyze({
    ca,
    since,
    asOf,
    token: {
      symbol: String(ta.symbol ?? "?").replace(/^\$(?=.)/, ""), // shown as $SYMBOL
      name: ta.name ?? "",
      image: ta.image_url && ta.image_url !== "missing.png" ? ta.image_url : null,
      priceUsd: num(ta.price_usd) ?? 0,
    },
    info: {
      mintAuthority: flag(ia.mint_authority),
      freezeAuthority: flag(ia.freeze_authority),
      honeypot: flag(ia.is_honeypot),
      devHoldingPct: num(ia.developer_holding_percentage),
    },
    topPool,
    fakePool,
    candleAtPost: atPost,
    chart,
    trades: tradeSet.trades,
    complete: tradeSet.complete,
    traders,
  });
}
