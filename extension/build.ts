// Build: bun build.ts   (API base: EXIT_CHECK_API env, default local dev worker)
import { cpSync, mkdirSync, rmSync, watch } from "node:fs";
import { BRAND_VARS } from "../shared/brand.ts";

const API = process.env.EXIT_CHECK_API ?? "http://localhost:8787";

// Side panel page: the bundled font, the empty-state hero, the context strip, and the panel stretched to fit.
const SIDEPANEL_CSS = `
@font-face{font-family:'Google Sans Flex';src:url(fonts/GoogleSansFlex.woff2) format('woff2');font-weight:1 1000;font-stretch:25% 151%;font-style:normal;font-display:swap}
:root{${BRAND_VARS};color-scheme:light}
html,body{margin:0;background:var(--page);color:var(--ink);font:400 14px/20px var(--font);-webkit-font-smoothing:antialiased}
#tabs{display:grid;grid-template-columns:1fr 1fr;gap:2px;margin:12px 12px 0}
#tabs button{height:40px;border:0;border-radius:6px;background:var(--row);color:var(--ink);font:600 14px/20px var(--font);cursor:pointer;transition:border-radius var(--spring)}
#tabs button:first-child{border-radius:20px 6px 6px 20px}
#tabs button:last-child{border-radius:6px 20px 20px 6px}
#tabs button[aria-selected="true"]{background:var(--ink);color:var(--on-ink);border-radius:20px}
#tabs button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
[hidden]{display:none!important}
#context{display:flex;flex-wrap:wrap;align-items:center;gap:4px;margin:12px 12px 0;padding:8px 14px;border-radius:18px;background:var(--row);font-size:13px;line-height:18px;color:var(--ink)}
#context:empty{display:none}
#context b{font-weight:600}
#context a{color:var(--ink);text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1.5px}
#context a:hover{text-decoration-thickness:2.5px}
.ec{width:auto;border-radius:0;box-shadow:none;padding:12px 12px 20px}
.empty{padding:28px 16px 24px}
.empty .mark{display:block;width:40px;height:40px;color:var(--ink)}
.empty .mark svg{display:block;width:100%;height:100%}
.empty .mark .spin{transform-origin:16px 16px;animation:tell-spin 26s linear infinite}
.empty h1{margin:14px 0 0;font-size:64px;line-height:.96;font-weight:600;letter-spacing:-.03em;font-variation-settings:'ROND' 100}
.empty .ask{margin:10px 0 0;font-size:22px;line-height:26px;font-weight:500;letter-spacing:-.01em;text-wrap:balance}
.empty .over{display:block;margin:28px 4px 8px;font-size:12px;line-height:16px;font-weight:500;letter-spacing:.5px;color:var(--label)}
.empty ol{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.empty li{display:flex;align-items:flex-start;gap:12px;padding:14px 16px 14px 12px;background:var(--row);border-radius:6px;font-size:14px;line-height:20px;transition:border-radius var(--spring)}
.empty li:first-child{border-top-left-radius:24px;border-top-right-radius:24px}
.empty li:last-child{border-bottom-left-radius:24px;border-bottom-right-radius:24px}
.empty li:first-child:hover{border-top-left-radius:14px;border-top-right-radius:14px}
.empty li:last-child:hover{border-bottom-left-radius:14px;border-bottom-right-radius:14px}
.empty .rk{flex:none;display:grid;place-items:center;min-width:24px;height:24px;padding:0 7px;border-radius:12px;background:var(--ink);color:var(--on-ink);font-size:12px;line-height:16px;font-weight:700;font-variant-numeric:tabular-nums;margin-top:-2px}
.consent h1{font-size:40px;line-height:42px}
.consent ul{list-style:none;margin:0;padding:0;display:grid;gap:2px}
.consent li{padding:14px 16px}
.answer{display:grid;gap:6px;margin:16px 0 0}
.answer button{height:52px;border:0;border-radius:26px;background:var(--row);color:var(--ink);font:600 15px/20px var(--font);cursor:pointer;transition:border-radius var(--spring)}
.answer button.yes{background:var(--ink);color:var(--on-ink)}
.answer button:hover{border-radius:14px}
.answer button:focus-visible,#foot button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.fine,#foot{margin:14px 4px 0;font-size:13px;line-height:18px;color:var(--label)}
.fine a,#foot a{color:var(--ink)}
#foot{margin:0;padding:0 20px 20px}
#foot button{border:0;padding:0;background:none;color:var(--ink);font:inherit;text-decoration:underline;cursor:pointer}
.welcome main{max-width:480px;margin:0 auto;padding:24px 0}
.share{display:grid;gap:6px;margin:2px 0 0}
.share button{height:44px;border:0;border-radius:22px;background:var(--row);color:var(--ink);font:600 14px/20px var(--font);cursor:pointer;transition:border-radius var(--spring),background var(--ease),color var(--ease)}
.share button:hover{border-radius:10px;background:var(--ink);color:var(--on-ink)}
.share button:disabled{cursor:progress;opacity:.6}
.share button:focus-visible{outline:3px solid var(--ink);outline-offset:2px}
.share-note{margin:0;padding:0 8px;font-size:13px;line-height:18px;color:var(--label)}
.share-note[data-s=error]{color:var(--ink)}
@keyframes tell-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.empty .mark .spin{animation:none}.empty li{transition:none}}
`;

async function build() {
  rmSync("dist", { recursive: true, force: true });
  mkdirSync("dist");
  const common = { outdir: "dist", target: "browser" as const, define: { __API__: JSON.stringify(API), __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) } };
  // Content scripts run as classic scripts -> IIFE. The service worker is a module.
  const results = await Promise.all([
    Bun.build({ ...common, entrypoints: ["src/content.ts"], format: "iife" }),
    Bun.build({ ...common, entrypoints: ["src/sidepanel.ts"], format: "iife" }),
    Bun.build({ ...common, entrypoints: ["src/welcome.ts"], format: "iife" }),
    Bun.build({ ...common, entrypoints: ["src/background.ts"], format: "esm" }),
  ]);
  for (const res of results) {
    if (!res.success) {
      for (const l of res.logs) console.error(l);
      return;
    }
  }
  cpSync("public", "dist", { recursive: true });
  // The Tell wallet page (API /wallet) reports back to the extension; only that origin may message it.
  const manifest = await Bun.file("dist/manifest.json").json();
  manifest.externally_connectable = { matches: [`${new URL(API).origin}/*`] };
  // Store builds reach only the production API: no workers.dev wildcard, no localhost.
  if (!["localhost", "127.0.0.1"].includes(new URL(API).hostname)) {
    manifest.host_permissions = [`${new URL(API).origin}/*`];
  }
  await Bun.write("dist/manifest.json", JSON.stringify(manifest, null, 2));
  // Side panel styles: the shared panel CSS, stretched to the panel's width.
  const { PANEL_CSS } = await import("../shared/panel.ts");
  await Bun.write("dist/sidepanel.css", PANEL_CSS + SIDEPANEL_CSS);
  console.log(`built extension/dist (API=${API})`);
}

await build();
if (process.argv.includes("--watch")) {
  for (const dir of ["src", "../shared", "public"]) watch(dir, { recursive: true }, () => build());
}
