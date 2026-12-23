// GET /privacy: the privacy policy linked from the Chrome Web Store listing.
import { BRAND, BRAND_VARS, MARK_SVG } from "../../shared/brand.ts";

const UPDATED = "2026-12-23";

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

<p>${BRAND.name} is a Chrome extension that checks a token mentioned in a post on X against onchain trading data, and can buy or sell it from a Solana wallet you connect. This page says what data it uses and where that data goes.</p>

<h2>Turning it on</h2>
<p>From version 0.4.0, ${BRAND.name} asks before it sends anything to its API. Until you press "Agree and turn on", it checks no posts and connects no wallet. You can turn it off at any time at the bottom of the side panel, which also makes it forget your connected wallet and the post you last selected.</p>

<h2>What leaves your browser</h2>
<ul>
<li><b>When a post with a $ticker or Solana address comes near your screen:</b> ${BRAND.name} checks it automatically, without a click. The first $ticker that isn't on our short list of big non-Solana coins, or the first Solana-style address in the post or its links, goes to the ${BRAND.name} API with the time of the post. That can include tickers that turn out not to be Solana tokens, and wallet addresses. If you pick a token from a list, its address and the post's time are sent too. The post's text, author and your X account are not sent.</li>
<li><b>When you open My bags with a wallet connected:</b> your wallet's public address, to look up what it holds. This repeats every 30 seconds while My bags is open. It is also sent in the 20 seconds after a trade, even if My bags is closed.</li>
<li><b>When you get a buy or sell quote:</b> the token address, the amount and, if a wallet is connected, its public address. Once you pick a buy amount, ${BRAND.name} also gets a quote for that amount on each new token shown in the side panel, including when you only hover over its pill.</li>
<li><b>When you buy or sell:</b> the transaction your wallet signed and the quote's ID, so the API can submit it through Jupiter.</li>
<li><b>When a result shows a token's logo:</b> your browser loads the image from the address CoinGecko gives for it, so that image host sees a normal web request.</li>
</ul>
<p>To answer these requests, the ${BRAND.name} API sends:</p>
<ul>
<li><a href="https://www.coingecko.com/en/privacy">CoinGecko</a> the ticker or token address and times based on the post's time, for market and trade data, and your wallet's public address for My bags.</li>
<li><a href="https://developers.jup.ag/docs/legal/privacy-policy">Jupiter</a> the token address, amount and your wallet's public address for quotes, and the signed transaction for swaps.</li>
</ul>

<h2>When you share a result</h2>
<p>Only after you press "Share result on X", ${BRAND.name} copies the result image to your clipboard, goes to the post on X, opens a quote or post box and adds the text and image. It never presses Post: you check it and post it yourself. ${BRAND.name} writes to your clipboard but doesn't read it.</p>

<h2>What ${BRAND.name} never touches</h2>
<ul>
<li>Your private keys or seed phrase. Signing happens in your own wallet.</li>
<li>Other websites. The extension reads posts only on x.com and twitter.com. It doesn't send the addresses of pages you visit or links to posts, but automatic checks do tell our server which tickers and token addresses appeared in posts near your screen.</li>
<li>Analytics, ads or tracking. There are none.</li>
</ul>

<h2>Storage</h2>
<ul>
<li><b>In your browser, until it closes:</b> the post you last clicked or hovered over (its link, time, token, tab and check result) and your wallet's public address.</li>
<li><b>In your browser, until you remove the extension:</b> whether you turned ${BRAND.name} on, the name of the wallet app you last used and whether My bags hides tiny balances.</li>
<li><b>In your browser, for a share that has to load a page on X:</b> the post link, text and image. They are deleted when that page loads. If it never does, they are deleted the next time X loads after a minute has passed.</li>
<li><b>On our side:</b> no database. Check results are reused for 30 seconds and ticker lookups for 5 minutes, without anything about who asked. The hosting provider (Cloudflare) keeps request logs for up to 7 days for debugging. They can include your IP address, approximate location, browser details, and the details in a request's address, such as the token, the post's time, the amount and your wallet's public address. They don't include signed transactions.</li>
</ul>

<h2>Sharing</h2>
<p>We don't sell your data. We pass it only to the services named above, to do what this page describes, and don't use it for anything except running the extension's single purpose. Nothing is used to judge creditworthiness or for lending.</p>

<h2>Limited Use</h2>
<p>The use of information received from Google APIs will adhere to the <a href="https://developer.chrome.com/docs/webstore/program-policies/limited-use">Chrome Web Store User Data Policy, including the Limited Use requirements</a>. ${BRAND.name} handles all the data described on this page the same way.</p>

<h2>Contact</h2>
<p>Questions: write to the developer contact email shown on ${BRAND.name}'s Chrome Web Store page.</p>
</main></body></html>`;
}
