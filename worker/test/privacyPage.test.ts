import { describe, expect, it } from "vite-plus/test";
import { privacyPageHtml } from "../src/privacyPage.ts";

describe("privacy page", () => {
  it("is a full page that names what leaves the browser", () => {
    const html = privacyPageHtml();
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("<title>Tell · Privacy policy</title>");
    expect(html).toContain("wallet's public address");
    expect(html).toContain("CoinGecko");
    expect(html).toContain("Jupiter");
    expect(html).not.toContain("<script");
  });
});
