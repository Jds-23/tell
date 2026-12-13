import { describe, expect, it } from "vite-plus/test";
import {
  checkableCashtags,
  findTokenAddress,
  pickToken,
  tweetIdFromUrl,
  tweetTimeFromId,
} from "../../shared/tickers.ts";

const CA = "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm";

describe("tweetIdFromUrl", () => {
  it.each([
    ["1866123456789012345", "1866123456789012345"],
    ["  1866123456789012345 ", "1866123456789012345"],
    ["https://x.com/user/status/1866123456789012345?s=20", "1866123456789012345"],
    ["https://twitter.com/user/status/1866123456789012345", "1866123456789012345"],
    ["https://www.x.com/user/status/1866123456789012345/photo/1", "1866123456789012345"],
    ["https://www.twitter.com/user/status/1866123456789012345", "1866123456789012345"],
    ["https://mobile.twitter.com/user/status/1866123456789012345", "1866123456789012345"],
    ["https://x.com/i/web/status/1866123456789012345", "1866123456789012345"],
    ["x.com/user/status/1866123456789012345", "1866123456789012345"],
    ["http://X.COM/user/status/1866123456789012345#frag", "1866123456789012345"],
  ])("%s -> %s", (input, want) => {
    expect(tweetIdFromUrl(input)).toBe(want);
  });

  it.each([
    "",
    "abc",
    "https://evil.com/user/status/1866123456789012345",
    "https://x.com.evil.com/user/status/1866123456789012345",
    "https://notx.com/user/status/1866123456789012345",
    "https://x.com/user",
    "https://x.com/user/status/abc",
    "javascript:alert(1)",
    "12345678901234567890123",
  ])("rejects %s", (input) => {
    expect(tweetIdFromUrl(input)).toBeNull();
  });
});

describe("checkableCashtags", () => {
  it("normalises, dedupes and drops majors and SOL", () => {
    expect(checkableCashtags(["$wif", "WIF", "$btc", "sol", "$Bonk", " $usdc "])).toEqual(["WIF", "BONK"]);
  });
  it("is empty for only majors", () => {
    expect(checkableCashtags(["$ETH", "$SOL"])).toEqual([]);
  });
});

describe("pickToken", () => {
  it("prefers a contract address in the text", () => {
    expect(pickToken(`ape ${CA} now $WIF`, ["$WIF"])).toEqual({ kind: "ca", value: CA });
  });
  it("falls back to the first checkable cashtag", () => {
    expect(pickToken("$BTC $SOL and $wif", ["$BTC", "$SOL", "$wif", "$bonk"])).toEqual({ kind: "symbol", value: "WIF" });
  });
  it("returns null when nothing is checkable", () => {
    expect(pickToken("gm $ETH", ["$ETH"])).toBeNull();
  });
});

describe("moved helpers", () => {
  it("findTokenAddress needs mixed case and digits", () => {
    expect(findTokenAddress(`ca: ${CA}`)).toBe(CA);
    expect(findTokenAddress("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa")).toBeNull();
  });
  it("tweetTimeFromId decodes the snowflake time", () => {
    expect(tweetTimeFromId("1866123456789012345")).toBe(1733753477);
  });
});
