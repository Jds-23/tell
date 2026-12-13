import { describe, expect, it } from "vite-plus/test";
import { walletPageHtml } from "../src/walletPage.ts";

describe("wallet page", () => {
  it("inlines the client script and the brand", () => {
    const html = walletPageHtml();
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain("wallet-standard:app-ready");
    expect(html).toContain('"job:get"');
    expect(html).toContain("<title>Tell · Wallet</title>");
  });
});
