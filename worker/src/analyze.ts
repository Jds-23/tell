import type { CheckResult, Level, PriceChart, Seller } from "../../shared/types.ts";

// Raw trade attributes from /onchain/networks/solana/tokens/{ca}/trades/range
export interface RawTrade {
  tx_from_address: string;
  kind: "buy" | "sell";
  block_timestamp: string;
  from_token_address: string;
  to_token_address: string;
  from_token_amount: string;
  to_token_amount: string;
  price_from_in_usd: string;
  price_to_in_usd: string;
  volume_in_usd: string;
}

export interface TraderStats {
  avgBuyUsd: number | null;
  avgSellUsd: number | null;
  realizedUsd: number | null;
}

export interface AnalyzeInput {
  ca: string;
  since: number;
  asOf: number;
  token: { symbol: string; name: string; image: string | null; priceUsd: number };
  info: {
    mintAuthority: boolean | null;
    freezeAuthority: boolean | null;
    honeypot: boolean | null;
    devHoldingPct: number | null;
  };
  topPool: { address: string; liquidityUsd: number } | null;
  fakePool?: { liquidityUsd: number; buyers24h: number } | null;
  candleAtPost: number | null; // close of the 1m candle at post time
  chart?: PriceChart | null;
  trades: RawTrade[];
  complete: boolean;
  traders: Map<string, TraderStats>;
}

export const BOT_TRADES = 15; // wallets with this many trades in the window are treated as bots
const TOP_SELLERS = 3;

/** Biggest non-bot sellers in the window: the wallets worth enriching with PnL. */
export function topSellerWallets(trades: RawTrade[], ca: string, k: number): string[] {
  const m = new Map<string, { sell: number; n: number }>();
  for (const t of trades) {
    const w = m.get(t.tx_from_address) ?? { sell: 0, n: 0 };
    w.n++;
    if (t.kind === "sell" && t.from_token_address === ca) w.sell += Number(t.volume_in_usd) || 0;
    m.set(t.tx_from_address, w);
  }
  return [...m.entries()]
    .filter(([, w]) => w.sell > 0 && w.n < BOT_TRADES)
    .sort((a, b) => b[1].sell - a[1].sell)
    .slice(0, k)
    .map(([a]) => a);
}

const n = (s: unknown): number => {
  const v = Number(s);
  return Number.isFinite(v) ? v : 0;
};

/** USD price of the token in one trade, whichever side it is on. */
export function tokenPrice(t: RawTrade, ca: string): number | null {
  if (t.to_token_address === ca) return n(t.price_to_in_usd) || null;
  if (t.from_token_address === ca) return n(t.price_from_in_usd) || null;
  return null;
}

interface WalletAgg {
  buyUsd: number;
  buyTok: number;
  sellUsd: number;
  trades: number;
}

export function analyze(i: AnalyzeInput): CheckResult {
  const priceNow = i.token.priceUsd;

  // Aggregate trades per wallet.
  const wallets = new Map<string, WalletAgg>();
  let buyUsd = 0;
  let sellUsd = 0;
  for (const t of i.trades) {
    const w = wallets.get(t.tx_from_address) ?? { buyUsd: 0, buyTok: 0, sellUsd: 0, trades: 0 };
    w.trades++;
    const usd = n(t.volume_in_usd);
    if (t.kind === "buy" && t.to_token_address === i.ca) {
      w.buyUsd += usd;
      w.buyTok += n(t.to_token_amount);
      buyUsd += usd;
    } else if (t.kind === "sell" && t.from_token_address === i.ca) {
      w.sellUsd += usd;
      sellUsd += usd;
    }
    wallets.set(t.tx_from_address, w);
  }

  const isBot = (w: WalletAgg) => w.trades >= BOT_TRADES;
  let botsExcluded = 0;
  for (const w of wallets.values()) if (isBot(w)) botsExcluded++;

  // Buyers since the post (bots excluded). Underwater = entry price above today's price.
  let buyers = 0;
  let underwater = 0;
  for (const w of wallets.values()) {
    if (isBot(w) || w.buyTok <= 0) continue;
    buyers++;
    if (w.buyUsd / w.buyTok > priceNow) underwater++;
  }

  // Price at the post: candle close, else the earliest trade after the post.
  let atPost = i.candleAtPost;
  if (atPost == null && i.trades.length) {
    const earliest = [...i.trades].sort((a, b) => a.block_timestamp.localeCompare(b.block_timestamp))[0];
    atPost = tokenPrice(earliest, i.ca);
  }
  const changePct = atPost ? (priceNow / atPost - 1) * 100 : null;

  // Sellers since the post.
  const sellerRows: Seller[] = [...wallets.entries()]
    .filter(([, w]) => w.sellUsd > 0)
    .map(([wallet, w]) => {
      const s = i.traders.get(wallet);
      const avgBuy = s?.avgBuyUsd ?? null;
      const avgSell = s?.avgSellUsd ?? null;
      return {
        wallet,
        soldUsd: w.sellUsd,
        trades: w.trades,
        boughtBeforePost: w.buyUsd === 0,
        avgBuyUsd: avgBuy,
        avgSellUsd: avgSell,
        multiple: avgBuy && avgSell ? avgSell / avgBuy : null,
        realizedUsd: s?.realizedUsd ?? null,
        botLike: isBot(w),
      };
    });
  // "Early" = verified entry below the price at the post (lifetime avg buy from CoinGecko),
  // or, only when we saw every trade since the post, no buys in the window.
  const isEarly = (s: Seller) =>
    !s.botLike &&
    (s.avgBuyUsd != null && atPost != null ? s.avgBuyUsd < atPost : i.complete && s.boughtBeforePost);
  const earlySellUsd = sellerRows.filter(isEarly).reduce((a, s) => a + s.soldUsd, 0);
  const sellers = sellerRows
    .sort((a, b) => Number(a.botLike) - Number(b.botLike) || b.soldUsd - a.soldUsd)
    .slice(0, TOP_SELLERS);

  const underwaterPct = buyers ? (underwater / buyers) * 100 : null;
  const result: CheckResult = {
    token: { ca: i.ca, symbol: i.token.symbol, name: i.token.name, image: i.token.image },
    since: i.since,
    asOf: i.asOf,
    price: { atPost, now: priceNow, changePct },
    chart: i.chart ?? null,
    buyers: { count: buyers, underwater, underwaterPct },
    sellers,
    earlySellUsd,
    volume: { buyUsd, sellUsd },
    coverage: { trades: i.trades.length, complete: i.complete, botsExcluded },
    safety: {
      ...i.info,
      liquidityUsd: i.topPool?.liquidityUsd ?? null,
      topPool: i.topPool?.address ?? null,
      fakePool: i.fakePool ?? null,
    },
    verdict: { level: "unknown", headline: "", reasons: [] },
  };
  result.verdict = verdict(result);
  return result;
}

const usd = (v: number) =>
  v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${Math.round(v)}`;

/** Price impact of selling `amount` USD into a constant-product pool with `liquidity` total USD. */
export function sellImpactPct(amount: number, liquidity: number): number {
  const side = liquidity / 2;
  return (amount / (side + amount)) * 100;
}

export function verdict(r: CheckResult): CheckResult["verdict"] {
  const red: string[] = [];
  const yellow: string[] = [];
  const s = r.safety;

  if (s.fakePool) {
    const n = s.fakePool.buyers24h;
    red.push(`This may be a copycat: its pool claims ${usd(s.fakePool.liquidityUsd)}, but ${n === 0 ? "nobody" : `only ${n} ${n === 1 ? "wallet" : "wallets"}`} bought it in the last day.`);
  }
  if (s.honeypot) red.push("You may not be able to sell this token.");
  if (s.mintAuthority) red.push("The creator can still create more of this token.");
  if (s.freezeAuthority) red.push("The creator can freeze your tokens.");

  const { count, underwaterPct } = r.buyers;
  if (underwaterPct != null && count >= 10) {
    const inTen = Math.round(underwaterPct / 10);
    const line =
      inTen >= 10
        ? "Almost everyone who bought since this post is losing money."
        : `${inTen} in 10 people who bought since this post are losing money.`;
    if (underwaterPct >= 70) red.push(line);
    else if (underwaterPct >= 40) yellow.push(line);
  }

  if (r.earlySellUsd >= 1000 && r.earlySellUsd >= 0.3 * r.volume.buyUsd) {
    red.push(`Wallets that bought cheaper, before this post, sold ${usd(r.earlySellUsd)} to buyers since.`);
  } else if (r.earlySellUsd >= 1000) {
    yellow.push(`Wallets that bought cheaper, before this post, sold ${usd(r.earlySellUsd)} since.`);
  }

  // Most tokens drop after a post, so only an extreme drop is a warning; the rest shows in the stats and chart.
  if (r.price.changePct != null && r.price.changePct <= -60) {
    yellow.push(`Price is down ${Math.round(-r.price.changePct)}% since this post.`);
  }
  if (s.liquidityUsd != null) {
    const impact = sellImpactPct(500, s.liquidityUsd);
    if (impact >= 3) yellow.push(`Selling $500 would drop the price about ${Math.round(impact)}%.`);
  }
  if (s.devHoldingPct != null && s.devHoldingPct >= 10) {
    yellow.push(`The creator still holds ${Math.round(s.devHoldingPct)}% of the supply.`);
  }

  const look = r.resolution?.lookalike;
  if (look) {
    const t = (r.resolution?.ticker ?? r.token.symbol).replace(/^\$/, "");
    const x = look.ratio.toFixed(1);
    if (look.level === "high") {
      red.unshift(`Two $${t} tokens are close in size: the other is only ${x}x smaller. Check the address before you buy.`);
    } else {
      yellow.push(`Another $${t} token is a similar size (${x}x smaller). Make sure this is the one you mean.`);
    }
  }

  // Few trades since the post: still give a verdict from the warnings we have, and say it's early.
  const thin = r.coverage.trades < 20 || count < 5;
  const t = r.coverage.trades;
  const early = t === 0 ? "no trades yet since this post" : `only ${t} ${t === 1 ? "trade" : "trades"} since this post`;
  let level: Level;
  let headline: string;
  if (red.length) {
    level = "red";
    headline = red[0];
  } else if (yellow.length) {
    level = "yellow";
    headline = yellow[0];
  } else {
    level = "green";
    headline = thin
      ? `No warning signs so far, but it's early: ${early}.`
      : "No major warning signs since this post.";
  }
  const reasons = [...red, ...yellow].filter((x) => x !== headline);
  if (thin && level !== "green") {
    reasons.push(`It's early: ${early}, so the buyer and seller numbers may change.`);
  }
  return { level, headline, reasons };
}
