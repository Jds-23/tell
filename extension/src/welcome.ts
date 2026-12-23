// Welcome page: opens after an install or update when the user hasn't answered yet.
import { BRAND, MARK_SVG } from "../../shared/brand.ts";
import { PRIVACY_LINK, consentCard, watchConsent, wireConsent } from "./consent.ts";

const root = document.getElementById("consent")!;
wireConsent(root);

const ON = `<div class="empty consent">
  <span class="mark" aria-hidden="true">${MARK_SVG}</span>
  <h1>${BRAND.name} is on</h1>
  <p class="ask">Reload any X tabs you have open, then scroll.</p>
  <p class="fine" role="status">Posts with a token get a pill. Click one to see the check. To turn ${BRAND.name} off, click its toolbar icon and choose Turn off. ${PRIVACY_LINK}</p>
</div>`;

watchConsent((answer) => {
  root.innerHTML = answer === true ? ON : consentCard(answer);
});
