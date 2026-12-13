// Build: bun build.ts   (API base: EXIT_CHECK_API env, default local dev worker)
import { cpSync, mkdirSync, rmSync, watch } from "node:fs";

const API = process.env.EXIT_CHECK_API ?? "http://localhost:8787";

async function build() {
  rmSync("dist", { recursive: true, force: true });
  mkdirSync("dist");
  const common = { outdir: "dist", target: "browser" as const, define: { __API__: JSON.stringify(API), __BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) } };
  // Content scripts run as classic scripts -> IIFE. The service worker is a module.
  const results = await Promise.all([
    Bun.build({ ...common, entrypoints: ["src/content.ts"], format: "iife" }),
    Bun.build({ ...common, entrypoints: ["src/background.ts"], format: "esm" }),
  ]);
  for (const res of results) {
    if (!res.success) {
      for (const l of res.logs) console.error(l);
      return;
    }
  }
  cpSync("public", "dist", { recursive: true });
  console.log(`built extension/dist (API=${API})`);
}

await build();
if (process.argv.includes("--watch")) {
  for (const dir of ["src", "../shared", "public"]) watch(dir, { recursive: true }, () => build());
}
