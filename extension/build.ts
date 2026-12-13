// Build: bun build.ts   (API base: EXIT_CHECK_API env, default local dev worker)
import { cpSync, mkdirSync, rmSync, watch } from "node:fs";

const API = process.env.EXIT_CHECK_API ?? "http://localhost:8787";

const SIDEPANEL_CSS = `
html,body{margin:0;background:#16181c;color:#eceef0;font:14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
#context{padding:10px 14px;font-size:12px;color:#8b8d98;border-bottom:1px solid #2f3336}
#context a{color:#1d9bf0;text-decoration:none}
.ec{width:auto;border:0;border-radius:0;box-shadow:none}
.empty{padding:20px 16px;color:#8b8d98}.empty h2{color:#eceef0;margin:0 0 6px;font-size:18px}
.empty ol{padding-left:18px}.empty li{margin:6px 0}
`;

async function build() {
  rmSync("dist", { recursive: true, force: true });
  mkdirSync("dist");
  const common = { outdir: "dist", target: "browser" as const, define: { __API__: JSON.stringify(API), __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) } };
  // Content scripts run as classic scripts -> IIFE. The service worker is a module.
  const results = await Promise.all([
    Bun.build({ ...common, entrypoints: ["src/content.ts"], format: "iife" }),
    Bun.build({ ...common, entrypoints: ["src/sidepanel.ts"], format: "iife" }),
    Bun.build({ ...common, entrypoints: ["src/background.ts"], format: "esm" }),
  ]);
  for (const res of results) {
    if (!res.success) {
      for (const l of res.logs) console.error(l);
      return;
    }
  }
  cpSync("public", "dist", { recursive: true });
  // Side panel styles: the shared panel CSS, stretched to the panel's width.
  const { PANEL_CSS } = await import("../shared/panel.ts");
  await Bun.write("dist/sidepanel.css", PANEL_CSS + SIDEPANEL_CSS);
  console.log(`built extension/dist (API=${API})`);
}

await build();
if (process.argv.includes("--watch")) {
  for (const dir of ["src", "../shared", "public"]) watch(dir, { recursive: true }, () => build());
}
