// GET /try: try Tell with no extension. Real X posts drawn as HTML, a Tell pill after each token,
// and a drawer with the live check panel (see tryPage.client.js).
import { BRAND, BRAND_VARS, LEVEL_COLORS, MARK_SVG, TOKENS } from "../../shared/brand.ts";
import { PANEL_CSS } from "../../shared/panel.ts";
import { checkableCashtags, tweetIdFromUrl, tweetTimeFromId } from "../../shared/tickers.ts";
import { DEMO_POSTS } from "./try-demo/index.ts";
import { getPost, POST_CARD_CSS, renderPostCard, type TryPost } from "./tryPost.ts";
import client from "./tryPage.client.js?raw";

const REPO = "https://github.com/Jds-23/exit-check";

/** Saved demos in the order the page shows them: red, picker, yellow, green, picker. Unlisted files go last. */
const DEMO_ORDER = ["2127050680779038921", "2131857354627195220", "2131066446184657232", "2130997205280690566", "2130276403182506182"];

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function demoPosts(all: Record<string, TryPost> = DEMO_POSTS): TryPost[] {
  const rank = (id: string) => (DEMO_ORDER.includes(id) ? DEMO_ORDER.indexOf(id) : DEMO_ORDER.length);
  return Object.values(all).sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
}

const pill = (kind: "symbol" | "ca", value: string, since: number, what: string) =>
  `<button type="button" class="ec-badge" data-kind="${kind}" data-value="${value}" data-since="${since}" data-level="loading" aria-haspopup="dialog" aria-expanded="false" aria-label="Tell check for ${what}"><span class="ec-dot" aria-hidden="true"></span><span class="ec-label">${esc(BRAND.name)}</span></button>`;

const CA_SPAN = /<span class="ca" data-ca="([^"]+)">[^<]*<\/span>/g;
const CASHTAG_SPAN = /<span class="cashtag" data-ticker="([^"]+)">[^<]*<\/span>/g;

/**
 * Put a Tell pill right after the first `.ca` span of each address and the first `.cashtag` span of each
 * checkable ticker in a renderPostCard card. A post with an address gets address pills only: the address
 * is what the post is selling, and its cashtag is usually the same token (same rule as pickToken).
 * Attribute values are already escaped by renderPostCard and reused as is.
 */
export function addPills(card: string, since: number): { html: string; pills: number } {
  const seen = new Set<string>();
  let pills = 0;
  let html = card.replace(CA_SPAN, (span, ca: string) => {
    if (seen.has(ca)) return span;
    seen.add(ca);
    pills++;
    return span + pill("ca", ca, since, `address ${ca.slice(0, 4)}…${ca.slice(-4)}`);
  });
  if (pills) return { html, pills };
  html = html.replace(CASHTAG_SPAN, (span, ticker: string) => {
    const [t] = checkableCashtags([ticker]);
    if (!t || seen.has(t)) return span;
    seen.add(t);
    pills++;
    return span + pill("symbol", t, since, `$${t}`);
  });
  return { html, pills };
}

/** One post card with its pills, wrapped with what the client needs. */
export function renderTryPost(post: TryPost): string {
  const since = tweetTimeFromId(post.id);
  const { html, pills } = addPills(renderPostCard(post), since);
  return `<div class="try-post" data-since="${since}">${html}${pills ? "" : `<p class="no-token">No Solana token in this post.</p>`}</div>`;
}

export type Requested =
  | { state: "ok"; post: TryPost }
  | { state: "error"; input: string; message: string };

export interface TryPageOpts {
  nonce: string;
  requested?: Requested;
  demos: TryPost[];
}

const [RED_BG, RED_FG] = LEVEL_COLORS.red;
const [YEL_BG, YEL_FG] = LEVEL_COLORS.yellow;
const [GRN_BG, GRN_FG] = LEVEL_COLORS.green;

// Same pill as the extension's content script (extension/src/content.ts BADGE_CSS), as a <button>.
const BADGE_CSS = `
.ec-badge{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;height:22px;margin:0 4px;padding:0 10px 0 8px;
  border:0;border-radius:999px;background:${TOKENS.ink};color:${TOKENS.onInk};box-shadow:0 0 0 1px rgba(255,255,255,.18);
  font-family:inherit;font-size:13px;font-weight:600;line-height:1;letter-spacing:0;white-space:nowrap;
  cursor:pointer;vertical-align:middle;user-select:none;-webkit-tap-highlight-color:transparent;
  transition:border-radius ${TOKENS.spring},scale ${TOKENS.spring}}
.ec-badge:hover{border-radius:8px}
.ec-badge:active{scale:.94}
.ec-badge:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.ec-badge[data-level=red]{background:${RED_BG};color:${RED_FG}}
.ec-badge[data-level=yellow]{background:${YEL_BG};color:${YEL_FG}}
.ec-badge[data-level=green]{background:${GRN_BG};color:${GRN_FG}}
.ec-dot{flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}
.ec-badge[data-level=loading] .ec-dot{animation:ecp 1s infinite alternate}
@keyframes ecp{from{opacity:.3}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.ec-badge{transition:none}.ec-badge:active{scale:1}
  .ec-badge[data-level=loading] .ec-dot{animation:none;opacity:.6}}`;

const PAGE_CSS = `
:root{${BRAND_VARS};color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0;background:var(--page);color:var(--ink);font:400 15px/22px var(--font);-webkit-font-smoothing:antialiased}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.wrap{max-width:600px;margin:0 auto;padding:32px 20px 40px}
.top{display:grid;gap:8px;margin-bottom:24px}
.site-brand{display:flex;align-items:center;gap:10px;font-size:18px;font-weight:600}
.site-brand svg{width:32px;height:32px;color:var(--ink)}
.site-brand .spin{transform-origin:16px 16px;animation:spin 26s linear infinite}
.top p{margin:0;font-size:20px;line-height:28px;font-weight:600;letter-spacing:-.01em;text-wrap:pretty}
.paste{display:grid;gap:8px;margin-bottom:28px}
.paste label{font-size:13px;line-height:18px;font-weight:500;color:var(--label)}
.paste .row{display:flex;gap:8px}
.paste input{flex:1;min-width:0;height:48px;padding:0 18px;border:0;border-radius:24px;background:var(--row);color:var(--ink);font:500 15px/20px var(--font)}
.paste input::placeholder{color:var(--label)}
.paste input:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.paste input[aria-invalid=true]{box-shadow:inset 0 0 0 2px var(--down)}
.paste button{flex:none;height:48px;padding:0 22px;border:0;border-radius:24px;background:var(--ink);color:var(--on-ink);font:600 15px/20px var(--font);cursor:pointer;transition:border-radius var(--spring)}
.paste button:hover{border-radius:14px}
.paste button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.form-err{margin:0;padding:10px 16px;border-radius:16px;background:var(--down);color:var(--on-down);font-size:14px;line-height:20px;font-weight:500}
.hint{margin:0;color:var(--label);font-size:14px;line-height:20px}
h2{margin:0 0 12px;font-size:13px;line-height:18px;font-weight:500;letter-spacing:.5px;color:var(--label)}
main>section+section{margin-top:28px}
.posts{display:grid;gap:16px}
.try-post .post{max-width:none}
.no-token{margin:8px 4px 0;color:var(--label);font-size:14px;line-height:20px}
.site-foot{max-width:600px;margin:0 auto;padding:8px 20px 40px;color:var(--label);font-size:13px;line-height:18px}
.site-foot a{color:var(--ink);text-decoration:underline;text-underline-offset:2px}

.scrim{position:fixed;inset:0;z-index:10;background:rgb(17 17 17 / .32);opacity:0;transition:opacity var(--ease)}
.drawer{position:fixed;z-index:11;top:0;right:0;bottom:0;width:420px;max-width:100%;display:flex;flex-direction:column;
  background:var(--page);box-shadow:0 0 0 1px rgb(17 17 17 / .06),0 12px 40px rgb(17 17 17 / .18);
  transform:translateX(100%);transition:transform 260ms cubic-bezier(.2,.8,.2,1)}
.open .scrim{opacity:1}
.open .drawer{transform:none}
.drawer-head{display:flex;align-items:center;gap:8px;padding:12px 12px 0 16px}
.drawer-head .back{height:36px;padding:0 12px;border:0;border-radius:18px;background:var(--row);color:var(--ink);font:500 13px/16px var(--font);cursor:pointer}
.drawer-head .back[hidden]{display:none}
.drawer-head .close{margin-left:auto;flex:none;width:40px;height:40px;border:0;border-radius:20px;background:var(--row);color:var(--ink);cursor:pointer;display:grid;place-items:center;transition:border-radius var(--spring)}
.drawer-head .close:hover{border-radius:12px}
.drawer-head button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.drawer-head .close svg{width:18px;height:18px}
.drawer-body{flex:1;overflow:auto;overscroll-behavior:contain;padding:12px 16px 24px}
.drawer-body:focus{outline:none}
.drawer .ec{width:100%;box-shadow:none;padding:0;border-radius:0}
@media (max-width:640px){
  .drawer{top:auto;left:0;width:auto;max-height:88vh;border-radius:28px 28px 0 0;transform:translateY(100%)}
  .drawer-head{justify-content:center;position:relative;padding-top:20px}
  .drawer-head::before{content:"";position:absolute;top:8px;left:50%;width:36px;height:4px;margin-left:-18px;border-radius:2px;background:var(--row-deep)}
  .top p{font-size:18px;line-height:24px}
  .paste .row{flex-direction:column}
  .paste input{flex:none}
}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.site-brand .spin{animation:none}.scrim,.drawer,.paste button{transition:none}}
`;

function requestedSection(r: Requested): string {
  if (r.state === "error") return "";
  return `<section aria-labelledby="h-yours"><h2 id="h-yours">Your post</h2><div class="posts">${renderTryPost(r.post)}</div></section>`;
}

export function tryPageHtml({ nonce, requested, demos }: TryPageOpts): string {
  const err = requested?.state === "error" ? requested : null;
  const value = requested ? (requested.state === "ok" ? requested.post.url : requested.input) : "";
  const shown = demos.filter((d) => !(requested?.state === "ok" && requested.post.id === d.id));
  const demoSection = shown.length
    ? `<section aria-labelledby="h-demo"><h2 id="h-demo">Try these posts</h2><div class="posts">${shown.map(renderTryPost).join("")}</div></section>`
    : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Try ${BRAND.name} · ${BRAND.tagline}</title>
<link rel="icon" href="data:,">
<meta name="description" content="${esc(BRAND.tagline)} Click a pill on any post to see who's selling since it was posted.">
<style>${PAGE_CSS}${BADGE_CSS}${POST_CARD_CSS}${PANEL_CSS}</style></head>
<body><div id="page"><main class="wrap">
<header class="top"><div class="site-brand">${MARK_SVG}<span>${BRAND.name}</span></div>
<p>${esc(BRAND.tagline)} Click a pill on any post to see who's selling since it was posted.</p></header>
<form class="paste" method="get" action="/try" novalidate>
<label for="post-url">Paste an x.com post link</label>
<div class="row"><input id="post-url" name="post" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://x.com/…/status/…" value="${esc(value)}"${err ? ` aria-invalid="true" aria-describedby="post-err"` : ""}><button type="submit">Show post</button></div>
${err ? `<p class="form-err" id="post-err" role="alert">${esc(err.message)}</p>` : ""}
${shown.length || requested?.state === "ok" ? "" : `<p class="hint">Try a post that names a Solana token, like $BONK, or has a token address in it.</p>`}
</form>
${requested ? requestedSection(requested) : ""}
${demoSection}
</main>
<footer class="site-foot">Data by CoinGecko · Buying happens in the <a href="${REPO}#readme" target="_blank" rel="noopener">${BRAND.name} extension</a></footer></div>
<div id="drawer-root" hidden><div class="scrim" data-close></div>
<div class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
<div class="drawer-head"><h2 id="drawer-title" class="sr">${BRAND.name} check</h2><button type="button" class="back" hidden>← All tokens</button>
<button type="button" class="close" data-close aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button></div>
<div class="drawer-body" tabindex="-1" aria-live="polite"></div></div></div>
<script nonce="${nonce}">${client}</script></body></html>`;
}

const IMG_HOSTS = [
  "https://pbs.twimg.com",
  "https://abs.twimg.com",
  "https://coin-images.coingecko.com",
  "https://assets.coingecko.com",
  "https://assets.geckoterminal.com",
];

const csp = (nonce: string) =>
  [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    // renderPostCard sets aspect-ratio with a style attribute, which nonces cannot cover.
    "style-src 'unsafe-inline'",
    `img-src 'self' data: ${IMG_HOSTS.join(" ")}`,
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

/** Load the ?post= post (if any) and draw the page. Failures become an inline message, never a crash. */
export async function tryPageRoute(url: URL): Promise<Response> {
  const input = (url.searchParams.get("post") ?? "").trim();
  let requested: Requested | undefined;
  let status = 200;
  if (input) {
    const id = tweetIdFromUrl(input);
    if (!id) {
      requested = { state: "error", input, message: "That isn't an x.com post link. It should look like https://x.com/name/status/123…" };
      status = 400;
    } else {
      try {
        const post = await getPost(id);
        if (post) requested = { state: "ok", post };
        else {
          requested = { state: "error", input, message: "Couldn't load this post. It may be deleted or private." };
          status = 404;
        }
      } catch (e) {
        console.error("try page post error", e instanceof Error ? e.message : "unknown");
        requested = { state: "error", input, message: "X didn't answer. Try again in a moment." };
        status = 502;
      }
    }
  }
  const nonce = crypto.randomUUID().replace(/-/g, "");
  return new Response(tryPageHtml({ nonce, requested, demos: demoPosts() }), {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "content-security-policy": csp(nonce),
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
    },
  });
}
