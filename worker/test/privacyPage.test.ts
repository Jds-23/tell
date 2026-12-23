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

  it("says checks run automatically as posts come near the screen", () => {
    const html = privacyPageHtml();
    expect(html).toContain("When a post with a $ticker or Solana address comes near your screen:");
    expect(html).toContain("automatically, without a click");
    expect(html).not.toContain("When you click a token in a post");
    expect(html).not.toContain("Your browsing history");
    expect(html).toContain("including the Limited Use requirements");
  });

  it("says 0.4.0 asks first and can be turned off", () => {
    const html = privacyPageHtml();
    expect(html).toContain("From version 0.4.0, Tell asks before it sends anything");
    expect(html).toContain("turn it off at any time");
  });

  it("covers My bags, sharing and who data is passed to", () => {
    const html = privacyPageHtml();
    expect(html).toContain("When you open My bags with a wallet connected:");
    expect(html).toContain("your wallet's public address for My bags");
    expect(html).toContain('Only after you press "Share result on X"');
    expect(html).toContain("It never presses Post");
    expect(html).not.toContain("sell or transfer");
    expect(html).toContain("Last updated 2026-12-23");
  });
});
