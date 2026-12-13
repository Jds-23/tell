// Phase 0 data spike. Run: bun spike/check.ts [tokenCA] [sinceUnix]
// No CA -> picks a fresh Solana pool from new_pools. No since -> 3h ago.
// Reads COINGECKO_API_KEY from .env (bun loads it automatically).

const KEY = process.env.COINGECKO_API_KEY;
if (!KEY) throw new Error("Set COINGECKO_API_KEY in .env");
const BASE = "https://pro-api.coingecko.com/api/v3";
const NET = "solana";

let calls = 0;
async function cg(path: string, params: Record<string, string | number> = {}) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  calls++;
  const t0 = performance.now();
  const res = await fetch(url, { headers: { "x-cg-pro-api-key": KEY! } });
  const ms = Math.round(performance.now() - t0);
  const body = await res.json().catch(() => null);
  console.log(`  [${res.status}] ${ms}ms ${path}`);
  if (!res.ok) console.log("   ", JSON.stringify(body).slice(0, 300));
  return body as any;
}

const num = (s: unknown) => (s == null ? 0 : Number(s));

async function main() {
  let [ca, sinceArg] = process.argv.slice(2);
  const now = Math.floor(Date.now() / 1000) - 60;
  const since = sinceArg ? Number(sinceArg) : now - 3 * 3600;

  if (!ca) {
    console.log("\n# Picking token from trending_pools (1h)");
    const np = await cg(`/onchain/networks/${NET}/trending_pools`, { include: "base_token", duration: "1h" });
    const pick = (np?.data ?? []).find((p: any) => num(p.attributes?.reserve_in_usd) > 5000);
    if (!pick) throw new Error("no fresh pool with >$5k liquidity");
    ca = pick.relationships.base_token.data.id.replace(`${NET}_`, "");
    console.log(`  picked ${pick.attributes.name} ca=${ca} created=${pick.attributes.pool_created_at}`);
  }

  console.log(`\n# Token ${ca}, since ${new Date(since * 1000).toISOString()}`);

  console.log("\n# 1. Token info (security flags)");
  const info = await cg(`/onchain/networks/${NET}/tokens/${ca}/info`);
  const ia = info?.data?.attributes ?? {};
  console.log("  keys:", Object.keys(ia).join(", "));
  console.log("  symbol:", ia.symbol, "mint_authority:", ia.mint_authority, "freeze_authority:", ia.freeze_authority);

  console.log("\n# 2. Top pools");
  const pools = await cg(`/onchain/networks/${NET}/tokens/${ca}/pools`);
  const top = pools?.data?.[0];
  const poolAddr = top?.attributes?.address;
  console.log(`  ${pools?.data?.length ?? 0} pools; top=${top?.attributes?.name} liq=$${Math.round(num(top?.attributes?.reserve_in_usd))}`);

  console.log("\n# 3. Price now + at post minute (OHLCV)");
  const tok = await cg(`/onchain/networks/${NET}/tokens/${ca}`);
  const priceNow = num(tok?.data?.attributes?.price_usd);
  console.log("  price now:", priceNow);
  if (poolAddr) {
    const ohlcv = await cg(`/onchain/networks/${NET}/pools/${poolAddr}/ohlcv/minute`, {
      aggregate: 1, before_timestamp: since + 60, limit: 1, currency: "usd", token: "base",
    });
    const c = ohlcv?.data?.attributes?.ohlcv_list?.[0];
    console.log("  candle at post:", c, c ? `change since post: ${(((priceNow / c[4]) - 1) * 100).toFixed(1)}%` : "");
  }

  console.log("\n# 4. Trades since post (all pools, range endpoint)");
  const trades: any[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const r = await cg(`/onchain/networks/${NET}/tokens/${ca}/trades/range`, {
      from: since, to: now, ...(cursor ? { cursor } : {}),
    });
    trades.push(...(r?.data ?? []));
    cursor = r?.meta?.next_cursor ?? undefined;
    if (!cursor) break;
  }
  console.log(`  ${trades.length} trades${cursor ? " (capped at 10 pages, more exist)" : ""}`);
  if (trades[0]) console.log("  sample:", JSON.stringify(trades[0].attributes));
  const withFrom = trades.filter((t) => t.attributes.tx_from_address).length;
  console.log(`  with tx_from_address: ${withFrom}/${trades.length}`);
  if (trades.length) {
    const ts = trades.map((t) => t.attributes.block_timestamp).sort();
    console.log(`  span: ${ts[0]} -> ${ts.at(-1)}`);
  }

  // Aggregate per wallet
  type W = { buyUsd: number; sellUsd: number; buyTok: number; n: number };
  const wallets = new Map<string, W>();
  for (const t of trades) {
    const a = t.attributes;
    const w = wallets.get(a.tx_from_address) ?? { buyUsd: 0, sellUsd: 0, buyTok: 0, n: 0 };
    w.n++;
    if (a.kind === "buy") {
      w.buyUsd += num(a.volume_in_usd);
      w.buyTok += a.to_token_address === ca ? num(a.to_token_amount) : 0;
    } else w.sellUsd += num(a.volume_in_usd);
    wallets.set(a.tx_from_address, w);
  }
  const buyers = [...wallets.values()].filter((w) => w.buyUsd > 0 && w.buyTok > 0);
  const underwater = buyers.filter((w) => w.buyTok * priceNow < w.buyUsd).length;
  console.log(`  wallets: ${wallets.size}, post-buyers: ${buyers.length}, underwater: ${underwater}` +
    (buyers.length ? ` (${Math.round((underwater / buyers.length) * 100)}%)` : ""));
  const sellers = [...wallets.entries()].sort((a, b) => b[1].sellUsd - a[1].sellUsd).slice(0, 3);
  console.log("  top sellers since post:", sellers.map(([a, w]) => `${a.slice(0, 6)}… $${Math.round(w.sellUsd)} (${w.n} trades)`));

  console.log("\n# 5. Wallet PnL for top 3 sellers");
  for (const [addr] of sellers) {
    const pnl = await cg(`/onchain/wallets/${addr}/pnl`, { networks: NET, sort: "total_sell_usd_desc", per_page: 300 });
    const stats = pnl?.data?.attributes?.token_stats ?? [];
    const s = stats.find((x: any) => x.address === ca);
    console.log(`  ${addr.slice(0, 6)}… tokens=${stats.length} thisToken=`,
      s ? { realized: s.realized_pnl_usd, avgBuy: s.average_buy_price_usd, avgSell: s.average_sell_price_usd, buyUsd: s.total_buy_usd, sellUsd: s.total_sell_usd } : "NOT FOUND");
  }

  console.log("\n# 6. Top traders endpoint (alternative)");
  const tt = await cg(`/onchain/networks/${NET}/tokens/${ca}/top_traders`);
  console.log("  sample:", JSON.stringify(tt?.data?.attributes?.traders?.[0] ?? tt?.data?.[0] ?? tt).slice(0, 400));

  console.log(`\n# Total API calls: ${calls}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
