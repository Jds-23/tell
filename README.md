![Tell](docs/assets/readme-header.png)

**Tell scans every $cashtag post on X** and shows who has sold that token to the post's readers since it went up. Spot the tell before you buy: every shill post is a bluff. A Chrome extension puts a pill on each X post with a Solana $cashtag or token address. Click it and a side panel shows, from CoinGecko onchain data, who has sold since the post and how many of the people who bought since are losing money. If you still want the token, you can buy it from the same panel with your own wallet, through Jupiter.

🎥 Demo video: [youtu.be/aZCPIR2XlGA](https://youtu.be/aZCPIR2XlGA) · 🌐 Live: [gettell.fun](https://gettell.fun) (try it without installing at [`/try`](https://gettell.fun/try)) · 🧩 Extension: [Chrome Web Store](https://chromewebstore.google.com/detail/tell/alcogddicnpplccknncbgkedjlicdbkp) (or install 0.4.0 manually from [`tell-extension.zip`](https://gettell.fun/tell-extension.zip))

Built for the Long Tail hackathon (CoinGecko × Superteam), Consumer track.

## Problem

Since Nov 10, the fomo app lets anyone buy a Solana token by tapping a $cashtag on X. Bitquery followed 829,539 fomo wallets ([source](https://bitquery.io/investigations/fomo-app-traders-lose-money)):

- 90% were behind after fees, and the median wallet lost $25.
- The top 1% took 94% of the gains.
- The app collected $40M in fees.

A reader buys straight from a post without seeing who is on the other side of the trade. Often it's wallets that bought before the post, selling to the post's readers.

## Solution

- **Scans every $cashtag post.** Tell reads the first $cashtag that could be a Solana token, or a contract address, and puts a pill on the post. It skips SOL and big coins on other chains, like BTC and ETH. If several Solana tokens share a ticker, Tell picks the biggest when it is clearly ahead, and warns you if another is fairly close in size. If they are too close, or all small, you pick the one you meant (biggest first), and there is no buy button until you do.
- **What happened since the post.** The panel shows how many people who bought since the post are losing money, how the price moved, and the biggest sellers, with whether each one bought cheaper, before the post went up.
- **A plain verdict.** *High risk*, *Be careful* or *Looks okay*, with the reasons in one line each: "7 in 10 people who bought since this post are losing money", "Wallets that bought cheaper, before this post, sold $48k to buyers since", "The creator can freeze your tokens".
- **Buy or sell from the panel.** Jupiter builds the swap, your own wallet signs it, and the tokens land in your wallet. On a red verdict the button reads **Buy anyway** and asks you to confirm you read who's selling.
- **Share the result.** One click quotes the post on X with an image of the check (verdict, buyers losing money, price since the post, chart). Tell opens X's own Quote box with the text and image in place; you read it and press Post. If X's layout changes, the image is on your clipboard to paste.
- **My bags.** Every token the connected wallet holds, with average buy price, worth and profit, and 25% / 50% / All sell buttons.
- **No install needed to try it.** [`/try`](https://gettell.fun/try) draws real X posts with Tell pills on them, and checks any x.com link you paste. No wallet or X login.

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

1. **Find the token.** The content script reads the post's text and cashtags and picks a token: a contract address in the post first, else the ticker ([`pickToken`](shared/tickers.ts#L72)). A ticker is looked up with CoinGecko's pool search and ranked ([`rankCandidates`](worker/src/resolve.ts#L46), [`decide`](worker/src/resolve.ts#L95)); see [Matching a ticker to a token](#matching-a-ticker-to-a-token). The post's time comes from its ID.
2. **Fetch since the post.** The worker pulls every trade since the post time, the average buy price of each seller (top traders, then wallet PnL), the price at the minute of the post, and token info ([`fetchCheck`](worker/src/fetchCheck.ts#L213)).
3. **Analyze.** It counts buyers since the post who are underwater, the sellers and whether they bought before the post, and the price change ([`analyze`](worker/src/analyze.ts#L81)).
4. **Verdict.** Mint or freeze authority, a likely honeypot, ≥70% of buyers underwater or early wallets selling ≥30% of the buy volume make it red; smaller signals make it yellow, and few trades since the post never hides them ([`verdict`](worker/src/analyze.ts#L186)). Every line is listed under [Verdict](#verdict).
5. **Buy.** The worker gets a Jupiter order for the connected wallet and shows how far its price is over CoinGecko's ([`quote`](worker/src/buy.ts#L203)). Wallets don't inject into extension pages, so signing happens on a small page the worker serves at `/wallet`. The signed transaction goes to Jupiter through [`execute`](worker/src/buy.ts#L292). The worker holds no keys or funds.

## Warnings and messages

Every message the check shows, and what triggers it. `$TICKER`, `N`, `X%`, `$Y` and `Xx` stand for values filled in at run time.

### Matching a ticker to a token

Only when the post has no contract address. "Size" is a token's liquidity summed over its pools in CoinGecko's pool search (`/onchain/search/pools`, one page of 20 pools); ratio = top ÷ runner-up (runner-up at $0 counts as infinite). Rules in [`decide`](worker/src/resolve.ts#L95).

| Condition | What the user sees | Text |
|---|---|---|
| Contract address in the post | That token's check, no match note | – |
| A copycat: not listed on CoinGecko, claims ≥ $100k in pools, and over $100k per wallet that bought in the last day | Ranked last and not compared. Left out of the picker unless every token looks fake, in which case Tell asks | |
| Biggest token isn't listed on CoinGecko, but another with ≥ $10k is | "Which one?" picker | As below |
| Exactly one Solana token uses the ticker (any size) | Auto-pick | "No address in this post. Matched to the only $TICKER on Solana." |
| Top ≥ $10k and ratio ≥ 5 | Auto-pick | "No address in this post. Matched to the biggest of N $TICKER tokens on Solana." |
| Top ≥ $10k and 3 ≤ ratio < 5 | Auto-pick + yellow lookalike line | Match note as above, plus "Another $TICKER token is a similar size (Xx smaller). Make sure this is the one you mean." |
| Top ≥ $10k and 2 ≤ ratio < 3 | Auto-pick + red lookalike line, which becomes the headline | Match note as above, plus "Two $TICKER tokens are close in size: the other is only Xx smaller. Check the address before you buy." |
| Top < $10k, or ratio < 2 | "Which one?" picker (up to 5 tokens, biggest first, each with "$Y in pools"); no buy button | Header "N tokens on Solana", headline "Several tokens use this ticker, so I will not guess.", "Tap the one you meant. Biggest first.", "No buy button until you pick one. Scammers copy popular tickers on purpose." Tapping one runs the check by address. |

### Verdict

Pill labels ([`LEVEL_LABEL`](shared/panel.ts#L31)), used on the X pill and in the panel. While loading the X pill reads "Checking…"; an ambiguous ticker reads "Which one?"; an error shows the brand name "Tell".

| Level (pill) | Message | Condition |
|---|---|---|
| red ("High risk") | "Two $TICKER tokens are close in size: the other is only Xx smaller. Check the address before you buy." | Lookalike at 2 ≤ ratio < 3 (always listed first) |
| red | "This may be a copycat: its pool claims $Y, but only N wallets bought it in the last day." | Same copycat test on the token's main pool |
| red | "You may not be able to sell this token." | CoinGecko flags a honeypot |
| red | "The creator can still create more of this token." | Mint authority set |
| red | "The creator can freeze your tokens." | Freeze authority set |
| red | "N in 10 people who bought since this post are losing money." ("Almost everyone who bought since this post is losing money." when N rounds to 10) | ≥ 10 buyers since the post and ≥ 70% underwater |
| red | "Wallets that bought cheaper, before this post, sold $Y to buyers since." | Early wallets sold ≥ $1,000 and ≥ 30% of buy volume since the post |
| yellow ("Be careful") | Same buyers line as above | ≥ 10 buyers and 40–70% underwater |
| yellow | "Wallets that bought cheaper, before this post, sold $Y since." | Early wallets sold ≥ $1,000 but < 30% of buy volume |
| yellow | "Price is down X% since this post." | Price down ≥ 60% since the post |
| yellow | "Selling $500 would drop the price about X%." | Estimated impact of a $500 sell into the main pool ≥ 3% |
| yellow | "The creator still holds X% of the supply." | Creator holds ≥ 10% |
| yellow | "Another $TICKER token is a similar size (Xx smaller). Make sure this is the one you mean." | Lookalike at 3 ≤ ratio < 5 |
| info (any level) | "It's early: only N trades since this post, so the buyer and seller numbers may change." ("no trades yet" when N is 0) | < 20 trades or < 5 buyers since the post, with a red or yellow reason (listed under the verdict, never the headline) |
| green ("Looks okay") | "No major warning signs since this post." | No red or yellow reasons, and enough trades |
| green ("Looks okay") | "No warning signs so far, but it's early: only N trades since this post." ("no trades yet" when N is 0) | No red or yellow reasons, and < 20 trades or < 5 buyers since the post |

- **Headline.** Any red reason makes the level red and the first red reason the headline (the close lookalike is put first, so it leads). Otherwise the first yellow reason gives yellow, else green. Few trades since the post never hides a warning: the level still comes from the reasons, and the early note is added under the verdict so the user can weigh it. Every other red and yellow reason is listed under the verdict. Most tokens drop after a post, so a price drop is a warning only at 60% or more; smaller moves show in the stats row and the chart.
- **Red needs an ack to buy.** The buy button reads "Buy anyway" ("Try again anyway" after a failure) and stays disabled until the user ticks "I read who's selling".

### Errors

Shown in the panel under a "Couldn't check" pill ([`renderError`](shared/panel.ts#L205)).

| Code | Message | Condition |
|---|---|---|
| `not_solana` | "SOL is Solana's own coin, not a pool token, so there's nothing to check here." | Ticker is `$SOL` |
| `not_solana` | "$TICKER isn't a Solana token. Tell looks at Solana tokens." | Ticker on the built-in skip list of big non-Solana coins and stablecoins (BTC, ETH, USDC, …) |
| `not_found` | "No Solana token found for $TICKER." | Pool search has no Solana token with that symbol |
| `not_found` | "Token not found on CoinGecko" | CoinGecko returns 404 for the address |
| `too_old` | "Post is older than 30 days; Tell only looks at the last 30 days." | Post time more than 30 days ago |
| `bad_request` | "symbol must be a ticker like PUNCH" / "Pass ca (a Solana token address) or symbol (a ticker)" / "since must be a unix timestamp (seconds)" | Malformed request |
| `upstream` | "CoinGecko `status` on `path`: …" in the extension; "Couldn't reach CoinGecko. Try again in a moment." on `/try` | CoinGecko error (502), or "Unexpected error" (500) |

On `/try`, a failed fetch to the worker shows "Couldn't reach Tell. Check your connection and try again."

## Built with CoinGecko

**Why it fits the Consumer track.** Tell is for someone reading X, not a trader with a terminal open. The question it answers ("who's selling to me?") needs a wallet behind every trade and each seller's profit, and CoinGecko's onchain API has both. One click on a post turns that into one sentence. Without CoinGecko there is no product.

| What Tell shows | CoinGecko endpoint | Code |
|---|---|---|
| Which token a $ticker means | `/onchain/search/pools` | [`resolveTicker`](worker/src/fetchCheck.ts#L29) |
| Every trade since the post, with the wallet | `/onchain/networks/solana/tokens/{ca}/trades/range` | [`fetchSlice`](worker/src/fetchCheck.ts#L82) |
| Each seller's average buy price (bought before the post?) | `/onchain/networks/solana/tokens/{ca}/top_traders` | [`fetchTopTraders`](worker/src/fetchCheck.ts#L113) |
| Same, for sellers not in top traders | `/onchain/wallets/{address}/pnl` | [`fillFromWalletPnl`](worker/src/fetchCheck.ts#L131) |
| Price at the minute of the post | `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | [`candleClose`](worker/src/fetchCheck.ts#L151) |
| Liquidity, mint/freeze authority, honeypot | `/onchain/networks/solana/tokens/{ca}` + `/info` | [`fetchCheck`](worker/src/fetchCheck.ts#L213) |
| "% over market" on a buy | `/onchain/networks/solana/tokens/{ca}` | [`cgToken`](worker/src/buy.ts#L190) |
| My bags: holdings, average buy, profit | `/onchain/wallets/{address}/balances` + `/pnl` | [`holdings`](worker/src/holdings.ts#L47) |

The CoinGecko and Jupiter keys stay in the worker. The extension and `/try` never see them.

## Tests

190 worker tests in 13 files (`cd worker && pnpm test`): ticker parsing and token picking, ticker resolution, the analysis and verdict, buy/sell quote parsing and Jupiter errors, holdings, the routes, and the `/try` and wallet pages. Post fixtures are real X embed data.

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
- **The Chrome Web Store has 0.3.0.** The zip from the site has 0.4.0, which adds My bags, selling, the price chart, picking between tokens that share a ticker, and share to X.
- **Next:** live buy/sell pressure from CoinGecko's pool WebSocket, and alerts when wallets that bought before a post start selling your bag.

## Team

Joydeep Singha ([@Jds-23](https://github.com/Jds-23)): solo.
