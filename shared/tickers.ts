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
