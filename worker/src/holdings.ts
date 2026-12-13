// GET /holdings?owner=<wallet>: what a Solana wallet holds, with profit, from CoinGecko alone.
// Two calls in parallel: /onchain/wallets/{w}/balances (amounts and prices) and /onchain/wallets/{w}/pnl
// (average buy price, unrealised and realised PnL per token), joined on the token address.
import { SOL_MINT, type Holding, type HoldingsRes } from "../../shared/types.ts";
import type { makeCg } from "./fetchCheck.ts";

type Cg = ReturnType<typeof makeCg>;
const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const NATIVE = "11111111111111111111111111111111"; // how CoinGecko lists native SOL

export class HoldingsFailure extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const num = (s: unknown): number | null => {
  if (s == null || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};

interface CgBalance {
  address?: string;
  token_type?: string;
  name?: string;
  symbol?: string;
  decimals?: number;
  balance_raw?: string;
  price_usd?: string;
  value_usd?: string;
}

interface CgTokenStat {
  address?: string;
  average_buy_price_usd?: string;
  unrealized_pnl_usd?: string | null;
  realized_pnl_usd?: string;
  total_buy_count?: number;
}

export async function holdings(sp: URLSearchParams, cg: Cg, now = Date.now()): Promise<HoldingsRes> {
  const owner = sp.get("owner") ?? "";
  if (!SOLANA_ADDR.test(owner)) throw new HoldingsFailure("owner must be a Solana wallet address", 400);

  const [bal, pnl] = await Promise.all([
    cg(`/onchain/wallets/${owner}/balances`, { networks: "solana" }).catch((e: Error) => {
      throw new HoldingsFailure(`Could not read the wallet from CoinGecko (${e.message.slice(0, 80)})`, 502);
    }),
    // PnL is extra: without it the bags still show amounts and value.
    cg(`/onchain/wallets/${owner}/pnl`, { networks: "solana", per_page: 300, sort: "unrealized_pnl_usd_desc" }).catch(() => null),
  ]);

  const balances = (bal?.data?.attributes?.balances ?? []) as CgBalance[];
  const stats = new Map<string, CgTokenStat>();
  for (const t of (pnl?.data?.attributes?.token_stats ?? []) as CgTokenStat[]) if (t.address) stats.set(t.address, t);

  let sol: HoldingsRes["sol"] = null;
  const list: Holding[] = [];
  for (const b of balances) {
    if (!b.address || !b.balance_raw || !/^\d+$/.test(b.balance_raw) || b.balance_raw === "0") continue;
    if (b.token_type === "native" || b.address === NATIVE) {
      sol = { raw: b.balance_raw, usd: num(b.value_usd) };
      continue;
    }
    if (b.address === SOL_MINT) continue; // wrapped SOL: nothing to sell it for
    const st = stats.get(b.address);
    const bought = st != null && (st.total_buy_count ?? 0) > 0;
    list.push({
      ca: b.address,
      symbol: b.symbol ?? "?",
      name: b.name ?? "",
      decimals: b.decimals ?? 0,
      amountRaw: b.balance_raw,
      priceUsd: num(b.price_usd),
      valueUsd: num(b.value_usd),
      avgBuyUsd: bought ? num(st.average_buy_price_usd) : null,
      unrealizedUsd: bought ? num(st.unrealized_pnl_usd) : null,
      realizedUsd: st ? num(st.realized_pnl_usd) : null,
    });
  }
  list.sort((a, b) => (b.valueUsd ?? 0) - (a.valueUsd ?? 0));
  return { owner, sol, holdings: list, pnl: pnl != null, asOf: now };
}
