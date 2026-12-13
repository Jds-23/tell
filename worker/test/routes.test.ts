import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import worker, { runCheck } from "../src/index.ts";

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const get = (path: string) => worker.fetch(new Request(`https://api.test${path}`), {}, ctx);

afterEach(() => vi.restoreAllMocks());

describe("runCheck", () => {
  it("rejects missing ca and symbol", async () => {
    const r = await runCheck(new URLSearchParams("since=1797141600"), ctx);
    expect(r).toEqual({ ok: false, status: 400, body: { error: "Pass ca (a Solana token address) or symbol (a ticker)", code: "bad_request" } });
  });
  it("rejects a bad since", async () => {
    const r = await runCheck(new URLSearchParams("symbol=WIF&since=nope"), ctx);
    expect(r.status).toBe(400);
  });
  it("refuses majors without calling CoinGecko", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const r = await runCheck(new URLSearchParams("symbol=BTC&since=1797141600"), ctx);
    expect(r).toMatchObject({ ok: false, status: 422, body: { code: "not_solana" } });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("GET /check", () => {
  it("returns the same JSON error as before", async () => {
    const res = await get("/check?since=1");
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.text()).toBe('{"error":"Pass ca (a Solana token address) or symbol (a ticker)","code":"bad_request"}');
  });
});

describe("GET /try/panel", () => {
  it("returns a 400 HTML error for bad input", async () => {
    const res = await get("/try/panel?since=1797141600");
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    const html = await res.text();
    expect(html).toMatch(/^<div class="ec unknown" data-level="unknown">/);
    expect(html).toContain("Pass ca (a Solana token address) or symbol (a ticker)");
  });

  it("keeps 4xx statuses from the check", async () => {
    const res = await get("/try/panel?symbol=ETH&since=1797141600");
    expect(res.status).toBe(422);
    expect(await res.text()).toContain("isn&#39;t a Solana token");
  });

  it("maps CoinGecko failures to 502 with a friendly message", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("boom", { status: 500 }));
    const res = await get("/try/panel?symbol=ZZTRYFAIL&since=1797141600");
    expect(res.status).toBe(502);
    const html = await res.text();
    expect(html).toContain('data-level="unknown"');
    expect(html).toContain("Couldn&#39;t reach CoinGecko");
    expect(html).not.toContain("boom");
  });

  it("renders the ambiguous picker when a ticker matches several tokens", async () => {
    const pool = (ca: string, name: string, liq: number) => ({
      id: `solana_${ca}`,
      relationships: { base_token: { data: { id: `solana_${ca}` } } },
      attributes: { reserve_in_usd: String(liq), name: `${name} / SOL` },
    });
    const tok = (ca: string, name: string) => ({ id: `solana_${ca}`, type: "token", attributes: { address: ca, name, symbol: "ZZAMB" } });
    const a = "AAAa1111111111111111111111111111111111111111";
    const b = "BBBb2222222222222222222222222222222222222222";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ data: [pool(a, "Amb One", 50_000), pool(b, "Amb Two", 48_000)], included: [tok(a, "Amb One"), tok(b, "Amb Two")] }),
    );
    const res = await get("/try/panel?symbol=ZZAMB&since=1797141600");
    const html = await res.text();
    if (res.status !== 200) throw new Error(`status ${res.status}: ${html}`);
    expect(html).toContain('data-level="unknown"');
    expect(html).toContain("data-pick-ca=");
  });
});
