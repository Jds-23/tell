// Side panel: shows the post selected on x.com (stored by the background in storage.session).
import { BRAND, MARK_SVG } from "../../shared/brand.ts";
import { renderAmbiguous, renderError, renderLoading, renderPanel } from "../../shared/panel.ts";
import { initBags, showBags } from "./bags.ts";
import { BUY_SLOT, initBuy, syncBuy } from "./buy.ts";
import { PRIVACY_LINK, consentCard, watchConsent, wireConsent } from "./consent.ts";
import type { Selection } from "./messages.ts";
import { share, shareSlot } from "./sharePanel.ts";

const root = document.getElementById("root")!;
const context = document.getElementById("context")!;
initBuy(root);

// ---- Tabs: the check for the selected post, or "My bags" ----
const bagsEl = document.getElementById("bags")!;
const tabs = document.getElementById("tabs")!;
initBags(bagsEl);

function showTab(tab: "check" | "bags") {
  for (const b of tabs.querySelectorAll<HTMLButtonElement>("[data-tab]")) b.setAttribute("aria-selected", String(b.dataset.tab === tab));
  const bagsOn = tab === "bags";
  bagsEl.hidden = !bagsOn;
  root.hidden = bagsOn;
  context.hidden = bagsOn;
  showBags(bagsOn);
}
tabs.addEventListener("click", (ev) => {
  const t = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-tab]");
  if (t) showTab(t.dataset.tab as "check" | "bags");
});

// ---- Consent: the panel asks first, and shows the rest once Tell is on ----
const consentEl = document.getElementById("consent")!;
const app = document.getElementById("app")!;
const foot = document.getElementById("foot")!;
foot.innerHTML = `${BRAND.name} checks posts automatically. <button type="button" data-consent="off">Turn off</button> ${PRIVACY_LINK}`;
wireConsent(consentEl);
wireConsent(foot);
watchConsent((answer) => {
  const on = answer === true;
  if (!on) showTab("check"); // stops re-reading holdings
  consentEl.innerHTML = on ? "" : consentCard(answer);
  consentEl.hidden = on;
  app.hidden = !on;
});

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
  shown = sel;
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
        : renderPanel(s.data, BUY_SLOT + shareSlot(sel))
      : s.status === "error"
        ? renderError(s.msg)
        : renderLoading();
  syncBuy(sel);
}

let shown: Selection | undefined;

/** A token tapped in the "Which one?" list: check it by address for the same post. */
function pick(ca: string) {
  if (!shown) return;
  const target = { kind: "ca" as const, value: ca };
  const base = { key: `ca:${ca}|${shown.since}`, target, since: shown.since, postUrl: shown.postUrl, tabId: shown.tabId };
  chrome.storage.session.set({ selection: { ...base, state: { status: "loading" } } satisfies Selection });
  chrome.runtime.sendMessage({ type: "check", ca, since: shown.since }, (res: { ok: boolean; body: any } | undefined) => {
    const state: Selection["state"] =
      res?.ok && res.body?.verdict
        ? { status: "ok", data: res.body }
        : { status: "error", msg: res?.body?.error ?? chrome.runtime.lastError?.message ?? "Something went wrong." };
    if (shown?.key === base.key) chrome.storage.session.set({ selection: { ...base, state } satisfies Selection });
  });
}

root.addEventListener("click", (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>("[data-pick-ca]");
  if (b?.dataset.pickCa) pick(b.dataset.pickCa);
  if ((ev.target as HTMLElement).closest("[data-share]") && shown) share(shown, () => render(shown));
});

chrome.storage.session.get("selection").then(({ selection }) => render(selection as Selection | undefined));
chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.selection) {
    const next = changes.selection.newValue as Selection | undefined;
    if (next?.key !== shown?.key) showTab("check");
    render(next);
  }
});
