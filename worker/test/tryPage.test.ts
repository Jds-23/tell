import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import worker from "../src/index.ts";
import { addPills, demoPosts, renderTryPost, tryPageHtml } from "../src/tryPage.ts";
import { clearPostCache, renderPostCard, type TryPost } from "../src/tryPost.ts";
import { DEMO_POSTS } from "../src/try-demo/index.ts";
import cointelegraph from "./fixtures/tweet-1872655191864160599.json";

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const get = (path: string) => worker.fetch(new Request(`https://api.test${path}`), {}, ctx);
const CA = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const ID = "1872655191864160599";
const SINCE = 1735310764; // tweetTimeFromId(ID)

function mockX(byId: Record<string, unknown>, fail = false) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.origin).toBe("https://cdn.syndication.twimg.com");
    if (fail) return new Response("down", { status: 500 });
    const body = byId[url.searchParams.get("id") ?? ""];
    if (!body) return new Response("<html>nope</html>", { status: 404, headers: { "content-type": "text/html" } });
    return Response.json(body);
  });
}

function post(text: string, over: Partial<TryPost> = {}): TryPost {
  return {
    id: ID,
    url: `https://x.com/a/status/${ID}`,
    text,
    createdAt: "2024-12-27T14:46:04.000Z",
    author: { name: "A", handle: "a", avatarUrl: "https://pbs.twimg.com/a.jpg", verified: "none" },
    entities: { cashtags: [], urls: [], mentions: [], hashtags: [] },
    ...over,
  };
}

const pillsIn = (html: string) => [...html.matchAll(/<button type="button" class="ec-badge" data-kind="(\w+)" data-value="([^"]+)" data-since="(\d+)"/g)].map((m) => [m[1], m[2], Number(m[3])]);

beforeEach(() => clearPostCache());
afterEach(() => vi.restoreAllMocks());

describe("addPills", () => {
  it("puts a pill right after each checkable cashtag, once per ticker", () => {
    const { html, pills } = addPills(renderPostCard(post("$wif and $BONK and $WIF again")), SINCE);
    expect(pills).toBe(2);
    expect(pillsIn(html)).toEqual([
      ["symbol", "WIF", SINCE],
      ["symbol", "BONK", SINCE],
    ]);
    expect(html).toContain('<span class="cashtag" data-ticker="WIF">$wif</span><button type="button" class="ec-badge" data-kind="symbol" data-value="WIF"');
  });

  it("skips SOL, majors and stablecoins", () => {
    const { html, pills } = addPills(renderPostCard(post("$SOL $BTC $ETH $USDC")), SINCE);
    expect(pills).toBe(0);
    expect(html).not.toContain("ec-badge");
  });

  it("prefers the address: a post with a CA gets no cashtag pills", () => {
    const { html } = addPills(renderPostCard(post(`$BONK is ${CA} — ${CA}`)), SINCE);
    expect(pillsIn(html)).toEqual([["ca", CA, SINCE]]);
    expect(html).toContain(`<span class="ca" data-ca="${CA}">${CA}</span><button`);
  });
});

describe("renderTryPost", () => {
  it("wraps the card with data-since from the post id", () => {
    const html = renderTryPost(post("$BONK"));
    expect(html.startsWith(`<div class="try-post" data-since="${SINCE}"><article class="post"`)).toBe(true);
    expect(html).not.toContain("No Solana token");
  });

  it("notes posts with nothing to check", () => {
    expect(renderTryPost(post("gm $BTC"))).toContain('<p class="no-token">No Solana token in this post.</p>');
  });

  it("escapes post text", () => {
    const html = renderTryPost(post(`<script>alert("x")</script> $BONK`));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
  });
});

describe("demoPosts", () => {
  it("orders the saved demos: red, picker, yellow, green, picker", () => {
    const ids = demoPosts().map((p) => p.id);
    expect(ids.slice(0, 5)).toEqual(["2127050680779038921", "2131857354627195220", "2131066446184657232", "2130997205280690566", "2130276403182506182"].filter((id) => id in DEMO_POSTS));
  });

  it("puts unknown demos last and copes with none", () => {
    expect(demoPosts({ "9": post("x", { id: "9" }), "2131857354627195220": post("y", { id: "2131857354627195220" }) }).map((p) => p.id)).toEqual(["2131857354627195220", "9"]);
    const html = tryPageHtml({ nonce: "n", demos: [] });
    expect(html).toContain("Try a post that names a Solana token");
    expect(html).not.toContain("Try these posts");
  });
});

describe("GET /try", () => {
  it("serves the page with the paste form, CSP and the inline client", async () => {
    const res = await get("/try");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const csp = res.headers.get("content-security-policy")!;
    const nonce = /'nonce-(\w+)'/.exec(csp)![1];
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("https://pbs.twimg.com");
    const html = await res.text();
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<form class="paste" method="get" action="/try"');
    expect(html).toContain("Paste an x.com post link");
    expect(html).toContain(`<script nonce="${nonce}">`);
    expect(html).toContain("/try/panel?");
    expect(html).toContain("Data by CoinGecko");
  });

  it("shows the saved demos without calling X", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    const html = await (await get("/try")).text();
    for (const id of Object.keys(DEMO_POSTS)) expect(html).toContain(`data-post-id="${id}"`);
    expect(spy).not.toHaveBeenCalled();
  });

  it("explains a bad link inline", async () => {
    const res = await get(`/try?post=${encodeURIComponent('https://evil.test/"><b>x</b>')}`);
    expect(res.status).toBe(400);
    const html = await res.text();
    expect(html).toContain('role="alert"');
    expect(html).toContain("That isn&#39;t an x.com post link");
    expect(html).toContain('value="https://evil.test/&quot;&gt;&lt;b&gt;x&lt;/b&gt;"');
    expect(html).not.toContain("<b>x</b>");
  });

  it("draws the requested post on top with pills after its cashtags", async () => {
    mockX({ [ID]: cointelegraph });
    const res = await get(`/try?post=${encodeURIComponent(`https://x.com/Cointelegraph/status/${ID}?s=20`)}`);
    expect(res.status).toBe(200);
    const html = await res.text();
    const yours = html.indexOf("Your post");
    expect(yours).toBeGreaterThan(0);
    expect(html.indexOf(`data-post-id="${ID}"`)).toBeGreaterThan(yours);
    expect(html).toContain(`<div class="try-post" data-since="${SINCE}">`);
    expect(html).toContain('<span class="cashtag" data-ticker="BONK">$BONK</span><button type="button" class="ec-badge" data-kind="symbol" data-value="BONK"');
    expect(html).toContain(`value="https://x.com/Cointelegraph/status/${ID}"`);
  });

  it("says when X has no such post", async () => {
    mockX({});
    const res = await get("/try?post=123456789");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("Couldn&#39;t load this post. It may be deleted or private.");
  });

  it("says when X is down", async () => {
    mockX({}, true);
    const res = await get("/try?post=123456780");
    expect(res.status).toBe(502);
    expect(await res.text()).toContain("X didn&#39;t answer. Try again in a moment.");
  });
});
