// Side panel buy box controller. State lives here, keyed by selection key, so the box survives the
// panel re-rendering root.innerHTML on every storage change. The markup comes from renderBuyBox.
import { addBuy, type Bags } from "../../shared/bags.ts";
import { renderBuyBox, type BuyBoxState } from "../../shared/panel.ts";
import { BUY_CUSTOM_DEFAULT, QUOTE_MAX_AGE_MS, parseSol, type BuyError, type BuyExecuteRes, type BuyQuote } from "../../shared/types.ts";
import type { BuyMsg, Selection, WalletMsg, WalletReply } from "./messages.ts";

/** Placeholder the panel puts under the verdict; hydrated with the buy box. */
export const BUY_SLOT = `<div data-buy-slot></div>`;

// Dev fixture can shorten the quote lifetime to test re-quoting.
const maxAge = () => (globalThis as { EC_QUOTE_MAX_AGE_MS?: number }).EC_QUOTE_MAX_AGE_MS ?? QUOTE_MAX_AGE_MS;

interface Entry extends BuyBoxState {
  ca: string;
  quoteTaker: string | null; // wallet the quote's transaction was built for
  seq: number; // bumps on every quote request; stale replies are dropped
}

const states = new Map<string, Entry>();
let current: string | null = null; // selection key shown now (null: no buy box)
let wallet: string | null = null;
let lastSol: number | null = null; // last picked amount, used to auto-quote the next post
let lastCustom = BUY_CUSTOM_DEFAULT; // custom field text, carried to the next post
let lastCustomOn = false;
let customTimer: ReturnType<typeof setTimeout> | undefined;
const CUSTOM_DEBOUNCE_MS = 450;
let root: HTMLElement;

// ---- messaging ----

function send<T>(msg: BuyMsg | WalletMsg): Promise<T> {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(msg, (res: T | undefined) => {
        const err = chrome.runtime.lastError;
        if (err) return reject(new Error(err.message || "Extension error"));
        if (res === undefined) return reject(new Error("No reply from the extension. Reload the page and try again."));
        resolve(res);
      });
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)));
    }
  });
}

async function buyCall<T>(msg: BuyMsg): Promise<T> {
  const res = await send<{ ok: boolean; body: T | BuyError }>(msg);
  if (!res.ok || (res.body && typeof res.body === "object" && "error" in res.body))
    throw new Error((res.body as BuyError)?.error || "Something went wrong. Try again.");
  return res.body as T;
}

/** Remember the connected wallet (null: none). The panel and other panels follow via storage. */
function setWallet(pubkey: string | null) {
  wallet = pubkey;
  if (pubkey) chrome.storage.session.set({ wallet: pubkey });
  else chrome.storage.session.remove("wallet");
}

async function walletCall(msg: WalletMsg): Promise<WalletReply & { ok: true }> {
  const res = await send<WalletReply>(msg);
  if (!res.ok) throw new Error(res.error || "Wallet error");
  return res;
}

// ---- state ----

function paint() {
  const slot = root.querySelector<HTMLElement>("[data-buy-slot]");
  const s = current ? states.get(current) : undefined;
  if (!slot || !s) return;
  // Keep keyboard focus on the same control across the repaint.
  const a = document.activeElement as HTMLElement | null;
  const focusSel = a && slot.contains(a) ? focusKey(a) : null;
  const caret = a instanceof HTMLInputElement && a.type === "text" ? [a.selectionStart, a.selectionEnd] : null;
  slot.innerHTML = renderBuyBox({ ...s, pubkey: wallet });
  const el = focusSel ? slot.querySelector<HTMLElement>(focusSel) : null;
  el?.focus();
  if (caret && el instanceof HTMLInputElement) el.setSelectionRange(caret[0], caret[1]);
}

function focusKey(el: HTMLElement): string | null {
  if (el.dataset.buySol) return `[data-buy-sol="${el.dataset.buySol}"]`;
  if (el.hasAttribute("data-buy-custom")) return "[data-buy-custom]";
  for (const k of ["data-buy-connect", "data-buy-switch", "data-buy-go", "data-buy-ack"]) if (el.hasAttribute(k)) return `[${k}]`;
  return null;
}

function update(key: string, patch: Partial<Entry>) {
  const s = states.get(key);
  if (!s) return;
  Object.assign(s, patch);
  if (key === current) paint();
}

async function quote(key: string, sol: number, taker: string | null): Promise<BuyQuote | null> {
  const s = states.get(key)!;
  const seq = ++s.seq;
  update(key, { sol, phase: "quoting", error: null, signature: null });
  const q = await buyCall<BuyQuote>({ type: "buy:quote", ca: s.ca, sol, ...(taker ? { taker } : {}) });
  if (s.seq !== seq) return null; // superseded by a newer pick
  update(key, { quote: q, quoteTaker: taker });
  return q;
}

/** Preset chip: turns the custom amount off. */
function pickPreset(key: string, sol: number) {
  clearTimeout(customTimer);
  lastCustomOn = false;
  update(key, { customOn: false });
  pick(key, sol);
}

/** Custom field typed or focused: quote it once it's a valid amount (after a pause while typing). */
function pickCustom(key: string, text: string, wait: number) {
  clearTimeout(customTimer);
  const s = states.get(key)!;
  lastCustom = text;
  lastCustomOn = true;
  const sol = parseSol(text);
  // Silent state change: don't repaint on every keystroke, the input already shows the text.
  s.customText = text;
  s.customOn = true;
  if (sol == null) {
    s.seq++; // drop any quote in flight
    return update(key, { sol: null, quote: null, quoteTaker: null, phase: "idle", error: null });
  }
  if (sol === s.sol && s.quote) return paint();
  customTimer = setTimeout(() => pick(key, sol), wait);
  paint();
}

async function pick(key: string, sol: number) {
  lastSol = sol;
  const s = states.get(key)!;
  if (s.sol !== sol) update(key, { quote: null, quoteTaker: null });
  try {
    if (await quote(key, sol, wallet)) update(key, { phase: "idle" });
  } catch (e) {
    update(key, { phase: "error", quote: null, error: (e as Error).message });
  }
}

async function connect(): Promise<string> {
  const { pubkey } = await walletCall({ type: "wallet:connect" });
  if (!pubkey) throw new Error("Wallet did not share an address");
  setWallet(pubkey);
  return pubkey;
}

async function onConnect(key: string) {
  const prev = states.get(key)!.phase;
  update(key, { phase: "connecting", error: null });
  try {
    await connect();
    update(key, { phase: prev === "error" || prev === "done" ? "idle" : prev });
  } catch (e) {
    update(key, { phase: "error", error: (e as Error).message });
  }
}

async function onBuy(key: string) {
  const s = states.get(key)!;
  if (s.sol == null || (s.level === "red" && !s.ack)) return;
  try {
    let taker = wallet;
    if (!taker) {
      update(key, { phase: "connecting", error: null });
      taker = await connect();
    }
    let q = s.quote;
    if (!q || !q.transaction || s.quoteTaker !== taker || Date.now() - q.quotedAt > maxAge()) {
      q = await quote(key, s.sol, taker);
      if (!q) return;
    }
    if (!q.transaction) {
      if (q.txError) return update(key, { phase: "idle" }); // box shows txError, Buy disabled
      throw new Error("No transaction in the quote. Try again.");
    }
    update(key, { phase: "signing", error: null });
    let reply = await send<WalletReply>({ type: "wallet:sign", tx: q.transaction, taker });
    if (!reply.ok && reply.code === "account_changed" && reply.pubkey) {
      // The wallet moved to another account since we quoted: quote for that account and sign again.
      setWallet(reply.pubkey);
      taker = reply.pubkey;
      q = await quote(key, s.sol, taker);
      if (!q) return;
      if (!q.transaction) {
        if (q.txError) return update(key, { phase: "idle" });
        throw new Error("No transaction in the quote. Try again.");
      }
      update(key, { phase: "signing", error: null });
      reply = await send<WalletReply>({ type: "wallet:sign", tx: q.transaction, taker });
    }
    if (!reply.ok) throw new Error(reply.error || "Wallet error");
    const signedTx = reply.signedTx;
    if (!signedTx) throw new Error("Wallet did not sign the transaction");
    update(key, { phase: "sending" });
    const res = await buyCall<BuyExecuteRes>({ type: "buy:execute", requestId: q.requestId, signedTransaction: signedTx });
    if (res.status !== "Success") throw new Error("The transaction failed on chain. Nothing was bought.");
    await recordBuy(taker, q, res.signature);
    update(key, { phase: "done", signature: res.signature, quote: null, quoteTaker: null });
  } catch (e) {
    update(key, { phase: "error", error: (e as Error).message });
  }
}

/** Adds the filled buy to "My bags". Amount is the quote's: the fill can differ by the slippage. */
async function recordBuy(wallet: string, q: BuyQuote, sig: string) {
  try {
    const { bags } = await chrome.storage.local.get("bags");
    await chrome.storage.local.set({ bags: addBuy((bags as Bags) ?? {}, wallet, q, sig) });
  } catch (e) {
    console.error("could not save bag", e);
  }
}

// ---- public ----

/** Wire event delegation on the panel root once and load the remembered wallet. */
export function initBuy(el: HTMLElement) {
  root = el;
  chrome.storage.session.get("wallet").then(({ wallet: w }) => {
    if (typeof w === "string" && w) {
      wallet = w;
      paint();
    }
  });
  chrome.storage.session.onChanged.addListener((changes) => {
    if (!changes.wallet) return;
    wallet = (changes.wallet.newValue as string | undefined) || null;
    paint();
    // Account switched in the wallet: the shown quote was built for another account, so refresh it.
    const s = current ? states.get(current) : undefined;
    if (current && s && s.quoteTaker && s.quoteTaker !== wallet && s.sol != null && s.phase === "idle") pick(current, s.sol);
  });
  root.addEventListener("click", (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>(
      "[data-buy-sol],[data-buy-connect],[data-buy-go],[data-buy-switch]",
    );
    const key = current;
    if (!t || !key || !root.contains(t) || (t as HTMLButtonElement).disabled) return;
    if (t.dataset.buySol) pickPreset(key, Number(t.dataset.buySol));
    else if (t.hasAttribute("data-buy-connect")) onConnect(key);
    else if (t.hasAttribute("data-buy-go")) onBuy(key);
    else if (t.hasAttribute("data-buy-switch")) onConnect(key); // the wallet tab lists every wallet
  });
  root.addEventListener("input", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (current && t.matches("[data-buy-custom]")) pickCustom(current, t.value, CUSTOM_DEBOUNCE_MS);
  });
  root.addEventListener("focusin", (ev) => {
    const t = ev.target as HTMLInputElement;
    const s = current ? states.get(current) : undefined;
    if (current && s && !s.customOn && t.matches("[data-buy-custom]")) pickCustom(current, t.value, 0);
  });
  root.addEventListener("change", (ev) => {
    const t = ev.target as HTMLInputElement;
    if (current && t.matches("[data-buy-ack]")) update(current, { ack: t.checked });
  });
}

/** After every panel render: show the buy box for an ok check result, or hide it. */
export function syncBuy(sel: Selection | undefined) {
  const s = sel?.state;
  if (!sel || s?.status !== "ok" || s.data.kind === "ambiguous") {
    current = null;
    return;
  }
  const data = s.data;
  const key = sel.key;
  current = key;
  let fresh = false;
  if (!states.has(key)) {
    fresh = true;
    states.set(key, {
      ca: data.token.ca,
      level: data.verdict.level,
      symbol: data.token.symbol,
      sol: lastSol,
      phase: "idle",
      quote: null,
      quoteTaker: null,
      pubkey: null,
      customText: lastCustom,
      customOn: lastCustomOn,
      ack: false,
      signature: null,
      error: null,
      seq: 0,
    });
  }
  paint();
  // New post: re-quote the amount the user picked last time.
  if (fresh && lastSol != null) pick(key, lastSol);
}
