// Content script for x.com: finds tweets with a Solana token (address or $TICKER), adds a Tell
// badge, prefetches the check when the tweet is on screen, and sends the selected post to the side panel.
import { BRAND, LEVEL_COLORS, TOKENS } from "../../shared/brand.ts";
import { LEVEL_LABEL } from "../../shared/panel.ts";
import { NATIVE, NOT_CHECKABLE, findTokenAddress, tickerFromHref, tweetTimeFromId } from "../../shared/tickers.ts";
import type { CheckResponse, Level } from "../../shared/types.ts";

declare const __API__: string;
declare const __BUILD__: string;

const targetKey = (t: Target) => `${t.kind}:${t.value}`;

import type { Selection, State, Target } from "./messages.ts";
import type { ShareMsg } from "./messages.ts";
import { compose, resumePending } from "./share.ts";
import { OFF_CODE, watchConsent } from "./consent.ts";

let on = false; // the user turned Tell on; until then nothing is checked
let openedWhileOff: (() => void) | null = null; // the pill clicked to open the panel while Tell was off
const results = new Map<string, State>(); // key: target|since
const waiters = new Map<string, Array<(s: State) => void>>();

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
      if (res?.body?.code === OFF_CODE) results.delete(key); // turned off meanwhile: check again once it's on
      else results.set(key, state);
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

function setBadge(badge: HTMLElement, state: State | { status: "off" }) {
  const level: Level | "loading" = state.status === "ok" ? state.data.verdict.level : state.status === "loading" ? "loading" : "unknown";
  badge.dataset.level = level;
  badge.querySelector(".ec-label")!.textContent =
    state.status === "loading"
      ? "Checking…"
      : state.status !== "ok"
        ? BRAND.name
        : state.data.kind === "ambiguous"
          ? "Which one?"
          : LEVEL_LABEL[state.data.verdict.level];
}

const onScreen = new IntersectionObserver(
  (entries) => {
    if (!on) return; // turning Tell on observes the pills again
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
  setBadge(badge, results.get(key) ?? { status: on ? "loading" : "off" });

  const sel = { key, target, since, postUrl: postUrl(article) };
  const pick = (open: boolean) => {
    if (!on) {
      if (!open) return;
      openedWhileOff = () => pick(false);
      return select(sel, true); // the panel asks to turn Tell on
    }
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

// "Share result on X" from the side panel (via the background).
chrome.runtime.onMessage.addListener((msg: ShareMsg, _sender, sendResponse) => {
  if (msg?.type !== "share:compose") return;
  compose(msg.job).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
  return true;
});
resumePending();
watchConsent((answer) => {
  on = answer === true;
  for (const badge of document.querySelectorAll<HTMLElement>(".ec-badge")) {
    const target = JSON.parse(badge.dataset.target!) as Target;
    if (!results.has(`${targetKey(target)}|${badge.dataset.since}`)) setBadge(badge, { status: on ? "loading" : "off" });
    // Observing again reports the pills already on screen.
    onScreen.unobserve(badge);
    onScreen.observe(badge);
  }
  if (on) openedWhileOff?.();
  openedWhileOff = null;
});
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
