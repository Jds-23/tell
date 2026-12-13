// Content script for x.com: finds tweets with a Solana token address, adds an Exit Check badge,
// prefetches the check when the tweet is on screen, and shows the panel on hover.
import { LEVEL_LABEL, PANEL_CSS, renderError, renderLoading, renderPanel } from "../../shared/panel.ts";
import type { CheckResult, Level } from "../../shared/types.ts";

declare const __API__: string;

const SOLANA_ADDR = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;

type State = { status: "loading" } | { status: "ok"; data: CheckResult } | { status: "error"; msg: string };
const results = new Map<string, State>(); // key: ca|since
const waiters = new Map<string, Array<(s: State) => void>>();

/** A plausible token address: base58, 32–44 chars, mixes digits and letters. */
export function findTokenAddress(text: string): string | null {
  for (const m of text.matchAll(SOLANA_ADDR)) {
    const s = m[0];
    if (/\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s)) return s;
  }
  return null;
}

function check(ca: string, since: number): Promise<State> {
  const key = `${ca}|${since}`;
  const have = results.get(key);
  if (have && have.status !== "loading") return Promise.resolve(have);
  return new Promise((resolve) => {
    const list = waiters.get(key) ?? [];
    list.push(resolve);
    waiters.set(key, list);
    if (have) return; // already in flight
    results.set(key, { status: "loading" });
    chrome.runtime.sendMessage({ type: "check", ca, since }, (res: { ok: boolean; body: any } | undefined) => {
      const state: State =
        res?.ok && res.body?.verdict
          ? { status: "ok", data: res.body as CheckResult }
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
  host.style.display = "block";
  const h = host.offsetHeight;
  const below = r.bottom + 6;
  host.style.top = `${below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : below}px`;
}

function show(badge: HTMLElement, state: State) {
  root.innerHTML =
    state.status === "ok" ? renderPanel(state.data) : state.status === "error" ? renderError(state.msg) : renderLoading();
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
window.addEventListener("scroll", () => activeBadge && !pinned && hideSoon(), { passive: true });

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
    level === "loading" ? "Checking…" : state.status === "error" ? "Exit Check" : LEVEL_LABEL[level];
}

const onScreen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const badge = e.target as HTMLElement;
      onScreen.unobserve(badge);
      check(badge.dataset.ca!, Number(badge.dataset.since)).then((s) => {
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
const tracked = new WeakMap<HTMLElement, { since: number; badge: HTMLElement | null; ca: string | null }>();

function placeBadge(article: HTMLElement, badge: HTMLElement, ca: string) {
  const textEl = findTextEl(article);
  if (!textEl) return;
  // After the link that carries the address (smart cashtag chip), else after a $cashtag, else at the end.
  const links = [...textEl.querySelectorAll<HTMLElement>("a[href]")];
  const anchor =
    links.find((a) => (a.getAttribute("href") ?? "").includes(ca)) ??
    links.find((a) => /%24|\$/.test(a.getAttribute("href") ?? ""));
  if (anchor) anchor.after(badge);
  else textEl.appendChild(badge);
}

function attach(article: HTMLElement) {
  const since = postTime(article);
  const known = tracked.get(article);
  if (known && known.since === since) {
    // Same tweet: put the badge back if X's re-render removed it.
    if (known.badge && known.ca && !known.badge.isConnected) placeBadge(article, known.badge, known.ca);
    return;
  }
  known?.badge?.remove(); // article recycled for another tweet
  const textEl = findTextEl(article);
  if (!textEl || !since) return; // not rendered yet; a later mutation will retry
  const ca = findTokenAddress(tweetHaystack(article, textEl));
  tracked.set(article, { since, badge: null, ca });
  if (!ca) return;
  console.info("[Exit Check] token found", ca, "posted", new Date(since * 1000).toISOString());

  const badge = document.createElement("span");
  badge.className = "ec-badge";
  badge.dataset.ca = ca;
  badge.dataset.since = String(since);
  badge.innerHTML = `<span class="ec-dot"></span><span class="ec-label">Exit Check</span>`;
  badge.title = "Exit Check: who's selling since this post";
  setBadge(badge, results.get(`${ca}|${since}`) ?? { status: "loading" });

  const open = () => {
    clearTimeout(hideTimer);
    activeBadge = badge;
    const state = results.get(`${ca}|${since}`) ?? { status: "loading" as const };
    show(badge, state);
    check(ca, since).then((s) => {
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

  tracked.set(article, { since, badge, ca });
  placeBadge(article, badge, ca);
  onScreen.observe(badge);
}

function scan(rootNode: ParentNode) {
  rootNode.querySelectorAll<HTMLElement>("article").forEach(attach);
}

console.info("[Exit Check] active, API:", __API__);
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
