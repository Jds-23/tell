// Side panel: shows the post selected on x.com (stored by the background in storage.session).
import { BRAND, MARK_SVG } from "../../shared/brand.ts";
import { renderAmbiguous, renderError, renderLoading, renderPanel } from "../../shared/panel.ts";
import { BUY_SLOT, initBuy, syncBuy } from "./buy.ts";
import type { Selection } from "./messages.ts";

const root = document.getElementById("root")!;
const context = document.getElementById("context")!;
initBuy(root);

const EMPTY = `<div class="empty">
  <span class="mark" aria-hidden="true">${MARK_SVG}</span>
  <h1>${BRAND.name}</h1>
  <p class="ask">${BRAND.tagline}</p>
  <span class="over">How it works</span>
  <ol>
    <li><span class="rk">1</span><span>Scroll X. Posts about a Solana token get a coloured pill.</span></li>
    <li><span class="rk">2</span><span>Click a pill to see the check here.</span></li>
    <li><span class="rk">3</span><span>With this panel open, hover any pill to switch to it.</span></li>
  </ol>
</div>`;

function render(sel: Selection | undefined) {
  if (!sel) {
    context.innerHTML = "";
    root.innerHTML = EMPTY;
    syncBuy(undefined);
    return;
  }
  const what = sel.target.kind === "ca" ? `${sel.target.value.slice(0, 4)}…${sel.target.value.slice(-4)}` : `$${sel.target.value}`;
  context.innerHTML = sel.postUrl
    ? `Checking <b>${what}</b> from <a href="${sel.postUrl}" target="_blank" rel="noopener">this post</a>`
    : `Checking <b>${what}</b>`;
  const s = sel.state;
  root.innerHTML =
    s.status === "ok"
      ? s.data.kind === "ambiguous"
        ? renderAmbiguous(s.data)
        : renderPanel(s.data, BUY_SLOT)
      : s.status === "error"
        ? renderError(s.msg)
        : renderLoading();
  syncBuy(sel);
}

chrome.storage.session.get("selection").then(({ selection }) => render(selection as Selection | undefined));
chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.selection) render(changes.selection.newValue as Selection | undefined);
});
