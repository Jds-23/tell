// GET /privacy: the privacy policy linked from the Chrome Web Store listing.
import { BRAND, BRAND_VARS, MARK_SVG } from "../../shared/brand.ts";

const UPDATED = "2026-12-13";

const CSS = `
:root{${BRAND_VARS};color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0;background:var(--page);color:var(--ink);font:400 15px/23px var(--font);-webkit-font-smoothing:antialiased}
main{max-width:640px;margin:0 auto;padding:32px 20px 56px}
.brand{display:flex;align-items:center;gap:10px;font-size:18px;font-weight:600}
.brand svg{width:32px;height:32px;color:var(--ink)}
h1{margin:28px 0 4px;font-size:32px;line-height:36px;font-weight:600;letter-spacing:-.02em}
h2{margin:28px 0 6px;font-size:18px;line-height:24px;font-weight:600}
.note{margin:0;color:var(--label)}
ul{margin:6px 0;padding-left:20px}
li{margin:4px 0}
a{color:var(--ink)}
`;

export function privacyPageHtml(): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${BRAND.name} · Privacy policy</title><style>${CSS}</style></head>
<body><main><div class="brand">${MARK_SVG}<span>${BRAND.name}</span></div>
<h1>Privacy policy</h1>
<p class="note">Last updated ${UPDATED}</p>

<p>${BRAND.name} is a Chrome extension that checks a token mentioned in a post on X against onchain trading data, and can buy it from a Solana wallet you connect. This page says what data it uses and where that data goes.</p>

<h2>What leaves your browser</h2>
<ul>
<li><b>When you click a token in a post:</b> the token's ticker or contract address and the time of the post go to the ${BRAND.name} API. The post's text, author and your X account are not sent.</li>
<li><b>When you get a buy quote:</b> the token address, the SOL amount and your wallet's public address.</li>
<li><b>When you buy:</b> the transaction your wallet signed, so the API can submit it.</li>
</ul>
<p>The ${BRAND.name} API forwards these to <a href="https://www.coingecko.com/en/privacy">CoinGecko</a> (market and trade data) and <a href="https://jup.ag/privacy-policy">Jupiter</a> (quotes and swaps) to answer the request.</p>

<h2>What ${BRAND.name} never touches</h2>
<ul>
<li>Your private keys or seed phrase. Signing happens in your own wallet.</li>
<li>Your browsing history, other sites or other tabs. The extension runs only on x.com and twitter.com.</li>
<li>Analytics, ads or tracking. There are none.</li>
</ul>

<h2>Storage</h2>
<ul>
<li><b>In your browser:</b> the post you last selected and your wallet's public address, kept until the browser closes, and the name of the wallet app you chose.</li>
<li><b>On our side:</b> no database. The hosting provider (Cloudflare) keeps short-lived request logs for debugging.</li>
</ul>

<h2>Sharing</h2>
<p>We don't sell or transfer your data, and don't use it for anything except running the extension's single purpose. Nothing is used to judge creditworthiness or for lending.</p>

<h2>Contact</h2>
<p>Questions: write to the developer contact email shown on ${BRAND.name}'s Chrome Web Store page.</p>
</main></body></html>`;
}
