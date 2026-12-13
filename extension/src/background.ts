// Service worker: fetches from the Tell API (no CoinGecko key in the extension)
// and drives the side panel.
import { WALLET_TYPES, type BuyMsg, type WalletChanged, type WalletMsg, type WalletReply } from "./messages.ts";
declare const __API__: string;

const X_URL = /^https:\/\/(x|twitter)\.com\//;
let lastXTab: number | null = null; // last x.com tab a content script spoke from: fallback for wallet relay

// Toolbar icon opens the side panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

chrome.tabs.onRemoved.addListener((id) => {
  if (id === lastXTab) lastXTab = null;
});

/** fetch -> { ok, body } like `check`; failures become a BuyError-shaped body. */
function relayFetch(url: string, init: RequestInit | undefined, sendResponse: (r: unknown) => void) {
  fetch(url, init)
    .then(async (r) => {
      const body = await r.json().catch(() => ({ error: `Bad response (${r.status})`, code: "upstream" }));
      sendResponse({ ok: r.ok, body });
    })
    .catch((e) => sendResponse({ ok: false, body: { error: `Network error: ${e?.message ?? e}`, code: "upstream" } }));
}

/** The x.com tab to reach the wallet through: the active tab of the last focused window, else the last one seen. */
async function walletTab(): Promise<number | null> {
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (active?.id != null && active.url && X_URL.test(active.url)) return active.id;
  if (lastXTab != null) {
    const tab = await chrome.tabs.get(lastXTab).catch(() => null);
    if (tab?.url && X_URL.test(tab.url)) return lastXTab;
  }
  return null;
}

async function relayWallet(msg: WalletMsg): Promise<WalletReply> {
  const tabId = await walletTab();
  if (tabId == null) return { ok: false, error: "Open an X tab to use your wallet" };
  try {
    const reply = (await chrome.tabs.sendMessage(tabId, msg)) as WalletReply | undefined;
    return reply ?? { ok: false, error: "No reply from the X tab" };
  } catch {
    // No content script in the tab (opened before the extension loaded).
    return { ok: false, error: "Reload your X tab to use your wallet" };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.tab?.id != null && sender.tab.url && X_URL.test(sender.tab.url)) lastXTab = sender.tab.id;

  if (msg?.type === "buy:quote") {
    const m = msg as Extract<BuyMsg, { type: "buy:quote" }>;
    const q = new URLSearchParams({ ca: m.ca, sol: String(m.sol) });
    if (m.taker) q.set("taker", m.taker);
    relayFetch(`${__API__}/buy/quote?${q}`, undefined, sendResponse);
    return true;
  }

  if (msg?.type === "buy:execute") {
    const m = msg as Extract<BuyMsg, { type: "buy:execute" }>;
    const body = JSON.stringify({ requestId: m.requestId, signedTransaction: m.signedTransaction });
    relayFetch(`${__API__}/buy/execute`, { method: "POST", headers: { "content-type": "application/json" }, body }, sendResponse);
    return true;
  }

  // From the side panel only (no tab); content scripts handle wallet:* themselves.
  if (WALLET_TYPES.has(msg?.type) && !sender.tab) {
    relayWallet(msg as WalletMsg).then(sendResponse);
    return true;
  }

  // The wallet switched account in an X tab: the panel follows it.
  if (msg?.type === "wallet:changed" && sender.tab) {
    const m = msg as WalletChanged;
    if (m.pubkey) chrome.storage.session.set({ wallet: m.pubkey });
    else chrome.storage.session.remove("wallet");
    return;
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
