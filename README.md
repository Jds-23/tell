![Tell](docs/assets/readme-header.png)

**Spot the tell before you buy.** Every shill post is a bluff, and Tell shows who's selling to you. A Chrome extension puts a pill on X posts that mention a Solana token. Click it and a side panel shows, from CoinGecko onchain data, who has sold since the post and how many of the people who bought since are losing money. If you still want the token, you can buy it from the same panel with your own wallet, through Jupiter.

🎥 Demo video: *coming soon* · 🌐 Live: [tell.joydeepsingha68.workers.dev](https://tell.joydeepsingha68.workers.dev) (try it without installing at [`/try`](https://tell.joydeepsingha68.workers.dev/try)) · 🧩 Extension: [`tell-extension.zip`](https://tell.joydeepsingha68.workers.dev/tell-extension.zip)

Built for the Long Tail hackathon (CoinGecko × Superteam), Consumer track.

## Problem

Since Nov 10, the fomo app lets anyone buy a Solana token by tapping a $cashtag on X. Bitquery followed 829,539 fomo wallets ([source](https://bitquery.io/investigations/fomo-app-traders-lose-money)):

- 90% were behind after fees, and the median wallet lost $25.
- The top 1% took 94% of the gains.
- The app collected $40M in fees.

A reader buys straight from a post without seeing who is on the other side of the trade. Often it's wallets that bought before the post, selling to the post's readers.

## Solution

- **A pill on every token in a post.** Tell reads the post's contract address, or its $cashtag. If several Solana tokens share a ticker, Tell doesn't guess: you pick the one you meant (biggest first), and there is no buy button until you do.
- **What happened since the post.** The panel shows how many people who bought since the post are losing money, how the price moved, and the biggest sellers, with whether each one bought cheaper, before the post went up.
- **A plain verdict.** *High risk*, *Be careful* or *Looks okay*, with the reasons in one line each: "7 in 10 people who bought since this post are losing money", "Wallets that bought cheaper, before this post, sold $48k to buyers since", "The creator can freeze your tokens".
- **Buy or sell from the panel.** Jupiter builds the swap, your own wallet signs it, and the tokens land in your wallet. On a red verdict the button reads **Buy anyway** and asks you to confirm you read who's selling.
- **My bags.** Every token the connected wallet holds, with average buy price, worth and profit, and 25% / 50% / All sell buttons.
- **No install needed to try it.** [`/try`](https://tell.joydeepsingha68.workers.dev/try) draws real X posts with Tell pills on them, and checks any x.com link you paste. No wallet or X login.

## How it works

```mermaid
flowchart LR
    X[X post] -->|content script| P[Tell pill]
    P -->|click| SP[Side panel]
    SP -->|GET /check| W[Worker]
    W -->|search, trades, top traders,<br/>wallet PnL, OHLCV, token info| CG[(CoinGecko<br/>onchain API)]
    W -->|analyze + verdict| SP
    SP -->|GET /buy/quote| W
    W -->|order| J[(Jupiter)]
    SP -->|sign on /wallet page| WL[User's wallet]
    WL -->|POST /buy/execute| W
```

1. **Find the token.** The content script reads the post's text and cashtags and picks a token: a contract address in the post first, else the ticker ([`pickToken`](shared/tickers.ts#L72)). A ticker is looked up with CoinGecko's pool search and ranked ([`rankCandidates`](worker/src/resolve.ts#L27), [`decide`](worker/src/resolve.ts#L51)). The post's time comes from its ID.
2. **Fetch since the post.** The worker pulls every trade since the post time, the average buy price of each seller (top traders, then wallet PnL), the price at the minute of the post, and token info ([`fetchCheck`](worker/src/fetchCheck.ts#L169)).
3. **Analyze.** It counts buyers since the post who are underwater, the sellers and whether they bought before the post, and the price change ([`analyze`](worker/src/analyze.ts#L79)).
4. **Verdict.** Mint or freeze authority, a likely honeypot, ≥70% of buyers underwater or early wallets selling ≥30% of the buy volume make it red; smaller signals make it yellow ([`verdict`](worker/src/analyze.ts#L182)).
5. **Buy.** The worker gets a Jupiter order for the connected wallet and shows how far its price is over CoinGecko's ([`quote`](worker/src/buy.ts#L203)). Wallets don't inject into extension pages, so signing happens on a small page the worker serves at `/wallet`. The signed transaction goes to Jupiter through [`execute`](worker/src/buy.ts#L292). The worker holds no keys or funds.

## Built with CoinGecko

**Why it fits the Consumer track.** Tell is for someone reading X, not a trader with a terminal open. The question it answers ("who's selling to me?") needs a wallet behind every trade and each seller's profit, and CoinGecko's onchain API has both. One click on a post turns that into one sentence. Without CoinGecko there is no product.

| What Tell shows | CoinGecko endpoint | Code |
|---|---|---|
| Which token a $ticker means | `/onchain/search/pools` | [`resolveTicker`](worker/src/fetchCheck.ts#L43) |
| Every trade since the post, with the wallet | `/onchain/networks/solana/tokens/{ca}/trades/range` | [`fetchSlice`](worker/src/fetchCheck.ts#L86) |
| Each seller's average buy price (bought before the post?) | `/onchain/networks/solana/tokens/{ca}/top_traders` | [`fetchTopTraders`](worker/src/fetchCheck.ts#L116) |
| Same, for sellers not in top traders | `/onchain/wallets/{address}/pnl` | [`fillFromWalletPnl`](worker/src/fetchCheck.ts#L135) |
| Price at the minute of the post | `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | [`candleClose`](worker/src/fetchCheck.ts#L153) |
| Liquidity, mint/freeze authority, honeypot | `/onchain/networks/solana/tokens/{ca}` + `/info` | [`fetchCheck`](worker/src/fetchCheck.ts#L177) |
| "% over market" on a buy | `/onchain/networks/solana/tokens/{ca}` | [`cgToken`](worker/src/buy.ts#L190) |
| My bags: holdings, average buy, profit | `/onchain/wallets/{address}/balances` + `/pnl` | [`holdings`](worker/src/holdings.ts#L47) |

The CoinGecko and Jupiter keys stay in the worker. The extension and `/try` never see them.

## Tests

152 worker tests in 11 files (`cd worker && pnpm test`): ticker parsing and token picking, ticker resolution, the analysis and verdict, buy/sell quote parsing and Jupiter errors, holdings, the routes, and the `/try` and wallet pages. Post fixtures are real X embed data.

[`extension/dev/fixture.html`](extension/dev/fixture.html) fakes X's page, the Chrome APIs, a wallet and the buy responses, so the whole extension flow runs without logging in or spending SOL.

## Run locally

Needs Node 22+, pnpm, Bun, a CoinGecko Pro API key and a Jupiter API key.

```sh
cd worker
pnpm install
cp .dev.vars.example .dev.vars   # fill in COINGECKO_API_KEY and JUPITER_API_KEY
pnpm dev                         # http://localhost:5173, /try works here too

cd ../extension
bun install
EXIT_CHECK_API=http://localhost:5173 bun build.ts
```

Load `extension/dist` as an unpacked extension in `chrome://extensions`, then open a post on x.com.

[docs/running.md](docs/running.md) covers the rest: deploying the worker and site, every API endpoint, rebuilding the extension zip, the wallet page and the dev fixture.

## Layout

- `worker/`: Cloudflare Worker API: `/check`, `/buy/*`, `/sell/quote`, `/holdings`, the `/wallet` page and the `/try` page.
- `site/`: the public site: the landing page, the extension download, and `/try` forwarded to the API worker through a service binding.
- `extension/`: MV3 Chrome extension: content script on x.com, side panel, wallet bridge.
- `shared/`: types and rendering shared by all three.

## Built during the hackathon vs. reused

All of `worker/`, `site/`, `extension/` and `shared/` was written during the hackathon (see the commit history). Reused: [react-tweet](https://github.com/vercel/react-tweet) for X's public post data, the Wallet Standard handshake, the CoinGecko onchain API, the Jupiter Swap API, and Cloudflare Workers. Font: Google Sans Flex (OFL).

## Limitations and next steps

- **30 days back.** CoinGecko's trade range covers the last 30 days, so older posts can't be checked.
- **Solana only.**
- **X's page can change.** The pills depend on X's markup.
- **My bags lags a few seconds** after a trade while CoinGecko indexes it.
- **Not on the Chrome Web Store yet.** Install is the zip from the site.
- **Next:** live buy/sell pressure from CoinGecko's pool WebSocket, and alerts when wallets that bought before a post start selling your bag.

## Team

Joydeep Singha ([@Jds-23](https://github.com/Jds-23)): solo.
