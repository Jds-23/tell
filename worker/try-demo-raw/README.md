# Raw demo posts for /try

Each `<id>.json` is the unmodified response of X's public syndication endpoint
(`https://cdn.syndication.twimg.com/tweet-result?id=<id>&token=<token>&lang=en`, the
same data `react-tweet/api` `getTweet` returns), pretty-printed with `jq`. The posts are real
and public. Nothing was edited.

`since` is the post time taken from the snowflake id:
`floor(((id >> 22) + 1288834974657) / 1000)`.

The verdicts below come from the live API
(`https://exit-check-api.joydeepsingha68.workers.dev/check`) at **2026-12-13T15:05:30Z**.
They are live and will change as trading continues. Recheck them before you write any demo text.

| # | Post | Token in post | since | /check result |
|---|------|---------------|-------|---------------|
| 1 | https://x.com/EarlyChad_/status/2127050680779038921 | CA `Ht6NzHQ2fhsbV8DFBEGuQcWRoTroNcuLrhY8JdNU4wvw` ($FORTNITE2) | 1795963375 (2026-11-29T14:42:55Z) | **red**: "Almost everyone who bought since this post is losing money." (price −98% since the post, 388 of 389 buyers underwater) |
| 2 | https://x.com/gandreou007/status/2130997205280690566 | `$PYTH` resolves to one token, `HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3` | 1796904300 (2026-12-10T12:05:00Z) | **green**: "No major warning signs since this post." |
| 3 | https://x.com/PhoenixTrade/status/2131066446184657232 | `$JTO` resolves to one token, `jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL` | 1796920808 (2026-12-10T16:40:08Z) | **yellow**: "4 in 10 people who bought since this post are losing money." |
| 4 | https://x.com/iamkadense/status/2131857354627195220 | `$BONK`, ambiguous (2 candidates) | 1797109375 (2026-12-12T21:02:55Z) | **ambiguous / unknown**: "Several tokens use this ticker, so I will not guess." |
| 5 | https://x.com/whalewatchalert/status/2130276403182506182 | `$Fartcoin`, ambiguous (2 candidates) | 1796732447 (2026-12-08T12:20:47Z) | **ambiguous / unknown**: "Several tokens use this ticker, so I will not guess." |

## Why each was chosen

1. **EarlyChad_ / $FORTNITE2**: a typical caller promo ("My $FORTNITE2 call… CA: …"). It has a
   contract address in the text, so it shows the CA path. Red verdict.
2. **gandreou007 / $PYTH**: a promo-style post about Pyth from a public account that regularly
   promotes $PYTH. The ticker maps to one Solana token. Green verdict.
3. **PhoenixTrade / $JTO**: the Phoenix exchange's official account promoting $JTO's 24h gain.
   The ticker maps to one token. Yellow verdict.
4. **iamkadense / $BONK**: plain shill ("Reminder to stack $BONK for the next cycle"). It returns
   the ambiguous picker. Candidates:
   - `BonkUg9t46HnxF4erZzmnB4Ae6oEcDS4V66zqUoUhwWY`, name "Bonk", liquidity about $1.71M. This is
     **not** the real BONK, yet it is listed first because it has more liquidity. When picked it
     gives "unknown: Too early to tell: very few trades since this post."
   - `DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263`, the real Bonk, liquidity about $0.56M. When
     picked it gives **yellow**: "4 in 10 people who bought since this post are losing money."

   This makes a good demo of why the tool refuses to guess.
5. **whalewatchalert (Whale Watch by Moby) / $Fartcoin**: a well-known alert bot account. It is
   a second ambiguous example. Candidates are `9BB6NFEcjBCtnNLFko2FqVQBq8HHM13kCyYcdQbgpump`
   (real Fartcoin, about $4.27M liquidity; when picked it gives **yellow**: "Wallets that bought
   cheaper, before this post, sold $2.5k since.") and `GqhAW4aZaxpfi4qx3y2haxHTGdLsNSU1pmFSYJvci5Lb`
   (about $21.5k liquidity). Its ticker in the text is mixed-case (`$Fartcoin`). It is optional:
   drop it if four posts are enough.
