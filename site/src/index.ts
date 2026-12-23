// Tell's public site: the landing page at /, with /try and /privacy forwarded to the API worker (which holds the keys and the policy text).
import { env } from "cloudflare:workers";
import { landingHtml } from "./landing.ts";

export default {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/try" || url.pathname.startsWith("/try/") || url.pathname === "/privacy") return env.API.fetch(req);
    if (url.pathname === "/tell-extension.zip") {
      // Stored as .bin because the build drops .zip assets.
      const file = await env.ASSETS.fetch(new URL("/tell-extension.bin", url));
      if (!file.ok) return new Response("Not found", { status: 404 });
      return new Response(file.body, {
        headers: {
          "content-type": "application/zip",
          "content-disposition": 'attachment; filename="tell-extension.zip"',
          "cache-control": "public, max-age=300",
        },
      });
    }
    if (url.pathname === "/") {
      return new Response(landingHtml(), {
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "public, max-age=300",
          "content-security-policy": "default-src 'self'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        },
      });
    }
    return new Response("Not found", { status: 404 });
  },
};
