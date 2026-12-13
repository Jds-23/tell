// GET /wallet: the page the extension opens to connect a wallet or sign a buy (see walletPage.client.js).
import { BRAND, BRAND_VARS, MARK_SVG } from "../../shared/brand.ts";
import client from "./walletPage.client.js?raw";

const CSS = `
:root{${BRAND_VARS};color-scheme:light}
*{box-sizing:border-box}
html,body{margin:0;background:var(--page);color:var(--ink);font:400 15px/22px var(--font);-webkit-font-smoothing:antialiased}
main{max-width:440px;margin:0 auto;padding:32px 20px 40px}
.brand{display:flex;align-items:center;gap:10px;font-size:18px;font-weight:600}
.brand svg{width:32px;height:32px;color:var(--ink)}
.brand .spin{transform-origin:16px 16px;animation:spin 26s linear infinite}
h1{margin:28px 0 6px;font-size:32px;line-height:36px;font-weight:600;letter-spacing:-.02em}
.note{margin:0 0 20px;color:var(--label)}
.note.ok{color:var(--ink);font-weight:500}
.note.err{color:var(--ink)}
.note a{color:var(--ink)}
ol{list-style:none;margin:0;padding:0;display:grid;gap:2px}
li{background:var(--row);border-radius:6px;transition:border-radius var(--spring)}
li:first-child{border-top-left-radius:24px;border-top-right-radius:24px}
li:last-child{border-bottom-left-radius:24px;border-bottom-right-radius:24px}
li button{display:flex;align-items:center;gap:14px;width:100%;padding:14px 16px;border:0;background:none;color:inherit;font:inherit;font-weight:600;text-align:left;cursor:pointer}
li button:disabled{cursor:default;opacity:.7}
li button:focus-visible{outline:3px solid var(--ink);outline-offset:-3px;border-radius:inherit}
li img,.ph{flex:none;width:32px;height:32px;border-radius:8px;background:var(--row-deep)}
.nm{flex:1}
.st{font-size:13px;font-weight:500;color:var(--label)}
.acct{display:flex;align-items:center;gap:14px;padding:14px 16px;cursor:pointer;font-weight:600}
.acct input{flex:none;width:18px;height:18px;margin:0;accent-color:var(--ink)}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-weight:500}
.actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px 4px;margin-top:16px}
.primary{height:48px;padding:0 24px;border:0;border-radius:24px;background:var(--ink);color:var(--on-ink);font:600 16px/20px var(--font);cursor:pointer;transition:border-radius var(--spring)}
.primary:hover:not(:disabled){border-radius:14px}
.primary:disabled{background:var(--row-deep);color:var(--label);cursor:default}
.link{height:40px;padding:0 10px;border:0;background:none;color:var(--ink);font:500 14px/20px var(--font);text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.link:disabled{opacity:.5;cursor:default}
.primary:focus-visible,.link:focus-visible,.acct input:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.row-err{margin:-4px 16px 0;padding:0 0 14px 46px;font-size:13px;line-height:18px;color:var(--down)}
@keyframes spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.brand .spin{animation:none}li{transition:none}}
`;

export function walletPageHtml(): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${BRAND.name} · Wallet</title><style>${CSS}</style></head>
<body><main><div class="brand">${MARK_SVG}<span>${BRAND.name}</span></div><div id="app" aria-live="polite"></div></main>
<script type="module">${client}</script></body></html>`;
}
