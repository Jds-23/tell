# Tell (Exit Check)

See who's selling to you before you tap buy. A Chrome extension adds a pill to X posts that mention a Solana token. Click it and the side panel shows who has sold since the post, using CoinGecko onchain data. From the same panel you can buy the token with your own wallet through Jupiter.

- `worker/` — Cloudflare Worker API: `GET /check`, `GET /buy/quote`, `POST /buy/execute`.
- `extension/` — MV3 Chrome extension (content script on x.com, side panel, Phantom bridge).
- `shared/` — types and rendering shared by both.

## Requirements

- Node 22+, pnpm, Bun.
- A CoinGecko Pro API key (onchain endpoints).
- A Jupiter API key from [portal.jup.ag](https://portal.jup.ag).
- To buy: Chrome with the Phantom extension and a Solana wallet holding about **0.05 SOL** (the smallest preset plus fees).

## Worker

```sh
cd worker
pnpm install
cp .dev.vars.example .dev.vars   # fill in COINGECKO_API_KEY and JUPITER_API_KEY
pnpm dev                         # http://localhost:8787
pnpm test
```

Production secrets (the keys stay in the worker; the extension never sees them):

```sh
cf workers secrets update COINGECKO_API_KEY --worker exit-check-api --type secret_text --text "$COINGECKO_API_KEY"
cf workers secrets update JUPITER_API_KEY --worker exit-check-api --type secret_text --text "$JUPITER_API_KEY"
pnpm run deploy
```

### Buy endpoints

- `GET /buy/quote?ca=<mint>&sol=<amount>&taker=<wallet>` — Jupiter Swap v2 `/order` for SOL → token, plus "% over market" against CoinGecko's onchain price. Without `taker` you get a price but no transaction. If a transaction can't be built for the taker (e.g. not enough SOL), `txError` says why.
- `POST /buy/execute` `{ requestId, signedTransaction }` — passes the signed transaction to Jupiter `/execute` and returns `{ signature, status }`.

No custody: the transaction is built for and signed by the user's wallet, and tokens land in it. The worker holds no keys or funds. No referral fee is taken.

## Extension

```sh
cd extension
bun install
EXIT_CHECK_API=https://<your-worker>.workers.dev bun build.ts   # default API: http://localhost:8787
```

Load `extension/dist` as an unpacked extension in `chrome://extensions`.

Buying: click a pill on an X post, pick 0.05 / 0.1 / 0.25 SOL, **Connect wallet** (approve in Phantom), then **Buy** and approve. On a red verdict the button reads **Buy anyway** and needs "I read who's selling" ticked. Phantom only injects into web pages, so the side panel talks to it through a script running on the open X tab — keep an X tab open.

### Dev fixture

`extension/dev/fixture.html` fakes X's DOM, the Chrome APIs, a stub wallet and the `/buy/*` responses, so the whole flow runs without logging in or spending SOL:

```sh
cd extension && bun build.ts && python3 -m http.server 5500
# open http://localhost:5500/dev/fixture.html?mockcheck=1
```
