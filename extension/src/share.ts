// Content script half of "Share result on X": opens X's own Quote composer for the post, types the text and
// attaches the result card. Never presses Post. When the post isn't on this page it navigates there and finishes
// after the load (job kept in storage.local). When X's Quote menu can't be found it falls back to X's
// intent composer with the post link. Whatever fails, the card is on the clipboard and a toast says to paste it.
import { BRAND, TOKENS } from "../../shared/brand.ts";
import type { ShareJob, ShareReply } from "./messages.ts";

/** A job waiting for a page load. stage: "post" -> quote from the post page, "intent" -> intent composer. */
interface Pending extends ShareJob {
  at: number;
  stage: "post" | "intent";
}
const PENDING_KEY = "shareJob";
const PENDING_TTL_MS = 60_000;

/** What compose() answers: a reply now, or `pending` when the page is about to navigate and finish later. */
export type ComposeReply = ShareReply | { pending: true };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(get: () => T | null | undefined, ms: number): Promise<T | null> {
  const end = Date.now() + ms;
  for (;;) {
    const v = get();
    if (v) return v;
    if (Date.now() > end) return null;
    await sleep(100);
  }
}

const statusId = (url: string) => url.match(/\/status\/(\d{15,20})/)?.[1] ?? null;

/** The post's own <article> on this page (its timestamp links to it), not one that only quotes it. */
function findArticle(postUrl: string): HTMLElement | null {
  const id = statusId(postUrl);
  if (!id) return null;
  for (const a of document.querySelectorAll<HTMLAnchorElement>(`article a[href*="/status/${id}"]`)) {
    if (!new RegExp(`/status/${id}$`).test(a.getAttribute("href") ?? "") || !a.querySelector("time")) continue;
    return a.closest("article");
  }
  return null;
}

function pngFile(dataUrl: string): File {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], "tell-check.png", { type: "image/png" });
}

/** The open composer's text box, in the modal if there is one. */
const editor = () =>
  document.querySelector<HTMLElement>('[role="dialog"] [data-testid="tweetTextarea_0"]') ??
  document.querySelector<HTMLElement>('[data-testid="tweetTextarea_0"]');

const composerRoot = (ed: HTMLElement) => ed.closest<HTMLElement>('[role="dialog"]') ?? document;

const hasAttachment = (scope: ParentNode) => !!scope.querySelector('[data-testid="attachments"] img, [data-testid="attachments"] [style*="blob:"]');

/** Puts the card in the composer: through X's file input, else as a paste. true once X shows it. */
async function attach(ed: HTMLElement, png: string): Promise<boolean> {
  const scope = composerRoot(ed);
  const files = () => {
    const dt = new DataTransfer();
    dt.items.add(pngFile(png));
    return dt;
  };
  const input = scope.querySelector<HTMLInputElement>('input[data-testid="fileInput"], input[type="file"]');
  if (input) {
    input.files = files().files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
    if (await waitFor(() => hasAttachment(scope), 4000)) return true;
  }
  ed.focus();
  ed.dispatchEvent(new ClipboardEvent("paste", { clipboardData: files(), bubbles: true, cancelable: true }));
  return !!(await waitFor(() => hasAttachment(scope), 3000));
}

function typeText(ed: HTMLElement, text: string) {
  ed.focus();
  // X's editor (Draft.js) follows insertText; one line at a time keeps the line breaks.
  text.split("\n").forEach((line, i) => {
    if (i) document.execCommand("insertParagraph");
    if (line) document.execCommand("insertText", false, line);
  });
}

async function finish(ed: HTMLElement, job: ShareJob, withText: boolean): Promise<ShareReply> {
  if (withText) typeText(ed, job.text);
  const attached = await attach(ed, job.png);
  if (!attached) toast();
  return { ok: true, attached };
}

function intentUrl(job: ShareJob): string {
  return `https://x.com/intent/post?${new URLSearchParams({ text: job.text, url: job.postUrl })}`;
}

async function goTo(url: string, job: ShareJob, stage: Pending["stage"]): Promise<ComposeReply> {
  const pending: Pending = { ...job, at: Date.now(), stage };
  await chrome.storage.local.set({ [PENDING_KEY]: pending });
  setTimeout(() => location.assign(url), 50); // after the reply goes out
  return { pending: true };
}

/** Opens the Quote composer for job.postUrl here, or navigates to where it can. */
export async function compose(job: ShareJob): Promise<ComposeReply> {
  const article = findArticle(job.postUrl);
  if (!article) return goTo(job.postUrl, job, "post");
  return quoteFrom(article, job);
}

async function quoteFrom(article: HTMLElement, job: ShareJob): Promise<ComposeReply> {
  article.scrollIntoView({ block: "center" });
  const rt = article.querySelector<HTMLElement>('[data-testid="retweet"], [data-testid="unretweet"]');
  rt?.click();
  const quote = rt
    ? await waitFor(
        () =>
          document.querySelector<HTMLElement>('[role="menu"] a[href*="/compose/post"], [role="menuitem"][href*="/compose/post"]'),
        3000,
      )
    : null;
  if (!quote) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); // close a half-open menu
    return goTo(intentUrl(job), job, "intent");
  }
  quote.click();
  const ed = await waitFor(editor, 5000);
  if (!ed) {
    toast();
    return { ok: false, error: "X's quote box didn't open" };
  }
  return finish(ed, job, true);
}

/** On page load: finish a share that navigated here. Replies to the background with share:done. */
export async function resumePending() {
  const { [PENDING_KEY]: p } = (await chrome.storage.local.get(PENDING_KEY)) as { [PENDING_KEY]?: Pending };
  if (!p) return;
  if (Date.now() - p.at > PENDING_TTL_MS) return void chrome.storage.local.remove(PENDING_KEY);
  const here = p.stage === "intent" ? /^\/(intent|compose)\/(post|tweet)/.test(location.pathname) : statusId(location.href) === statusId(p.postUrl);
  if (!here) return;
  await chrome.storage.local.remove(PENDING_KEY);
  const job: ShareJob = { postUrl: p.postUrl, text: p.text, png: p.png };
  let reply: ShareReply;
  if (p.stage === "intent") {
    const ed = await waitFor(editor, 8000);
    reply = ed ? await finish(ed, job, false) : { ok: false, error: "X's post box didn't open" };
    if (!ed) toast();
  } else {
    const article = await waitFor(() => findArticle(p.postUrl), 8000);
    const r = article ? await quoteFrom(article, job) : await goTo(intentUrl(job), job, "intent");
    if ("pending" in r) return; // went on to the intent composer; that load replies
    reply = r;
  }
  chrome.runtime.sendMessage({ type: "share:done", reply });
}

// ---- Toast: the paste fallback ----
function toast() {
  const mac = navigator.platform.toLowerCase().includes("mac");
  document.getElementById("tell-share-toast")?.remove();
  const el = document.createElement("div");
  el.id = "tell-share-toast";
  el.setAttribute("role", "status");
  el.textContent = `${BRAND.name}: the result image is copied. Press ${mac ? "⌘V" : "Ctrl+V"} in the post box to add it.`;
  el.style.cssText = `position:fixed;left:50%;bottom:28px;translate:-50% 0;z-index:2147483647;max-width:min(520px,90vw);
    padding:12px 18px;border-radius:20px;background:${TOKENS.ink};color:${TOKENS.onInk};box-shadow:0 0 0 1px rgba(255,255,255,.18),0 8px 24px rgba(0,0,0,.3);
    font-family:inherit;font-size:15px;line-height:20px;font-weight:600`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 9000);
}
