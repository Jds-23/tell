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

const X_HOSTS = new Set(["x.com", "twitter.com", "mobile.twitter.com", "mobile.x.com"]);

/** Tweet id from a bare numeric id or an x.com / twitter.com status URL; null for anything else. */
export function tweetIdFromUrl(input: string): string | null {
  const s = input.trim();
  if (/^\d{1,20}$/.test(s)) return s;
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (!X_HOSTS.has(host)) return null;
  const m = u.pathname.match(/^\/(?:[^/]+|i\/web|i)\/status(?:es)?\/(\d{1,20})(?:\/|$)/);
  return m ? m[1] : null;
}

/** Normalised, checkable tickers from raw cashtags ("$wif", "WIF"): uppercase, deduped, no majors or SOL. */
export function checkableCashtags(cashtags: string[]): string[] {
  const out: string[] = [];
  for (const raw of cashtags) {
    const t = raw.trim().replace(/^\$/, "").toUpperCase();
    if (!t || t === NATIVE || NOT_CHECKABLE.has(t) || out.includes(t)) continue;
    out.push(t);
  }
  return out;
}

export type PickedToken = { kind: "ca"; value: string } | { kind: "symbol"; value: string };

/** What to check for a post: a contract address in the text wins, else the first checkable cashtag. */
export function pickToken(text: string, cashtags: string[]): PickedToken | null {
  const ca = findTokenAddress(text);
  if (ca) return { kind: "ca", value: ca };
  const [t] = checkableCashtags(cashtags);
  return t ? { kind: "symbol", value: t } : null;
}
