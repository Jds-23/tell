// "My bags" view: tokens bought through Tell (chrome.storage.local "bags"), live profit, and a sell box.
// Selling = Jupiter token -> SOL order, signed on the Tell wallet page, sent through /buy/execute.
import { applySell, bagKey, reconcile, sellAmount, uiAmount, type Bag, type Bags } from "../../shared/bags.ts";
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
let held: Record<string, string> = {}; // bag key -> raw balance the wallet really holds
let balanceNote: string | null = null; // set when the wallet balance couldn't be read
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
    .map(([key, saved]) => {
      const r = reconcile(saved, held[key] ?? null);
      const heldUi = held[key] != null ? uiAmount({ amountRaw: held[key], decimals: saved.decimals }) : null;
      return { key, bag: r.bag, held: r.held, heldUi, priceUsd: prices[saved.ca] ?? null, ...sellOf(key) };
    });
  // Keep a sold-out bag's "Sold ✓" on screen until the view is left.
  for (const [key, s] of sells) if (!bags[key] && s.phase === "done" && soldOut.has(key)) rows.push(soldRow(key, s));
  root.innerHTML = renderBags(rows, wallet, pricesAt, balanceNote);
}

const soldOut = new Map<string, BagRow["bag"]>();
function soldRow(key: string, s: Sell): BagRow {
  return { key, bag: soldOut.get(key)!, priceUsd: null, ...s, pct: null, soldOut: true };
}

function update(key: string, patch: Partial<Sell>) {
  Object.assign(sellOf(key), patch);
  paint();
}

/** The bag as the wallet holds it now: sells size from this. */
function live(key: string): Bag | undefined {
  const b = bags[key];
  return b && reconcile(b, held[key] ?? null).bag;
}

/** Reads every bag's real balance, one call per wallet. */
async function refreshBalances() {
  const byWallet = new Map<string, string[]>();
  for (const b of Object.values(bags)) byWallet.set(b.wallet, [...(byWallet.get(b.wallet) ?? []), b.ca]);
  let failed = false;
  await Promise.all(
    [...byWallet].map(async ([owner, cas]) => {
      try {
        const r = await api<{ balances: Record<string, string> }>({ type: "balances", owner, cas });
        for (const [ca, raw] of Object.entries(r.balances)) held[bagKey(owner, ca)] = raw;
      } catch (e) {
        failed = true;
        console.warn("balances", e);
      }
    }),
  );
  balanceNote = failed ? "Couldn't read the wallet just now, so amounts are what Tell bought." : null;
  paint();
}

function refresh() {
  refreshPrices();
  refreshBalances();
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
  const b = live(key);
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
  const b = live(key);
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
    // Sell from the bag as the wallet holds it, so a bag that shrank elsewhere ends at zero too.
    const { bags: now } = await chrome.storage.local.get("bags");
    const saved = ((now as Bags) ?? {})[key];
    const base = saved ? { ...((now as Bags) ?? {}), [key]: reconcile(saved, held[key] ?? null).bag } : ((now as Bags) ?? {});
    await chrome.storage.local.set({ bags: applySell(base, b.wallet, q, res.signature) });
    delete held[key]; // stale now; re-read after the RPC catches up
    setTimeout(refreshBalances, 15_000);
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
      if (visible && Object.values(bags).some((b) => !before.has(b.ca))) refresh();
    }
    if (area === "session" && changes.wallet) {
      wallet = (changes.wallet.newValue as string | undefined) || null;
      paint();
    }
  });
  root.addEventListener("click", (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-sell-pct],[data-sell-go],[data-bag-remove]");
    if (!t || t.disabled) return;
    if (t.dataset.bagRemove) return removeBag(t.dataset.bagRemove);
    if (t.dataset.sellPct && t.dataset.bag) pick(t.dataset.bag, Number(t.dataset.sellPct));
    else if (t.dataset.sellGo) onSell(t.dataset.sellGo);
  });
}

/** Drops a bag the wallet no longer holds. */
async function removeBag(key: string) {
  const { bags: now } = await chrome.storage.local.get("bags");
  const { [key]: _, ...rest } = (now as Bags) ?? {};
  delete held[key];
  await chrome.storage.local.set({ bags: rest });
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
  refresh();
  timer = setInterval(refresh, PRICE_EVERY_MS);
}
