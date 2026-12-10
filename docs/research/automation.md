# Can Pao log entries by itself?

Researched 2026-12-01. Question: can a member's spending reach Pao without typing it, and what would Pao need to accept it?

## Verdict

| Path | Works for a Thai household? | Confidence |
| --- | --- | --- |
| Android bank or LINE notification → MacroDroid/Tasker → Pao API | Yes, with caveats per bank | Medium: real notification text is unverified |
| Bills logged by Pao itself on their due date (Nitro scheduled task) | Yes, no phone involved | High, but the feature is experimental |
| iPhone Wallet "Transaction" automation → Pao API | No: Apple Pay is not available in Thailand | High |
| iPhone Shortcut run by hand (Home Screen icon, Back Tap) → Pao API | Yes, but it is a faster manual entry, not automation | High |
| Share a payment slip into Pao (Web Share Target) | Android Chrome only, Pao must be installed; never on iPhone | High |

Every phone-side path needs the same thing from Pao first: **a per-member token and an endpoint that accepts an entry**. Build that once and the phone side is setup, not code.

## 1. What Pao needs: per-member API keys

better-auth's API Key plugin is a separate package since 1.5: `@better-auth/api-key`, with `apiKey()` on the server and `apiKeyClient()` from `@better-auth/api-key/client`. ([docs](https://better-auth.com/docs/plugins/api-key), [1.5 release](https://better-auth.com/blog/1-5))

```ts
import { betterAuth } from "better-auth"
import { apiKey } from "@better-auth/api-key"

export const auth = betterAuth({
    plugins: [
        apiKey()
    ]
})
```

- Requests carry the key in the `x-api-key` header by default (`apiKeyHeaders` changes it). ([reference](https://better-auth.com/docs/plugins/api-key/reference))
- Keys are stored hashed in an `apikey` table by default; per-key expiry (`expiresIn`), rate limits and `permissions` are supported. List and delete are session-only endpoints, which fits a "Your keys" list in settings. ([reference](https://better-auth.com/docs/plugins/api-key/reference), [advanced](https://better-auth.com/docs/plugins/api-key/advanced))
- Check a key on the server with `auth.api.verifyApiKey({ body: { key, permissions } })`.
- **Do not turn on `enableSessionForAPIKeys`.** It makes a key act as a full signed-in session. Third-party reports say a leaked key could then register a passkey, i.e. take over the account. Verify the key only on the one "add entry" endpoint and give it a narrow permission such as `{ entries: ["create"] }`.
- Pao's auth config lives in `src/lib/auth.ts:108`; the client in `src/lib/auth-client.ts`.

Unverified: whether 1.6/1.7 changed this API (GitHub source not read).

## 2. Android: bank notifications → HTTP POST

Both apps need **Notification access**.

**MacroDroid** ([trigger](https://wiki.macrodroid.com/wiki/index.php/Trigger:_Notification), [HTTP action](https://wiki.macrodroid.com/wiki/index.php?title=Action%3A_HTTP_Request))
- Trigger "Notification Received", limited to chosen apps, with contains/regex/excludes text filters.
- Variables: `{not_title}`, `{notification}`, `{not_text_big}`, `{not_app_package}`, `{not_timestamp}` and more.
- HTTP Request action supports POST, header params and a JSON body with magic text.

**Tasker** ([HTTP Request](https://tasker.joaoapps.com/userguide/en/help/ah_http_request.html), [variables](https://tasker.joaoapps.com/userguide/en/variables.html))
- Event > UI > Notification, filtered by owner app. Notification parts arrive as `%evtprm2`, `%evtprm3`…; the exact index map is unconfirmed, so log `%evtprm()` once.
- HTTP Request sends the body exactly as written.

**Watch out:** neither app escapes variables. A quote or newline in the notification breaks hand-written JSON. Safer: Pao's endpoint accepts the raw notification as **plain text** and parses it on the server. ([trigger-payment](https://github.com/jameshamez/trigger-payment), secondary)

**Android restrictions**
- Android 13+: a sideloaded automation app needs "Allow restricted settings" before it can get notification access; Play Store installs are exempt. ([XDA](https://www.xda-developers.com/android-13-restricted-setting-notification-listener/))
- Android 15+: notification listeners cannot read notifications that look like they contain an OTP. ([Android 15 changes](https://developer.android.com/about/versions/15/behavior-changes-all), [MacroDroid note](https://wiki.macrodroid.com/wiki/index.php/Trigger:_Notification)) Plain spending alerts are probably fine; unverified.

### Thai banks: what the notifications carry

No official source shows the push notification wording for any bank. **Capture real samples on a phone before writing a parser.**

- **KBank (K PLUS):** money in/out push alerts are off by default; enable them in the app's notification settings ([beartai](https://www.beartai.com/beartai-tips/307210), secondary). KBank's SMS alert shows what the bank knows about a card payment: `Paid THB 2,500.00 by card no. x-1234 @ COMPANY NAME 15:15 Balance THB 450,000.00` ([K-mAlert](https://www.kasikornbank.com/en/personal/digital-banking/sms/pages/k-malert-debit.aspx)). Whether push text matches is unknown.
- **SCB (SCB EASY):** the app reportedly notifies only money received via PromptPay, so spending would be missed ([SCB on X](https://x.com/scb_thailand/status/2031617665354043770), undated). **SCB Connect on LINE** alerts every debit card spend, transfer and bill payment, free ([SCB](https://www.scb.co.th/th/personal-banking/cards/debit-cards/announcement/scbconnect-debit.html)).
- **Bangkok Bank (Bualuang mBanking):** "mAlert" push alerts for payments and withdrawals cost 10 baht/month per account ([The Asian Banker](https://www.theasianbanker.com/press-releases/bangkok-bank-introduces-malert-a-new-bualuang-mbanking-service-to-notify-users-about-account-activity)).
- **KBank Live on LINE** (`@kbanklive`) alerts every in/out and card movement, free ([KBank on X](https://twitter.com/KBank_Live/status/1768608092571287699)).
- LINE alerts arrive as LINE notifications (package `jp.naver.line.android`), so the automation must also filter on the chat title (inference).

## 3. iPhone

**Wallet "Transaction" automation is not an option in Thailand.** It arrived in iOS 17 and can run without asking ([Apple](https://support.apple.com/en-us/111098), [Shortcuts guide](https://support.apple.com/guide/shortcuts/add-automations-apdfbdbd7123/ios)), but it fires only for cards in Apple Wallet. Apple's Apple Pay country list has no Thailand ([Apple](https://support.apple.com/en-us/102775), checked 2026-12-01; [Bangkok Post](https://www.bangkokpost.com/life/tech/3299269/apple-pay-launches-in-philippines-no-date-for-thailand)). Even where it works, the trigger's field names (Amount, Merchant, Card) are not documented by Apple, and some issuers omit the amount ([GitHub issue](https://github.com/RizzoG99/PersonalFinanceTracker/issues/231)).

What iPhone can do: a Shortcut with "Ask for Input" → "Get Contents of URL" (POST, `x-api-key` header) to the same Pao endpoint, run from the Home Screen, Back Tap or Siri. Faster than opening Pao, but still manual.

## 4. Pao logging bills by itself

Nitro (Pao's server, `preset: 'bun'` in `vite.config.ts`) runs scheduled tasks in-process on the `bun` preset. ([Nitro tasks](https://nitro.build/docs/tasks))

```ts
import { defineTask } from "nitro/task";

export default defineTask({
  meta: {
    name: "db:migrate",
    description: "Run database migrations",
  },
  run({ payload, context }) {
    console.log("Running DB migration task...");
    return { result: "Success" };
  },
});
```

```ts
export default defineConfig({
  scheduledTasks: {
    // Run `cms:update` task every minute
    '* * * * *': ['cms:update'],
    // Run a single task (string shorthand)
    '0 * * * *': 'db:cleanup'
  }
})
```

- Requires `experimental: { tasks: true }` and a `serverDir`; tasks live in `server/tasks/`. In Pao these options would go into the existing `nitro({...})` call; that `nitro()` accepts them is unconfirmed ([TanStack issue #5998](https://github.com/TanStack/router/issues/5998)).
- One running instance per task per server, not per cluster. Pao is self-hosted on one server, so this is fine; still make the task idempotent (a bill due date logged once).
- The cron timezone is not documented (third party says server local time). Set `TZ` explicitly.
- Product question, not a technical one: should a bill auto-log, or only remind? Today a bill's amount is set aside until it is paid (`GLOSSARY.md`, Bill), and variable-amount bills have no amount to log.

## 5. Sharing a slip into Pao

`share_target` in `public/manifest.webmanifest` lets Pao appear in the share sheet ([MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Manifest/Reference/share_target), [Chrome](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)). Files require `POST` + `multipart/form-data`; a server route can handle the POST and answer with a 303 redirect.

Support: Chrome on Android (installed PWA only), desktop Chrome/Edge, Samsung Internet. **Not iOS Safari** ([WebKit bug 194593](https://bugs.webkit.org/show_bug.cgi?id=194593) still open) and not Firefox ([caniuse](https://caniuse.com/wf-app-share-targets)). Reading the amount from a slip image would also need OCR or the slip's QR payload.

## Suggested order

1. Per-member API key + one `POST` endpoint that adds an entry (accepts plain notification text). Unlocks Android and iPhone Shortcuts.
2. Capture real notification text from each bank/LINE account the household uses; write the parser against those samples.
3. Decide whether bills auto-log or only remind; then the Nitro task.
4. Share target last: Android-only.
