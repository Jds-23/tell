// GET /balances?owner=<wallet>&ca=a,b,c -> { balances: { [ca]: raw amount string }, asOf }.
// What the wallet really holds, read from a Solana RPC: two calls (classic SPL Token and Token-2022),
// whatever the number of tokens. A token the wallet has no account for comes back as "0".
const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";
const PROGRAMS = ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"];
export const BALANCES_MAX = 30;

export class BalancesFailure extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export function parseBalancesParams(sp: URLSearchParams): { owner: string; cas: string[] } {
  const owner = sp.get("owner") ?? "";
  if (!SOLANA_ADDR.test(owner)) throw new BalancesFailure("owner must be a Solana wallet address", 400);
  const cas = [...new Set((sp.get("ca") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (!cas.length) throw new BalancesFailure("Pass ca as a comma-separated list of Solana token addresses", 400);
  if (cas.length > BALANCES_MAX) throw new BalancesFailure(`At most ${BALANCES_MAX} tokens`, 400);
  if (!cas.every((c) => SOLANA_ADDR.test(c))) throw new BalancesFailure("Every ca must be a Solana token address", 400);
  return { owner, cas };
}

interface ParsedAccount {
  account?: { data?: { parsed?: { info?: { mint?: string; tokenAmount?: { amount?: string } } } } };
}

async function tokenAccounts(rpc: string, owner: string, programId: string): Promise<ParsedAccount[]> {
  let res: Response;
  try {
    res = await fetch(rpc, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "getTokenAccountsByOwner",
        params: [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }],
      }),
    });
  } catch {
    throw new BalancesFailure("Could not reach the Solana RPC", 502);
  }
  const body = (await res.json().catch(() => null)) as { result?: { value?: ParsedAccount[] }; error?: { code?: number } } | null;
  if (!res.ok || !body || body.error || !Array.isArray(body.result?.value)) {
    const code = body?.error?.code ?? res.status;
    throw new BalancesFailure(code === 429 ? "The Solana RPC is busy. Try again in a moment." : `Solana RPC error ${code}`, 502);
  }
  return body.result.value;
}

export async function balances(sp: URLSearchParams, rpc = PUBLIC_RPC, now = Date.now()) {
  const { owner, cas } = parseBalancesParams(sp);
  const want = new Set(cas);
  const sums = new Map<string, bigint>(cas.map((c) => [c, 0n]));
  const lists = await Promise.all(PROGRAMS.map((p) => tokenAccounts(rpc, owner, p)));
  for (const a of lists.flat()) {
    const info = a.account?.data?.parsed?.info;
    const amt = info?.tokenAmount?.amount;
    if (info?.mint && want.has(info.mint) && amt && /^\d+$/.test(amt)) sums.set(info.mint, sums.get(info.mint)! + BigInt(amt));
  }
  return { balances: Object.fromEntries([...sums].map(([k, v]) => [k, v.toString()])), asOf: now };
}
