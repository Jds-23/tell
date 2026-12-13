// Messages between the content script, background and side panel.
import type { CheckResponse } from "../../shared/types.ts";

/** What a post is checked by: its token address, or failing that its first Solana-looking $TICKER. */
export type Target = { kind: "ca"; value: string } | { kind: "symbol"; value: string };

export type State = { status: "loading" } | { status: "ok"; data: CheckResponse } | { status: "error"; msg: string };

/** The post shown in the side panel. Stored in chrome.storage.session under "selection". */
export interface Selection {
  key: string;
  target: Target;
  since: number;
  postUrl: string | null;
  state: State;
}

// ---- Buy ----
// Side panel -> background:   { type: "buy:quote", ca, sol, taker? }  -> { ok, body: BuyQuote | BuyError }
//                             { type: "sell:quote", ca, amount, taker? } -> { ok, body: SellQuote | BuyError }
//                             { type: "buy:execute", requestId, signedTransaction } -> { ok, body: BuyExecuteRes | BuyError } (buys and sells)
//                             { type: "prices", cas } -> { ok, body: { prices, asOf } | BuyError }
//                             { type: "balances", owner, cas } -> { ok, body: { balances, asOf } | BuyError }
//                             { type: "wallet:connect" } / { type: "wallet:sign", tx, taker } -> WalletReply,
//                             answered once the Tell wallet page (API /wallet, tab or popup) finishes.
// Wallet page -> background (onMessageExternal): PageMsg.
export type BuyMsg =
  | { type: "buy:quote"; ca: string; sol: number; taker?: string }
  | { type: "sell:quote"; ca: string; amount: string; taker?: string }
  | { type: "buy:execute"; requestId: string; signedTransaction: string }
  | { type: "prices"; cas: string[] }
  | { type: "balances"; owner: string; cas: string[] };

export type WalletMsg = { type: "wallet:connect" } | { type: "wallet:sign"; tx: string; taker?: string }; // taker: account the tx pays from

export type WalletReply =
  | { ok: true; pubkey?: string; signedTx?: string; name?: string }
  // account_changed: the wallet's active account isn't `taker`; pubkey is the one it has now.
  | { ok: false; error: string; code?: "account_changed"; pubkey?: string; name?: string };

/** What the wallet page is asked to do. name: wallet used last time. */
export interface WalletJob {
  kind: "connect" | "sign";
  tx?: string;
  taker?: string;
  name?: string;
}

export type PageMsg = { type: "job:get"; job: string } | { type: "job:done"; job: string; reply: WalletReply };
