// Content script for x.com: finds tweets with a Solana token (address or $TICKER), adds a Tell
// badge, prefetches the check when the tweet is on screen, and sends the selected post to the side panel.
import { BRAND, LEVEL_COLORS, TOKENS } from "../../shared/brand.ts";
import { LEVEL_LABEL } from "../../shared/panel.ts";
import { NATIVE, NOT_CHECKABLE, tickerFromHref } from "../../shared/tickers.ts";
import type { CheckResponse, Level } from "../../shared/types.ts";

declare const __API__: string;
declare const __BUILD__: string;

const SOLANA_ADDR = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

const targetKey = (t: Target) => `${t.kind}:${t.value}`;

import { WALLET_CHANNEL, WALLET_TYPES, type Selection, type WalletChanged, type State, type Target, type WalletEnvelope, type WalletMsg, type WalletReply } from "./messages.ts";
const results = new Map<string, State>(); // key: target|since
const waiters = new Map<string, Array<(s: State) => void>>();

/** A plausible token address: base58, 32–44 chars, mixes digits and letters. */
export function findTokenAddress(text: string): string | null {
  for (const m of text.matchAll(SOLANA_ADDR)) {
    const s = m[0];
    if (/\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s)) return s;
  }
  return null;
}

/** First cashtag in the tweet text that could be a Solana pool token. */
function findTicker(textEl: HTMLElement): string | null {
  for (const a of textEl.querySelectorAll<HTMLElement>("a[href]")) {
    const t = tickerFromHref(a.getAttribute("href") ?? "");
    if (t && t !== NATIVE && !NOT_CHECKABLE.has(t)) return t;
  }
  return null;
}

function check(target: Target, since: number): Promise<State> {
  const key = `${targetKey(target)}|${since}`;
  const have = results.get(key);
  if (have && have.status !== "loading") return Promise.resolve(have);
  return new Promise((resolve) => {
    const list = waiters.get(key) ?? [];
    list.push(resolve);
    waiters.set(key, list);
    if (have) return; // already in flight
    results.set(key, { status: "loading" });
    chrome.runtime.sendMessage({ type: "check", [target.kind]: target.value, since }, (res: { ok: boolean; body: any } | undefined) => {
      const state: State =
        res?.ok && res.body?.verdict
          ? { status: "ok", data: res.body as CheckResponse }
          : { status: "error", msg: res?.body?.error ?? chrome.runtime.lastError?.message ?? "Something went wrong." };
      results.set(key, state);
      for (const w of waiters.get(key) ?? []) w(state);
      waiters.delete(key);
    });
  });
}

// ---- Side panel selection ----
let selected: { key: string; selection: Omit<Selection, "state"> } | null = null;

/** Tell the side panel which post to show. `open` must come from a click (user gesture). */
function select(sel: Omit<Selection, "state">, open: boolean) {
  selected = { key: sel.key, selection: sel };
  const state = results.get(sel.key) ?? { status: "loading" as const };
  chrome.runtime.sendMessage({ type: "select", open, selection: { ...sel, state } });
}

/** A check finished: refresh the side panel if it is showing that post. */
function resolved(key: string) {
  if (selected?.key === key) select(selected.selection, false);
}

// ---- Badge ----
// Solid round pill in the Tell style. Sits inline in tweet text on X's light or dark theme, so the base state is
// ink with a faint white ring (visible on black), and level states use the brand chip colours. Keeps X's font
// (font-family: inherit) because X's CSP may block extension fonts.
const [RED_BG, RED_FG] = LEVEL_COLORS.red;
const [YEL_BG, YEL_FG] = LEVEL_COLORS.yellow;
const [GRN_BG, GRN_FG] = LEVEL_COLORS.green;
const BADGE_CSS = `
.ec-badge{display:inline-flex;align-items:center;gap:6px;box-sizing:border-box;height:22px;margin:0 4px;padding:0 10px 0 8px;
  border:0;border-radius:999px;background:${TOKENS.ink};color:${TOKENS.onInk};box-shadow:0 0 0 1px rgba(255,255,255,.18);
  font-family:inherit;font-size:13px;font-weight:600;line-height:1;letter-spacing:0;white-space:nowrap;
  cursor:pointer;vertical-align:middle;user-select:none;-webkit-tap-highlight-color:transparent;
  transition:border-radius ${TOKENS.spring},scale ${TOKENS.spring}}
.ec-badge:hover{border-radius:8px}
.ec-badge:active{scale:.94}
.ec-badge[data-level=red]{background:${RED_BG};color:${RED_FG}}
.ec-badge[data-level=yellow]{background:${YEL_BG};color:${YEL_FG}}
.ec-badge[data-level=green]{background:${GRN_BG};color:${GRN_FG}}
.ec-dot{flex:none;width:7px;height:7px;border-radius:50%;background:currentColor}
.ec-badge[data-level=loading] .ec-dot{animation:ecp 1s infinite alternate}
@keyframes ecp{from{opacity:.3}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.ec-badge{transition:none}.ec-badge:active{scale:1}
  .ec-badge[data-level=loading] .ec-dot{animation:none;opacity:.6}}`;
const style = document.createElement("style");
style.textContent = BADGE_CSS;
document.head.appendChild(style);

function setBadge(badge: HTMLElement, state: State) {
  const level: Level | "loading" = state.status === "ok" ? state.data.verdict.level : state.status === "error" ? "unknown" : "loading";
  badge.dataset.level = level;
  badge.querySelector(".ec-label")!.textContent =
    state.status === "loading"
      ? "Checking…"
      : state.status === "error"
        ? BRAND.name
        : state.data.kind === "ambiguous"
          ? "Which token?"
          : LEVEL_LABEL[state.data.verdict.level];
}

const onScreen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const badge = e.target as HTMLElement;
      onScreen.unobserve(badge);
      const target = JSON.parse(badge.dataset.target!) as Target;
      const since = Number(badge.dataset.since);
      check(target, since).then((s) => {
        setBadge(badge, s);
        resolved(`${targetKey(target)}|${since}`);
      });
    }
  },
  { rootMargin: "200px" },
);

/** Everything in a tweet that might hold a token address: visible text plus link targets and labels
 *  (X renders "solana:<address>" smart cashtags as a chip, so the address is only in attributes). */
function tweetHaystack(article: HTMLElement, textEl: HTMLElement): string {
  const parts = [textEl.innerText];
  for (const el of article.querySelectorAll<HTMLElement>("a[href], [aria-label], [title]")) {
    const href = el.getAttribute("href");
    if (href) {
      try {
        parts.push(decodeURIComponent(href));
      } catch {
        parts.push(href);
      }
    }
    parts.push(el.getAttribute("aria-label") ?? "", el.getAttribute("title") ?? "");
  }
  return parts.join(" ");
}

/** Post time from the tweet's snowflake ID (works when X renders no <time> element). */
export function tweetTimeFromId(id: string): number {
  return Math.floor(Number((BigInt(id) >> 22n) + 1288834974657n) / 1000);
}

/** The tweet's text box: old X markup (data-testid) or new markup (div[dir=auto][lang]). */
function findTextEl(article: HTMLElement): HTMLElement | null {
  return (
    article.querySelector<HTMLElement>('[data-testid="tweetText"]') ??
    article.querySelector<HTMLElement>('div[dir="auto"][lang]')
  );
}

function postUrl(article: HTMLElement): string | null {
  for (const a of article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')) {
    const m = a.getAttribute("href")!.match(/^\/[^/]+\/status\/\d{15,20}/);
    if (m) return `https://x.com${m[0]}`;
  }
  return null;
}

function postTime(article: HTMLElement): number | null {
  for (const a of article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')) {
    const m = a.getAttribute("href")!.match(/\/status\/(\d{15,20})/);
    if (m) return tweetTimeFromId(m[1]);
  }
  const dt = article.querySelector("time")?.getAttribute("datetime");
  return dt ? Math.floor(Date.parse(dt) / 1000) : null;
}

// Per-article state. X re-renders tweet text (wiping our badge) and recycles <article>s while scrolling,
// so remember what each article showed and re-check on every mutation.
const tracked = new WeakMap<HTMLElement, { since: number; badge: HTMLElement | null; target: Target | null }>();

function placeBadge(article: HTMLElement, badge: HTMLElement, target: Target) {
  const textEl = findTextEl(article);
  if (!textEl) return;
  // After the link that carries the address (smart cashtag chip) or the matched $TICKER,
  // else after any $cashtag, else at the end.
  const links = [...textEl.querySelectorAll<HTMLElement>("a[href]")];
  const href = (a: HTMLElement) => a.getAttribute("href") ?? "";
  const anchor =
    (target.kind === "ca"
      ? links.find((a) => href(a).includes(target.value))
      : links.find((a) => tickerFromHref(href(a)) === target.value)) ??
    links.find((a) => /%24|\$/.test(href(a)));
  if (anchor) anchor.after(badge);
  else textEl.appendChild(badge);
}

function attach(article: HTMLElement) {
  const since = postTime(article);
  const known = tracked.get(article);
  if (known && known.since === since) {
    // Same tweet: put the badge back if X's re-render removed it.
    if (known.badge && known.target && !known.badge.isConnected) placeBadge(article, known.badge, known.target);
    return;
  }
  known?.badge?.remove(); // article recycled for another tweet
  const textEl = findTextEl(article);
  if (!textEl || !since) return; // not rendered yet; a later mutation will retry
  const ca = findTokenAddress(tweetHaystack(article, textEl));
  const ticker = ca ? null : findTicker(textEl);
  const target: Target | null = ca ? { kind: "ca", value: ca } : ticker ? { kind: "symbol", value: ticker } : null;
  tracked.set(article, { since, badge: null, target });
  if (!target) return;
  console.info(`[${BRAND.name}] token found`, targetKey(target), "posted", new Date(since * 1000).toISOString());
  const key = `${targetKey(target)}|${since}`;

  const badge = document.createElement("span");
  badge.className = "ec-badge";
  badge.dataset.target = JSON.stringify(target);
  badge.dataset.since = String(since);
  badge.innerHTML = `<span class="ec-dot"></span><span class="ec-label">${BRAND.name}</span>`;
  badge.title = `${BRAND.name}: click to see who's selling since this post`;
  setBadge(badge, results.get(key) ?? { status: "loading" });

  const sel = { key, target, since, postUrl: postUrl(article) };
  const pick = (open: boolean) => {
    select(sel, open);
    check(target, since).then((s) => {
      setBadge(badge, s);
      resolved(key);
    });
  };
  badge.addEventListener("mouseenter", () => pick(false)); // preview in the side panel if it is open
  badge.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    pick(true); // opens the side panel
  });

  tracked.set(article, { since, badge, target });
  placeBadge(article, badge, target);
  onScreen.observe(badge);
}

function scan(rootNode: ParentNode) {
  rootNode.querySelectorAll<HTMLElement>("article").forEach(attach);
}

console.info(`[${BRAND.name}] active, build`, __BUILD__, "API:", __API__);
scan(document);
new MutationObserver((muts) => {
  const touched = new Set<HTMLElement>();
  for (const m of muts) {
    const inside = (m.target as HTMLElement).closest?.<HTMLElement>("article");
    if (inside) touched.add(inside); // covers removals of our badge too
    for (const n of m.addedNodes) if (n instanceof HTMLElement && !inside) scan(n);
  }
  touched.forEach(attach);
}).observe(document.body, { childList: true, subtree: true });

// ---- Wallet relay ----
// The side panel can't see Phantom, so background forwards wallet:* here; we pass it to the main-world
// wallet.ts over window.postMessage and wait for the reply with the same nonce.
const WALLET_TIMEOUT_MS = { "wallet:list": 5_000, "wallet:connect": 60_000, "wallet:disconnect": 10_000, "wallet:sign": 120_000 } as const;

function walletRequest(msg: WalletMsg): Promise<WalletReply> {
  const id = crypto.randomUUID();
  return new Promise((resolve) => {
    const done = (reply: WalletReply) => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      resolve(reply);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window || e.origin !== location.origin) return;
      const env = e.data as WalletEnvelope | null;
      if (env?.channel === WALLET_CHANNEL && env.dir === "res" && env.id === id && env.reply) done(env.reply);
    };
    const timer = setTimeout(() => done({ ok: false, error: "Wallet did not respond in time" }), WALLET_TIMEOUT_MS[msg.type]);
    window.addEventListener("message", onMessage);
    const req: WalletEnvelope = { channel: WALLET_CHANNEL, dir: "req", id, msg };
    window.postMessage(req, location.origin);
  });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!WALLET_TYPES.has(msg?.type)) return;
  walletRequest(msg as WalletMsg).then(sendResponse);
  return true; // async response
});

// Account switched (or disconnected) in the wallet: let the panel know so it quotes for the right account.
window.addEventListener("message", (e: MessageEvent) => {
  if (e.source !== window || e.origin !== location.origin) return;
  const env = e.data as WalletEnvelope | null;
  if (env?.channel !== WALLET_CHANNEL || env.dir !== "evt" || !env.reply?.ok) return;
  const changed: WalletChanged = { type: "wallet:changed", pubkey: env.reply.pubkey ?? null, name: env.reply.name ?? null };
  chrome.runtime.sendMessage(changed);
});
