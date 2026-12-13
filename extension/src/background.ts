// Service worker: fetches from the Tell API (no CoinGecko key in the extension)
// and drives the side panel.
import type { BuyMsg, PageMsg, WalletJob, WalletMsg, WalletReply } from "./messages.ts";
declare const __API__: string;

// Toolbar icon opens the side panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);


/** fetch -> { ok, body } like `check`; failures become a BuyError-shaped body. */
function relayFetch(url: string, init: RequestInit | undefined, sendResponse: (r: unknown) => void) {
  fetch(url, init)
    .then(async (r) => {
      const body = await r.json().catch(() => ({ error: `Bad response (${r.status})`, code: "upstream" }));
      sendResponse({ ok: r.ok, body });
    })
    .catch((e) => sendResponse({ ok: false, body: { error: `Network error: ${e?.message ?? e}`, code: "upstream" } }));
}

// ---- Wallet jobs ----
// Wallets don't inject into extension pages, so connecting and signing happen on the Tell wallet page
// (${__API__}/wallet): a tab to connect, a small popup to sign. The page fetches its job and posts the
// result back through chrome.runtime.onMessageExternal (externally_connectable). The side panel's
// message stays open until then.
interface Job extends WalletJob {
  id: string;
  respond: (r: WalletReply) => void;
  tabId?: number;
  windowId?: number;
}
const jobs = new Map<string, Job>();
const PAGE_ORIGIN = new URL(__API__).origin;

function settle(id: string, reply: WalletReply) {
  const job = jobs.get(id);
  if (!job) return;
  jobs.delete(id);
  job.respond(reply);
  // Close the page we opened for it.
  if (job.windowId != null) chrome.windows.remove(job.windowId).catch(() => {});
  else if (job.tabId != null) chrome.tabs.remove(job.tabId).catch(() => {});
}

async function startJob(msg: WalletMsg, respond: (r: WalletReply) => void) {
  // One wallet request at a time: a newer one replaces any still open.
  for (const id of [...jobs.keys()]) settle(id, { ok: false, error: "Replaced by a newer wallet request" });
  const { walletName } = await chrome.storage.local.get("walletName");
  const id = crypto.randomUUID();
  const job: Job =
    msg.type === "wallet:sign"
      ? { id, respond, kind: "sign", tx: msg.tx, taker: msg.taker, name: (walletName as string) || undefined }
      : { id, respond, kind: "connect", name: (walletName as string) || undefined };
  jobs.set(id, job);
  const url = `${__API__}/wallet?${new URLSearchParams({ ext: chrome.runtime.id, job: id })}`;
  try {
    if (job.kind === "sign") {
      const win = await chrome.windows.create({ url, type: "popup", width: 420, height: 560, focused: true });
      job.windowId = win?.id;
    } else {
      const tab = await chrome.tabs.create({ url, active: true });
      job.tabId = tab.id;
    }
  } catch (e) {
    settle(id, { ok: false, error: `Could not open the wallet page: ${(e as Error)?.message ?? e}` });
  }
}

// The user closed the wallet page before finishing.
chrome.tabs.onRemoved.addListener((tabId) => {
  for (const j of jobs.values()) if (j.tabId === tabId) settle(j.id, { ok: false, error: "Wallet tab closed" });
});
chrome.windows.onRemoved.addListener((windowId) => {
  for (const j of jobs.values()) if (j.windowId === windowId) settle(j.id, { ok: false, error: "Wallet window closed" });
});

chrome.runtime.onMessageExternal.addListener((msg: PageMsg, sender, sendResponse) => {
  if (sender.origin !== PAGE_ORIGIN) return;
  const job = jobs.get(msg?.job);
  if (!job) return sendResponse({ ok: false, error: "This request has expired. Start again from the Tell panel." });
  if (msg.type === "job:get") {
    const { kind, tx, taker, name } = job;
    return sendResponse({ ok: true, kind, tx, taker, name });
  }
  if (msg.type === "job:done") {
    const reply = msg.reply;
    if (reply?.ok && reply.pubkey) {
      chrome.storage.session.set({ wallet: reply.pubkey });
      if (reply.name) chrome.storage.local.set({ walletName: reply.name });
    } else if (!reply?.ok && reply?.code === "account_changed" && reply.pubkey) {
      chrome.storage.session.set({ wallet: reply.pubkey });
    }
    sendResponse({ ok: true });
    // Let the page show its last message for a moment before closing it.
    setTimeout(() => settle(job.id, reply ?? { ok: false, error: "No reply from the wallet page" }), reply?.ok ? 900 : 1600);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "buy:quote") {
    const m = msg as Extract<BuyMsg, { type: "buy:quote" }>;
    const q = new URLSearchParams({ ca: m.ca, sol: String(m.sol) });
    if (m.taker) q.set("taker", m.taker);
    relayFetch(`${__API__}/buy/quote?${q}`, undefined, sendResponse);
    return true;
  }

  if (msg?.type === "sell:quote") {
    const m = msg as Extract<BuyMsg, { type: "sell:quote" }>;
    const q = new URLSearchParams({ ca: m.ca, amount: m.amount });
    if (m.taker) q.set("taker", m.taker);
    relayFetch(`${__API__}/sell/quote?${q}`, undefined, sendResponse);
    return true;
  }

  if (msg?.type === "prices") {
    const m = msg as Extract<BuyMsg, { type: "prices" }>;
    relayFetch(`${__API__}/prices?${new URLSearchParams({ ca: m.cas.join(",") })}`, undefined, sendResponse);
    return true;
  }

  if (msg?.type === "balances") {
    const m = msg as Extract<BuyMsg, { type: "balances" }>;
    relayFetch(`${__API__}/balances?${new URLSearchParams({ owner: m.owner, ca: m.cas.join(",") })}`, undefined, sendResponse);
    return true;
  }

  if (msg?.type === "buy:execute") {
    const m = msg as Extract<BuyMsg, { type: "buy:execute" }>;
    const body = JSON.stringify({ requestId: m.requestId, signedTransaction: m.signedTransaction });
    relayFetch(`${__API__}/buy/execute`, { method: "POST", headers: { "content-type": "application/json" }, body }, sendResponse);
    return true;
  }

  // From the side panel: open the wallet page and answer when it's done.
  if ((msg?.type === "wallet:connect" || msg?.type === "wallet:sign") && !sender.tab) {
    startJob(msg as WalletMsg, sendResponse);
    return true;
  }

  if (msg?.type === "select") {
    // sidePanel.open must run synchronously inside the click's message handler (user gesture).
    if (msg.open && sender.tab?.windowId != null) {
      chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(console.error);
    }
    chrome.storage.session.set({ selection: msg.selection });
    return;
  }

  if (msg?.type !== "check") return;
  const who = msg.ca ? `ca=${encodeURIComponent(msg.ca)}` : `symbol=${encodeURIComponent(msg.symbol)}`;
  const url = `${__API__}/check?${who}&since=${msg.since}`;
  fetch(url)
    .then(async (r) => sendResponse({ ok: r.ok, body: await r.json() }))
    .catch((e) => sendResponse({ ok: false, body: { error: `Network error: ${e?.message ?? e}` } }));
  return true; // async response
});
