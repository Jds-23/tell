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
