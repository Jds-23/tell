// Content script for x.com: finds tweets with a Solana token address, adds an Exit Check badge,
// prefetches the check when the tweet is on screen, and shows the panel on hover.
import { LEVEL_LABEL, PANEL_CSS, renderError, renderLoading, renderPanel } from "../../shared/panel.ts";
import type { CheckResult, Level } from "../../shared/types.ts";

const SOLANA_ADDR = /(?<![1-9A-HJ-NP-Za-km-z])[1-9A-HJ-NP-Za-km-z]{32,44}(?![1-9A-HJ-NP-Za-km-z])/g;
const SEEN = "ecSeen";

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

function attach(article: HTMLElement) {
  if (article.dataset[SEEN]) return;
  article.dataset[SEEN] = "1";
  const textEl = article.querySelector<HTMLElement>('[data-testid="tweetText"]');
  const time = article.querySelector("time")?.getAttribute("datetime");
  if (!textEl || !time) return;
  const ca = findTokenAddress(textEl.innerText);
  if (!ca) return;
  const since = Math.floor(Date.parse(time) / 1000);

  const badge = document.createElement("span");
  badge.className = "ec-badge";
  badge.dataset.ca = ca;
  badge.dataset.since = String(since);
  badge.innerHTML = `<span class="ec-dot"></span><span class="ec-label">Exit Check</span>`;
  badge.title = "Exit Check: who's selling since this post";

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

  const cashtag = textEl.querySelector<HTMLElement>('a[href*="%24"]');
  if (cashtag) cashtag.after(badge);
  else textEl.appendChild(badge);
  onScreen.observe(badge);
}

function scan(rootNode: ParentNode) {
  rootNode.querySelectorAll<HTMLElement>('article[data-testid="tweet"]').forEach(attach);
}

scan(document);
new MutationObserver((muts) => {
  for (const m of muts) for (const n of m.addedNodes) if (n instanceof HTMLElement) scan(n.parentElement ?? n);
}).observe(document.body, { childList: true, subtree: true });
