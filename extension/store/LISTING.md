# Chrome Web Store listing: Tell 0.4.0

This updates the existing item. Don't create a new one.

- **Item ID:** `alcogddicnpplccknncbgkedjlicdbkp`
- **Live listing (0.3.0):** https://chromewebstore.google.com/detail/tell/alcogddicnpplccknncbgkedjlicdbkp

0.3.0 was taken down once and reinstated on appeal, so every claim below has to match the code and the privacy page.

## Update steps

> **Deploy the updated privacy page before you submit.** The privacy policy, the dashboard answers and what the extension does must agree. A mismatch can get the item suspended.

1. Deploy the API worker (`cd worker && pnpm run deploy`). Open https://exit-check-api.joydeepsingha68.workers.dev/privacy and check that it covers turning Tell on, automatic checks, My bags, selling and sharing. The page can be cached for up to an hour.
2. Check that the screenshots still match the build (see [Graphics](#store-listing-tab)).
3. Rebuild the zip:

   ```sh
   cd extension
   EXIT_CHECK_API=https://exit-check-api.joydeepsingha68.workers.dev bun build.ts
   rm -f tell-0.4.0.zip && (cd dist && zip -qrX ../tell-0.4.0.zip . -x '.*')
   ```

4. In the developer dashboard, open the item with the ID above. On the **Package** tab, click **Upload new package** and choose `extension/tell-0.4.0.zip`.
5. Update the **Store listing**, **Privacy practices** and **Distribution** tabs from the sections below.
6. Click **Submit for review**. 0.3.0 stays live until 0.4.0 is published.

Never upload `dist.pem` or `dist.crx`. The store signs the extension with its own key.

---

## Store listing tab

**Title** (taken from the manifest): Tell

**Summary** (taken from the manifest, 108 chars):
Every shill has a tell. Click a token pill on X to see who's selling it to you, with CoinGecko onchain data.

**Description:**

```
Tell shows who has been selling a Solana token since a post on X mentioned it. Spot the tell before you buy.

Tell puts a pill on posts on X that have a $ticker or Solana address. Once you turn it on, it checks them automatically as they come near your screen, and the pill shows the result, such as High risk, Be careful or Looks okay. If several tokens fit, it says Which one?

Click a pill and the side panel shows, for that post:
• How many people who bought since the post are now losing money (from a sample of trades when a token is busy)
• How the price moved, with a chart from before the post to now when there is enough data
• The biggest sellers since the post
• The reasons behind the risk label

Some posts only mention a ticker, and several Solana tokens can share one. If the biggest is at least twice the size of the next, Tell picks it, says so, and warns you if the next one is still fairly close. If they are too close, or all small, you choose the one you meant, and there is no buy button until you do.

If you connect your own Solana wallet, you can also:
• Buy the token from the panel
• Open My bags to see the tokens your wallet holds, what they are worth and your profit or loss
• Sell 25%, 50% or all of a token

You approve every buy and sell in your wallet. Tell never sees your private keys.

Share result on X opens a quote of the post with the result filled in. You read it and press Post yourself.

Tell asks before it sends anything, and you can turn it off at any time.

What Tell sends once it is on: for each check, the token's ticker or address and the time of the post go to Tell's server. If you connect a wallet, its public address is sent to show your holdings and get quotes, along with the amounts you pick and the swaps you sign. Once you pick an amount, Tell also gets quotes for the next tokens you view. The post's text and author are not sent.

Onchain data from CoinGecko. Swaps through Jupiter. Tell can check posts from the last 30 days.

Tell adds pills on x.com and twitter.com only. No Tell account, no ads, no analytics. A risk label is not financial advice.
```

**Category:** Tools. (Fallback: Social & Communication.)
**Language:** English

**Graphics** (all in `extension/store/`):
- Store icon (128×128): `../public/icons/icon-128.png`
- Screenshots (1280×800). **Retake all three before submitting.** They were captured on 2026-12-23, before Tell learned to spot copycats: the feed shows $STONK and $CATE as "Looks okay" because it checked copycat tokens, and the picker lists $ZEC copycats.
  - `screenshot-1-feed.png`: a feed of pills, with a check open.
  - `screenshot-2-check.png`: a "High risk" check.
  - `screenshot-3-which-token.png`: the "Which one?" token picker, on a ticker that still asks ($MASK did on 2026-12-23).
  - Nothing shows My bags or selling yet. A fourth screenshot would cover them.
- Small promo tile (440×280): `promo-small-440x280.png` (still matches)
- Marquee: skip it.

**Official URL:** none. **Homepage URL:** https://gettell.fun. **Support URL:** leave it blank.

---

## Privacy practices tab

**Single purpose:**

```
Tell helps people on X decide what to do about Solana tokens mentioned in posts. It checks a mentioned token against onchain trading data (who bought and sold since the post) and shows the result on the post and in a side panel. From that panel the user can act on the result: buy or sell with their own wallet, see how the tokens they hold are doing, or quote the post with the result.
```

**Permission justifications:**

| Field | Text |
|---|---|
| sidePanel | `Shows the token check for the post the user picked, with the buy box and share button, and the My bags tab with the user's holdings and sell buttons.` |
| storage | `For the browser session: the post the user last clicked or hovered (link, time, token, tab and check result) and their wallet's public address, so the side panel can show them. Kept on the device: whether the user turned Tell on, the name of the wallet app they last used, and whether My bags hides tiny balances. When the user shares a result and X has to load a page first, the post link, text and image are kept until that page picks them up. If it never does, they are deleted the next time X loads after a minute has passed.` |
| Host permission (exit-check-api.joydeepsingha68.workers.dev) | `Tell's own API. Only after the user turns Tell on, the extension calls it for token checks, the holdings of the wallet the user connected, and buy and sell quotes, and to submit swaps the user signed. Tell's page for connecting a wallet and signing is on the same host and passes the result back to the extension. The extension makes no API calls to any other host. Token logos in the side panel load as images from the address CoinGecko gives.` |
| Content script on x.com / twitter.com | `Finds Solana token tickers and addresses in posts, adds a pill next to them, and, once the user has turned Tell on, requests a check when a post comes on or near the screen. Only when the user presses "Share result on X", it opens X's quote box for that post and fills in the result text and image. It never presses Post.` |

**Are you using remote code?** No, I am not using remote code.

**Data usage.** Tick these:
- ☑ **Financial and payment information**: the connected wallet's public address, the holdings and profit looked up for it, buy and sell amounts, and the swaps the user signs.
- ☑ **Website content**: the ticker or address found in a post, and the post's time. After the user agrees, this is sent automatically for posts on or near the screen, not only for posts the user clicks.
- ☑ **Web history**: ticked as a precaution. Tell sends no page addresses or post links, but automatic checks show which tokens appeared in posts near the user's screen.
- ☑ **Location**: Cloudflare's request logs can include the user's IP address, for up to 7 days. Tell doesn't use it to locate anyone.

Leave these unticked: personally identifiable info, health, authentication info, personal communications, user activity.

**Certify all 3:**
- ☑ I do not sell or transfer user data to third parties, outside of the approved use cases
- ☑ I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- ☑ I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://exit-check-api.joydeepsingha68.workers.dev/privacy

---

## Distribution tab

- **Payments:** Free of charge
- **Visibility:** Public
- **Regions:** All regions

## Account tab

Nothing to redo for an update. Check that the contact email is still verified, because the privacy page points people to it.

> If you change visibility in the dashboard, do one manual publish before the API can publish again.
