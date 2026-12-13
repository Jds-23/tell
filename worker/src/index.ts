import { env } from "cloudflare:workers";
import type { AmbiguousResult, CheckResponse } from "../../shared/types.ts";
import { BuyFailure, execute, quote, sellQuote, type BuyKeys } from "./buy.ts";
import { BalancesFailure, PUBLIC_RPC, balances } from "./balances.ts";
import { HoldingsFailure, holdings } from "./holdings.ts";
import { PricesFailure, prices } from "./prices.ts";
import { privacyPageHtml } from "./privacyPage.ts";
import { walletPageHtml } from "./walletPage.ts";
import { CheckFailure, fetchCheck, makeCg, resolveTicker } from "./fetchCheck.ts";

const CACHE_SECONDS = 30;
// Cache API is a no-op on workers.dev, so also keep a small per-isolate memory cache.
const mem = new Map<string, { at: number; body: string }>();
const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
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
    if (url.pathname === "/wallet") {
      return new Response(walletPageHtml(), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" },
      });
    }
    if (url.pathname === "/privacy") {
      return new Response(privacyPageHtml(), {
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=3600" },
      });
    }
    if (url.pathname === "/buy/quote" || url.pathname === "/buy/execute" || url.pathname === "/sell/quote") return buy(req, url);
    if (url.pathname === "/holdings") {
      try {
        return json(await holdings(url.searchParams, makeCg(env.COINGECKO_API_KEY)), 200, { "cache-control": "no-store" });
      } catch (e) {
        if (e instanceof HoldingsFailure) return json({ error: e.message, code: e.status === 400 ? "bad_request" : "upstream" }, e.status);
        console.error("holdings error", e instanceof Error ? e.message : "unknown");
        return json({ error: "Unexpected error", code: "upstream" }, 500);
      }
    }
    if (url.pathname === "/prices") {
      try {
        return json(await prices(url.searchParams, env.COINGECKO_API_KEY), 200, { "cache-control": "no-store" });
      } catch (e) {
        if (e instanceof PricesFailure) return json({ error: e.message, code: e.status === 400 ? "bad_request" : "upstream" }, e.status);
        return json({ error: "Unexpected error", code: "upstream" }, 500);
      }
    }
    if (url.pathname === "/balances") {
      // SOLANA_ALCHEMY_RPC (optional secret: the Alchemy URL with its key) beats the rate-limited public RPC.
      const rpc = env.SOLANA_ALCHEMY_RPC || PUBLIC_RPC;
      try {
        return json(await balances(url.searchParams, rpc), 200, { "cache-control": "no-store" });
      } catch (e) {
        if (e instanceof BalancesFailure) return json({ error: e.message, code: e.status === 400 ? "bad_request" : "upstream" }, e.status);
        return json({ error: "Unexpected error", code: "upstream" }, 500);
      }
    }
    if (url.pathname !== "/check") return json({ error: "Not found", code: "not_found" }, 404);

    const ca = url.searchParams.get("ca") ?? "";
    const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
    const since = Number(url.searchParams.get("since"));
    if (!symbol && !SOLANA_ADDR.test(ca)) {
      return json({ error: "Pass ca (a Solana token address) or symbol (a ticker)", code: "bad_request" }, 400);
    }
    if (!Number.isFinite(since) || since <= 0) {
      return json({ error: "since must be a unix timestamp (seconds)", code: "bad_request" }, 400);
    }

    // Cache per token + post minute.
    const who = symbol ? `symbol=${encodeURIComponent(symbol)}` : `ca=${ca}`;
    const cacheKey = new Request(`https://cache.exit-check/check?${who}&since=${Math.floor(since / 60) * 60}`);
    const cache = (caches as unknown as { default: Cache }).default;
    const m = mem.get(cacheKey.url);
    if (m && Date.now() - m.at < CACHE_SECONDS * 1000) return json(JSON.parse(m.body), 200, { "x-cache": "mem" });
    const hit = await cache.match(cacheKey);
    if (hit) return new Response(hit.body, { headers: { ...Object.fromEntries(hit.headers), "x-cache": "hit" } });

    try {
      const cg = makeCg(env.COINGECKO_API_KEY);
      const at = Math.floor(since);
      let result: CheckResponse;
      if (symbol) {
        const d = await resolveTicker(cg, symbol);
        const resolution = { via: "ticker" as const, ticker: symbol, candidates: d.candidates.length, confident: d.confident };
        if (d.confident && d.top) {
          result = { ...(await fetchCheck(cg, d.top.ca, at)), kind: "check", resolution };
        } else {
          const alternatives = d.candidates.slice(0, 5).map((c) => ({ ca: c.ca, name: c.name, liquidityUsd: c.liquidityUsd }));
          result = {
            kind: "ambiguous",
            ticker: symbol,
            since: at,
            resolution: { ...resolution, alternatives },
            verdict: { level: "unknown", headline: "Several tokens use this ticker, so I will not guess.", reasons: [] },
          } satisfies AmbiguousResult;
        }
      } else {
        result = { ...(await fetchCheck(cg, ca, at)), kind: "check", resolution: { via: "address", candidates: 1, confident: true } };
      }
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

// Buy routes are never cached: quotes carry a one-shot requestId and transaction.
async function buy(req: Request, url: URL): Promise<Response> {
  const keys: BuyKeys = { jupiterKey: env.JUPITER_API_KEY, coingeckoKey: env.COINGECKO_API_KEY };
  const noStore = { "cache-control": "no-store" };
  try {
    if (url.pathname === "/buy/quote") {
      if (req.method !== "GET") return json({ error: "Use GET", code: "bad_request" }, 405, noStore);
      return json(await quote(url.searchParams, keys), 200, noStore);
    }
    if (url.pathname === "/sell/quote") {
      if (req.method !== "GET") return json({ error: "Use GET", code: "bad_request" }, 405, noStore);
      return json(await sellQuote(url.searchParams, keys), 200, noStore);
    }
    if (req.method !== "POST") return json({ error: "Use POST", code: "bad_request" }, 405, noStore);
    const body = await req.json().catch(() => null);
    return json(await execute(body, keys), 200, noStore);
  } catch (e) {
    if (e instanceof BuyFailure) return json(e.toBody(), e.status, noStore);
    console.error("buy error", e instanceof Error ? e.message : "unknown");
    return json({ error: "Unexpected error", code: "upstream" }, 500, noStore);
  }
}
