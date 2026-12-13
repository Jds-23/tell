// Cashtag helpers shared by worker and extension.

/** Big non-Solana assets and stablecoins: a $BTC post is not about a Solana pool token. */
export const NOT_CHECKABLE = new Set([
  "BTC", "ETH", "USDT", "USDC", "BNB", "XRP", "DOGE", "ADA", "TRX", "TON", "AVAX", "DOT", "LINK",
  "LTC", "BCH", "MATIC", "POL", "SHIB", "XLM", "ATOM", "NEAR", "APT", "SUI", "ARB", "OP", "HBAR",
  "DAI", "USDE", "FDUSD", "PYUSD", "USDS", "WBTC", "WETH", "STETH", "HYPE", "ETC", "XMR", "ICP",
]);
export const NATIVE = "SOL";

/** Ticker from an X cashtag href like /search?q=%24Punch+OR+solana%3A...&src=smarttag_click. */
export function tickerFromHref(href: string): string | null {
  let q: string | null = null;
  try {
    q = new URL(href, "https://x.com").searchParams.get("q");
  } catch {
    return null;
  }
  const m = q?.match(/\$([A-Za-z][A-Za-z0-9_]{0,14})/);
  return m ? m[1].toUpperCase() : null;
}

const SOLANA_ADDR = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

/** A plausible token address: base58, 32–44 chars, mixes digits and letters. */
export function findTokenAddress(text: string): string | null {
  for (const m of text.matchAll(SOLANA_ADDR)) {
    const s = m[0];
    if (/\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s)) return s;
  }
  return null;
}

/** Post time from the tweet's snowflake ID (works when X renders no <time> element). */
export function tweetTimeFromId(id: string): number {
  return Math.floor(Number((BigInt(id) >> 22n) + 1288834974657n) / 1000);
}
