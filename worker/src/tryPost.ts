// Real X posts for the /try page: fetch one from X's syndication API (via react-tweet's getTweet),
// keep only what the card needs, and draw it as light-theme HTML with hooks on every cashtag and address.
import { getTweet, type Tweet } from "react-tweet/api";
import { DEMO_POSTS } from "./try-demo/index.ts";

export type Indices = [number, number];
export type VerifiedKind = "none" | "blue" | "business" | "government";

/** A post as the /try card needs it. `text` is the visible text with HTML entities decoded;
 *  every `indices` pair counts code points (not UTF-16 units) into `text`, end exclusive. */
export interface TryPost {
  id: string;
  url: string;
  text: string;
  /** X cut a long post short; the card links to the rest. */
  truncated?: boolean;
  createdAt: string;
  author: {
    name: string;
    handle: string;
    avatarUrl: string;
    avatarShape?: "circle" | "square";
    verified: VerifiedKind;
  };
  entities: {
    cashtags: { text: string; indices: Indices }[];
    urls: { url: string; display: string; expanded: string; indices: Indices }[];
    mentions: { handle: string; indices: Indices }[];
    hashtags: { text: string; indices: Indices }[];
  };
  photos?: { url: string; width: number; height: number; alt?: string }[];
  counts?: { likes: number; replies: number };
}

const TTL_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 200;
// Cache API is a no-op on workers.dev, so keep a small per-isolate memory cache.
const mem = new Map<string, { at: number; post: TryPost | null }>();

const X_USER_AGENT = "Tell/1.0 (+https://github.com/Jds-23/exit-check)";

export const POST_ID = /^\d{1,40}$/;

/** A saved demo post, else the live post from X. Null when X has no such post (deleted, private, never existed). */
export async function getPost(id: string): Promise<TryPost | null> {
  if (!POST_ID.test(id)) return null;
  const demo = DEMO_POSTS[id];
  if (demo) return demo;
  const hit = mem.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.post;
  // X's syndication API answers 400 to requests with no User-Agent, and workerd sends none by default.
  const tweet = await getTweet(id, { headers: { "user-agent": X_USER_AGENT } });
  const post = tweet ? toTryPost(tweet) : null;
  mem.delete(id);
  if (mem.size >= MAX_ENTRIES) mem.delete(mem.keys().next().value!);
  mem.set(id, { at: Date.now(), post });
  return post;
}

/** For tests. */
export function clearPostCache() {
  mem.clear();
}

const ENTITY: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };

export function toTryPost(t: Tweet): TryPost {
  const raw = Array.from(t.text);
  let [start, end] = t.display_text_range;
  const firstMedia = t.entities?.media?.[0]?.indices[0];
  if (firstMedia !== undefined && firstMedia < end) end = firstMedia;
  end = Math.min(end, raw.length);

  // X encodes & < > as HTML entities in `text`, and its indices count the encoded form.
  // Decode while recording where each raw code point lands, so indices can follow.
  const out: string[] = [];
  const at: number[] = [];
  for (let i = start; i < end; ) {
    at[i - start] = out.length;
    const ent = raw[i] === "&" ? Object.keys(ENTITY).find((e) => raw.slice(i, i + e.length).join("") === e) : undefined;
    if (ent) {
      for (let k = 1; k < ent.length; k++) at[i - start + k] = out.length;
      out.push(ENTITY[ent]);
      i += ent.length;
    } else out.push(raw[i++]);
  }
  at[end - start] = out.length;
  const text = out.join("").trimEnd();
  const len = Array.from(text).length;

  const span = (ix: Indices): Indices | null => {
    if (ix[0] < start || ix[1] > end || ix[0] >= ix[1]) return null;
    const s = at[ix[0] - start];
    const e = Math.min(at[ix[1] - start], len);
    return s < e ? [s, e] : null;
  };
  function keep<T extends { indices: Indices }, R>(list: T[] | undefined, f: (x: T, ix: Indices) => R): R[] {
    const res: R[] = [];
    for (const x of list ?? []) {
      const ix = span(x.indices);
      if (ix) res.push(f(x, ix));
    }
    return res;
  }

  const e = t.entities;
  const u = t.user;
  const photos = (t.mediaDetails ?? [])
    .filter((m) => m.type === "photo")
    .map((m) => ({
      url: mediaUrl(m.media_url_https),
      width: m.original_info.width,
      height: m.original_info.height,
      ...("ext_alt_text" in m && m.ext_alt_text ? { alt: m.ext_alt_text } : {}),
    }));

  return {
    id: t.id_str,
    url: `https://x.com/${u.screen_name}/status/${t.id_str}`,
    text,
    ...(t.note_tweet ? { truncated: true } : {}),
    createdAt: new Date(t.created_at).toISOString(),
    author: {
      name: u.name,
      handle: u.screen_name,
      avatarUrl: u.profile_image_url_https.replace(/_normal(\.\w+)$/, "_bigger$1"),
      avatarShape: u.profile_image_shape === "Square" ? "square" : "circle",
      verified:
        u.verified_type === "Government"
          ? "government"
          : u.verified_type === "Business"
            ? "business"
            : u.is_blue_verified || u.verified
              ? "blue"
              : "none",
    },
    entities: {
      cashtags: keep(e?.symbols, (x, indices) => ({ text: x.text, indices })),
      urls: keep(e?.urls, (x, indices) => ({ url: x.url, display: x.display_url, expanded: x.expanded_url, indices })),
      mentions: keep(e?.user_mentions, (x, indices) => ({ handle: x.screen_name, indices })),
      hashtags: keep(e?.hashtags, (x, indices) => ({ text: x.text, indices })),
    },
    ...(photos.length ? { photos } : {}),
    counts: { likes: t.favorite_count ?? 0, replies: t.conversation_count ?? 0 },
  };
}

/** pbs.twimg.com/media/X.jpg → X?format=jpg&name=small, the size X itself uses in the timeline. */
function mediaUrl(src: string): string {
  const m = /^(https:\/\/pbs\.twimg\.com\/media\/[^.?]+)\.(\w+)$/.exec(src);
  return m ? `${m[1]}?format=${m[2]}&name=small` : src;
}

// ---------- card ----------

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const B58 = "1-9A-HJ-NP-Za-km-z";
/** Solana address candidates; kept only if they mix a digit, a lowercase and an uppercase letter
 *  (same rule as findTokenAddress in the extension). */
const SOLANA_ADDR = new RegExp(`(?<![${B58}])[${B58}]{32,44}(?![${B58}])`, "g");
const isAddress = (s: string) => /\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s);
/** A cashtag X did not mark as an entity (hand-written demo posts). */
const LOOSE_CASHTAG = /(?<![\w$])\$([A-Za-z][A-Za-z0-9_]{0,14})(?![\w$])/g;

const cashtag = (shown: string, ticker: string) =>
  `<span class="cashtag" data-ticker="${esc(ticker.toUpperCase())}">${esc(shown)}</span>`;

const safeHref = (u: string) => (/^https?:\/\//i.test(u) ? u : "#");

function plain(s: string): string {
  let html = "";
  let last = 0;
  const hits: { at: number; end: number; html: string }[] = [];
  for (const m of s.matchAll(SOLANA_ADDR)) {
    if (isAddress(m[0])) hits.push({ at: m.index, end: m.index + m[0].length, html: `<span class="ca" data-ca="${esc(m[0])}">${esc(m[0])}</span>` });
  }
  for (const m of s.matchAll(LOOSE_CASHTAG)) {
    if (!hits.some((h) => m.index < h.end && m.index + m[0].length > h.at))
      hits.push({ at: m.index, end: m.index + m[0].length, html: cashtag(m[0], m[1]) });
  }
  hits.sort((a, b) => a.at - b.at);
  for (const h of hits) {
    html += esc(s.slice(last, h.at)) + h.html;
    last = h.end;
  }
  return (html + esc(s.slice(last))).replace(/\n/g, "<br>");
}

/** The post text as HTML, entities linked and every cashtag and address wrapped. */
export function renderText(post: TryPost): string {
  const cps = Array.from(post.text);
  const slice = (ix: Indices) => cps.slice(ix[0], ix[1]).join("");
  const parts: { indices: Indices; html: () => string }[] = [
    ...post.entities.cashtags.map((c) => ({ indices: c.indices, html: () => cashtag(slice(c.indices), c.text) })),
    ...post.entities.mentions.map((m) => ({
      indices: m.indices,
      html: () => `<a class="mention" href="https://x.com/${encodeURIComponent(m.handle)}" target="_blank" rel="noopener">${esc(slice(m.indices))}</a>`,
    })),
    ...post.entities.hashtags.map((h) => ({
      indices: h.indices,
      html: () => `<a class="hashtag" href="https://x.com/hashtag/${encodeURIComponent(h.text)}" target="_blank" rel="noopener">${esc(slice(h.indices))}</a>`,
    })),
    ...post.entities.urls.map((u) => ({
      indices: u.indices,
      html: () => `<a class="link" href="${esc(safeHref(u.expanded || u.url))}" target="_blank" rel="noopener nofollow">${esc(u.display)}</a>`,
    })),
  ].sort((a, b) => a.indices[0] - b.indices[0]);

  let html = "";
  let pos = 0;
  for (const p of parts) {
    const [s, e] = p.indices;
    if (s < pos || e > cps.length) continue; // overlapping or out of range: leave as text
    html += plain(cps.slice(pos, s).join("")) + p.html();
    pos = e;
  }
  return html + plain(cps.slice(pos).join(""));
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "3:04 PM · Dec 13, 2026", in UTC (the worker has no reader time zone). */
export function formatPostDate(iso: string): string {
  const d = new Date(iso);
  const h = d.getUTCHours();
  const time = `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  return `${time} · ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

const compact = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K` : n.toLocaleString("en-US");

const BADGE_COLOR: Record<Exclude<VerifiedKind, "none">, string> = { blue: "#1d9bf0", business: "#e2b719", government: "#829aab" };
const BADGE_PATH =
  "M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z";

function badge(kind: VerifiedKind): string {
  if (kind === "none") return "";
  const label = kind === "blue" ? "Verified account" : `Verified ${kind} account`;
  return `<svg class="badge ${kind}" viewBox="0 0 24 24" role="img" aria-label="${label}"><path fill="${BADGE_COLOR[kind]}" d="${BADGE_PATH}"/></svg>`;
}

function photos(list: NonNullable<TryPost["photos"]>, href: string): string {
  const shown = list.slice(0, 4);
  const one = shown.length === 1 ? shown[0] : null;
  const style = one && one.width > 0 && one.height > 0 ? ` style="aspect-ratio:${one.width}/${one.height}"` : "";
  return `<a class="photos n${shown.length}" href="${esc(href)}" target="_blank" rel="noopener"${style}>${shown
    .map((p) => `<img src="${esc(safeHref(p.url))}" alt="${esc(p.alt ?? "Image")}" loading="lazy" decoding="async">`)
    .join("")}</a>`;
}

/** One post drawn like X (light theme). Scope its styles with POST_CARD_CSS. */
export function renderPostCard(post: TryPost): string {
  const a = post.author;
  const profile = `https://x.com/${encodeURIComponent(a.handle)}`;
  const counts = post.counts
    ? `<span class="counts"><span><b>${compact(post.counts.replies)}</b> replies</span><span><b>${compact(post.counts.likes)}</b> likes</span></span>`
    : "";
  return `<article class="post" data-post-id="${esc(post.id)}">
  <header>
    <a class="avatar ${a.avatarShape === "square" ? "square" : "circle"}" href="${esc(profile)}" target="_blank" rel="noopener"><img src="${esc(safeHref(a.avatarUrl))}" alt="" loading="lazy"></a>
    <a class="who" href="${esc(profile)}" target="_blank" rel="noopener"><span class="name"><span class="name-text">${esc(a.name)}</span>${badge(a.verified)}</span><span class="handle">@${esc(a.handle)}</span></a>
    <a class="x-logo" href="${esc(post.url)}" target="_blank" rel="noopener" aria-label="View on X"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg></a>
  </header>
  <div class="text" lang="und" dir="auto">${renderText(post)}${post.truncated ? ` <a class="more" href="${esc(post.url)}" target="_blank" rel="noopener">Show more</a>` : ""}</div>
  ${post.photos?.length ? photos(post.photos, post.url) : ""}
  <footer><a class="time" href="${esc(post.url)}" target="_blank" rel="noopener"><time datetime="${esc(post.createdAt)}">${esc(formatPostDate(post.createdAt))}</time></a>${counts}</footer>
</article>`;
}

/** Card styles, scoped under .post. Inherits --font/--ink/--label/--row from BRAND_VARS when the page sets them. */
export const POST_CARD_CSS = `
.post{--x-blue:#1d9bf0;--x-line:#eff3f4;--x-ink:var(--ink,#0f1419);--x-label:var(--label,#536471);
  font-family:var(--font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);color:var(--x-ink);background:var(--page,#fff);
  border:1px solid var(--x-line);border-radius:16px;padding:12px 16px;max-width:550px;box-sizing:border-box;line-height:1.3125;font-size:15px}
.post *{box-sizing:border-box}
.post a{color:inherit;text-decoration:none}
.post header{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.post .avatar{flex:none;width:40px;height:40px;overflow:hidden;border-radius:50%;background:var(--x-line)}
.post .avatar.square{border-radius:6px}
.post .avatar img{width:100%;height:100%;object-fit:cover;display:block}
.post .who{display:flex;flex-direction:column;min-width:0;flex:1}
.post .name{display:flex;align-items:center;gap:2px;font-weight:700;min-width:0}
.post .name-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.post .who:hover .name-text{text-decoration:underline}
.post .badge{flex:none;width:18px;height:18px}
.post .handle{color:var(--x-label);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.post .x-logo{flex:none;width:22px;height:22px;color:var(--x-ink);align-self:flex-start}
.post .x-logo svg{width:100%;height:100%}
.post .text{font-size:17px;line-height:1.4;white-space:normal;overflow-wrap:break-word;margin-bottom:12px}
.post .text a{color:var(--x-blue)}
.post .text a:hover{text-decoration:underline}
.post .cashtag{color:var(--x-blue);white-space:nowrap}
.post .ca{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.88em;word-break:break-all;background:var(--x-line);border-radius:4px;padding:0 3px}
.post .photos{display:grid;gap:2px;border:1px solid var(--x-line);border-radius:16px;overflow:hidden;margin-bottom:12px;aspect-ratio:16/9;max-height:510px}
.post .photos img{width:100%;height:100%;object-fit:cover;display:block;min-height:0}
.post .photos.n1{grid-template:1fr/1fr}
.post .photos.n2{grid-template:1fr/1fr 1fr}
.post .photos.n3{grid-template:1fr 1fr/1fr 1fr}
.post .photos.n3 img:first-child{grid-row:span 2}
.post .photos.n4{grid-template:1fr 1fr/1fr 1fr}
.post footer{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px;color:var(--x-label);font-size:15px;padding-top:12px;border-top:1px solid var(--x-line)}
.post .time:hover{text-decoration:underline}
.post .counts{display:flex;gap:16px}
.post .counts b{color:var(--x-ink);font-weight:700}
`;

/** GET /try/post?id=<digits> → { post, html }. `json` is the worker's JSON response helper. */
export async function tryPostRoute(
  url: URL,
  json: (body: unknown, status?: number, extra?: Record<string, string>) => Response,
): Promise<Response> {
  const id = url.searchParams.get("id") ?? "";
  if (!POST_ID.test(id)) return json({ error: "id must be the post's numeric id", code: "bad_request" }, 400);
  try {
    const post = await getPost(id);
    if (!post) return json({ error: "Post not found. It may be deleted or private.", code: "not_found" }, 404, { "cache-control": "public, max-age=60" });
    return json({ post, html: renderPostCard(post) }, 200, { "cache-control": "public, max-age=600" });
  } catch (e) {
    console.error("try post error", e instanceof Error ? e.message : "unknown");
    return json({ error: "Could not load the post from X", code: "upstream" }, 502);
  }
}
