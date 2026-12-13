// Service worker: fetches from the Exit Check API (no CoinGecko key in the extension)
// and drives the side panel.
declare const __API__: string;

// Toolbar icon opens the side panel.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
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
