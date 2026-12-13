// Panel markup shared by the extension and the web demo. Plain strings, no framework.
import type { AmbiguousResult, CheckResult, Level, Resolution, Seller } from "./types.ts";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const usd = (v: number) =>
  v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(1)}k` : `$${Math.round(v)}`;

const pct = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

const ago = (since: number, asOf: number) => {
  const m = Math.max(1, Math.round((asOf - since) / 60));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};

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

/** "Matched to the most-traded $X on Solana" note for ticker-only posts. */
function matchNote(res: Resolution | undefined): string {
  if (res?.via !== "ticker") return "";
  const others = res.candidates > 1 ? ` · ${res.candidates} tokens share this ticker` : "";
  return `<p class="match">No address in this post. Matched to the most-traded $${esc(res.ticker ?? "")} on Solana${others}.</p>`;
}

export function renderAmbiguous(r: AmbiguousResult): string {
  const alts = r.resolution.alternatives ?? [];
  return `
<div class="ec unknown">
  <header>
    <div class="title"><b>$${esc(r.ticker)}</b><span>${r.resolution.candidates} tokens on Solana</span></div>
    <span class="brand">Exit Check</span>
  </header>
  <section class="verdict">
    <span class="pill">Which token?</span>
    <p>${esc(r.verdict.headline)}</p>
  </section>
  <section class="sellers">
    <h4>Biggest tokens using this ticker</h4>
    <ul>${alts
      .map(
        (a) =>
          `<li><span class="who"><a href="https://www.geckoterminal.com/solana/tokens/${esc(a.ca)}" target="_blank" rel="noopener">${short(a.ca)}</a></span><span class="sold">${esc(a.name)}</span><span class="story">${usd(a.liquidityUsd)} in pools</span></li>`,
      )
      .join("")}</ul>
  </section>
  <p class="match">Look for the token's address in the post or its replies. Scammers often copy popular tickers.</p>
  <footer>
    <span>Not financial advice</span>
    <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Data by CoinGecko</a>
  </footer>
</div>`;
}

export function renderPanel(r: CheckResult): string {
  const { level, headline, reasons } = r.verdict;
  const img = r.token.image ? `<img class="logo" src="${esc(r.token.image)}" alt="" onerror="this.remove()">` : "";
  const change = r.price.changePct;
  const b = r.buyers;

  const buyersLine =
    b.count > 0
      ? `<b>${b.underwater} of ${b.count}</b> are losing money`
      : "No buyers yet";

  const coverage = r.coverage.complete
    ? `Based on all ${r.coverage.trades.toLocaleString()} trades since the post.`
    : `Based on a sample of ${r.coverage.trades.toLocaleString()} trades spread across the time since the post.`;

  return `
<div class="ec ${level}">
  <header>
    ${img}
    <div class="title"><b>$${esc(r.token.symbol)}</b><span>${esc(r.token.name)}</span></div>
    <span class="brand">Exit Check</span>
  </header>
  ${matchNote(r.resolution)}
  <section class="verdict">
    <span class="pill">${LEVEL_LABEL[level]}</span>
    <p>${esc(headline)}</p>
  </section>
  <section class="stats">
    <div><span class="k">Price since this post</span><span class="v ${change != null && change < 0 ? "down" : "up"}">${change == null ? "–" : pct(change)}</span><span class="s">${ago(r.since, r.asOf)} ago</span></div>
    <div><span class="k">People who bought since</span><span class="v">${buyersLine}</span></div>
  </section>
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
  return `<div class="ec loading"><header><span class="brand">Exit Check</span></header><section class="verdict"><p>Checking who's selling since this post…</p></section></div>`;
}

export function renderError(msg: string): string {
  return `<div class="ec unknown"><header><span class="brand">Exit Check</span></header><section class="verdict"><span class="pill">Couldn't check</span><p>${esc(msg)}</p></section></div>`;
}

export const PANEL_CSS = `
.ec{--red:#e5484d;--yellow:#f5a524;--green:#30a46c;--unknown:#8b8d98;--accent:var(--unknown);
  font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#eceef0;background:#16181c;
  border:1px solid #2f3336;border-radius:14px;width:340px;box-shadow:0 8px 32px rgba(0,0,0,.45);overflow:hidden}
.ec.red{--accent:var(--red)}.ec.yellow{--accent:var(--yellow)}.ec.green{--accent:var(--green)}
.ec header{display:flex;align-items:center;gap:10px;padding:12px 14px 8px}
.ec .logo{width:28px;height:28px;border-radius:50%}
.ec .match{margin:0 14px 8px;font-size:12px;color:#8b8d98}
.ec .title{display:flex;flex-direction:column;min-width:0}.ec .title span{color:#8b8d98;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ec .brand{margin-left:auto;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:#8b8d98}
.ec .verdict{margin:0 14px;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,var(--accent) 16%,transparent);border-left:3px solid var(--accent)}
.ec .verdict p{margin:4px 0 0;font-weight:600}
.ec .pill{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--accent)}
.ec .stats{display:grid;gap:8px;padding:12px 14px 4px}
.ec .stats div{display:grid;grid-template-columns:1fr auto;align-items:baseline}
.ec .k{color:#8b8d98;font-size:12px}.ec .v{text-align:right}.ec .v.down{color:var(--red)}.ec .v.up{color:var(--green)}
.ec .s{grid-column:2;text-align:right;color:#8b8d98;font-size:11px}
.ec h4{margin:8px 0 4px;font-size:12px;color:#8b8d98;font-weight:500}
.ec .sellers{padding:0 14px}.ec ul{list-style:none;margin:0;padding:0}
.ec .sellers li{display:grid;grid-template-columns:auto auto 1fr;gap:8px;padding:3px 0;font-size:13px}
.ec .sellers a{color:#1d9bf0;text-decoration:none;font-family:ui-monospace,monospace;font-size:12px}
.ec .story{text-align:right;color:#8b8d98}
.ec .reasons{padding:6px 14px 0}.ec .reasons li{font-size:13px;padding:2px 0 2px 14px;position:relative}
.ec .reasons li:before{content:"";position:absolute;left:0;top:9px;width:6px;height:6px;border-radius:50%;background:var(--yellow)}
.ec details{margin:8px 14px 0;font-size:12px}.ec summary{cursor:pointer;color:#8b8d98}
.ec dl{display:grid;grid-template-columns:1fr auto;gap:2px 8px;margin:6px 0}.ec dt{color:#8b8d98}.ec dd{margin:0;text-align:right}
.ec .note{color:#8b8d98;margin:4px 0 0}
.ec footer{display:flex;justify-content:space-between;padding:10px 14px 12px;font-size:11px;color:#8b8d98}
.ec footer a{color:#8bc53f;text-decoration:none}
.ec.loading .verdict p{font-weight:400;color:#8b8d98}
`;
