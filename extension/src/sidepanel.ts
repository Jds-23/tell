// Side panel: shows the post selected on x.com (stored by the background in storage.session).
import { renderAmbiguous, renderError, renderLoading, renderPanel } from "../../shared/panel.ts";
import type { Selection } from "./messages.ts";

const root = document.getElementById("root")!;
const context = document.getElementById("context")!;

const EMPTY = `<div class="empty">
  <h2>Exit Check</h2>
  <p>See who's selling to you before you tap buy.</p>
  <ol>
    <li>Scroll X. Posts about a Solana token get a coloured pill.</li>
    <li>Click a pill to see the check here.</li>
    <li>With this panel open, hover any pill to switch to it.</li>
  </ol>
</div>`;

function render(sel: Selection | undefined) {
  if (!sel) {
    context.innerHTML = "";
    root.innerHTML = EMPTY;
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
        : renderPanel(s.data)
      : s.status === "error"
        ? renderError(s.msg)
        : renderLoading();
}

chrome.storage.session.get("selection").then(({ selection }) => render(selection as Selection | undefined));
chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.selection) render(changes.selection.newValue as Selection | undefined);
});
