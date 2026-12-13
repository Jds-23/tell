// Panel markup shared by the extension and the web demo. Plain strings, no framework.
import { BRAND, BRAND_VARS, LEVEL_COLORS, MARK_SVG } from "./brand.ts";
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
    ${BRAND_SLOT}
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
      ? `<b class="num">${b.underwater} of ${b.count}</b> are losing money`
      : "No buyers yet";

  const coverage = r.coverage.complete
    ? `Based on all ${r.coverage.trades.toLocaleString()} trades since the post.`
    : `Based on a sample of ${r.coverage.trades.toLocaleString()} trades spread across the time since the post.`;

  return `
<div class="ec ${level}">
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
  <section class="stats">
    <div><span class="k">Price since this post</span><span class="v num"${change == null ? "" : ` data-dir="${change < 0 ? "down" : "up"}"`}>${change == null ? "–" : pct(change)}</span><span class="s">${ago(r.since, r.asOf)} ago</span></div>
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
  return `<div class="ec loading"><header>${BRAND_SLOT}</header><section class="verdict"><p><i class="pulse" aria-hidden="true"></i>Checking who's selling since this post…</p></section></div>`;
}

export function renderError(msg: string): string {
  return `<div class="ec unknown"><header>${BRAND_SLOT}</header><section class="verdict"><span class="pill">Couldn't check</span><p>${esc(msg)}</p></section></div>`;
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

.ec h4{margin:0 4px 8px}
.ec ul{list-style:none;padding:0}
.ec .sellers ul{display:grid;gap:2px}
.ec .sellers li{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-areas:"who sold" "who story";align-items:center;column-gap:12px;
  padding:10px 14px 10px 10px;background:var(--row);border-radius:6px;transition:border-radius var(--spring)}
.ec .sellers li:first-child{border-top-left-radius:24px;border-top-right-radius:24px}
.ec .sellers li:last-child{border-bottom-left-radius:24px;border-bottom-right-radius:24px}
.ec .sellers li:first-child:hover{border-top-left-radius:14px;border-top-right-radius:14px}
.ec .sellers li:last-child:hover{border-bottom-left-radius:14px;border-bottom-right-radius:14px}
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

@keyframes ec-pulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.7);opacity:.35}}
@media (prefers-reduced-motion:reduce){
  .ec .pulse{animation:none}
  .ec *{transition:none!important}
}
`;
