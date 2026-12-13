import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { BalancesFailure, PUBLIC_RPC, balances } from "../src/balances.ts";

const OWNER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const A = "NV2RYH954cTJ3ckFUpvfqaQXU4ARqqDH3562nFSpump";
const B = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const OTHER = "So11111111111111111111111111111111111111112";

const acct = (mint: string, amount: string) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { amount } } } } } });
const rpcRes = (value: unknown[]) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { context: {}, value } }));

afterEach(() => vi.restoreAllMocks());

describe("balances", () => {
  it("sums accounts per mint over both token programs; missing tokens are 0", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      const programId = JSON.parse(String(init?.body)).params[1].programId as string;
      return programId.startsWith("Tokenkeg") ? rpcRes([acct(A, "100"), acct(A, "5"), acct(OTHER, "9")]) : rpcRes([]);
    });
    const r = await balances(new URLSearchParams({ owner: OWNER, ca: `${A},${B}` }), PUBLIC_RPC, 3);
    expect(r).toEqual({ balances: { [A]: "105", [B]: "0" }, asOf: 3 });
    expect(spy).toHaveBeenCalledTimes(2);
    const body = JSON.parse(String(spy.mock.calls[0][1]?.body));
    expect(body.method).toBe("getTokenAccountsByOwner");
    expect(body.params[0]).toBe(OWNER);
  });

  it("finds Token-2022 balances", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      const programId = JSON.parse(String(init?.body)).params[1].programId as string;
      return programId.startsWith("Tokenz") ? rpcRes([acct(A, "7")]) : rpcRes([]);
    });
    expect((await balances(new URLSearchParams({ owner: OWNER, ca: A }))).balances[A]).toBe("7");
  });

  it("says the RPC is busy on 429", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: 429, message: "Too many requests" } })),
    );
    await expect(balances(new URLSearchParams({ owner: OWNER, ca: A }))).rejects.toMatchObject({ status: 502, message: expect.stringContaining("busy") });
  });

  it.each([[{ ca: A }], [{ owner: "x", ca: A }], [{ owner: OWNER }], [{ owner: OWNER, ca: "bad" }]])("rejects %j", async (p) => {
    const spy = vi.spyOn(globalThis, "fetch");
    await expect(balances(new URLSearchParams(p as Record<string, string>))).rejects.toBeInstanceOf(BalancesFailure);
    expect(spy).not.toHaveBeenCalled();
  });
});
