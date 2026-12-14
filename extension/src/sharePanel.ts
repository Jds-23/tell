// Side panel "Share on X" button: draws the result card, copies it, and asks the x.com tab to open a
// quote of the post with the card attached. State is kept per selection key because the panel
// re-renders on every storage change.
import { drawShareCard, shareText } from "../../shared/shareCard.ts";
import type { CheckResult } from "../../shared/types.ts";
import type { Selection, ShareMsg, ShareReply } from "./messages.ts";

type Phase = { s: "idle" } | { s: "busy" } | { s: "done"; note: string } | { s: "error"; note: string };
const phases = new Map<string, Phase>();
const PASTE = navigator.platform.toLowerCase().includes("mac") ? "⌘V" : "Ctrl+V";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Button markup for a finished check of a post; "" when there is nothing to quote. */
export function shareSlot(sel: Selection): string {
  if (!sel.postUrl || sel.state.status !== "ok" || sel.state.data.kind === "ambiguous") return "";
  const p = phases.get(sel.key) ?? { s: "idle" };
  const label = p.s === "busy" ? "Opening X…" : p.s === "idle" ? "Share result on X" : "Share again";
  const note = p.s === "done" || p.s === "error" ? `<p class="share-note" data-s="${p.s}">${esc(p.note)}</p>` : "";
  return `<section class="share"><button type="button" data-share${p.s === "busy" ? " disabled" : ""}>${label}</button>${note}</section>`;
}

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/** Click on the share button. Must stay synchronous up to clipboard.write so the click still counts as a gesture. */
export function share(sel: Selection, rerender: () => void) {
  if (!sel.postUrl || sel.state.status !== "ok" || sel.state.data.kind === "ambiguous") return;
  const r = sel.state.data as CheckResult;
  const key = sel.key;
  const set = (p: Phase) => (phases.set(key, p), rerender());
  set({ s: "busy" });

  const png = drawShareCard(r);
  // The fallback: the card on the clipboard, ready to paste into any composer.
  const copied = navigator.clipboard.write([new ClipboardItem({ "image/png": png })]).then(
    () => true,
    () => false,
  );
  const msg = async (): Promise<ShareMsg> => ({ type: "share:quote", tabId: sel.tabId, postUrl: sel.postUrl!, text: shareText(r), png: await blobToDataUrl(await png) });

  msg()
    .then((m) => new Promise<ShareReply>((resolve) => chrome.runtime.sendMessage(m, (res?: ShareReply) => resolve(res ?? { ok: false, error: chrome.runtime.lastError?.message ?? "No reply" }))))
    .catch((e): ShareReply => ({ ok: false, error: String(e?.message ?? e) }))
    .then(async (res) => {
      const onClip = await copied;
      if (res.ok && res.attached) set({ s: "done", note: "Opened in X with the image. Check it, then post." });
      else if (res.ok) set({ s: "done", note: onClip ? `Opened in X. The image is copied: press ${PASTE} in the post box.` : "Opened in X, but the image couldn't be attached." });
      else set({ s: "error", note: onClip ? `Couldn't open the quote (${res.error}). The image is copied: quote the post on X and press ${PASTE}.` : `Couldn't share: ${res.error}` });
    });
}
