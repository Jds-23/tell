# Running Tell

Setup, deploy and API details. The overview is in the [README](../README.md).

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
pnpm dev                         # http://localhost:5173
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
- `POST /buy/execute` `{ requestId, signedTransaction }` — passes the signed transaction to Jupiter `/execute` and returns `{ signature, status }`. Sells use it too.
- `GET /sell/quote?ca=<mint>&amount=<raw token units>&taker=<wallet>` — Jupiter `/order` for token → SOL, with the SOL and USD you get.
- `GET /holdings?owner=<wallet>` — every token the wallet holds, with price and value (CoinGecko `/onchain/wallets/{address}/balances`), joined with its average buy price and unrealised/realised profit (CoinGecko `/onchain/wallets/{address}/pnl`). Native SOL comes back on its own. If PnL fails, holdings still come back with `pnl: false`.

No custody: the transaction is built for and signed by the user's wallet, and tokens land in it. The worker holds no keys or funds. No referral fee is taken.

### /try

- `GET /try[?post=<x.com link or id>]` — the page. Saved demo posts (`worker/src/try-demo/`) first, then any pasted post. Post data comes from X's public embed data (`react-tweet/api` `getTweet`), cached for 10 minutes.
- `GET /try/post?id=` — a post and its card HTML.
- `GET /try/panel?ca=|symbol=&since=` — the check panel as HTML, for the drawer.

Only the post's content is saved for demo posts. Every check is live.

## Site

```sh
cd site
pnpm install
pnpm dev
pnpm run deploy        # deploy the API worker first when /try changed
```

The extension download is `site/public/tell-extension.bin`, served as `/tell-extension.zip` (the build drops `.zip` files). Rebuild it after extension changes:

```sh
cd extension
EXIT_CHECK_API=https://exit-check-api.joydeepsingha68.workers.dev bun build.ts
rm -f ../site/public/tell-extension.bin && (cd dist && zip -qrX ../../site/public/tell-extension.bin . -x '.*')
```

## Extension

```sh
cd extension
bun install
EXIT_CHECK_API=https://<your-worker>.workers.dev bun build.ts   # default API: http://localhost:8787 (match your dev server)
```

Load `extension/dist` as an unpacked extension in `chrome://extensions`.

**Consent:** a welcome page opens on install or update and asks to turn Tell on; the side panel asks too. Until the user agrees, the background refuses checks, quotes, holdings and wallet requests. The answer is `autoCheck` in `chrome.storage.local`; **Turn off** is at the bottom of the panel.

Buying: click a pill on an X post, pick 0.05 or 0.1 SOL, or type any amount in the third button (starts at 0.001; 0.001–10 SOL), then **Buy**. On a red verdict the button reads **Buy anyway** and needs "I read who's selling" ticked.

**My bags** (second tab) shows what the connected wallet holds, from CoinGecko (`/holdings`): every token, bought through Tell or anywhere else, with amount, average buy price, price now, worth, profit, and profit already taken. It re-reads every 30 s while the tab is open, and a few seconds after a trade (CoinGecko can take a moment to see one). Tokens with no buys on record (received by transfer or airdrop) show no profit. **Hide balances under $0.01** (on by default, remembered) hides dust and tokens with no price, which are mostly spam airdrops. Sell 25%, 50% or All; it is a Jupiter swap back to SOL, signed the same way as a buy.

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

Tell starts turned on in the fixture; add `&consent=ask` to see the consent screen.

Posts with a status link get a fake Repost button; **Share result on X** in the panel then runs the real quote flow against a fake composer (`window.shareLog` has the messages).
