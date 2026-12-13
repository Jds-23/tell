// GET /prices?ca=a,b,c -> { prices: { [ca]: usd | null }, asOf }. One CoinGecko call for every bag.
const CG_BASE = "https://pro-api.coingecko.com/api/v3";
const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export const PRICES_MAX = 30;

export class PricesFailure extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export function parseCas(sp: URLSearchParams): string[] {
  const cas = [...new Set((sp.get("ca") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (!cas.length) throw new PricesFailure("Pass ca as a comma-separated list of Solana token addresses", 400);
  if (cas.length > PRICES_MAX) throw new PricesFailure(`At most ${PRICES_MAX} tokens`, 400);
  if (!cas.every((c) => SOLANA_ADDR.test(c))) throw new PricesFailure("Every ca must be a Solana token address", 400);
  return cas;
}

export async function prices(sp: URLSearchParams, cgKey: string, now = Date.now()) {
  const cas = parseCas(sp);
  let res: Response;
  try {
    res = await fetch(`${CG_BASE}/onchain/simple/networks/solana/token_price/${cas.join(",")}`, {
      headers: { "x-cg-pro-api-key": cgKey, accept: "application/json" },
    });
  } catch {
    throw new PricesFailure("Could not reach CoinGecko", 502);
  }
  if (!res.ok) throw new PricesFailure(`CoinGecko error ${res.status}`, 502);
  const raw = (((await res.json().catch(() => null)) as any)?.data?.attributes?.token_prices ?? {}) as Record<string, unknown>;
  // Match keys without case in case the API normalises them.
  const byLower = new Map(Object.entries(raw).map(([k, v]) => [k.toLowerCase(), v]));
  const out: Record<string, number | null> = {};
  for (const ca of cas) {
    const v = Number(raw[ca] ?? byLower.get(ca.toLowerCase()));
    out[ca] = Number.isFinite(v) && v > 0 ? v : null;
  }
  return { prices: out, asOf: now };
}
