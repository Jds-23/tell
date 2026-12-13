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
