// The landing page: what Tell does, a button to /try, and the extension download.
import { BRAND, BRAND_VARS, MARK_SVG } from "../../shared/brand.ts";

const CSS = `
@font-face{font-family:'Google Sans Flex';src:url(/fonts/GoogleSansFlex.woff2) format('woff2');font-weight:1 1000;font-stretch:25% 151%;font-display:swap}
:root{${BRAND_VARS};color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0;background:var(--page);color:var(--ink);font:400 16px/24px var(--font);-webkit-font-smoothing:antialiased}
main{max-width:640px;margin:0 auto;padding:40px 20px 48px}
.brand{display:flex;align-items:center;gap:10px;font-size:20px;font-weight:600}
.brand svg{width:36px;height:36px;color:var(--ink)}
.brand .spin{transform-origin:16px 16px;animation:spin 26s linear infinite}
h1{margin:48px 0 0;font-size:clamp(48px,11vw,76px);line-height:.96;font-weight:600;letter-spacing:-.03em;font-variation-settings:'ROND' 100}
.lede{margin:18px 0 0;font-size:21px;line-height:29px;font-weight:500;letter-spacing:-.01em;text-wrap:pretty}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin-top:28px}
.btn{display:inline-flex;align-items:center;height:56px;padding:0 28px;border-radius:28px;font:600 17px/20px var(--font);text-decoration:none;transition:border-radius var(--spring)}
.btn:hover{border-radius:16px}
.btn.primary{background:var(--ink);color:var(--on-ink)}
.btn.secondary{background:var(--row);color:var(--ink)}
.btn:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
.note{margin:12px 0 0;font-size:14px;line-height:20px;color:var(--label)}
figure{margin:40px 0 0}
figure img{display:block;width:100%;height:auto;border-radius:24px;background:var(--row)}
section{margin-top:48px;padding:22px 22px 24px;border-radius:24px;background:var(--row)}
h2{margin:0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-.01em}
ol{margin:12px 0 0;padding-left:22px;display:grid;gap:6px}
code{font:500 14px/20px ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--page);padding:2px 6px;border-radius:6px}
section .btn{margin-top:16px}
footer{margin-top:40px;font-size:14px;line-height:20px;color:var(--label)}
footer a{color:var(--ink)}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.brand .spin{animation:none}.btn{transition:none}}
`;

export function landingHtml(): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${BRAND.name} · ${BRAND.tagline}</title>
<meta name="description" content="Tell shows who's selling a Solana token to you since the post you're reading on X. Live CoinGecko onchain data.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://gettell.fun/">
<meta property="og:title" content="${BRAND.name} · ${BRAND.tagline}">
<meta property="og:description" content="Tell scans every $cashtag post on X and shows who's selling that token to you. Live CoinGecko onchain data.">
<meta property="og:image" content="https://gettell.fun/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Tell: scans every $cashtag post on X and shows who's selling to you.">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>${CSS}</style></head>
<body><main>
<div class="brand">${MARK_SVG}<span>${BRAND.name}</span></div>
<h1>${BRAND.tagline}</h1>
<p class="lede">Every shill post is a bluff. Someone bought early and needs you to buy so they can sell. Tell puts a pill on Solana tokens in X posts. Click it to see who has sold since the post, and how many buyers are already losing money.</p>
<div class="cta">
  <a class="btn primary" href="/try">Try it now</a>
  <a class="btn secondary" href="#extension">Get the extension</a>
</div>
<p class="note">No install, no wallet, no X login needed to try it.</p>
<figure><img src="/x-feed.jpg" width="2344" height="1466" alt="An X feed with a Tell pill on every $cashtag post (High risk, Be careful, Which one?), and Tell's side panel checking $mihao: Be careful, 7 in 10 people who bought since the post are losing money."></figure>
<section id="extension">
  <h2>Get the extension</h2>
  <p class="note">Tell for Chrome is waiting for Chrome Web Store review. Until then, load it yourself:</p>
  <ol>
    <li>Download and unzip <b>tell-extension.zip</b>.</li>
    <li>Open <code>chrome://extensions</code> and turn on <b>Developer mode</b>.</li>
    <li>Click <b>Load unpacked</b> and pick the unzipped folder.</li>
    <li>Open any post on x.com that mentions a Solana token and click the pill.</li>
  </ol>
  <a class="btn primary" href="/tell-extension.zip" download>Download tell-extension.zip</a>
</section>
<footer>Onchain data by <a href="https://www.coingecko.com/en/api" rel="noopener">CoinGecko</a>. Swaps in the extension through <a href="https://jup.ag" rel="noopener">Jupiter</a>, signed by your own wallet. Not financial advice.</footer>
</main></body></html>`;
}
