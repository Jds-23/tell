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
//                             { type: "wallet:sign", tx: base64 } -> WalletReply (signedTx base64)
export type BuyMsg =
  | { type: "buy:quote"; ca: string; sol: number; taker?: string }
  | { type: "buy:execute"; requestId: string; signedTransaction: string };

export type WalletMsg = { type: "wallet:connect" } | { type: "wallet:sign"; tx: string };

export type WalletReply =
  | { ok: true; pubkey?: string; signedTx?: string }
  | { ok: false; error: string };

/** window.postMessage envelope between content.ts (isolated world) and wallet.ts (main world). */
export const WALLET_CHANNEL = "tell-wallet";
export interface WalletEnvelope {
  channel: typeof WALLET_CHANNEL;
  dir: "req" | "res";
  id: string; // random nonce, echoed in the reply
  msg?: WalletMsg;
  reply?: WalletReply;
}
