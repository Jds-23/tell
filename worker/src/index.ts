import { env } from "cloudflare:workers";
import { CheckFailure, fetchCheck, makeCg } from "./fetchCheck.ts";

const CACHE_SECONDS = 30;
// Cache API is a no-op on workers.dev, so also keep a small per-isolate memory cache.
const mem = new Map<string, { at: number; body: string }>();
const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-headers": "content-type",
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...cors, ...extra },
  });

export default {
  async fetch(req: Request, _env: unknown, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (url.pathname === "/health") return json({ ok: true });
    if (url.pathname !== "/check") return json({ error: "Not found", code: "not_found" }, 404);

    const ca = url.searchParams.get("ca") ?? "";
    const since = Number(url.searchParams.get("since"));
    if (!SOLANA_ADDR.test(ca)) return json({ error: "ca must be a Solana token address", code: "bad_request" }, 400);
    if (!Number.isFinite(since) || since <= 0) {
      return json({ error: "since must be a unix timestamp (seconds)", code: "bad_request" }, 400);
    }

    // Cache per token + post minute.
    const cacheKey = new Request(`https://cache.exit-check/check?ca=${ca}&since=${Math.floor(since / 60) * 60}`);
    const cache = (caches as unknown as { default: Cache }).default;
    const m = mem.get(cacheKey.url);
    if (m && Date.now() - m.at < CACHE_SECONDS * 1000) return json(JSON.parse(m.body), 200, { "x-cache": "mem" });
    const hit = await cache.match(cacheKey);
    if (hit) return new Response(hit.body, { headers: { ...Object.fromEntries(hit.headers), "x-cache": "hit" } });

    try {
      const result = await fetchCheck(makeCg(env.COINGECKO_API_KEY), ca, Math.floor(since));
      const res = json(result, 200, { "cache-control": `public, max-age=${CACHE_SECONDS}` });
      if (mem.size > 500) mem.clear();
      mem.set(cacheKey.url, { at: Date.now(), body: JSON.stringify(result) });
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    } catch (e) {
      if (e instanceof CheckFailure) return json({ error: e.message, code: e.code }, e.status);
      console.error(e);
      return json({ error: "Unexpected error", code: "upstream" }, 500);
    }
  },
} satisfies ExportedHandler;
