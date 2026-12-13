# HANDOFF: Long Tail hackathon, two cashtag pitches (Exit Check, Receipts)

## Context
- Hackathon: **Long Tail** (CoinGecko API × Superteam, Solana). Submissions close **Dec 15 2026, 23:59 UTC**. Results Dec 22. ~1,500 entries, 5 winners per track.
- Track entry counts (tweet, Dec): Seeker 102 · Agents 443 · Analytics/Media 360 · Trading 319 · Consumer 279.
- Rules: no leaked keys, no fabricated results, no concept-only entries, no Builder Kit reskins, one project = one track. Seeker requires a native Android APK.
- User: solo, full-stack TS/React, edge in AI agents + trading/DeFi. Emulator only, no Android phone. Has the CoinGecko Analyst API key (kept by the user; never put it in files).
- User preferences:
  - Wants facts and sources, not decisions made for them. They called earlier output "AI sloppy".
  - Do NOT build unless they ask.
  - Their filter: the sponsor's tech must be the hero ("could I build this without CoinGecko?"), the demo must work in 60s, the problem must fit in one line.
- Today when written: 2026-12-12 (Saturday).

## Artifacts (don't duplicate; read these)
- Full research log (prior art, crowding, capability timeline, earlier ideas): the appendix at the end of this file.
- All 337 Colosseum winners (prize, tracks, repo, description): [`colosseum-winners.md`](colosseum-winners.md) in this repo (fetched 2026-12-12 from the Colosseum API).

## The two pitches (full investor-style write-ups, as presented in the session)

### Pitch A: **Exit Check** (Cashtag Lens + Counterparty X-ray)
*"See who's selling to you before you tap buy."*

**Problem**
- Since Nov 10, the fomo app lets anyone buy any Solana token by tapping a $cashtag on X.
- Bitquery followed 829,539 fomo wallets:
  - **90% were behind after fees.**
  - The median wallet lost $25.
  - The top 1% took 94% of the gains.
  - The app collected $40M in fees.
- People buy straight from a post with no idea who's on the other side. Often it's early wallets selling into the post's readers.

**Before**
1. You see a post: "$XYZ is going to 10x 🚀"
2. You tap the cashtag and buy.
3. Hours later you're −40% and find out early wallets were dumping the whole time.

**After**
1. Every $cashtag on X gets a small badge from the browser extension.
2. Hover it and a panel opens:
   - **Which token this is.** It uses the contract address in the post if there is one. Otherwise it uses the ticker if only one Solana token has it. If several do, it won't guess: you tap the one you meant (name, address, money in pools, biggest first), and there is no buy button until you do.
   - **Since this post:** the price change, live buy/sell pressure, and "**71% of wallets that bought since this post are underwater**."
   - **Who's selling into it:** "3 wallets up 30x have sold $48k since this was posted."
   - Liquidity and token security flags (mint and freeze authority).
3. You decide to buy anyway or skip. Either way, it's an informed decision.

**Why CoinGecko is the hero**
| What the panel shows | CoinGecko feature |
|---|---|
| Which token the ticker means | onchain search for pools and tokens |
| Who traded after the post | pool trades with `tx_from_address` (new Nov 18) |
| Each seller's profit | wallet PnL (Solana) |
| Live pressure | OnchainPoolStats WebSocket (new Nov 13) |
| Safety flags | token info |
| No API key in the extension | proxy, or **x402 at $0.005 per lookup** |

Without CoinGecko there's no wallet behind each trade and no seller PnL, so there's no product.

**Demo (60s):** open a real viral post from this week, hover the cashtag, and the panel fills in live: "71% of post-buyers underwater · top 3 sellers up 30x." *(The numbers here are illustrative. The demo uses live data.)*

**Business:** free tier; a pro tier with alerts ("wallets up 30x started selling your bag"); per-lookup x402 billing; a "who's selling" widget licensed to wallets and trading apps.

### Pitch B: **Receipts** (Cashtag Lens + Caller Court)
*"Every crypto call on X, with receipts."*

**Problem**
- Crypto X runs on calls. Callers post "$XYZ to the moon," followers buy, and nobody keeps score.
- Bad calls get deleted or forgotten. Follower count stands in for track record.

**Before**
1. You see a call from an account with 200k followers.
2. You trust the follower count and the vibes, and buy.
3. The caller moves on to the next ticker. You never learn their last 10 calls went −60%.

**After**
1. Next to every $cashtag, the extension shows the poster's receipts:
   - **This call:** the price at the exact minute it was posted, and the change since.
   - **Track record:** number of tracked calls, hit rate, median return after 24h, 7d and 30d, and their last 5 calls.
2. One click opens a public receipt page and a shareable card: "**Called at $0.04 → now $0.006 · −85%**".
3. A public leaderboard ranks callers. Verdicts can be timestamped onchain so they can't be quietly edited.

**Why CoinGecko is the hero**
- Resolving the ticker to the right token.
- Minute-level onchain price history (OHLCV) for the exact posting minute, even for long-tail pools.
- Current prices and categories.
- Same keyless setup (proxy or x402).

**Demo (60s):** hover the cashtag on a well-known caller's post. The panel shows their last 10 calls with a median of −62% after 7 days. Click "share" and the verdict card is ready to post. *(Illustrative numbers.)*

**Business:** a free consumer extension; paid leaderboard data and API for funds and apps; an opt-in "verified track record" badge for callers who want to prove they're good.

### How the two differ
| | Exit Check | Receipts |
|---|---|---|
| Question it answers | Who's dumping on me right now? | Is this caller worth trusting? |
| Moment it helps | the second before buying | before trusting a person |
| Newest CoinGecko feature shown | `tx_from_address`, wallet PnL, pool-pressure WebSocket | minute-level price history |
| Viral loop | screenshots of the panel | shareable verdict cards and leaderboard drama |
| Hardest problem | linking trades to a post time, and which token a ticker means | parsing calls, and leaderboard cold start |

I'll pass on the judges' questions when the agent finishes.
Tracks: Exit Check → Trading or Consumer. Receipts → Analytics/Media or Consumer.

## Independent judge scorecard (19 ideas, /40 = relatable + value to CoinGecko + viral + usable)
- Scores: Cashtag Lens 31 · Counterparty X-ray 29 · Caller Court 28 · Harvest 27 · Wallet Wrapped 26 · Chartle 24 · Pocket Tape 23 · Top-1% Mirror 23 · Long-Tail Desk 20 · Weekend Oracle 20 · Paper Hands 20 · After Fees 19 · Starving Agent 19 · Con the Agent 17 · Weekend Oracle global 14 · Cash-Out Quote 14 · Private Bag Desk 12 · TapTrade 11 · RingSwap 10.
- Kills: TapTrade and RingSwap (can't demo on an emulator) · Private Bag Desk (SDK may not be available) · Weekend Oracle (too close to the RWA recipe, one weekend of data) · Starving Agent (recipe reskin or faked results) · After Fees (fee data isn't from CoinGecko) · Cash-Out Quote (can't be verified).
- Merges it suggested:
  - Lens + X-ray (= Exit Check)
  - Lens + Caller Court (= Receipts)
  - Wallet Wrapped + Harvest
  - Pocket Tape + X-ray (Seeker)

## Sharp questions from the panel (unanswered; the user wants them answered later)
Competitors the panel claims (NOT verified):
- KoL'SScan Chrome extension (KOL call tracker: hit rate, max× after the post, share card), which is nearly Pitch B.
- GMGN, which maps X handles to wallets.
- Axiom, BullX and Photon, which show top sellers.
- X's native Smart Cashtags.
- Kaito.
- The malicious "Crypto Copilot" extension, which skimmed Solana swap fees.

**A**
1. How much of Bitquery's 90% comes from cashtag buys? Cashtag buying only started Nov 10.
2. Cashtag buys happen on mobile, so who uses a desktop extension?
3. Is a $25 median loss enough pain to make someone check?
4. What does the panel show when a post is 3 minutes old (2 trades, 0 sellers)?
5. A wrong token pick when the ticker is ambiguous gives a confident wrong panel.
6. Is the post timestamp the right anchor, given viral reach arrives later?
7. How do you tell bots, snipers and MEV wallets from real post-buyers?
8. How much volume is missed outside indexed pools and on Jupiter routes?
9. How many API calls does one hover cost, and how far do rate limits scale?
10. Is PnL meaningful for tokens received by transfer, airdrop or bundle?
11. Was the demo post cherry-picked? Run it on a judge-picked post.
12. Where is the proxy key, and is it in any commit, bundle or recording?
13. What does it add over GMGN, Axiom, BullX or Photon?
14. What if fomo or X adds "top sellers" themselves?
15. Who pays to be told not to buy? Why would wallets license a trade-reducer?
16. Showing wallets as "dumping" risks doxxing market makers, exchanges or people.
17. Is it investment advice, and who's liable?

**B**
1. KoL'SScan already exists, so why build this?
2. Do followers actually want a caller's record?
3. What counts as a "call"? Sarcasm? Classification precision?
4. Deleted calls can't be captured.
5. The leaderboard only reflects your users' feeds.
6. Early one-minute candles are empty or thin.
7. Do you measure from the post time or the first trade after it?
8. Survivorship: dead pools disappear from the index.
9. What here is CoinGecko-only, compared with Birdeye, DexScreener, GMGN or Jupiter?
10. "−62% median": how many calls, picked how? Show the raw list.
11. Is backfilling via the X API, a scraper or hand-built data? Hand-built may count as fabricated.
12. What's the moat versus Kaito, KoL'SScan and Telegram caller bots?
13. A sponsored verified record is a conflict of interest.
14. Why would funds buy from a solo developer?
15. Defamation risk with a wrong token.
16. Onchain verdicts are permanent, even when wrong.

**Both**
1. Both depend on X's page markup and ticker resolution, which X controls.
2. Extension + proxy + x402 + resolver in 3 days: what gets cut?
3. Real users before Dec 15, when Chrome Web Store review takes days.
4. A vs B: which does a user look at in the 2 seconds before buying, and what's the evidence?
5. How does CoinGecko stay the memorable hero in pile #800?

## Sources, so a new session can rediscover and build on them
**Hackathon and sponsor**
- Tracks:
  - https://superteam.fun/earn/hackathon/long-tail
  - Seeker: https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data
  - Analytics: https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data
  - Agents: https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data
  - Consumer: https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data
  - Trading: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
- Builder Kit (4 recipes to avoid): https://faint-thicket-5vqq.here.now/
- CoinGecko changelog (megafilter Dec 1; RWA/derivatives Nov 18–20; `tx_from_address` Nov 18; wallet PnL Sep 23): https://docs.coingecko.com/changelog
- x402: https://docs.coingecko.com/ai-integration/x402
- Pool-pressure WebSocket: https://status.coingecko.com/
- Wallet PnL guide: https://www.coingecko.com/learn/track-crypto-wallet-transactions-balances-pnl

**The problem evidence behind both pitches**
- https://bitquery.io/investigations/fomo-app-traders-lose-money (90% / 829,539 / $40M)
- https://bitquery.io/investigations/solana-memecoin-traders-lose-money (74% lose, $269M in 10 weeks)
- https://bitquery.io/investigations/fomo-app-front-running-robinhood-chain
- Breakpoint recap (fomo cashtags Nov 10, xStocks 1,500 assets, Privacy Rings, Western Union/Zelle/MXNB): https://getblock.io/blog/solana-breakpoint-2026-recap/
- x402 scale (400M payments): https://finance.yahoo.com/markets/crypto/articles/biggest-opportunity-crypto-already-underway-125055811.html
- Inspiration seen: https://news.ycombinator.com/item?id=50224916 ("Steal My Bitcoin"), https://listdle.com/ (daily games)

**Past winners (calibration)**
- Colosseum API (public, no auth; reverse-engineered from the explore page's "show only winners" toggle):
  `curl "https://api.colosseum.com/api/projects?sort=NAME&showWinnersOnly=true&hackathonIds=4&hackathonIds=4&limit=50&offset=0"`
  - Repeat `hackathonIds` so it parses as an array.
  - IDs: 2 Renaissance, 3 Radar, 4 Breakout, 5 Cypherpunk, 6 Frontier, 7 Crypto World's Fair (no winners yet).
  - The response includes prize, repoLink and description.
  - Explore page: https://colosseum.com/arena/projects/explore
- Relevant winners: Trenches.top (caller reputation, Radar Consumer 2nd), CORBITS (x402 agent payments, Cypherpunk Infra 2nd), Vanish/URANI (big-swap protection, DeFi 1st), TypeX (keyboard trading), Agent Arc.
- Pages:
  - https://blog.colosseum.com/announcing-the-winners-of-the-solana-breakout-hackathon/
  - https://solanacompass.com/news/solana-mobile-clock-in-hackathon-winners-sprouts-takes-30k-as-11-seeker-apps-split-135k
  - https://solanamobile.com/blog/solana-mobile-monolith-hackathon-winners-announced
  - https://www.coingecko.com/learn/mcp-hackathon-winners-2025
- Other chains: Medalist MCP (`mcp__medalist__find_similar_projects`, `get_projects`). Project URLs are in the log below.

**Crowding checks (reproducible)**
- `gh search repos "<words>" --created ">=2026-11-15"`
- Overlap seen:
  - pre-swap check + Blink repos (`Otniel959/solcheck-blink-coingecko`, `arya161100/solana-pre-swap-check`, `duybao01/soltail-guardian`, `xianshishiyitouzhu-blip/geckoguard-solana-agent`);
  - `gemini-testrepos/stonks-hype-meter` (cashtag sentiment);
  - `anthonytrjr/copy-desk`, `gasparddeby0-prog/fomo-copy-desk`;
  - 4 dead-coin graveyards.
- No caller/KOL scorecard or OTC repos found. Repo search only matches names and descriptions.

## Open next steps (facts first, user decides)
1. Verify that KoL'SScan exists and what it does (Chrome Web Store). It decides Pitch B's novelty.
2. Verify whether CoinGecko onchain search can resolve an ambiguous ticker (and how), and check the rate-limit cost per hover on the Analyst plan.
3. Check that `tx_from_address` + wallet PnL return usable data for a fresh pump-style Solana token.
4. Answer the panel questions with the user (grill style), then they pick A or B.
5. Only if asked: build (extension + Cloudflare Worker proxy via the cf CLI; key never in the bundle).

## Suggested skills
- `idea-research`: Stage 7 validate (novelty re-search, mentor message, demo script).
- `grill-me`: work through the panel questions with the user.
- `claude_ai_Firecrawl:read-docs` / `context7`: current CoinGecko API docs (endpoints, limits).
- `claude_ai_Firecrawl:firecrawl`: competitor checks (Chrome Web Store, X).
- If building later: `cloudflare:cf-cli` (proxy), `frontend-design` (panel UI), `prototype`, `x-skills:x-post-writer` (launch post tagging @coingecko_api @superteam).

---

# Long Tail hackathon: idea research + build plan (earlier log)

## Context
Long Tail hackathon (CoinGecko API × Superteam, Solana). Submissions close **Dec 15, 23:59 UTC** (~3.5 days from Dec 12). Solo builder, full-stack TS/React. Edge: AI agents and trading/DeFi. Target tracks: Seeker Mobile, Trading, AI Agents. Depth: deep.
Goal: pick an idea that clears the track knock-outs, is not one of the 150+ public reskins, and can be built solo in time. Then save the log as `research-long-tail.md` in the repo .

## Stage 0: frame
- **Problem**: long-tail Solana token holders lose money to thin pools (slippage), poor info, and the hours when markets are closed. Tools today measure that loss but don't avoid it.
- **Kill criteria**: the mechanism already exists among entries in this hackathon, or the core can't be shown working in a 3-min demo / APK by Dec 15.
- **Knock-outs** (from track pages): CoinGecko data at the core; a real Solana flow (wallet sign/pay/onchain data); Seeker = native Android from the official template + MWA/Seeker Connect + no API key in the APK; not a template or Builder-Kit reskin. Sources: [Seeker](https://superteam.fun/earn/listing/long-tail-seeker-mobile-apps-with-coingecko-data), [Trading](https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data), [Agents](https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data)
- **What each track's judges look for**: Seeker = "only makes sense on a phone + the wallet flow works when a judge installs the APK" (bonus: SKR, Genesis Token, ready for the dApp Store). Trading = "are the numbers right and the risk handled". Agents = "does it act reliably on its own, and are its answers grounded".
- **Flaw columns**: crowding / reskin risk · phone-native? · CoinGecko centrality · demo-ability · solo build risk.
- **Score criteria (0–2)**: novelty*, non-obvious*, timing, team edge, sponsor-tech centrality*, 60s demo wow, simplicity, buildable solo in 3.5d*, track odds. (* = knock-out if 0)

## Stage 1: prior art
**Solana / Seeker calibration**
| Project | Mechanism | Result | Link |
|---|---|---|---|
| Sprouts | swap dust round-ups shown as a garden | CLOCK IN 1st, $30k | [solanacompass](https://solanacompass.com/news/solana-mobile-clock-in-hackathon-winners-sprouts-takes-30k-as-11-seeker-apps-split-135k) |
| Glyf | trading/prices inside the keyboard | CLOCK IN 3rd; also ETHGlobal Mumbai $4k | same; [medalist](https://medalist.build/projects/ethglobal/glyf-eziv1) |
| Paytience | SKR limit orders that earn yield while waiting | CLOCK IN SKR prize, $10k | same |
| Monolith winners | Tamagotchi, GPS token drops, social prediction markets | $10k each | [solanamobile](https://solanamobile.com/blog/solana-mobile-monolith-hackathon-winners-announced) |
| Breakout AI track | Latinum (MCP payments), Agent Arc (AI trading terminal), Daiko | 1st–4th | [colosseum](https://blog.colosseum.com/announcing-the-winners-of-the-solana-breakout-hackathon/) |
| CoinGecko MCP hack 2025 | Siri voice crypto, trading simulator, GeckoPilot analyst | winners | [coingecko](https://www.coingecko.com/learn/mcp-hackathon-winners-2025) |

Pattern: Seeker judges reward an everyday phone habit moved onchain, with stickiness.

**Other chains (Medalist), and whether each ports to Solana**
| Project | Mechanism | Prize | Ports to Solana? |
|---|---|---|---|
| [Tap Ether](https://medalist.build/projects/ethglobal/tap-ether-ote2h) | NFC tap-to-send | 1inch 3rd + finalist | yes; send only, no swap |
| [Tap Pay](https://medalist.build/projects/ethglobal/tap-pay-4bcvt) | 2 Android phones as an NFC point of sale | none | yes |
| [p33rX](https://medalist.build/projects/ethglobal/p33rx-comhi) | P2P zero-slippage trades at the oracle price, onchain order book | none | yes |
| [TrueTick](https://medalist.build/projects/ethglobal/truetick-1kpg3) | tokenized-stock fair price across issuers | Graph 3rd $1k | yes |
| [Gap](https://medalist.build/projects/ethglobal/gap-7vdjr), [Corvex](https://medalist.build/projects/ethglobal/corvex-jij7y), [oscillon](https://medalist.build/projects/ethglobal/oscillon-auction-ty87h), [ClosingBell](https://medalist.build/projects/ethglobal/closingbell-hook-2q87o) | weekend/reopen gap on tokenized stocks (Uniswap hooks) | only ClosingBell won ($1k) | as an analytics/predictor, yes |
| [Flowguard](https://medalist.build/projects/ethglobal/flowguard-ruzp0), [DarkAgent](https://medalist.build/projects/devfolio/darkagent-0fa4), [Sentinel MCP](https://medalist.build/projects/ethglobal/sentinel-mcp-wallet-4fona) | trade firewall for agents | Ledger 5th $1k / pools | yes, but already crowded here |
| [Neutrino](https://medalist.build/projects/ethglobal/neutrino-4xm7k), [Wilhelmus](https://medalist.build/projects/ethglobal/wilhelmus-sj6o4) | backtesters | $1k / small | crowded here |
| [Pietro](https://medalist.build/projects/ethglobal/pietro-hj7kx), [RageQuit](https://medalist.build/projects/ethglobal/ragequit-kit-jb53p), [BFB](https://medalist.build/projects/ethglobal/bfb-x0jxw) | anti-rug agent, one-tap exit to USDC | $11 / $1k / $3.5k | crowded here |

**Crowding inside this hackathon** (`gh search repos`, created ≥ Dec 1; 150+ public entries): dozens of token due-diligence agents; ~8 launchpad-survival dashboards; ~8 pre-swap safety checks; ~6 exit-value/exitability tools; ≥4 survivorship-bias backtesters; ≥3 slippage auditors; ≥3 "why did it move"; LP planner; funding monitor; Squads treasury; PegWatch (tokenized-stock premium); calibrated agent with predictions on devnet. Seeker entries seen: scan-before-buy (×2), exit-alarm widget, tailpay (pay with any token), linklock, TailScope.

## Stage 1b: anti-list (what everyone else is building)
The track prompt lists, almost verbatim: price alerts · scan before you buy · tap to pay with any token · portfolio widget · tokenized stocks screen · token due-diligence memo · why-did-it-move · Squads treasury · new-pool scout · agent price check · survivorship backtester · LP planner · funding monitor · execution-quality report · tokenized-stock premium tracker. Plus launchpad survival and exit value.

## Stage 4c: what became possible recently
| Capability | Date | What it newly enables | Link |
|---|---|---|---|
| `/coins/megafilter` | Dec 1 2026 | screen coins by mcap/FDV/volume per chain | [changelog](https://docs.coingecko.com/changelog) |
| Derivatives filters by coin/RWA, `rwa_id` on tickers | Nov 18–20 | stock perps (e.g. AAPLUSDT) tied to their RWA | same |
| RWA search, non-tokenized RWAs | Nov 18 | a reference asset for every tokenized stock | same |
| OnchainTrade `tx_from_address`, block number | Nov 18 | see live who traded, per trade | same |
| OnchainPoolStats WebSocket | Nov 13 | live buy/sell pressure per pool | [status](https://status.coingecko.com/) |
| Wallet PnL + trades (Solana covered) | Sep 23 | PnL of any counterparty wallet | changelog |
| x402 pay-per-call, $0.005 USDC, **Solana** | Feb 2026 | app or agent pays per call with no API key | [docs](https://docs.coingecko.com/ai-integration/x402) |
| Seeker Connect one-tap wallet | Oct 2026 | branded one-tap connect | [solanacompass](https://solanacompass.com/news/solana-mobile-clock-in-hackathon-winners-sprouts-takes-30k-as-11-seeker-apps-split-135k) |

4b inspiration (thin): keyboard trading (Glyf), Tamagotchi finance, geiger-counter and sonified tape as an interface swap, bump-to-share (Bump, 2009) as a nostalgic P2P gesture.

## Stage 3: flaw matrix (recurring flaws)
- **Measures the loss but doesn't avoid it**: exit-value, slippage auditor, pre-swap check all *report* thin-pool loss. None removes the pool from the trade. → gap.
- **Not phone-native**: most Seeker entries are web dashboards moved to a phone (scan, widget). → gap: physical gesture + co-presence.
- **Ungrounded or unverifiable predictions**: agents emit calls with no scorecard. → gap: publish a prediction and score it in public.

## Stage 5/6: idea cards and scores
| # | Idea (track) | Pitch | Score /18 |
|---|---|---|---|
| **A** | **TapTrade** (Seeker) | Tap two phones to swap any long-tail token at the CoinGecko fair price: no pool, no slippage. | **15** |
| D | Weekend Oracle (Trading) | Solana's 24/7 tokenized stocks + RWA perps call Monday's open, with a public scorecard. | 14 |
| E | Counterparty X-ray (Trading/Agents) | Before you swap: who's selling to you, and what their wallet PnL says. | 14 |
| B | Pocket Tape (Seeker) | Phone clicks like a geiger counter with live buy/sell pressure on your bags; one-tap exit. | 13 |
| I | Price-tag pay (Seeker) | Camera reads a fiat price tag; pay with any token you hold. | 12 |

**A details**: maker builds one v0 tx (token X maker→taker, USDC/SKR taker→maker, memo with quote + CG price + timestamp), partially signs via MWA `signTransactions`, hands it over by QR (NFC as a stretch). Taker's app re-checks the price against CoinGecko, shows the Token Info security flags (freeze/mint authority) and "you saved $X vs selling into the pool" (from top-pool liquidity), then co-signs and submits. Core-tech test: no CoinGecko means no fair price for a long-tail token, so no trade. Demo beat: two phones, a bump, settled; the screen reads "saved 11.8% vs DEX". Prior art: Tap Ether / Tap Pay only send funds; p33rX is an onchain order book on EVM. No in-person atomic swap at a fair price exists on Solana or among this hackathon's entries.
**D details**: today is Saturday, so a call can be logged live this weekend and scored at Monday's open (Dec 14, 14:30 UTC), before the deadline. Risk: CoinGecko's coverage of reference prices and xStock liquidity.

**Rejected**: every anti-list item (crowded reskins); x402 analyst agent (still a DD memo agent underneath); keyless x402 terminal on its own (infrastructure, not a product; kept as an option for A); live-wallpaper portfolio (native wallpaper service too risky, low usefulness); NFC-only transport (judges may have one device, so QR must work).

## Round 2: more ideas in the TapTrade mould (avoid the loss, not just measure it)
Novelty checked with Medalist `find_similar_projects` plus `gh search repos` (created ≥ Nov 15) for this hackathon. Caveat: repo search only matches names and descriptions.

**N2 Harvest: year-end tax-loss harvester for Solana wallets** (Trading; Agents variant possible). **Score 17**
- Pitch: "Find your losing Solana bags, realise the loss before Dec 31, and keep the same market exposure."
- Mechanism: wallet PnL endpoint (unrealized PnL per token) → candidate losers. For each, pick a "twin" token: same CoinGecko category, highest 30d return correlation from OHLCV, deeper pool (top pools). User enters a tax rate → estimated tax saved. One Jupiter tx sells the loser and buys the twin, signed with the wallet. Export a CSV with the CoinGecko price at execution, as the cost-basis record.
- Why now: wallet PnL covers Solana (Sep 2026); the tax year ends in 19 days. Judging test "would someone use it next week?": literally this month.
- Prior art: tax dashboards only ([DeFolio](https://medalist.build/projects/ethglobal/defolio-8y4pi) $250, [Polytax](https://medalist.build/projects/ethglobal/polytax-i1m66) none, [financoor](https://medalist.build/projects/ethglobal/financoor-mmdca) $25). None executes a harvest or keeps exposure. Zero matches in this hackathon.
- Demo beat: paste a wallet → "$1,240 harvestable · keep 0.91-correlated exposure via twin" → sign → report downloads.
- Fit: web app in TS/React (your strength); no emulator needed. Risk: tax rules vary, so show a "not tax advice / check your jurisdiction" note and make no wash-sale claims.

**N4 Bag Desk: an agent that sells your illiquid bag over the counter, never into the pool** (Agents). **Score 15**
- Pitch: "Your agent posts a Blink offering your long-tail bag at the CoinGecko price minus x%; buyers fill it; the pool is never touched."
- Mechanism: the agent's wallet holds the bag. A Solana Action endpoint builds the tx (bag → buyer, USDC → agent), the agent co-signs server-side, the buyer signs in their wallet. Price comes from CoinGecko onchain price on every request. Guardrails: pause on a >x% move, on falling pool liquidity, or on bad Token Info flags. Every fill is logged with the price it used.
- Prior art: [Sigma86](https://medalist.build/projects/ethglobal/sigma86-v6oo6) (DAO TWAP vault, none), [watermark](https://medalist.build/projects/ethglobal/watermark-68230) (DAO market-making, 1inch 3rd), [Tare](https://medalist.build/projects/ethglobal/tare-zt2w0) (x402 quote agent). None sells via Blinks at a fair price on Solana.
- Demo beat: the Blink unfurls on X / dial.to → a buyer fills → the agent re-quotes live. Downside: Agents is the most crowded track (~519).

**N1 RingSwap: TapTrade for a group** (Seeker). **Score 12**
- 3–4 people at a meetup each enter "have X, want Y". A matcher finds a cycle, prices every leg at the CoinGecko price, and builds one tx; everyone signs and the last signer submits. Prior: [Sparky](https://medalist.build/projects/ethglobal/sparky-1kkbd) (CoW on Starknet, no prize). Too heavy to build and demo with emulators only → best as A's v2.

**Rejected in round 2**: price duel between friends (crowded: [Alpha Arena](https://medalist.build/projects/ethglobal/alpha-arena-t6ocr), [Défi](https://medalist.build/projects/ethglobal/defi-e9zii) finalist, [Tap Tap Revolution](https://medalist.build/projects/ethglobal/tap-tap-revolution-fnvdt)); "Deeper Twin" correlation-exit (folded into Harvest); cash-meetup rate lock (needs an escrow program; trust problem); gift baskets (weak usefulness).

**Emulator-only impact on A (TapTrade)**: NFC and camera QR between two emulators are impractical. Use a share link / deep link as the handoff. Add a **demo desk**: a proxy-side counterparty bot on devnet, so one judge with one emulator can finish a trade. Score holds at about 15.

### Revised ranking
1. **Harvest** (Trading) 17: best fit for solo web skills and an emulator-only setup; strong timing.
2. **TapTrade** (Seeker) 15: best track odds, most phone-native.
3. **Bag Desk** (Agents) 15: novel, but in the most crowded track.
4. Weekend Oracle 14 · Counterparty X-ray 14 · Pocket Tape 13 · RingSwap 12.
Different projects can go into different tracks; one project = one track.

## Recommendation (pending your pick): A TapTrade in the Seeker track, or N2 Harvest in Trading
Why: the fewest entries (~138), the most novel mechanism, it only makes sense on a phone, CoinGecko is the price of the trade itself, and the Solana flow is real (an atomic two-signer tx). SKR as a quote asset adds Seeker bonus points.

### Build plan (Dec 12–15)
1. **Day 0.5, spike**: `npx solana-mobile@latest create` (Expo template). Confirm Fake Wallet supports `signTransactions` (partial sign) on 2 emulators or emulator + phone; serialize a partially signed v0 tx into a QR, scan it, co-sign, send on devnet. **Riskiest step; if it fails, fall back to card B/E.**
2. **Proxy**: Cloudflare Worker (cf CLI) holding `COINGECKO_API_KEY`. Routes: `/quote?mint&amount` (onchain simple token_price + top pools → slippage estimate), `/safety?mint` (Token Info: mint/freeze authority, holders). The key never goes in the APK.
3. **App screens**: Connect (MWA / Seeker Connect) → Maker: pick token + amount, live CG price, spread ±% → QR (expo-camera) → Taker: scan, price check vs CG, safety flags, savings vs DEX, Sign & Send → Receipt (tx sig, explorer link, CoinGecko attribution).
4. **Settlement**: devnet test mints mirrored to mainnet CG prices (labelled clearly), plus a mainnet toggle. Quote assets: USDC and SKR.
5. **Stretch**: NFC transport (react-native-nfc-manager); x402 instead of the proxy.
6. **Submit**: APK on a GitHub release, README (setup, `.env.example`, "How CoinGecko is used", "How Solana Mobile is used", screenshots), 3-min video, posts tagging @coingecko_api @superteam @solanamobile.

### Files (new repo)
- `research-long-tail.md`: this log
- `app/` (Expo from template): `src/tx/buildSwap.ts`, `src/screens/{Maker,Taker,Receipt}.tsx`, `src/api/cg.ts`
- `proxy/` Worker: `src/index.ts`, `wrangler`-free cf config, `.env.example`

### Verification
- Spike: a two-signer devnet tx lands; check it on the explorer.
- Unit-test the slippage estimate against a real Solana pool's reserves from CoinGecko.
- `unzip -p app.apk | strings | rg -i "CG-|x-cg-pro"` returns nothing.
- Clean install on an emulator with Fake Wallet: connect → maker QR → taker scan → sign → receipt, end to end.

## Unresolved questions
- Do you have a physical Android phone? Two emulators work, but phone + emulator makes a better demo.
- One entry (Seeker) only, or also D in the Trading track (separate project allowed)? Solo, 3.5 days: tight.
- Settle on devnet with mirrored mints, or on mainnet with small real amounts?
- Did you claim the Analyst key (form closes Dec 12, 23:59 UTC)? Megafilter/insights need it; x402 is the fallback.

## Mentor message (paste to @beeman_nl / Solana Mobile Discord)
"Building TapTrade for Long Tail's Seeker track: two phones swap a long-tail SPL token in person at the CoinGecko fair price. The maker partially signs a v0 tx via MWA signTransactions, the taker scans it, verifies the price, co-signs and submits. No pool, no slippage. Q: does Fake Wallet / Seed Vault support partial signTransactions for a tx where the other party is fee payer? And does an SKR quote option count toward the SKR bonus?"
