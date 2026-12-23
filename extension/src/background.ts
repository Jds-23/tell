// Service worker: fetches from the Tell API (no CoinGecko key in the extension)
// and drives the side panel.
import type { BuyMsg, PageMsg, ShareJob, ShareMsg, ShareReply, WalletJob, WalletMsg, WalletReply } from "./messages.ts";
import type { ComposeReply } from "./share.ts";
import { CONSENT_KEY, OFF_CODE, isOn } from "./consent.ts";
declare const __API__: string;

// Toolbar icon opens the side panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

// Ask before anything is sent. Updates ask too: versions before 0.4.0 never did.
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== "install" && reason !== "update") return;
  const answer = (await chrome.storage.local.get(CONSENT_KEY))[CONSENT_KEY];
  if (answer === undefined) await chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
});

const OFF_ERROR = "Tell is off. Open the Tell panel to turn it on.";
/** Run `go` only if the user has turned Tell on. A swap the user already signed is not held back. */
function ifOn(sendResponse: (r: unknown) => void, go: () => void) {
  isOn().then(
    (on) => (on ? go() : sendResponse({ ok: false, error: OFF_ERROR, body: { error: OFF_ERROR, code: OFF_CODE } })),
    (e) => sendResponse({ ok: false, error: String(e), body: { error: String(e), code: OFF_CODE } }),
  );
}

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

// ---- Share result on X ----
// The x.com tab the post was picked in opens the quote. If that tab is gone (or has no content script, e.g.
// after an extension reload), a new tab opens on the post and its content script picks the job up from
// storage.local. A page that navigates to finish answers later with share:done.
let shareWaiting: ((r: ShareReply) => void) | null = null;
const SHARE_TIMEOUT_MS = 45_000;

function shareDone(r: ShareReply) {
  const w = shareWaiting;
  shareWaiting = null;
  w?.(r);
}

async function shareQuote(m: Extract<ShareMsg, { type: "share:quote" }>, respond: (r: ShareReply) => void) {
  shareDone({ ok: false, error: "Replaced by a newer share" });
  shareWaiting = respond;
  setTimeout(() => shareWaiting === respond && shareDone({ ok: false, error: "X took too long to open" }), SHARE_TIMEOUT_MS);
  const job: ShareJob = { postUrl: m.postUrl, text: m.text, png: m.png };
  if (m.tabId != null) {
    try {
      const tab = await chrome.tabs.update(m.tabId, { active: true });
      if (tab?.windowId != null) await chrome.windows.update(tab.windowId, { focused: true });
      const r: ComposeReply = await chrome.tabs.sendMessage(m.tabId, { type: "share:compose", job } satisfies ShareMsg);
      if (!("pending" in r)) shareDone(r);
      return;
    } catch {
      // tab closed or no content script: open the post in a new tab
    }
  }
  await chrome.storage.local.set({ shareJob: { ...job, at: Date.now(), stage: "post" } });
  await chrome.tabs.create({ url: m.postUrl, active: true }).catch((e) => shareDone({ ok: false, error: String(e?.message ?? e) }));
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "buy:quote") {
    const m = msg as Extract<BuyMsg, { type: "buy:quote" }>;
    const q = new URLSearchParams({ ca: m.ca, sol: String(m.sol) });
    if (m.taker) q.set("taker", m.taker);
    ifOn(sendResponse, () => relayFetch(`${__API__}/buy/quote?${q}`, undefined, sendResponse));
    return true;
  }

  if (msg?.type === "sell:quote") {
    const m = msg as Extract<BuyMsg, { type: "sell:quote" }>;
    const q = new URLSearchParams({ ca: m.ca, amount: m.amount });
    if (m.taker) q.set("taker", m.taker);
    ifOn(sendResponse, () => relayFetch(`${__API__}/sell/quote?${q}`, undefined, sendResponse));
    return true;
  }

  if (msg?.type === "holdings") {
    const m = msg as Extract<BuyMsg, { type: "holdings" }>;
    ifOn(sendResponse, () => relayFetch(`${__API__}/holdings?${new URLSearchParams({ owner: m.owner })}`, undefined, sendResponse));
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
    ifOn(sendResponse, () => void startJob(msg as WalletMsg, sendResponse));
    return true;
  }

  if (msg?.type === "share:quote" && !sender.tab) {
    shareQuote(msg as Extract<ShareMsg, { type: "share:quote" }>, sendResponse);
    return true;
  }

  if (msg?.type === "share:done" && sender.tab) {
    shareDone(msg.reply as ShareReply);
    return;
  }

  if (msg?.type === "select") {
    // sidePanel.open must run synchronously inside the click's message handler (user gesture).
    if (msg.open && sender.tab?.windowId != null) {
      chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch(console.error);
    }
    chrome.storage.session.set({ selection: { ...msg.selection, tabId: sender.tab?.id } });
    return;
  }

  if (msg?.type !== "check") return;
  const who = msg.ca ? `ca=${encodeURIComponent(msg.ca)}` : `symbol=${encodeURIComponent(msg.symbol)}`;
  const url = `${__API__}/check?${who}&since=${msg.since}`;
  ifOn(sendResponse, () => {
    fetch(url)
      .then(async (r) => sendResponse({ ok: r.ok, body: await r.json() }))
      .catch((e) => sendResponse({ ok: false, body: { error: `Network error: ${e?.message ?? e}` } }));
  });
  return true; // async response
});
