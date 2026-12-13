# Chrome Web Store listing: Tell 0.3.0

Upload `extension/tell-0.3.0.zip`. Rebuild it with:

```sh
cd extension
EXIT_CHECK_API=https://exit-check-api.joydeepsingha68.workers.dev bun build.ts
rm -f tell-0.3.0.zip && (cd dist && zip -qrX ../tell-0.3.0.zip . -x '.*')
```

Never upload `dist.pem` or `dist.crx`. The store signs the extension with its own key.

---

## Store listing tab

**Title** (taken from the manifest): Tell

**Summary** (taken from the manifest, 108 chars):
Every shill has a tell. Click a token pill on X to see who's selling it to you, with CoinGecko onchain data.

**Description:**

```
Every shill post is a bluff. Tell shows you the tell: who bought early and is selling to you now.

Tell puts a coloured pill next to Solana tokens mentioned in posts on X. Spot the tell before you buy.

Click a pill and the side panel shows, for that post:
• How many people who bought since the post are now losing money
• How the price moved since the post went up
• The biggest sellers since the post, and whether they held the token before it was posted
• A risk label: High risk, Be careful or Looks okay

Posts that only mention a ticker are matched to the Solana token with that ticker. If several tokens share it, Tell won't guess: you tap the one you meant, biggest first, and there is no buy button until you do.

If you still want the token, you can buy it from the panel with your own Solana wallet. Tell opens your wallet to sign, and never sees your keys.

Onchain data from CoinGecko. Swaps through Jupiter.

Tell works on x.com and twitter.com only. No account, no tracking, no ads.
```

**Category:** Tools. (Fallback: Social & Communication.)
**Language:** English

**Graphics** (all in `extension/store/`):
- Store icon (128×128): `../public/icons/icon-128.png`
- Screenshots (1280×800):
  - `screenshot-1-feed.png`
  - `screenshot-2-check.png`
  - `screenshot-3-which-token.png`
- Small promo tile (440×280): `promo-small-440x280.png`
- Marquee: skip it.

**Official URL:** none. **Homepage URL:** leave it blank. **Support URL:** leave it blank.

---

## Privacy practices tab

**Single purpose:**

```
Tell checks a Solana token mentioned in a post on X against onchain trading data (who bought and sold since the post) and shows the result in a side panel, with an optional buy from the user's own wallet.
```

**Permission justifications:**

| Field | Text |
|---|---|
| sidePanel | `Shows the token check for the post the user clicked.` |
| storage | `Keeps the post the user last selected and their wallet's public address for the browser session, and the name of the wallet app they chose, so the side panel can show them.` |
| Host permission (exit-check-api.joydeepsingha68.workers.dev) | `Tell's own API. It returns the token check and buy quotes, and submits a buy the user signed in their wallet. No other host is contacted.` |
| Content script on x.com / twitter.com | `Finds token tickers and contract addresses in posts and adds a clickable pill next to them.` |

**Are you using remote code?** No, I am not using remote code.

**Data usage.** Tick these:
- ☑ **Financial and payment information**: the wallet public address, and the transactions the user signs for a buy.
- ☑ **Website content**: the ticker or contract address and the time of the post the user clicked.

Leave everything else unticked: personally identifiable info, health, authentication info, personal communications, location, web history, user activity.

**Certify all 3:**
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://exit-check-api.joydeepsingha68.workers.dev/privacy

---

## Distribution tab

- **Payments:** Free of charge
- **Visibility:** Unlisted
- **Regions:** All regions

## Account tab (once per developer account)

- Pay the one-time registration fee.
- Verify the contact email. The privacy page points people to it.

Then click **Submit for review**. Once the item exists, copy its **Item ID** (32 letters, shown in the dashboard and the store URL). The API needs it to publish later versions.

> If you change visibility in the dashboard later, do one manual publish before the API can publish again.
