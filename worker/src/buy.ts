import {
  BUY_MAX_SOL,
  BUY_MIN_SOL,
  SOL_MINT,
  type BuyError,
  type BuyErrorCode,
  type BuyExecuteReq,
  type BuyExecuteRes,
  type BuyQuote,
  type SellQuote,
} from "../../shared/types.ts";

// Jupiter Swap API v2 (Ultra-style order + execute). Auth: x-api-key.
export const JUP_BASE = "https://api.jup.ag/swap/v2";
const CG_BASE = "https://pro-api.coingecko.com/api/v3";
const SOLANA_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const LAMPORTS = 1e9;

export interface BuyKeys {
  jupiterKey: string;
  coingeckoKey: string;
}

export class BuyFailure extends Error {
  constructor(
    message: string,
    public code: BuyErrorCode,
    public status: number,
  ) {
    super(message);
  }
  toBody(): BuyError {
    return { error: this.message, code: this.code };
  }
}

const num = (s: unknown): number | null => {
  if (s == null || s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
};

// ---- pure helpers ----

export interface QuoteParams {
  ca: string;
  sol: number;
  lamports: string;
  taker: string | null;
}

export function parseQuoteParams(sp: URLSearchParams): QuoteParams {
  const ca = sp.get("ca") ?? "";
  if (!SOLANA_ADDR.test(ca)) throw new BuyFailure("ca must be a Solana token address", "bad_request", 400);
  if (ca === SOL_MINT) throw new BuyFailure("ca cannot be SOL itself", "bad_request", 400);
  const solRaw = sp.get("sol");
  const sol = solRaw == null || solRaw === "" ? NaN : Number(solRaw);
  if (!Number.isFinite(sol) || sol < BUY_MIN_SOL || sol > BUY_MAX_SOL) {
    throw new BuyFailure(`sol must be from ${BUY_MIN_SOL} to ${BUY_MAX_SOL}`, "bad_request", 400);
  }
  const lamports = Math.round(sol * LAMPORTS);
  if (lamports < 1) throw new BuyFailure("sol is too small", "bad_request", 400);
  const takerRaw = sp.get("taker");
  const taker = takerRaw ? takerRaw : null;
  if (taker && !SOLANA_ADDR.test(taker)) throw new BuyFailure("taker must be a Solana wallet address", "bad_request", 400);
  return { ca, sol, lamports: String(lamports), taker };
}

export interface SellParams {
  ca: string;
  amount: string; // raw token units
  taker: string | null;
}

export function parseSellParams(sp: URLSearchParams): SellParams {
  const ca = sp.get("ca") ?? "";
  if (!SOLANA_ADDR.test(ca)) throw new BuyFailure("ca must be a Solana token address", "bad_request", 400);
  if (ca === SOL_MINT) throw new BuyFailure("ca cannot be SOL itself", "bad_request", 400);
  const amount = sp.get("amount") ?? "";
  if (!/^[1-9]\d{0,29}$/.test(amount)) throw new BuyFailure("amount must be a positive whole number of raw token units", "bad_request", 400);
  const takerRaw = sp.get("taker");
  const taker = takerRaw ? takerRaw : null;
  if (taker && !SOLANA_ADDR.test(taker)) throw new BuyFailure("taker must be a Solana wallet address", "bad_request", 400);
  return { ca, amount, taker };
}

export function parseExecuteBody(body: unknown): BuyExecuteReq {
  const b = body as Partial<BuyExecuteReq> | null;
  if (!b || typeof b !== "object") throw new BuyFailure("Body must be JSON", "bad_request", 400);
  if (typeof b.requestId !== "string" || !b.requestId) {
    throw new BuyFailure("requestId is required", "bad_request", 400);
  }
  if (typeof b.signedTransaction !== "string" || !/^[A-Za-z0-9+/]+=*$/.test(b.signedTransaction)) {
    throw new BuyFailure("signedTransaction must be a base64 string", "bad_request", 400);
  }
  return { requestId: b.requestId, signedTransaction: b.signedTransaction };
}

/** Raw smallest-unit amount -> human units. */
export function toUi(raw: string, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

/** Effective USD per token on this route. */
export function priceUsdJup(inUsd: number | null, outUi: number): number | null {
  if (inUsd == null || !(inUsd > 0) || !(outUi > 0)) return null;
  return inUsd / outUi;
}

/** How much more (positive) or less (negative) this route pays per token than the market price, in percent. */
export function overMarketPct(jup: number | null, market: number | null): number | null {
  if (jup == null || market == null || !(jup > 0) || !(market > 0)) return null;
  return (jup / market - 1) * 100;
}

function errText(body: unknown): string {
  if (typeof body === "string") return body;
  const b = body as { error?: unknown; errorMessage?: unknown; message?: unknown } | null;
  const t = b?.error ?? b?.errorMessage ?? b?.message;
  return typeof t === "string" ? t : "";
}

/** Map a Jupiter error (HTTP status + parsed body) to our BuyError and HTTP status. */
export function mapJupiterError(status: number, body: unknown): { body: BuyError; status: number } {
  const msg = errText(body);
  const code = num((body as { code?: unknown } | null)?.code);
  const m = msg.toLowerCase();
  const out = (c: BuyErrorCode, s: number, text: string) => ({ body: { error: text, code: c }, status: s });

  if (/no route|could not find (any )?route|failed to get quotes|no quotes/.test(m)) {
    return out("no_route", 404, "No swap route for this token right now.");
  }
  if (code === 6001 || /slippage/.test(m)) {
    return out("slippage", 409, "Price moved past the slippage limit. Get a new quote.");
  }
  if (
    code === -1 ||
    code === -1005 ||
    code === -1006 ||
    code === -2003 ||
    /expired|blockhash|request not found|order not found|missing cached order|timed out/.test(m)
  ) {
    return out("expired", 410, "Quote expired. Get a new quote.");
  }
  if (status === 400) return out("bad_request", 400, msg || "Jupiter rejected the request");
  return out("upstream", 502, `Jupiter error ${status}${msg ? `: ${msg}` : ""}`);
}

// ---- upstream calls ----

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => "");
  try {
    return JSON.parse(text);
  } catch {
    return text.slice(0, 300);
  }
}

async function jup(key: string, path: string, post?: unknown): Promise<any> {
  const headers: Record<string, string> = { "x-api-key": key, accept: "application/json" };
  const init: RequestInit = { headers };
  if (post !== undefined) {
    headers["content-type"] = "application/json";
    init.method = "POST";
    init.body = JSON.stringify(post);
  }
  let res: Response;
  try {
    res = await fetch(JUP_BASE + path, init);
  } catch {
    throw new BuyFailure("Could not reach Jupiter", "upstream", 502);
  }
  const body = await readBody(res);
  if (!res.ok) {
    const e = mapJupiterError(res.status, body);
    throw new BuyFailure(e.body.error, e.body.code, e.status);
  }
  return body;
}

interface CgToken {
  symbol: string | null;
  decimals: number | null;
  priceUsd: number | null;
}

async function cgToken(key: string, mint: string): Promise<CgToken | null> {
  try {
    const res = await fetch(`${CG_BASE}/onchain/networks/solana/tokens/${mint}`, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
    });
    if (!res.ok) return null;
    const a = ((await res.json()) as any)?.data?.attributes ?? {};
    return { symbol: a.symbol ?? null, decimals: num(a.decimals), priceUsd: num(a.price_usd) };
  } catch {
    return null;
  }
}

// ---- handlers ----

export async function quote(sp: URLSearchParams, keys: BuyKeys, now = Date.now()): Promise<BuyQuote> {
  const p = parseQuoteParams(sp);
  const q = new URLSearchParams({ inputMint: SOL_MINT, outputMint: p.ca, amount: p.lamports });
  if (p.taker) q.set("taker", p.taker);

  const [order, tok] = await Promise.all([jup(keys.jupiterKey, `/order?${q.toString()}`), cgToken(keys.coingeckoKey, p.ca)]);

  const outAmount = String(order?.outAmount ?? "");
  const requestId = order?.requestId;
  if (!/^\d+$/.test(outAmount) || outAmount === "0" || typeof requestId !== "string") {
    const e = mapJupiterError(200, order);
    throw new BuyFailure(e.body.code === "upstream" ? "Jupiter returned no usable quote" : e.body.error, e.body.code, e.status);
  }
  if (tok?.decimals == null) {
    throw new BuyFailure("Could not read token decimals", "upstream", 502);
  }

  // USD value of the SOL going in: Jupiter's own figure, else CoinGecko's SOL price.
  let inUsd = num(order.inUsdValue);
  if (inUsd == null || inUsd <= 0) {
    const sol = await cgToken(keys.coingeckoKey, SOL_MINT);
    inUsd = sol?.priceUsd != null ? sol.priceUsd * p.sol : null;
  }

  const outUi = toUi(outAmount, tok.decimals);
  const jupPrice = priceUsdJup(inUsd, outUi);
  const tx = typeof order.transaction === "string" && order.transaction ? order.transaction : null;

  return {
    ca: p.ca,
    symbol: tok.symbol ?? "?",
    inLamports: p.lamports,
    outAmount,
    outUi,
    decimals: tok.decimals,
    priceUsdJup: jupPrice,
    priceUsdMarket: tok.priceUsd,
    overMarketPct: overMarketPct(jupPrice, tok.priceUsd),
    requestId,
    transaction: tx,
    ...(p.taker && !tx ? { txError: typeof order.errorMessage === "string" && order.errorMessage ? order.errorMessage : "Jupiter could not build a transaction for this wallet" } : {}),
    quotedAt: now,
  };
}

export async function sellQuote(sp: URLSearchParams, keys: BuyKeys, now = Date.now()): Promise<SellQuote> {
  const p = parseSellParams(sp);
  const q = new URLSearchParams({ inputMint: p.ca, outputMint: SOL_MINT, amount: p.amount });
  if (p.taker) q.set("taker", p.taker);

  const [order, tok] = await Promise.all([jup(keys.jupiterKey, `/order?${q.toString()}`), cgToken(keys.coingeckoKey, p.ca)]);

  const outLamports = String(order?.outAmount ?? "");
  const requestId = order?.requestId;
  if (!/^\d+$/.test(outLamports) || outLamports === "0" || typeof requestId !== "string") {
    const e = mapJupiterError(200, order);
    throw new BuyFailure(e.body.code === "upstream" ? "Jupiter returned no usable quote" : e.body.error, e.body.code, e.status);
  }
  if (tok?.decimals == null) throw new BuyFailure("Could not read token decimals", "upstream", 502);

  const outSol = toUi(outLamports, 9);
  let outUsd = num(order.outUsdValue);
  if (outUsd == null || outUsd <= 0) {
    const sol = await cgToken(keys.coingeckoKey, SOL_MINT);
    outUsd = sol?.priceUsd != null ? sol.priceUsd * outSol : null;
  }
  const inUi = toUi(p.amount, tok.decimals);
  const jupPrice = priceUsdJup(outUsd, inUi);
  const tx = typeof order.transaction === "string" && order.transaction ? order.transaction : null;

  return {
    ca: p.ca,
    symbol: tok.symbol ?? "?",
    inAmount: p.amount,
    inUi,
    decimals: tok.decimals,
    outLamports,
    outSol,
    outUsd,
    priceUsdJup: jupPrice,
    priceUsdMarket: tok.priceUsd,
    overMarketPct: overMarketPct(jupPrice, tok.priceUsd),
    requestId,
    transaction: tx,
    ...(p.taker && !tx ? { txError: typeof order.errorMessage === "string" && order.errorMessage ? order.errorMessage : "Jupiter could not build a transaction for this wallet" } : {}),
    quotedAt: now,
  };
}

export async function execute(body: unknown, keys: BuyKeys): Promise<BuyExecuteRes> {
  const b = parseExecuteBody(body);
  const r = await jup(keys.jupiterKey, "/execute", b);
  if (r?.status === "Success" && typeof r.signature === "string") {
    return { signature: r.signature, status: "Success" };
  }
  // Failed: expired/slippage get their own codes, the rest is tx_failed.
  const mapped = mapJupiterError(200, r);
  if (mapped.body.code === "expired" || mapped.body.code === "slippage") {
    throw new BuyFailure(mapped.body.error, mapped.body.code, mapped.status);
  }
  const msg = errText(r) || "Transaction failed";
  throw new BuyFailure(`${msg}${r?.code != null ? ` (code ${r.code})` : ""}`, "tx_failed", 422);
}
