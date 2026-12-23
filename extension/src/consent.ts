// Consent: Tell sends nothing to its API until the user turns it on. The answer is kept in
// chrome.storage.local under "autoCheck": true (on), false (off, or "Not now"), absent (not asked yet).
// The background enforces it; the welcome page and the side panel show this card.
import { BRAND, MARK_SVG } from "../../shared/brand.ts";
declare const __API__: string;

export const CONSENT_KEY = "autoCheck";
/** Error code of a request the background refused because Tell is off. */
export const OFF_CODE = "off";

export async function isOn(): Promise<boolean> {
  return (await chrome.storage.local.get(CONSENT_KEY))[CONSENT_KEY] === true;
}

/** Turning off also forgets the connected wallet and the post in the panel. */
export async function setOn(on: boolean): Promise<void> {
  await chrome.storage.local.set({ [CONSENT_KEY]: on });
  if (!on) await chrome.storage.session.remove(["wallet", "selection"]);
}

/** Call back with the current answer, then on every change. */
export function watchConsent(cb: (answer: boolean | undefined) => void) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes[CONSENT_KEY]) cb(changes[CONSENT_KEY].newValue as boolean | undefined);
  });
  chrome.storage.local.get(CONSENT_KEY).then((s) => cb(s[CONSENT_KEY] as boolean | undefined));
}

export const PRIVACY_LINK = `<a href="${__API__}/privacy" target="_blank" rel="noopener">Privacy policy</a>`;

export function consentCard(answer: boolean | undefined): string {
  return `<div class="empty consent">
  <span class="mark" aria-hidden="true">${MARK_SVG}</span>
  <h1>Turn on ${BRAND.name}?</h1>
  <p class="ask">${BRAND.name} checks posts as you scroll X.</p>
  <span class="over">What gets sent</span>
  <ul>
    <li><span><b>Posts near your screen.</b> If one has a $ticker or a Solana address, ${BRAND.name} sends that ticker or address and the post's time to its server, without a click. The server looks it up with CoinGecko.</span></li>
    <li><span><b>Your wallet, if you connect one.</b> Its public address, the amounts you pick and the swaps you sign, to show your tokens and to buy or sell. These go through CoinGecko and Jupiter.</span></li>
    <li><span><b>Not sent:</b> the post's text, its author, your X account or your private keys.</span></li>
  </ul>
  <div class="answer">
    <button type="button" class="yes" data-consent="on">Agree and turn on</button>
    <button type="button" data-consent="off">Not now</button>
  </div>
  <p class="fine" role="status">${answer === false ? `${BRAND.name} is off and sends nothing. ` : ""}You can turn it off at any time in the side panel. ${PRIVACY_LINK}</p>
</div>`;
}

/** Handle the card's buttons, and "Turn off", anywhere inside `el`. */
export function wireConsent(el: HTMLElement) {
  el.addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>("[data-consent]");
    if (b) setOn(b.dataset.consent === "on");
  });
}
