import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Tweet } from "react-tweet/api";
import worker from "../src/index.ts";
import { clearPostCache, formatPostDate, getPost, renderPostCard, toTryPost, type TryPost } from "../src/tryPost.ts";
import cointelegraph from "./fixtures/tweet-1872655191864160599.json";
import bscn from "./fixtures/tweet-2126597211907899401.json";

const CA = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function mockX(byId: Record<string, unknown>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    expect(url.origin).toBe("https://cdn.syndication.twimg.com");
    expect(url.searchParams.get("token")).toBeTruthy();
    expect(new Headers(input instanceof Request ? input.headers : init?.headers).get("user-agent")).toMatch(/^Tell\//);
    const body = byId[url.searchParams.get("id") ?? ""];
    if (!body) return new Response("<html>nope</html>", { status: 404, headers: { "content-type": "text/html" } });
    return Response.json(body);
  });
}

function post(text: string, over: Partial<TryPost> = {}): TryPost {
  return {
    id: "1",
    url: "https://x.com/a/status/1",
    text,
    createdAt: "2026-12-13T15:04:00.000Z",
    author: { name: "A", handle: "a", avatarUrl: "https://pbs.twimg.com/a.jpg", verified: "none" },
    entities: { cashtags: [], urls: [], mentions: [], hashtags: [] },
    ...over,
  };
}

const at = (text: string, part: string): [number, number] => {
  const s = Array.from(text.slice(0, text.indexOf(part))).length;
  return [s, s + Array.from(part).length];
};

beforeEach(() => clearPostCache());
afterEach(() => vi.restoreAllMocks());

describe("toTryPost", () => {
  it("maps a recorded syndication response", () => {
    const p = toTryPost(cointelegraph as unknown as Tweet);
    expect(p.id).toBe("1872655191864160599");
    expect(p.url).toBe("https://x.com/Cointelegraph/status/1872655191864160599");
    expect(p.text).toBe("🔥 LATEST: Solana memecoin $BONK just flipped $FTM in market cap.");
    expect(p.createdAt).toBe("2024-12-27T14:46:04.000Z");
    expect(p.author).toEqual({
      name: "Cointelegraph",
      handle: "Cointelegraph",
      avatarUrl: "https://pbs.twimg.com/profile_images/1755983593925378048/kYutau0B_bigger.jpg",
      avatarShape: "square",
      verified: "business",
    });
    expect(p.entities.cashtags).toEqual([
      { text: "BONK", indices: [26, 31] },
      { text: "FTM", indices: [45, 49] },
    ]);
    const cps = Array.from(p.text);
    expect(cps.slice(26, 31).join("")).toBe("$BONK");
    expect(p.photos).toEqual([{ url: "https://pbs.twimg.com/media/Gf0B9vCWMAAh7Jm?format=jpg&name=small", width: 867, height: 270 }]);
    expect(p.counts).toEqual({ likes: 572, replies: expect.any(Number) });
  });

  it("keeps mentions, flags long posts and drops the trailing media link", () => {
    const p = toTryPost(bscn as unknown as Tweet);
    expect(p.truncated).toBe(true);
    expect(p.text).not.toContain("t.co");
    expect(p.entities.mentions.map((m) => m.handle)).toEqual(["solscanofficial", "bonk_inu", "solana", "dogwifcoin"]);
    expect(p.entities.cashtags.map((c) => c.text)).toEqual(["BONK", "SOL", "WIF"]);
    expect(p.author.verified).toBe("business");
  });

  it("decodes X's HTML entities and shifts indices after them", () => {
    const t = {
      ...(cointelegraph as object),
      text: "R&amp;D &lt;3 $WIF",
      display_text_range: [0, 18],
      entities: { symbols: [{ text: "WIF", indices: [14, 18] }] },
      mediaDetails: [],
      note_tweet: undefined,
    } as unknown as Tweet;
    const p = toTryPost(t);
    expect(p.text).toBe("R&D <3 $WIF");
    expect(p.entities.cashtags[0].indices).toEqual([7, 11]);
  });
});

describe("renderPostCard", () => {
  it("wraps cashtags after emoji using code point indices", () => {
    const html = renderPostCard(toTryPost(cointelegraph as unknown as Tweet));
    expect(html).toContain('🔥 LATEST: Solana memecoin <span class="cashtag" data-ticker="BONK">$BONK</span> just flipped <span class="cashtag" data-ticker="FTM">$FTM</span> in market cap.');
    expect(html).toContain('class="badge business"');
    expect(html).toContain('<a class="photos n1"');
  });

  it("uppercases the ticker and wraps contract addresses", () => {
    const text = `👀👀 $wif is back\nCA: ${CA} 🚀`;
    const html = renderPostCard(post(text, { entities: { cashtags: [{ text: "wif", indices: at(text, "$wif") }], urls: [], mentions: [], hashtags: [] } }));
    expect(html).toContain('👀👀 <span class="cashtag" data-ticker="WIF">$wif</span> is back<br>CA: ');
    expect(html).toContain(`<span class="ca" data-ca="${CA}">${CA}</span> 🚀`);
  });

  it("does not wrap base58-looking words that lack a digit or mixed case", () => {
    const html = renderPostCard(post("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa and 11111111111111111111111111111111"));
    expect(html).not.toContain('class="ca"');
  });

  it("wraps cashtags X did not mark as entities", () => {
    expect(renderPostCard(post("😅 buy $POPCAT, not $5"))).toContain('😅 buy <span class="cashtag" data-ticker="POPCAT">$POPCAT</span>, not $5');
  });

  it("links urls by display text and colours mentions and hashtags", () => {
    const text = "gm @toly 🌞 #solana https://t.co/abc";
    const html = renderPostCard(
      post(text, {
        entities: {
          cashtags: [],
          mentions: [{ handle: "toly", indices: at(text, "@toly") }],
          hashtags: [{ text: "solana", indices: at(text, "#solana") }],
          urls: [{ url: "https://t.co/abc", display: "dexscreener.com/solana/x…", expanded: "https://dexscreener.com/solana/xyz", indices: at(text, "https://t.co/abc") }],
        },
      }),
    );
    expect(html).toContain('<a class="mention" href="https://x.com/toly" target="_blank" rel="noopener">@toly</a> 🌞 ');
    expect(html).toContain('<a class="hashtag" href="https://x.com/hashtag/solana"');
    expect(html).toContain('<a class="link" href="https://dexscreener.com/solana/xyz" target="_blank" rel="noopener nofollow">dexscreener.com/solana/x…</a>');
  });

  it("escapes everything from the post", () => {
    const html = renderPostCard(
      post(`<script>alert(1)</script> $X"`, {
        author: { name: "<img src=x onerror=alert(1)>", handle: "a\"b", avatarUrl: "javascript:alert(1)", verified: "blue" },
      }),
    );
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain('@a&quot;b');
  });

  it("formats the date like X", () => {
    expect(formatPostDate("2026-12-13T15:04:00.000Z")).toBe("3:04 PM · Dec 13, 2026");
    expect(formatPostDate("2026-01-02T00:09:00.000Z")).toBe("12:09 AM · Jan 2, 2026");
    expect(renderPostCard(post("hi"))).toContain('<time datetime="2026-12-13T15:04:00.000Z">3:04 PM · Dec 13, 2026</time>');
  });
});

describe("getPost", () => {
  it("fetches once and serves repeats from memory", async () => {
    const spy = mockX({ "1872655191864160599": cointelegraph });
    expect((await getPost("1872655191864160599"))?.author.handle).toBe("Cointelegraph");
    expect((await getPost("1872655191864160599"))?.author.handle).toBe("Cointelegraph");
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("returns null for a missing or deleted post", async () => {
    mockX({});
    expect(await getPost("123")).toBeNull();
    vi.restoreAllMocks();
    mockX({ "124": { __typename: "TweetTombstone" } });
    expect(await getPost("124")).toBeNull();
  });
});

describe("GET /try/post", () => {
  const call = (q: string) => worker.fetch(new Request(`https://w.test/try/post${q}`), {}, {} as ExecutionContext);

  it("rejects a non-numeric id", async () => {
    const spy = vi.spyOn(globalThis, "fetch");
    for (const q of ["", "?id=", "?id=abc", "?id=12a", "?id=-1"]) expect((await call(q)).status).toBe(400);
    expect(spy).not.toHaveBeenCalled();
  });

  it("returns the post and its card", async () => {
    mockX({ "1872655191864160599": cointelegraph });
    const res = await call("?id=1872655191864160599");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { post: TryPost; html: string };
    expect(body.post.entities.cashtags).toHaveLength(2);
    expect(body.html).toContain('data-ticker="BONK"');
  });

  it("404s when X has no such post", async () => {
    mockX({});
    const res = await call("?id=999");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: expect.any(String) });
  });

  it("502s when X fails", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: "rate limited" }, { status: 429 }));
    expect((await call("?id=555")).status).toBe(502);
  });
});
