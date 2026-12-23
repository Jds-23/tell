import { env } from "cloudflare:workers";
import type { AmbiguousResult, CheckError, CheckResponse } from "../../shared/types.ts";
import { BuyFailure, execute, quote, sellQuote, type BuyKeys } from "./buy.ts";
import { HoldingsFailure, holdings } from "./holdings.ts";
import { renderAmbiguous, renderError, renderPanel } from "../../shared/panel.ts";
import { privacyPageHtml } from "./privacyPage.ts";
import { walletPageHtml } from "./walletPage.ts";
import { tryPostRoute } from "./tryPost.ts";
import { tryPageRoute } from "./tryPage.ts";
import { CheckFailure, fetchCheck, makeCg, resolveTicker } from "./fetchCheck.ts";
import { verdict } from "./analyze.ts";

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
    if (url.pathname === "/try" || url.pathname === "/try/") return tryPageRoute(url);
    if (url.pathname === "/try/post") return tryPostRoute(url, json);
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
    if (url.pathname === "/try/panel") return tryPanel(url, ctx);
    if (url.pathname !== "/check") return json({ error: "Not found", code: "not_found" }, 404);

    const r = await runCheck(url.searchParams, ctx);
    if (!r.ok) return json(r.body, r.status);
    const extra: Record<string, string> =
      r.cache === "mem" ? { "x-cache": "mem" } : { "cache-control": `public, max-age=${CACHE_SECONDS}` };
    if (r.cache === "hit") extra["x-cache"] = "hit";
    return json(r.body, 200, extra);
  },
} satisfies ExportedHandler;

export type RunCheckResult =
  | { ok: true; status: 200; body: CheckResponse; cache: "mem" | "hit" | "miss" }
  | { ok: false; status: number; body: CheckError };

/**
 * GET /check logic without the HTTP wrapper: validates ca|symbol + since, resolves tickers,
 * caches per token + post minute (memory, then Cache API), and maps failures to { error, code }.
 * Ticker matched several tokens -> body.kind === "ambiguous".
 */
export async function runCheck(params: URLSearchParams, ctx: Pick<ExecutionContext, "waitUntil">): Promise<RunCheckResult> {
  const fail = (error: string, code: CheckError["code"], status: number): RunCheckResult => ({ ok: false, status, body: { error, code } });
  const ca = params.get("ca") ?? "";
  const symbol = (params.get("symbol") ?? "").toUpperCase();
  const since = Number(params.get("since"));
  if (!symbol && !SOLANA_ADDR.test(ca)) return fail("Pass ca (a Solana token address) or symbol (a ticker)", "bad_request", 400);
  if (!Number.isFinite(since) || since <= 0) return fail("since must be a unix timestamp (seconds)", "bad_request", 400);

  // Cache per token + post minute.
  const who = symbol ? `symbol=${encodeURIComponent(symbol)}` : `ca=${ca}`;
  const cacheKey = new Request(`https://cache.exit-check/check?${who}&since=${Math.floor(since / 60) * 60}`);
  const cache = (caches as unknown as { default: Cache }).default;
  const m = mem.get(cacheKey.url);
  if (m && Date.now() - m.at < CACHE_SECONDS * 1000) return { ok: true, status: 200, body: JSON.parse(m.body), cache: "mem" };
  const hit = await cache.match(cacheKey);
  if (hit) return { ok: true, status: 200, body: await hit.json(), cache: "hit" };

  try {
    const cg = makeCg(env.COINGECKO_API_KEY);
    const at = Math.floor(since);
    let result: CheckResponse;
    if (symbol) {
      const d = await resolveTicker(cg, symbol);
      const resolution = { via: "ticker" as const, ticker: symbol, candidates: d.candidates.length, confident: d.confident };
      if (d.confident && d.top) {
        const check = { ...(await fetchCheck(cg, d.top.ca, at)), kind: "check" as const, resolution: d.lookalike ? { ...resolution, lookalike: d.lookalike } : resolution };
        check.verdict = verdict(check); // re-run now that resolution (and any lookalike) is attached
        result = check;
      } else {
        const real = d.candidates.filter((c) => !c.fake);
        const alternatives = (real.length ? real : d.candidates).slice(0, 5).map((c) => ({ ca: c.ca, name: c.name, liquidityUsd: c.liquidityUsd }));
        result = {
          kind: "ambiguous",
          ticker: symbol,
          since: at,
          resolution: { ...resolution, alternatives },
          verdict: { level: "unknown", headline: "Several tokens use this ticker, so I will not guess.", reasons: [] },
        } satisfies AmbiguousResult;
      }
    } else {
      const check = { ...(await fetchCheck(cg, ca, at)), kind: "check" as const, resolution: { via: "address" as const, candidates: 1, confident: true } };
      check.verdict = verdict(check);
      result = check;
    }
    if (mem.size > 500) mem.clear();
    mem.set(cacheKey.url, { at: Date.now(), body: JSON.stringify(result) });
    ctx.waitUntil(cache.put(cacheKey, json(result, 200, { "cache-control": `public, max-age=${CACHE_SECONDS}` })));
    return { ok: true, status: 200, body: result, cache: "miss" };
  } catch (e) {
    if (e instanceof CheckFailure) return fail(e.message, e.code, e.status);
    console.error(e);
    return fail("Unexpected error", "upstream", 500);
  }
}

/**
 * GET /try/panel?ca=|symbol=&since= -> the check panel as an HTML fragment for the /try page.
 * Root element is `.ec` with data-level="red|yellow|green|unknown". Status mirrors /check.
 */
async function tryPanel(url: URL, ctx: ExecutionContext): Promise<Response> {
  const r = await runCheck(url.searchParams, ctx);
  let html: string;
  if (!r.ok) html = renderError(r.status >= 500 ? "Couldn't reach CoinGecko. Try again in a moment." : r.body.error);
  else if (r.body.kind === "ambiguous") html = renderAmbiguous(r.body);
  else html = renderPanel(r.body);
  return new Response(html.trim(), {
    status: r.status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...cors,
      "cache-control": r.ok ? `public, max-age=${CACHE_SECONDS}` : "no-store",
    },
  });
}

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
