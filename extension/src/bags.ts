// "My bags" view: tokens bought through Tell (chrome.storage.local "bags"), live profit, and a sell box.
// Selling = Jupiter token -> SOL order, signed on the Tell wallet page, sent through /buy/execute.
import { applySell, sellAmount, type Bags } from "../../shared/bags.ts";
import { renderBags, type BagRow, type SellPhase } from "../../shared/panel.ts";
import { QUOTE_MAX_AGE_MS, type BuyError, type BuyExecuteRes, type SellQuote } from "../../shared/types.ts";
import type { BuyMsg, WalletReply } from "./messages.ts";

const PRICE_EVERY_MS = 30_000;

interface Sell {
  pct: number | null;
  phase: SellPhase;
  quote: SellQuote | null;
  signature: string | null;
  error: string | null;
  seq: number;
}

let root: HTMLElement;
let bags: Bags = {};
let prices: Record<string, number | null> = {};
let pricesAt: number | null = null;
let wallet: string | null = null;
let visible = false;
let timer: ReturnType<typeof setInterval> | undefined;
const sells = new Map<string, Sell>();

function send<T>(msg: BuyMsg | { type: "wallet:sign"; tx: string; taker?: string }): Promise<T> {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(msg, (res: T | undefined) => {
      const err = chrome.runtime.lastError;
      if (err) return reject(new Error(err.message || "Extension error"));
      if (res === undefined) return reject(new Error("No reply from the extension. Try again."));
      resolve(res);
    });
  });
}

async function api<T>(msg: BuyMsg): Promise<T> {
  const res = await send<{ ok: boolean; body: T | BuyError }>(msg);
  if (!res.ok || (res.body && typeof res.body === "object" && "error" in res.body))
    throw new Error((res.body as BuyError)?.error || "Something went wrong. Try again.");
  return res.body as T;
}

const sellOf = (key: string): Sell => {
  let s = sells.get(key);
  if (!s) sells.set(key, (s = { pct: null, phase: "idle", quote: null, signature: null, error: null, seq: 0 }));
  return s;
};

function paint() {
  if (!visible) return;
  const rows: BagRow[] = Object.entries(bags)
    .sort(([, a], [, b]) => b.boughtAt - a.boughtAt)
    .map(([key, bag]) => ({ key, bag, priceUsd: prices[bag.ca] ?? null, ...sellOf(key) }));
  // Keep a sold-out bag's "Sold ✓" on screen until the view is left.
  for (const [key, s] of sells) if (!bags[key] && s.phase === "done" && soldOut.has(key)) rows.push(soldRow(key, s));
  root.innerHTML = renderBags(rows, wallet, pricesAt);
}

const soldOut = new Map<string, BagRow["bag"]>();
function soldRow(key: string, s: Sell): BagRow {
  return { key, bag: soldOut.get(key)!, priceUsd: null, ...s, pct: null, soldOut: true };
}

function update(key: string, patch: Partial<Sell>) {
  Object.assign(sellOf(key), patch);
  paint();
}

async function refreshPrices() {
  const cas = [...new Set(Object.values(bags).map((b) => b.ca))];
  if (!cas.length) return;
  try {
    const r = await api<{ prices: Record<string, number | null>; asOf: number }>({ type: "prices", cas });
    prices = { ...prices, ...r.prices };
    pricesAt = r.asOf;
    paint();
  } catch (e) {
    console.warn("prices", e);
  }
}

async function quote(key: string): Promise<SellQuote | null> {
  const b = bags[key];
  const s = sellOf(key);
  if (!b || s.pct == null) return null;
  const seq = ++s.seq;
  update(key, { phase: "quoting", error: null, signature: null });
  const q = await api<SellQuote>({ type: "sell:quote", ca: b.ca, amount: sellAmount(b, s.pct), taker: b.wallet });
  if (s.seq !== seq) return null;
  update(key, { quote: q });
  return q;
}

async function pick(key: string, pct: number) {
  update(key, { pct, quote: null });
  try {
    if (await quote(key)) update(key, { phase: "idle" });
  } catch (e) {
    update(key, { phase: "error", quote: null, error: (e as Error).message });
  }
}

async function onSell(key: string) {
  const b = bags[key];
  const s = sellOf(key);
  if (!b || s.pct == null) return;
  try {
    let q = s.quote;
    if (!q || !q.transaction || Date.now() - q.quotedAt > QUOTE_MAX_AGE_MS) {
      q = await quote(key);
      if (!q) return;
    }
    if (!q.transaction) {
      if (q.txError) return update(key, { phase: "idle" });
      throw new Error("No transaction in the quote. Try again.");
    }
    update(key, { phase: "signing", error: null });
    const reply = await send<WalletReply>({ type: "wallet:sign", tx: q.transaction, taker: b.wallet });
    if (!reply.ok) {
      if (reply.code === "account_changed") throw new Error(`Your wallet is on another account. Switch to ${b.wallet.slice(0, 4)}…${b.wallet.slice(-4)} and try again.`);
      throw new Error(reply.error || "Wallet error");
    }
    if (!reply.signedTx) throw new Error("Wallet did not sign the transaction");
    update(key, { phase: "sending" });
    const res = await api<BuyExecuteRes>({ type: "buy:execute", requestId: q.requestId, signedTransaction: reply.signedTx });
    if (res.status !== "Success") throw new Error("The transaction failed on chain. Nothing was sold.");
    soldOut.set(key, b);
    const { bags: now } = await chrome.storage.local.get("bags");
    await chrome.storage.local.set({ bags: applySell((now as Bags) ?? {}, b.wallet, q, res.signature) });
    update(key, { phase: "done", signature: res.signature, quote: null, pct: null });
  } catch (e) {
    update(key, { phase: "error", error: (e as Error).message });
  }
}

/** Wire the bags view on its root element once. */
export function initBags(el: HTMLElement) {
  root = el;
  chrome.storage.local.get("bags").then(({ bags: b }) => {
    bags = (b as Bags) ?? {};
    onCount?.(Object.keys(bags).length);
    paint();
  });
  chrome.storage.session.get("wallet").then(({ wallet: w }) => {
    wallet = typeof w === "string" && w ? w : null;
    paint();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.bags) {
      const before = new Set(Object.values(bags).map((b) => b.ca));
      bags = (changes.bags.newValue as Bags) ?? {};
      onCount?.(Object.keys(bags).length);
      paint();
      if (visible && Object.values(bags).some((b) => !before.has(b.ca))) refreshPrices();
    }
    if (area === "session" && changes.wallet) {
      wallet = (changes.wallet.newValue as string | undefined) || null;
      paint();
    }
  });
  root.addEventListener("click", (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-sell-pct],[data-sell-go]");
    if (!t || t.disabled) return;
    if (t.dataset.sellPct && t.dataset.bag) pick(t.dataset.bag, Number(t.dataset.sellPct));
    else if (t.dataset.sellGo) onSell(t.dataset.sellGo);
  });
}

let onCount: ((n: number) => void) | undefined;
/** Called with the number of bags whenever it changes (for the tab label). */
export function onBagCount(fn: (n: number) => void) {
  onCount = fn;
  fn(Object.keys(bags).length);
}

/** Show or hide the view. Prices refresh while it's shown. */
export function showBags(on: boolean) {
  visible = on;
  clearInterval(timer);
  if (!on) {
    for (const [k, s] of sells) if (s.phase === "done" || s.phase === "error") sells.delete(k);
    soldOut.clear();
    return;
  }
  paint();
  refreshPrices();
  timer = setInterval(refreshPrices, PRICE_EVERY_MS);
}
