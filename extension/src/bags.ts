// "My bags" view: what the connected wallet holds, with profit, from GET /holdings (CoinGecko wallet
// balances + PnL), and a sell box per token. Selling = Jupiter token -> SOL order, signed on the Tell
// wallet page, sent through /buy/execute.
import { sellAmount } from "../../shared/bags.ts";
import { renderBags, type BagRow, type BagsView, type SellPhase } from "../../shared/panel.ts";
import { QUOTE_MAX_AGE_MS, type BuyError, type BuyExecuteRes, type Holding, type HoldingsRes, type SellQuote } from "../../shared/types.ts";
import type { BuyMsg, WalletMsg, WalletReply } from "./messages.ts";

const REFRESH_MS = 30_000;
// CoinGecko can take a moment to see a trade: re-read a little after one.
const AFTER_TRADE_MS = [5_000, 20_000];

interface Sell {
  pct: number | null;
  phase: SellPhase;
  quote: SellQuote | null;
  signature: string | null;
  error: string | null;
  seq: number;
}

let root: HTMLElement;
let wallet: string | null = null;
let data: HoldingsRes | null = null; // for `wallet`
let loadError: string | null = null;
let loading = false;
let connecting = false;
let connectError: string | null = null;
let visible = false;
let hideDust = true; // "Hide balances under $0.01": on by default, remembered in storage.local
let timer: ReturnType<typeof setInterval> | undefined;
let loadSeq = 0;
const sells = new Map<string, Sell>(); // by token address
const soldOut = new Map<string, Holding>(); // sold everything just now: keep the receipt on screen

function send<T>(msg: BuyMsg | WalletMsg): Promise<T> {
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

const sellOf = (ca: string): Sell => {
  let s = sells.get(ca);
  if (!s) sells.set(ca, (s = { pct: null, phase: "idle", quote: null, signature: null, error: null, seq: 0 }));
  return s;
};

const holding = (ca: string) => data?.holdings.find((h) => h.ca === ca);

function view(): BagsView {
  if (!wallet) return { status: "no-wallet", connecting, error: connectError };
  if (!data) return loadError ? { status: "error", wallet, error: loadError } : { status: "loading", wallet };
  const rows: BagRow[] = data.holdings.filter((h) => !soldOut.has(h.ca)).map((h) => ({ h, ...sellOf(h.ca) }));
  for (const [ca, h] of soldOut) rows.push({ h, ...sellOf(ca), pct: null, soldOut: true });
  return { status: "ok", wallet, rows, sol: data.sol, pnl: data.pnl, asOf: data.asOf, hideDust };
}

function paint() {
  if (visible) root.innerHTML = renderBags(view());
}

function update(ca: string, patch: Partial<Sell>) {
  Object.assign(sellOf(ca), patch);
  paint();
}

async function load() {
  if (!wallet || loading) return;
  const owner = wallet;
  const seq = ++loadSeq;
  loading = true;
  try {
    const r = await api<HoldingsRes>({ type: "holdings", owner });
    if (seq !== loadSeq || owner !== wallet) return;
    data = r;
    loadError = null;
  } catch (e) {
    if (seq !== loadSeq) return;
    loadError = (e as Error).message; // keeps showing the last good data if there is some
  } finally {
    if (seq === loadSeq) loading = false;
  }
  paint();
}

async function connect() {
  connecting = true;
  connectError = null;
  paint();
  try {
    const r = await send<WalletReply>({ type: "wallet:connect" });
    if (!r.ok) throw new Error(r.error || "Wallet error");
    if (!r.pubkey) throw new Error("Wallet did not share an address");
    await chrome.storage.session.set({ wallet: r.pubkey }); // onChanged below switches the view over
  } catch (e) {
    connectError = (e as Error).message;
  } finally {
    connecting = false;
    paint();
  }
}

async function quote(ca: string): Promise<SellQuote | null> {
  const h = holding(ca);
  const s = sellOf(ca);
  if (!h || !wallet || s.pct == null) return null;
  const seq = ++s.seq;
  update(ca, { phase: "quoting", error: null, signature: null });
  const q = await api<SellQuote>({ type: "sell:quote", ca, amount: sellAmount(h.amountRaw, s.pct), taker: wallet });
  if (s.seq !== seq) return null;
  update(ca, { quote: q });
  return q;
}

async function pick(ca: string, pct: number) {
  update(ca, { pct, quote: null });
  try {
    if (await quote(ca)) update(ca, { phase: "idle" });
  } catch (e) {
    update(ca, { phase: "error", quote: null, error: (e as Error).message });
  }
}

async function onSell(ca: string) {
  const h = holding(ca);
  const s = sellOf(ca);
  if (!h || !wallet || s.pct == null) return;
  const taker = wallet;
  try {
    let q = s.quote;
    if (!q || !q.transaction || Date.now() - q.quotedAt > QUOTE_MAX_AGE_MS) {
      q = await quote(ca);
      if (!q) return;
    }
    if (!q.transaction) {
      if (q.txError) return update(ca, { phase: "idle" });
      throw new Error("No transaction in the quote. Try again.");
    }
    update(ca, { phase: "signing", error: null });
    const reply = await send<WalletReply>({ type: "wallet:sign", tx: q.transaction, taker });
    if (!reply.ok) {
      if (reply.code === "account_changed") throw new Error("Your wallet switched accounts. My bags now shows that account; pick again.");
      throw new Error(reply.error || "Wallet error");
    }
    if (!reply.signedTx) throw new Error("Wallet did not sign the transaction");
    update(ca, { phase: "sending" });
    const res = await api<BuyExecuteRes>({ type: "buy:execute", requestId: q.requestId, signedTransaction: reply.signedTx });
    if (res.status !== "Success") throw new Error("The transaction failed on chain. Nothing was sold.");
    if (s.pct >= 100) soldOut.set(ca, h);
    update(ca, { phase: "done", signature: res.signature, quote: null, pct: null });
    for (const ms of AFTER_TRADE_MS) setTimeout(load, ms);
  } catch (e) {
    update(ca, { phase: "error", error: (e as Error).message });
  }
}

/** Wire the bags view on its root element once. */
export function initBags(el: HTMLElement) {
  root = el;
  chrome.storage.session.get("wallet").then(({ wallet: w }) => setWallet(typeof w === "string" && w ? w : null));
  chrome.storage.local.get("hideDust").then(({ hideDust: h }) => {
    hideDust = h !== false;
    paint();
  });
  chrome.storage.session.onChanged.addListener((changes) => {
    if (changes.wallet) setWallet((changes.wallet.newValue as string | undefined) || null);
  });
  root.addEventListener("click", (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-sell-pct],[data-sell-go],[data-bags-connect],[data-bags-retry],[data-bags-dust]");
    if (!t || t.disabled) return;
    if (t.hasAttribute("data-bags-dust")) {
      hideDust = !hideDust;
      chrome.storage.local.set({ hideDust });
      paint();
      root.querySelector<HTMLElement>("[data-bags-dust]")?.focus(); // keep focus on the switch across the repaint
    } else if (t.hasAttribute("data-bags-connect")) connect();
    else if (t.hasAttribute("data-bags-retry")) {
      loadError = null;
      paint();
      load();
    } else if (t.dataset.sellPct && t.dataset.ca) pick(t.dataset.ca, Number(t.dataset.sellPct));
    else if (t.dataset.sellGo) onSell(t.dataset.sellGo);
  });
}

/** A new wallet starts from scratch. */
function setWallet(w: string | null) {
  if (w === wallet) return;
  wallet = w;
  data = null;
  loadError = null;
  loading = false;
  loadSeq++;
  sells.clear();
  soldOut.clear();
  paint();
  if (visible) load();
}

/** Show or hide the view. Holdings re-read every 30 s while it's shown. */
export function showBags(on: boolean) {
  visible = on;
  clearInterval(timer);
  if (!on) {
    for (const [ca, s] of sells) if (s.phase === "done" || s.phase === "error") sells.delete(ca);
    soldOut.clear();
    return;
  }
  paint();
  load();
  timer = setInterval(load, REFRESH_MS);
}

/** Re-read soon after a buy from the check tab. */
export function boughtSomething() {
  for (const ms of AFTER_TRADE_MS) setTimeout(load, ms);
}
