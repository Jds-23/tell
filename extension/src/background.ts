// Service worker: fetches from the Exit Check API (no CoinGecko key in the extension).
declare const __API__: string;

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== "check") return;
  const who = msg.ca ? `ca=${encodeURIComponent(msg.ca)}` : `symbol=${encodeURIComponent(msg.symbol)}`;
  const url = `${__API__}/check?${who}&since=${msg.since}`;
  fetch(url)
    .then(async (r) => sendResponse({ ok: r.ok, body: await r.json() }))
    .catch((e) => sendResponse({ ok: false, body: { error: `Network error: ${e?.message ?? e}` } }));
  return true; // async response
});
