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
//                             { type: "buy:execute", requestId, signedTransaction } -> { ok, body: BuyExecuteRes | BuyError }
// Side panel -> background -> content script (active x.com tab) -> main-world wallet.ts (window.postMessage):
//                             { type: "wallet:connect" }          -> WalletReply (pubkey)
//                             { type: "wallet:sign", tx: base64, taker } -> WalletReply (signedTx base64)
//                             { type: "wallet:list" } -> { wallets }, { type: "wallet:disconnect" }
// wallet.ts -> content -> background: { type: "wallet:changed", pubkey, name } when the active account changes.
export type BuyMsg =
  | { type: "buy:quote"; ca: string; sol: number; taker?: string }
  | { type: "buy:execute"; requestId: string; signedTransaction: string };

export type WalletMsg =
  | { type: "wallet:list" } // wallets on the page that can sign Solana mainnet transactions
  | { type: "wallet:connect"; name?: string } // name: switch to this wallet
  | { type: "wallet:disconnect" }
  | { type: "wallet:sign"; tx: string; taker?: string }; // taker: account the tx was built for

export type WalletReply =
  | { ok: true; pubkey?: string; signedTx?: string; name?: string; wallets?: string[] }
  // account_changed: the wallet's active account isn't `taker`; pubkey is the one it has now.
  | { ok: false; error: string; code?: "account_changed"; pubkey?: string };

/** Content script -> background when the wallet's active account changes (or it disconnects). */
export interface WalletChanged {
  type: "wallet:changed";
  pubkey: string | null;
  name: string | null;
}

export const WALLET_TYPES = new Set(["wallet:list", "wallet:connect", "wallet:disconnect", "wallet:sign"]);

/** window.postMessage envelope between content.ts (isolated world) and wallet.ts (main world). */
export const WALLET_CHANNEL = "tell-wallet";
export interface WalletEnvelope {
  channel: typeof WALLET_CHANNEL;
  dir: "req" | "res" | "evt"; // evt: unsolicited account change, reply carries the new pubkey
  id: string; // random nonce, echoed in the reply
  msg?: WalletMsg;
  reply?: WalletReply;
}
