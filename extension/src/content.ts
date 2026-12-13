// Content script for x.com: finds tweets with a Solana token address, adds an Exit Check badge,
// prefetches the check when the tweet is on screen, and shows the panel on hover.
import { LEVEL_LABEL, PANEL_CSS, renderAmbiguous, renderError, renderLoading, renderPanel } from "../../shared/panel.ts";
import { NATIVE, NOT_CHECKABLE, tickerFromHref } from "../../shared/tickers.ts";
import type { CheckResponse, Level } from "../../shared/types.ts";

declare const __API__: string;
declare const __BUILD__: string;

const SOLANA_ADDR = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

/** What a post is checked by: its token address, or failing that its first Solana-looking $TICKER. */
type Target = { kind: "ca"; value: string } | { kind: "symbol"; value: string };
const targetKey = (t: Target) => `${t.kind}:${t.value}`;

type State = { status: "loading" } | { status: "ok"; data: CheckResponse } | { status: "error"; msg: string };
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

// ---- Panel (one shared, shadow-DOM isolated) ----
const host = document.createElement("div");
host.style.cssText = "position:fixed;z-index:2147483647;display:none;top:0;left:0";
const shadow = host.attachShadow({ mode: "open" });
shadow.innerHTML = `<style>${PANEL_CSS}</style><div id="root"></div>`;
const root = shadow.getElementById("root")!;
document.documentElement.appendChild(host);

let hideTimer: number | undefined;
let activeBadge: HTMLElement | null = null;
let pinned = false;

function placePanel(badge: HTMLElement) {
  const r = badge.getBoundingClientRect();
  const w = 340;
  const left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8);
  host.style.left = `${left}px`;
  host.style.maxHeight = "none";
  host.style.overflowY = "visible";
  host.style.display = "block";
  const h = host.offsetHeight;
  // Never cover the badge: open below if it fits, else above, else on the roomier side with a scroll.
  const spaceBelow = window.innerHeight - r.bottom - 14;
  const spaceAbove = r.top - 14;
  if (h <= spaceBelow) host.style.top = `${r.bottom + 6}px`;
  else if (h <= spaceAbove) host.style.top = `${r.top - h - 6}px`;
  else {
    const below = spaceBelow >= spaceAbove;
    const room = Math.max(120, below ? spaceBelow : spaceAbove);
    host.style.maxHeight = `${room}px`;
    host.style.overflowY = "auto";
    host.style.top = `${below ? r.bottom + 6 : r.top - room - 6}px`;
  }
}

function show(badge: HTMLElement, state: State) {
  queueMicrotask(follow);
  root.innerHTML =
    state.status === "ok"
      ? state.data.kind === "ambiguous"
        ? renderAmbiguous(state.data)
        : renderPanel(state.data)
      : state.status === "error"
        ? renderError(state.msg)
        : renderLoading();
  placePanel(badge);
}

function hideSoon() {
  if (pinned) return;
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    host.style.display = "none";
    activeBadge = null;
  }, 250);
}

host.addEventListener("mouseenter", () => clearTimeout(hideTimer));
host.addEventListener("mouseleave", hideSoon);
document.addEventListener("click", (e) => {
  if (pinned && !host.contains(e.target as Node) && e.target !== activeBadge) {
    pinned = false;
    hideSoon();
  }
});
function hideNow() {
  clearTimeout(hideTimer);
  host.style.display = "none";
  activeBadge = null;
  pinned = false;
}

// Keep the panel glued to its badge. While the panel is open, check the badge's position every frame
// and re-place on any movement (scroll, X layout shifts, panel growing after first paint).
// Close it once the badge leaves the screen.
let tracking = false;
let last = "";
function follow() {
  if (tracking) return;
  tracking = true;
  last = "";
  const tick = () => {
    if (!activeBadge || host.style.display === "none") {
      tracking = false;
      return;
    }
    const r = activeBadge.getBoundingClientRect();
    if (!activeBadge.isConnected || r.bottom < 0 || r.top > window.innerHeight) {
      tracking = false;
      return hideNow();
    }
    const key = `${r.top}|${r.left}|${root.scrollHeight}|${window.innerHeight}`;
    if (key !== last) {
      last = key;
      placePanel(activeBadge);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// ---- Badge ----
const BADGE_CSS = `
.ec-badge{display:inline-flex;align-items:center;gap:4px;margin:0 4px;padding:1px 7px;border-radius:999px;
  border:1px solid #2f3336;background:#16181c;color:#e7e9ea;font:600 11px/16px -apple-system,BlinkMacSystemFont,sans-serif;
  cursor:pointer;vertical-align:middle;user-select:none}
.ec-badge:hover{border-color:#536471}
.ec-dot{width:7px;height:7px;border-radius:50%;background:#8b8d98}
.ec-badge[data-level=red] .ec-dot{background:#e5484d}.ec-badge[data-level=yellow] .ec-dot{background:#f5a524}
.ec-badge[data-level=green] .ec-dot{background:#30a46c}
.ec-badge[data-level=loading] .ec-dot{animation:ecp 1s infinite alternate}
@keyframes ecp{from{opacity:.3}to{opacity:1}}`;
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
        ? "Exit Check"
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
      check(target, Number(badge.dataset.since)).then((s) => {
        setBadge(badge, s);
        if (activeBadge === badge) show(badge, s);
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
  console.info("[Exit Check] token found", targetKey(target), "posted", new Date(since * 1000).toISOString());
  const key = `${targetKey(target)}|${since}`;

  const badge = document.createElement("span");
  badge.className = "ec-badge";
  badge.dataset.target = JSON.stringify(target);
  badge.dataset.since = String(since);
  badge.innerHTML = `<span class="ec-dot"></span><span class="ec-label">Exit Check</span>`;
  badge.title = "Exit Check: who's selling since this post";
  setBadge(badge, results.get(key) ?? { status: "loading" });

  const open = () => {
    clearTimeout(hideTimer);
    activeBadge = badge;
    const state = results.get(key) ?? { status: "loading" as const };
    show(badge, state);
    check(target, since).then((s) => {
      setBadge(badge, s);
      if (activeBadge === badge) show(badge, s);
    });
  };
  badge.addEventListener("mouseenter", open);
  badge.addEventListener("mouseleave", hideSoon);
  badge.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    pinned = true;
    open();
  });

  tracked.set(article, { since, badge, target });
  placeBadge(article, badge, target);
  onScreen.observe(badge);
}

function scan(rootNode: ParentNode) {
  rootNode.querySelectorAll<HTMLElement>("article").forEach(attach);
}

console.info("[Exit Check] active, build", __BUILD__, "API:", __API__);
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
