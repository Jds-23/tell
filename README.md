# Tell (Exit Check)

Spot the tell before you buy. Every shill post is a bluff; Tell shows who's selling to you. A Chrome extension adds a pill to X posts that mention a Solana token. Click it and the side panel shows who has sold since the post, using CoinGecko onchain data. From the same panel you can buy the token with your own wallet through Jupiter.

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
cp .dev.vars.example .dev.vars   # fill in COINGECKO_API_KEY, JUPITER_API_KEY and (optional) SOLANA_ALCHEMY_RPC
pnpm dev                         # http://localhost:5173
pnpm test
```

Production secrets (the keys stay in the worker; the extension never sees them):

```sh
cf workers secrets update COINGECKO_API_KEY --worker exit-check-api --type secret_text --text "$COINGECKO_API_KEY"
cf workers secrets update JUPITER_API_KEY --worker exit-check-api --type secret_text --text "$JUPITER_API_KEY"
cf workers secrets update SOLANA_ALCHEMY_RPC --worker exit-check-api --type secret_text --text "$SOLANA_ALCHEMY_RPC"   # https://solana-mainnet.g.alchemy.com/v2/<key>
pnpm run deploy
```

### Buy endpoints

- `GET /buy/quote?ca=<mint>&sol=<amount>&taker=<wallet>` — Jupiter Swap v2 `/order` for SOL → token, plus "% over market" against CoinGecko's onchain price. Without `taker` you get a price but no transaction. If a transaction can't be built for the taker (e.g. not enough SOL), `txError` says why.
- `POST /buy/execute` `{ requestId, signedTransaction }` — passes the signed transaction to Jupiter `/execute` and returns `{ signature, status }`. Sells use it too.
- `GET /sell/quote?ca=<mint>&amount=<raw token units>&taker=<wallet>` — Jupiter `/order` for token → SOL, with the SOL and USD you get.
- `GET /prices?ca=<mint>,<mint>,…` — USD price of up to 30 tokens in one CoinGecko onchain call.
- `GET /balances?owner=<wallet>&ca=<mint>,<mint>,…` — raw amount the wallet holds of each token (classic SPL and Token-2022), read from Solana RPC: `SOLANA_ALCHEMY_RPC` if set, else the public RPC, which rate-limits hard.

No custody: the transaction is built for and signed by the user's wallet, and tokens land in it. The worker holds no keys or funds. No referral fee is taken.

## Extension

```sh
cd extension
bun install
EXIT_CHECK_API=https://<your-worker>.workers.dev bun build.ts   # default API: http://localhost:8787 (match your dev server)
```

Load `extension/dist` as an unpacked extension in `chrome://extensions`.

Buying: click a pill on an X post, pick 0.05 or 0.1 SOL, or type any amount in the third button (starts at 0.001; 0.001–10 SOL), then **Buy**. On a red verdict the button reads **Buy anyway** and needs "I read who's selling" ticked.

**My bags** (second tab) lists every token bought through Tell, kept in the browser (`chrome.storage.local`, per wallet): amount, price at buy, price now, profit, and what was already taken. Prices refresh every 30 s while the tab is open. Sell 25%, 50% or All; it is a Jupiter swap back to SOL, signed the same way as a buy. Amounts come from the wallet itself (`/balances`): if it holds less than Tell bought (sold or moved elsewhere), the bag shrinks with its cost so the entry price stays, and sells use the real amount; if it holds none, the bag offers **Remove**; if it holds more, profit counts only Tell's part. A lower balance within 60 s of a trade is ignored while the RPC catches up. If the balance can't be read, the bag shows what Tell bought and says so.

Wallets only inject into web pages, not extension pages, so wallet steps happen on the Tell wallet page the worker serves at `/wallet`:

- **Connect wallet** / **Switch** opens it in a new tab. It lists every Solana wallet in the browser; pick one and approve. A wallet that isn't set up says so on its row, and you can pick another.
- **Buy** opens it in a small popup that asks the wallet you connected to sign. The popup closes itself once signed.

The page reports back through `externally_connectable`, which `build.ts` limits to the API origin it was built with, so rebuild the extension whenever the API URL changes.

### Dev fixture

`extension/dev/fixture.html` fakes X's DOM, the Chrome APIs, a stub wallet and the `/buy/*` responses, so the whole flow runs without logging in or spending SOL:

```sh
cd extension && bun build.ts && python3 -m http.server 5500
# open http://localhost:5500/dev/fixture.html?mockcheck=1
```
