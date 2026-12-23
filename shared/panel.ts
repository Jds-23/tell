// Panel markup shared by the extension and the web demo. Plain strings, no framework.
import { BRAND, BRAND_VARS, LEVEL_COLORS, MARK_SVG } from "./brand.ts";
import { BUY_MAX_SOL, BUY_MIN_SOL, BUY_PRESETS_SOL, parseSol } from "./types.ts";
import type { AmbiguousResult, BuyQuote, CheckResult, Holding, Level, Resolution, Seller, SellQuote } from "./types.ts";
import { DUST_USD, isDust, pnlPct, totals, uiAmount } from "./bags.ts";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const usd = (v: number) =>
  v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${Math.round(v)}`;

/** Rounds to 0.0%: neither up nor down. */
const flat = (v: number) => Math.abs(v) < 0.05;
export const pct = (v: number) => (flat(v) ? "0.0%" : `${v > 0 ? "+" : ""}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`);
/** Chip colour for a change; "" (no colour) when flat. */
export const pctDir = (v: number): "up" | "down" | "" => (flat(v) ? "" : v < 0 ? "down" : "up");

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export const ago = (since: number, asOf: number) => {
  const m = Math.max(1, Math.round((asOf - since) / 60));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

/** Header brand slot: the mark plus the product name. */
const BRAND_SLOT = `<span class="brand">${MARK_SVG}<span>${esc(BRAND.name)}</span></span>`;

export const LEVEL_LABEL: Record<Level, string> = {
  red: "High risk",
  yellow: "Be careful",
  green: "Looks okay",
  unknown: "Not enough data",
};

function sellerLine(s: Seller): string {
  const who = `<a href="https://solscan.io/account/${esc(s.wallet)}" target="_blank" rel="noopener">${short(s.wallet)}</a>`;
  let story: string;
  if (s.botLike) story = "trading bot";
  else if (s.multiple != null && s.multiple >= 1.2) story = `up ${s.multiple >= 10 ? Math.round(s.multiple) : s.multiple.toFixed(1)}× on this token`;
  else if (s.multiple != null && s.multiple < 0.9) story = "selling at a loss";
  else if (s.boughtBeforePost) story = "held before the post";
  else story = "bought after the post";
  return `<li><span class="who">${who}</span><span class="sold">sold ${usd(s.soldUsd)}</span><span class="story">${story}</span></li>`;
}

const yesNo = (v: boolean | null, yes: string, no: string) => (v == null ? "Unknown" : v ? yes : no);

/** Note for ticker-only posts: matched to the only Solana token using that ticker, or the biggest of several. */
function matchNote(res: Resolution | undefined): string {
  if (res?.via !== "ticker") return "";
  const t = esc(res.ticker ?? "");
  const which = res.candidates > 1 ? `the biggest of ${res.candidates} $${t} tokens` : `the only $${t}`;
  return `<p class="match">No address in this post. Matched to ${which} on Solana.</p>`;
}

/** Ticker shared by several tokens: the user taps one (data-pick-ca), then gets its full check. */
export function renderAmbiguous(r: AmbiguousResult): string {
  const alts = r.resolution.alternatives ?? [];
  return `
<div class="ec unknown" data-level="unknown">
  <header>
    <div class="title"><b>$${esc(r.ticker)}</b><span>${r.resolution.candidates} tokens on Solana</span></div>
    ${BRAND_SLOT}
  </header>
  <section class="verdict">
    <span class="pill">Which one?</span>
    <p>${esc(r.verdict.headline)}</p>
  </section>
  <section class="sellers picks">
    <h4>Tap the one you meant. Biggest first.</h4>
    <ul>${alts
      .map(
        (a) =>
          `<li><button type="button" data-pick-ca="${esc(a.ca)}" aria-label="Check ${esc(a.name)}, ${esc(a.ca)}"><span class="who"><span class="addr">${short(a.ca)}</span></span><span class="sold">${esc(a.name)}</span><span class="story">${usd(a.liquidityUsd)} in pools</span></button></li>`,
      )
      .join("")}</ul>
  </section>
  <p class="match">No buy button until you pick one. Scammers copy popular tickers on purpose.</p>
  <footer>
    <span>Not financial advice</span>
    <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Data by CoinGecko</a>
  </footer>
</div>`;
}

export type Pt = [t: number, usd: number];

/** The price line split at the post: `left` ends and `right` starts at the post; null without enough data. */
export function chartSeries(r: CheckResult): { left: Pt[]; right: Pt[]; atPost: number; end: Pt; beforePct: number } | null {
  const raw = r.chart?.points ?? [];
  const before = raw.filter(([t]) => t < r.since);
  const after = raw.filter(([t]) => t > r.since && t < r.asOf);
  if (!before.length || raw.length < 3) return null;
  // Price at the post: the stat's own number, else the last close before it.
  const atPost = r.price.atPost ?? before[before.length - 1][1];
  const post: Pt = [r.since, atPost];
  const end: Pt = [r.asOf, r.price.now || (after.length ? after[after.length - 1][1] : atPost)];
  const left = [...before, post];
  return { left, right: [post, ...after, end], atPost, end, beforePct: (atPost / left[0][1] - 1) * 100 };
}

/** Line chart of the price before and since the post, with a marker at the post. "" without enough data. */
export function priceChart(r: CheckResult): string {
  const series = chartSeries(r);
  if (!series) return "";
  const { left, right, atPost, end, beforePct } = series;

  const W = 308, H = 112, PX = 6, TOP = 22, BOT = 8;
  const all = [...left, ...right];
  const t0 = left[0][0], t1 = end[0];
  let lo = Math.min(...all.map((p) => p[1])), hi = Math.max(...all.map((p) => p[1]));
  if (hi === lo) (hi *= 1.01), (lo *= 0.99);
  const x = (t: number) => PX + ((t - t0) / (t1 - t0 || 1)) * (W - 2 * PX);
  const y = (v: number) => TOP + (1 - (v - lo) / (hi - lo)) * (H - TOP - BOT);
  const path = (ps: Pt[]) => ps.map(([t, v], k) => `${k ? "L" : "M"}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join("");

  const sincePct = r.price.changePct;
  const dir = pctDir;
  const word = (v: number) => (v < 0 ? `fell ${Math.abs(Math.round(v))}%` : `rose ${Math.round(v)}%`);
  const label = `Price ${word(beforePct)} in the ${ago(t0, r.since)} before the post${sincePct == null ? "" : `, ${word(sincePct)} since`}.`;
  const px = x(r.since);
  const anchor = px < 40 ? "start" : px > W - 40 ? "end" : "middle";

  return `<section class="chart">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
      <line class="post" x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="16" y2="${H - 2}"/>
      <text x="${px.toFixed(1)}" y="11" text-anchor="${anchor}">Post</text>
      <path class="before" d="${path(left)}"/>
      <path class="after" d="${path(right)}"/>
      <circle class="dot" cx="${px.toFixed(1)}" cy="${y(atPost).toFixed(1)}" r="4"/>
      <circle class="now" cx="${x(end[0]).toFixed(1)}" cy="${y(end[1]).toFixed(1)}" r="3"/>
    </svg>
    <div class="legs">
      <div><span class="k">${ago(t0, r.since)} before post</span><span class="v num" data-dir="${dir(beforePct)}">${pct(beforePct)}</span></div>
      <div><span class="k">Since post</span>${sincePct == null ? `<span class="v num">–</span>` : `<span class="v num" data-dir="${dir(sincePct)}">${pct(sincePct)}</span>`}</div>
    </div>
  </section>`;
}

/** `slot` is markup placed right under the verdict (the side panel puts the buy box there). */
export function renderPanel(r: CheckResult, slot = ""): string {
  const { level, headline, reasons } = r.verdict;
  const img = r.token.image ? `<img class="logo" src="${esc(r.token.image)}" alt="" onerror="this.remove()">` : "";
  const change = r.price.changePct;
  const b = r.buyers;

  const buyersLine =
    b.count > 0
      ? `<b class="num">${b.underwater} of ${b.count}</b> are losing money`
      : "No buyers yet";

  const coverage = r.coverage.complete
    ? `Based on all ${r.coverage.trades.toLocaleString()} trades since the post.`
    : `Based on a sample of ${r.coverage.trades.toLocaleString()} trades spread across the time since the post.`;

  return `
<div class="ec ${level}" data-level="${level}">
  <header>
    ${img}
    <div class="title"><b>$${esc(r.token.symbol)}</b><span>${esc(r.token.name)}</span></div>
    ${BRAND_SLOT}
  </header>
  ${matchNote(r.resolution)}
  <section class="verdict">
    <span class="pill">${LEVEL_LABEL[level]}</span>
    <p>${esc(headline)}</p>
  </section>
  ${slot}
  <section class="stats">
    <div><span class="k">Price since this post</span><span class="v num"${change == null ? "" : ` data-dir="${pctDir(change)}"`}>${change == null ? "–" : pct(change)}</span><span class="s">${ago(r.since, r.asOf)} ago</span></div>
    <div><span class="k">People who bought since</span><span class="v">${buyersLine}</span></div>
  </section>
  ${priceChart(r)}
  ${
    r.sellers.length
      ? `<section class="sellers"><h4>Biggest sellers since this post</h4><ul>${r.sellers.map(sellerLine).join("")}</ul></section>`
      : ""
  }
  ${reasons.length ? `<ul class="reasons">${reasons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}
  <details>
    <summary>Details</summary>
    <dl>
      <dt>Money in the main pool</dt><dd>${r.safety.liquidityUsd == null ? "Unknown" : usd(r.safety.liquidityUsd)}</dd>
      <dt>Creator can make more tokens</dt><dd>${yesNo(r.safety.mintAuthority, "Yes", "No")}</dd>
      <dt>Creator can freeze tokens</dt><dd>${yesNo(r.safety.freezeAuthority, "Yes", "No")}</dd>
      <dt>Creator holds</dt><dd>${r.safety.devHoldingPct == null ? "Unknown" : `${r.safety.devHoldingPct.toFixed(1)}%`}</dd>
      <dt>Bought / sold since post</dt><dd>${usd(r.volume.buyUsd)} / ${usd(r.volume.sellUsd)}</dd>
    </dl>
    <p class="note">${coverage}${r.coverage.botsExcluded ? ` ${r.coverage.botsExcluded} bot-like wallets left out.` : ""}</p>
  </details>
  <footer>
    <span>Not financial advice</span>
    <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Data by CoinGecko</a>
  </footer>
</div>`;
}

export function renderLoading(): string {
  return `<div class="ec loading"><header>${BRAND_SLOT}</header><section class="verdict"><p><i class="pulse" aria-hidden="true"></i>Checking who's selling since this post…</p></section></div>`;
}

export function renderError(msg: string): string {
  return `<div class="ec unknown" data-level="unknown"><header>${BRAND_SLOT}</header><section class="verdict"><span class="pill">Couldn't check</span><p>${esc(msg)}</p></section></div>`;
}

// ---- Buy box ----

export type BuyPhase = "idle" | "quoting" | "connecting" | "signing" | "sending" | "done" | "error";

export interface BuyBoxState {
  level: Level;
  symbol: string;
  sol: number | null; // picked preset
  phase: BuyPhase;
  quote: BuyQuote | null;
  pubkey: string | null; // connected wallet
  customText: string; // what's typed in the custom amount field
  customOn: boolean; // the custom amount is the one picked
  ack: boolean; // "I read who's selling" (red verdicts only)
  signature: string | null;
  error: string | null;
}

/** 1234567 -> "1.23M", 12.345 -> "12.35", 0.000123 -> "0.000123". */
export function compact(v: number): string {
  if (!Number.isFinite(v)) return "–";
  if (v >= 1000) return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 }).format(v);
  if (v >= 1) return new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(v);
  return new Intl.NumberFormat("en", { maximumSignificantDigits: 3 }).format(v);
}

/** "2.4% over market price", "1.1% under market price", or "" when unknown. */
export function marketNote(p: number | null): string {
  if (p == null || !Number.isFinite(p)) return "";
  const a = Math.abs(p);
  return `${a.toFixed(a < 10 ? 1 : 0)}% ${p < 0 ? "under" : "over"} market price`;
}

const BUSY: Partial<Record<BuyPhase, string>> = {
  quoting: "Getting a price…",
  connecting: "Pick a wallet in the Tell tab…",
  signing: "Approve in your wallet…",
  sending: "Sending…",
};

/** The buy box under the verdict. Pure: the side panel re-renders it from state on every change. */
export function renderBuyBox(s: BuyBoxState): string {
  const busy = BUSY[s.phase];
  const locked = s.phase === "connecting" || s.phase === "signing" || s.phase === "sending";
  const red = s.level === "red";
  const wallet = s.pubkey
    ? `<span class="wallet-row"><span class="wallet" title="${esc(s.pubkey)}">${short(s.pubkey)}</span><button type="button" class="switch" data-buy-switch${locked ? " disabled" : ""}>Switch</button></span>`
    : `<button type="button" class="connect" data-buy-connect${locked ? " disabled" : ""}>Connect wallet</button>`;
  const chips = BUY_PRESETS_SOL.map(
    (v) =>
      `<button type="button" class="amt" data-buy-sol="${v}" aria-pressed="${!s.customOn && s.sol === v}"${locked ? " disabled" : ""}>${v} SOL</button>`,
  ).join("");
  const customBad = s.customOn && parseSol(s.customText) == null;
  const custom = `<label class="amt custom${s.customOn ? " on" : ""}${customBad ? " bad" : ""}" title="Type any amount from ${BUY_MIN_SOL} to ${BUY_MAX_SOL} SOL">
    <input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-buy-custom value="${esc(s.customText)}"
      aria-label="Custom amount in SOL" aria-invalid="${customBad}"${locked ? " disabled" : ""}><span>SOL</span></label>`;

  let line = "";
  if (s.quote && s.sol != null && s.phase !== "error") {
    const note = marketNote(s.quote.overMarketPct);
    line = `You get <b class="num">~${compact(s.quote.outUi)}</b> ${esc(s.quote.symbol || s.symbol)}${note ? ` · ${note}` : ""}`;
  } else if (customBad) line = `Enter an amount from ${BUY_MIN_SOL} to ${BUY_MAX_SOL} SOL.`;
  else if (s.sol == null) line = "Pick an amount to see what you get.";

  // Quote built for a wallet that can't do this trade (e.g. not enough SOL): say why, no Buy.
  const txError = s.quote && !s.quote.transaction && s.quote.txError && s.phase === "idle" ? s.quote.txError : null;
  let status = "";
  if (txError) status = `<p class="buy-status err" role="alert">${esc(/insufficient/i.test(txError) ? `${txError} — top up SOL` : txError)}</p>`;
  else if (s.phase === "done" && s.signature)
    status = `<p class="buy-status done"><span class="ok">Bought ✓</span><a href="https://solscan.io/tx/${esc(s.signature)}" target="_blank" rel="noopener">view on Solscan</a></p>`;
  else if (s.phase === "error" && s.error) status = `<p class="buy-status err" role="alert">${esc(s.error)}</p>`;
  else if (busy) status = `<p class="buy-status"><i class="pulse" aria-hidden="true"></i>${busy}</p>`;

  const canBuy = s.sol != null && !customBad && !busy && !txError && (!red || s.ack);
  const label =
    s.phase === "error" ? (red ? "Try again anyway" : "Try again") : s.phase === "done" ? "Buy again" : red ? "Buy anyway" : "Buy";
  return `<section class="buy" data-buy>
  <div class="buy-head"><h4>Buy $${esc(s.symbol)}</h4>${wallet}</div>
  <div class="amts" role="group" aria-label="Amount to spend">${chips}${custom}</div>
  <p class="quote" aria-live="polite">${line}</p>
  ${red ? `<label class="ack"><input type="checkbox" data-buy-ack${s.ack ? " checked" : ""}${locked ? " disabled" : ""}><span>I read who's selling</span></label>` : ""}
  <button type="button" class="go" data-buy-go${canBuy ? "" : " disabled"}>${label}</button>
  <div aria-live="polite">${status}</div>
</section>`;
}

// ---- My bags ----

export const SELL_PCTS = [25, 50, 100] as const;

export type SellPhase = "idle" | "quoting" | "signing" | "sending" | "done" | "error";

/** One holding with its sell box state. */
export interface BagRow {
  h: Holding;
  pct: number | null; // picked sell size
  phase: SellPhase;
  quote: SellQuote | null;
  signature: string | null;
  error: string | null;
  soldOut?: boolean; // everything sold just now: show only the receipt
}

/** What the bags view shows. */
export type BagsView =
  | { status: "no-wallet"; connecting: boolean; error: string | null }
  | { status: "loading"; wallet: string }
  | { status: "error"; wallet: string; error: string }
  | {
      status: "ok";
      wallet: string;
      rows: BagRow[];
      sol: { raw: string; usd: number | null } | null;
      pnl: boolean;
      asOf: number;
      hideDust: boolean; // "Hide balances under $0.01", on by default
    };

const price = (v: number | null) => (v == null ? "–" : `$${compact(v)}`);
const signedUsd = (v: number) => `${v < 0 ? "−" : "+"}$${compact(Math.abs(v))}`;

const SELL_BUSY: Partial<Record<SellPhase, string>> = {
  quoting: "Getting a price…",
  signing: "Approve in your wallet…",
  sending: "Sending…",
};

function bagCard(r: BagRow, pnlLoaded: boolean): string {
  const h = r.h;
  const ca = esc(h.ca);
  if (r.soldOut) {
    const link = r.signature ? `<a href="https://solscan.io/tx/${esc(r.signature)}" target="_blank" rel="noopener">view on Solscan</a>` : "";
    return `<section class="buy bag"><div class="buy-head"><h4>$${esc(h.symbol)}</h4></div>
  <p class="buy-status done"><span class="ok">Sold all ✓</span>${link}</p></section>`;
  }
  const p = pnlPct(h);
  const dir = p == null ? "" : pctDir(p);
  const busy = SELL_BUSY[r.phase];
  const locked = r.phase === "signing" || r.phase === "sending";
  const chips = SELL_PCTS.map(
    (v) => `<button type="button" class="amt" data-sell-pct="${v}" data-ca="${ca}" aria-pressed="${r.pct === v}"${locked ? " disabled" : ""}>${v === 100 ? "All" : `${v}%`}</button>`,
  ).join("");
  let line = "";
  if (r.quote && r.pct != null && r.phase !== "error") {
    const note = marketNote(r.quote.overMarketPct);
    line = `You get <b class="num">~${compact(r.quote.outSol)} SOL</b>${r.quote.outUsd != null ? ` (${usd(r.quote.outUsd)})` : ""}${note ? ` · ${note}` : ""}`;
  } else if (r.pct == null) line = "Pick how much to sell.";
  const txError = r.quote && !r.quote.transaction && r.quote.txError && r.phase === "idle" ? r.quote.txError : null;
  let status = "";
  if (txError) status = `<p class="buy-status err" role="alert">${esc(txError)}</p>`;
  else if (r.phase === "done" && r.signature)
    status = `<p class="buy-status done"><span class="ok">Sold ✓</span><a href="https://solscan.io/tx/${esc(r.signature)}" target="_blank" rel="noopener">view on Solscan</a></p>`;
  else if (r.phase === "error" && r.error) status = `<p class="buy-status err" role="alert">${esc(r.error)}</p>`;
  else if (busy) status = `<p class="buy-status"><i class="pulse" aria-hidden="true"></i>${busy}</p>`;
  const canSell = r.pct != null && !busy && !txError;
  return `<section class="buy bag">
  <div class="buy-head"><h4>$${esc(h.symbol)} · <span class="num">${compact(uiAmount(h.amountRaw, h.decimals))}</span></h4>${p != null ? `<span class="v num" data-dir="${dir}">${pct(p)}</span>` : ""}</div>
  <dl>
    <dt>Bought at (average)</dt><dd>${h.avgBuyUsd != null ? price(h.avgBuyUsd) : "–"}</dd>
    <dt>Now</dt><dd>${price(h.priceUsd)}</dd>
    <dt>Worth</dt><dd>${h.valueUsd != null ? `$${compact(h.valueUsd)}` : "–"}${h.unrealizedUsd != null && h.avgBuyUsd != null ? ` (${signedUsd(h.unrealizedUsd)})` : ""}</dd>
    ${h.realizedUsd ? `<dt>Already taken</dt><dd>${signedUsd(h.realizedUsd)}</dd>` : ""}
  </dl>
  ${pnlLoaded && h.avgBuyUsd == null ? `<p class="s">No buys of this token found for the wallet (received by transfer or airdrop?), so no profit to show.</p>` : ""}
  <div class="amts" role="group" aria-label="How much to sell">${chips}</div>
  <p class="quote" aria-live="polite">${line}</p>
  <button type="button" class="go" data-sell-go="${ca}"${canSell ? "" : " disabled"}>${r.phase === "error" ? "Try again" : "Sell"}</button>
  <div aria-live="polite">${status}</div>
</section>`;
}

function card(pillText: string, body: string, extra = ""): string {
  return `<div class="ec unknown"><header>${BRAND_SLOT}</header><section class="verdict"><span class="pill">${pillText}</span><p>${body}</p>${extra}</section></div>`;
}

/** "My bags": what the connected wallet holds, its profit (CoinGecko wallet PnL), and a sell box per token. */
export function renderBags(v: BagsView): string {
  if (v.status === "no-wallet") {
    return card(
      "My bags",
      "Connect a wallet to see what it holds and how each token is doing.",
      `<div class="buy cta"><button type="button" class="go" data-bags-connect${v.connecting ? " disabled" : ""}>${v.connecting ? "Pick a wallet in the Tell tab…" : "Connect wallet"}</button>${v.error ? `<p class="buy-status err" role="alert">${esc(v.error)}</p>` : ""}</div>`,
    );
  }
  if (v.status === "loading") {
    return `<div class="ec loading"><header>${BRAND_SLOT}</header><section class="verdict"><p><i class="pulse" aria-hidden="true"></i>Reading ${short(v.wallet)} from CoinGecko…</p></section></div>`;
  }
  if (v.status === "error") return card("Couldn't read the wallet", esc(v.error), `<div class="buy cta"><button type="button" class="go" data-bags-retry>Try again</button></div>`);

  const live = v.rows.filter((r) => !r.soldOut).map((r) => r.h);
  const t = totals(live);
  const head = `<div class="stats">
    <div><span class="k">Worth now${v.sol ? ` · plus ${compact(uiAmount(v.sol.raw, 9))} SOL` : ""}</span><span class="v num">$${compact(t.valueUsd)}</span></div>
    <div><span class="k">Profit</span><span class="v num"${t.pct != null ? ` data-dir="${pctDir(t.pct)}"` : ""}>${t.pct != null ? pct(t.pct) : "–"}</span></div>
  </div>`;
  // A card being sold, or just sold, stays on screen whatever its value.
  const busy = (r: BagRow) => r.soldOut || r.pct != null || r.phase !== "idle";
  const shown = v.hideDust ? v.rows.filter((r) => busy(r) || !isDust(r.h)) : v.rows;
  const hidden = v.rows.length - shown.length;
  const dustCount = v.rows.filter((r) => !r.soldOut && isDust(r.h)).length;
  const toggle = dustCount
    ? `<button type="button" class="dust" role="switch" aria-checked="${v.hideDust}" data-bags-dust>
    <span class="track" aria-hidden="true"><span class="thumb"></span></span>
    <span>Hide balances under $${DUST_USD}${v.hideDust && hidden ? ` <span class="s">(${hidden} hidden)</span>` : ""}</span></button>`
    : "";
  const body = !v.rows.length
    ? `<section class="verdict"><p>${short(v.wallet)} holds no tokens besides SOL.</p></section>`
    : shown.length
      ? shown.map((r) => bagCard(r, v.pnl)).join("")
      : `<section class="verdict"><p>Every token here is worth under $${DUST_USD}. Turn the switch off to see them.</p></section>`;
  const time = new Date(v.asOf).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `<div class="ec bags"><header>${BRAND_SLOT}</header>
  ${head}
  ${toggle}
  ${body}
  <p class="note">Holdings, prices and profit for ${short(v.wallet)} from CoinGecko, ${time}.${v.pnl ? "" : " Profit is missing: CoinGecko's wallet PnL didn't answer."} Changes can take a minute to show.</p>
</div>`;
}

/** Level chip colours, from the brand tokens. */
const LEVEL_CSS = (Object.keys(LEVEL_COLORS) as Level[])
  .map((l) => `.ec.${l}{--chip:${LEVEL_COLORS[l][0]};--on-chip:${LEVEL_COLORS[l][1]}}`)
  .join("\n");

// Black, grey and white with Material 3 Expressive shapes: rows 2px apart, small corners where they
// meet, large ones at the ends of a run. Colour only on chips (risk level, price direction).
export const PANEL_CSS = `
.ec{${BRAND_VARS};--chip:var(--row-deep);--on-chip:var(--ink);
  box-sizing:border-box;display:grid;gap:12px;width:340px;padding:16px;
  font:400 14px/20px var(--font);color:var(--ink);background:var(--page);
  border-radius:28px;box-shadow:0 0 0 1px rgb(17 17 17 / .06),0 12px 40px rgb(17 17 17 / .18);
  -webkit-font-smoothing:antialiased;overflow:hidden}
${LEVEL_CSS}
.ec *,.ec *::before{box-sizing:border-box}
.ec p,.ec h4,.ec ul,.ec dl,.ec dd{margin:0}
.ec a{color:var(--ink);text-decoration:none}.ec a:hover{text-decoration:underline}
.ec a:focus-visible,.ec summary:focus-visible{outline:3px solid var(--ink);outline-offset:2px;border-radius:8px}
.ec .num{font-weight:700;font-stretch:80%;font-variation-settings:'ROND' 100;font-variant-numeric:tabular-nums;white-space:nowrap}

.ec header{display:flex;align-items:center;gap:10px;min-height:32px}
.ec .logo{flex:none;width:40px;height:40px;border-radius:50%;background:var(--row);object-fit:cover}
.ec .title{display:flex;flex-direction:column;min-width:0}
.ec .title b{font-size:22px;line-height:26px;font-weight:600;letter-spacing:-.02em;font-variation-settings:'ROND' 100;overflow-wrap:anywhere}
.ec .title span{color:var(--label);font-size:13px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ec .brand{flex:none;margin-left:auto;display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px 0 6px;border-radius:14px;
  background:var(--row);color:var(--ink);font-size:13px;line-height:16px;font-weight:600;letter-spacing:-.01em;transition:border-radius var(--spring)}
.ec .brand:hover{border-radius:8px}
.ec .brand svg{display:block;width:18px;height:18px;color:var(--ink)}
.ec .match{padding:10px 14px;border-radius:16px;background:var(--row);font-size:13px;line-height:18px;color:var(--label)}

.ec .verdict{display:grid;justify-items:start;gap:8px;padding:16px 18px 18px;border-radius:24px;background:var(--row)}
.ec .verdict p{font-size:18px;line-height:24px;font-weight:600;letter-spacing:-.01em;text-wrap:pretty}
.ec .pill{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:14px;background:var(--chip);color:var(--on-chip);
  font-size:13px;line-height:16px;font-weight:600;white-space:nowrap;transition:border-radius var(--spring)}
.ec .pill::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.ec .pill:hover{border-radius:8px}
.ec.loading .verdict p{display:flex;align-items:center;gap:10px;font-size:15px;line-height:20px;font-weight:500;color:var(--ink)}
.ec .pulse{flex:none;width:8px;height:8px;border-radius:50%;background:var(--ink);animation:ec-pulse 1.6s ease-in-out infinite}

.ec .stats{display:grid;grid-template-columns:1fr 1fr;gap:2px}
.ec .stats>div{display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-width:0;padding:12px 14px 14px;background:var(--row);border-radius:6px;transition:border-radius var(--spring)}
.ec .stats>div:first-child{border-radius:24px 6px 6px 24px}
.ec .stats>div:last-child{border-radius:6px 24px 24px 6px}
.ec .stats>div:only-child{border-radius:24px}
.ec .stats>div:first-child:hover{border-radius:14px 6px 6px 14px}
.ec .stats>div:last-child:hover{border-radius:6px 14px 14px 6px}
.ec .k{min-height:32px}
.ec .k,.ec h4,.ec summary{font-size:12px;line-height:16px;font-weight:500;letter-spacing:.5px;color:var(--label)}
.ec .v{font-size:13px;line-height:18px}
.ec .v.num{display:inline-flex;align-items:center;height:36px;padding:0 10px;border-radius:10px;background:var(--row-deep);color:var(--ink);font-size:24px;line-height:1}
.ec .v[data-dir="up"]{background:var(--up);color:var(--on-up)}
.ec .v[data-dir="down"]{background:var(--down);color:var(--on-down)}
.ec .v b.num{display:block;font-size:26px;line-height:36px}
.ec .s{color:var(--label);font-size:12px;line-height:16px}

.ec .chart{display:grid;gap:8px;padding:12px 12px 12px;border-radius:24px;background:var(--row)}
.ec .chart svg{display:block;width:100%;height:auto;overflow:visible}
.ec .chart path{fill:none;stroke-linejoin:round;stroke-linecap:round}
.ec .chart .before{stroke:var(--label);stroke-width:2;opacity:.6}
.ec .chart .after{stroke:var(--ink);stroke-width:2.5}
.ec .chart .post{stroke:var(--ink);stroke-width:1;stroke-dasharray:3 3;opacity:.5}
.ec .chart text{fill:var(--label);font:600 11px/1 var(--font);letter-spacing:.5px}
.ec .chart .dot{fill:var(--ink);stroke:var(--row);stroke-width:2}
.ec .chart .now{fill:var(--ink)}
.ec .chart .legs{display:flex;justify-content:space-between;gap:8px;padding:0 2px}
.ec .chart .legs>div{display:flex;align-items:center;gap:8px}
.ec .chart .legs>div:last-child{flex-direction:row-reverse}
.ec .chart .k{min-height:0}
.ec .chart .v.num{height:24px;padding:0 8px;border-radius:8px;font-size:14px}

.ec h4{margin:0 4px 8px}
.ec ul{list-style:none;padding:0}
.ec .sellers ul{display:grid;gap:2px}
.ec .sellers li{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-areas:"who sold" "who story";align-items:center;column-gap:12px;
  padding:10px 14px 10px 10px;background:var(--row);border-radius:6px;transition:border-radius var(--spring)}
.ec .sellers li:first-child{border-top-left-radius:24px;border-top-right-radius:24px}
.ec .sellers li:last-child{border-bottom-left-radius:24px;border-bottom-right-radius:24px}
.ec .sellers li:first-child:hover{border-top-left-radius:14px;border-top-right-radius:14px}
.ec .sellers li:last-child:hover{border-bottom-left-radius:14px;border-bottom-right-radius:14px}
.ec .picks li{display:block;padding:0}
.ec .picks button{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-areas:"who sold" "who story";align-items:center;column-gap:12px;
  width:100%;margin:0;padding:10px 14px 10px 10px;border:0;border-radius:inherit;background:transparent;color:inherit;font:inherit;text-align:left;
  cursor:pointer;-webkit-tap-highlight-color:transparent}
.ec .picks li:hover{background:var(--row-deep)}
.ec .picks button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.ec .picks button:active{transform:scale(.98)}
.ec .who .addr{display:inline-flex;align-items:center;height:28px;padding:0 10px;border-radius:14px;background:var(--row-deep);
  font:500 12px/16px ui-monospace,SFMono-Regular,Menlo,monospace}
.ec .picks li:hover .addr{background:var(--page)}
.ec .who{grid-area:who}
.ec .who a{display:inline-flex;align-items:center;height:28px;padding:0 10px;border-radius:14px;background:var(--row-deep);
  font:500 12px/16px ui-monospace,SFMono-Regular,Menlo,monospace;transition:border-radius var(--spring)}
.ec .who a:hover{border-radius:8px}
.ec .sold{grid-area:sold;text-align:right;font-weight:600;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.ec .story{grid-area:story;text-align:right;color:var(--label);font-size:12px;line-height:16px}

.ec .reasons{display:grid;gap:8px;padding:14px 18px;border-radius:24px;background:var(--row)}
.ec .reasons li{position:relative;padding-left:16px;font-size:14px;line-height:20px}
.ec .reasons li::before{content:"";position:absolute;left:0;top:7px;width:6px;height:6px;border-radius:50%;background:var(--ink)}

.ec details{border-radius:24px;background:var(--row);transition:border-radius var(--spring)}
.ec summary{display:flex;align-items:center;justify-content:space-between;height:44px;padding:0 18px;cursor:pointer;list-style:none;color:var(--ink);font-size:14px;line-height:20px;font-weight:600;letter-spacing:0}
.ec summary::-webkit-details-marker{display:none}
.ec summary::after{content:"";width:8px;height:8px;margin-top:-4px;border:solid var(--ink);border-width:0 2px 2px 0;rotate:45deg;transition:rotate var(--spring),margin var(--spring)}
.ec details[open] summary::after{rotate:225deg;margin-top:4px}
.ec details:not([open]):hover{border-radius:14px}
.ec dl{display:grid;grid-template-columns:minmax(0,1fr) auto;margin:0 18px}
.ec dt,.ec dd{padding:8px 0;border-bottom:2px dashed var(--row-deep);font-size:13px;line-height:18px}
.ec dt{color:var(--label)}
.ec dd{text-align:right;font-weight:600;font-variant-numeric:tabular-nums;padding-left:12px}
.ec .note{padding:10px 18px 16px;color:var(--label);font-size:12px;line-height:16px}

.ec footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 4px;font-size:12px;line-height:16px;color:var(--label)}
.ec footer a{display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:14px;background:var(--ink);color:var(--on-ink);font-weight:500;transition:border-radius var(--spring)}
.ec footer a:hover{border-radius:8px;text-decoration:none}

.ec .buy{display:grid;gap:10px;padding:14px 14px 16px;border-radius:24px;background:var(--row)}
.ec .buy-head{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:28px}
.ec .buy-head h4{margin:0 4px}
.ec .buy button{font-family:inherit;cursor:pointer;border:0;-webkit-tap-highlight-color:transparent}
.ec .buy button:disabled{cursor:default}
.ec .buy button:focus-visible,.ec .ack input:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.ec .connect{height:28px;padding:0 12px;border-radius:14px;background:var(--ink);color:var(--on-ink);font-size:12px;line-height:16px;font-weight:500;transition:border-radius var(--spring)}
.ec .connect:hover:not(:disabled){border-radius:8px}
.ec .wallet{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:14px;background:var(--row-deep);font:500 12px/16px ui-monospace,SFMono-Regular,Menlo,monospace}
.ec .wallet::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--up)}
.ec .wallet-row{display:inline-flex;align-items:center;gap:2px}
.ec .switch{height:28px;padding:0 8px;border-radius:14px;background:transparent;color:var(--ink);font-size:12px;line-height:16px;font-weight:500;text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1.5px}
.ec .switch:hover:not(:disabled){text-decoration-thickness:2.5px}
.ec .switch:disabled{opacity:.5}
.ec .amts{display:grid;grid-template-columns:repeat(3,1fr);gap:2px}
.ec .amt{height:40px;padding:0 8px;border-radius:6px;background:var(--page);color:var(--ink);font-size:14px;line-height:20px;font-weight:600;
  font-variant-numeric:tabular-nums;transition:border-radius var(--spring),background var(--ease),color var(--ease)}
.ec .amt:first-child{border-radius:20px 6px 6px 20px}
.ec .amt:last-child{border-radius:6px 20px 20px 6px}
.ec .amt:hover:not(:disabled){border-radius:12px}
.ec .amt[aria-pressed="true"]{background:var(--ink);color:var(--on-ink);border-radius:20px}
.ec .amt:disabled{opacity:.6}
.ec .custom{display:flex;align-items:center;justify-content:center;gap:4px;cursor:text}
.ec .custom input{width:0;flex:1 1 auto;max-width:58px;height:28px;margin:0;padding:0 4px;border:0;border-radius:8px;
  background:transparent;color:inherit;font:inherit;font-variant-numeric:tabular-nums;text-align:right;outline:none;
  text-decoration:underline dashed;text-decoration-thickness:1px;text-underline-offset:4px}
.ec .custom input:focus{background:var(--row);text-decoration:none}
.ec .custom.on input:focus{background:rgba(255,255,255,.16)}
.ec .custom.on{background:var(--ink);color:var(--on-ink);border-radius:20px}
.ec .custom.bad{box-shadow:inset 0 0 0 2px var(--down)}
.ec .custom:has(input:disabled){opacity:.6}
.ec .quote{min-height:20px;padding:0 4px;font-size:14px;line-height:20px}
.ec .quote:empty{display:none}
.ec .quote b.num{font-size:16px}
.ec .ack{display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:16px;background:var(--page);font-size:14px;line-height:20px;font-weight:500;cursor:pointer}
.ec .ack input{flex:none;width:18px;height:18px;margin:0;accent-color:var(--ink);cursor:pointer}
.ec .go{height:48px;border-radius:24px;background:var(--ink);color:var(--on-ink);font-size:16px;line-height:20px;font-weight:600;letter-spacing:-.01em;transition:border-radius var(--spring),background var(--ease)}
.ec .go:hover:not(:disabled){border-radius:14px}
.ec .go:active:not(:disabled){transform:scale(.98)}
.ec .go:disabled{background:var(--row-deep);color:var(--label)}
.ec .buy-status{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;padding:0 4px;font-size:14px;line-height:20px;font-weight:500}
.ec .buy-status .ok{display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:14px;background:var(--up);color:var(--on-up);font-weight:600}
.ec .buy-status a{text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1.5px}
.ec .bag dl{margin:0 4px}
.ec .verdict .cta{justify-self:stretch;margin-top:8px;padding:0;background:none}
.ec .dust{display:flex;align-items:center;gap:10px;width:100%;margin:0;padding:10px 14px;border:0;border-radius:16px;background:var(--row);color:var(--ink);
  font:500 14px/20px var(--font);text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}
.ec .dust:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.ec .dust .s{color:var(--label);font-size:13px}
.ec .dust .track{flex:none;position:relative;width:36px;height:20px;border-radius:10px;background:var(--row-deep);transition:background var(--ease)}
.ec .dust .thumb{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--page);box-shadow:0 1px 2px rgb(17 17 17 / .25);transition:transform var(--spring)}
.ec .dust[aria-checked="true"] .track{background:var(--ink)}
.ec .dust[aria-checked="true"] .thumb{transform:translateX(16px)}
.ec .bag .buy-head .v.num{height:28px;font-size:16px}
.ec .bag .s{padding:0 4px}
.ec .buy-status.err{padding:10px 14px;border-radius:16px;background:var(--down);color:var(--on-down)}

@keyframes ec-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.7);opacity:.35}}
@media (prefers-reduced-motion:reduce){
  .ec .pulse{animation:none}
  .ec *{transition:none!important}
  .ec .go:active:not(:disabled),.ec .picks button:active{transform:none}
}
`;
