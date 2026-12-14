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
  tabId?: number; // x.com tab the post was picked in (set by the background)
  state: State;
}

// ---- Share ----
// Side panel -> background:  { type: "share:quote", ... } -> ShareReply. The background focuses the x.com tab
//                            (or opens the post) and passes the job on.
// Background -> content:     { type: "share:compose", job } -> ShareReply, once the composer has the image or failed.
/** Quote `postUrl` with `text` and the result card (`png`, a data: URL). */
export interface ShareJob {
  postUrl: string;
  text: string;
  png: string;
}
export type ShareMsg = ({ type: "share:quote"; tabId?: number } & ShareJob) | { type: "share:compose"; job: ShareJob };
/** attached: the image is in the composer. Otherwise the user pastes it (it's on the clipboard). */
export type ShareReply = { ok: true; attached: boolean } | { ok: false; error: string };

// ---- Buy ----
// Side panel -> background:   { type: "buy:quote", ca, sol, taker? }  -> { ok, body: BuyQuote | BuyError }
//                             { type: "sell:quote", ca, amount, taker? } -> { ok, body: SellQuote | BuyError }
//                             { type: "buy:execute", requestId, signedTransaction } -> { ok, body: BuyExecuteRes | BuyError } (buys and sells)
//                             { type: "holdings", owner } -> { ok, body: HoldingsRes | BuyError }
//                             { type: "wallet:connect" } / { type: "wallet:sign", tx, taker } -> WalletReply,
//                             answered once the Tell wallet page (API /wallet, tab or popup) finishes.
// Wallet page -> background (onMessageExternal): PageMsg.
export type BuyMsg =
  | { type: "buy:quote"; ca: string; sol: number; taker?: string }
  | { type: "sell:quote"; ca: string; amount: string; taker?: string }
  | { type: "buy:execute"; requestId: string; signedTransaction: string }
  | { type: "holdings"; owner: string };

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
