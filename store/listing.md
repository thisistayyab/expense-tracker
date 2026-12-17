# Suffice — Store Listing

Prepared for the v1.0.1 launch on Google Play. Character counts are for the store fields and must
be re-checked after any copy edit. Claims here are limited to what the shipped app does.

## Identity

| Field | Value |
| --- | --- |
| App name | **Suffice** |
| Developer | **Taylance Tech** |
| Android package | `com.taylancetech.suffice` |
| Version | 1.0.1 (versionCode is set by EAS; the first production build is 1) |
| Primary category | Finance |
| Tags | Expense tracker, Budget, Personal finance |
| Price | Free, no in-app purchases, no ads |
| Content rating | Everyone / PEGI 3 (from the questionnaire) |
| Target audience | 18 and over (not directed to children) |
| iOS bundle identifier | `com.taylancetech.suffice` (not submitted in this release) |

**Name meaning:** *Suffice* is the English verb meaning "to be enough." It is not an acronym and is
spelled s-u-f-f-i-c-e. The name is deliberate: the app promises one sufficient daily number, not a
complete financial dashboard.

The package `com.taylancetech.suffice` cannot be changed after the first upload. Confirm the name
and trademark clearance for **Suffice** before the store record is made public.

## Google Play listing

**App name (30):** `Suffice`

**Short description (80):**
`Private, offline expense tracking. No account, no bank link, no analytics.`

**Full description (4000):**

Suffice is a private expense tracker for people who want the answer, not another dashboard. The
name comes from the verb meaning "to be enough" — one number for what is left to spend today.

Log what you spend in seconds, set one budget, and see what is safe to spend today. No account, no
bank connection, no ads and no analytics. Your entries stay in a local database on your device.

WHAT YOU CAN DO
• Log an expense, income or transfer with the native number pad — plus optional transaction fees
• Manage multiple accounts and customisable categories in your active currency
• Name what you bought and add a place or note when it matters
• Set an overall budget and optional category limits
• See safe to spend, progress and the bills still ahead
• Review six months of spending and income
• Track recurring bills and get a local reminder before they are due
• Keep a running total of cards, loans and mortgages in Debts
• Get a monthly report of every closed month, with a PDF statement you can save, print or share
• Lock the app with your fingerprint, face or device passcode
• Export CSV or a complete JSON backup whenever you choose

WHAT IT DOES NOT DO
• No bank connection or account sign-up
• No cloud sync, ads, tracking or third-party analytics
• No currency conversion — every entry keeps the currency it was entered in
• No subscription

WHO IT IS FOR
Anyone who wants a calm, legible record of their own spending without handing their financial
life to a data business.

A NOTE ON YOUR DATA
Everything is stored on this device. The app makes no network calls. Uninstalling the app removes
its database. Android cloud backup is turned off for the app. Export a backup before changing
phones. Backups, CSV exports and report PDFs are ordinary files and are not encrypted by Suffice;
store them somewhere you trust.

**Graphic assets:**

| Asset | Spec | File |
| --- | --- | --- |
| Store icon | 512 × 512 PNG, opaque | `store/assets/play-icon-512.png` |
| Feature graphic | 1024 × 500 PNG or JPEG, no transparency | `store/assets/play-feature-graphic.png` |
| Phone screenshots | At least 2; 16:9 or 9:16, 1080 × 1920 or taller | capture from the shipped build |

Regenerate the icon and feature graphic with:

```bash
python scripts/generate-store-assets.py
```

**Screenshot plan** (capture from the shipped build on an Android device or emulator, not from the
design mockups):

1. **Overview** — populated hero, budget cards and recent rows.
2. **Add** — native keyboard visible, amount and item name filled, Save enabled.
3. **Budgets** — overall card and at least three category states (normal, warning, over).
4. **Insights** — breakdown, trend and one insight card.
5. **Reports** — a closed month with its summary and the PDF card.
6. **Debts** — a card, a loan and the running total.
7. **Activity** — grouped days, search and one active filter.
8. **Privacy** — the in-app plain-language privacy screen.

Rules:

- Use sample data only: no real names, merchants, balances or card digits.
- Light theme for the first three, dark for at least two. No device frames required.
- Capture at default text size. A 200% accessibility capture belongs in review notes, not in the
  store carousel.
- No text overlays that claim a feature the screenshot does not show.
- Do not use `blueprints/designs/mockups/png/*.png`; they are design references.

Capture commands (after installing the build):

```bash
mkdir -p store/screenshots
adb exec-out screencap -p > store/screenshots/android-01-overview.png
```

Do not use the `dev-data` fixture screen for store screenshots; it is disabled in release builds.
Enter a small set of sample entries by hand.

## App content declarations

| Play Console form | Answer | Notes |
| --- | --- | --- |
| Privacy policy | Public HTTPS URL | Publish `store/privacy-policy.md` at a stable URL. Required for all apps. |
| App access | All functionality is available without special access | No login or account. Paste the review steps below. |
| Ads | No ads | No advertising SDK or ad ID. |
| Content rating | Complete the questionnaire | No violence, sexual content, profanity, drugs, gambling, user-generated content, social features, location sharing or digital purchases. Expected result: Everyone / PEGI 3. |
| Target audience | 18 and over | Not directed to children; matches the privacy policy. |
| Data safety | No data collected or shared | Full answers below. |
| Government apps | No | |
| News | No | |
| Health apps | No health features | |
| Financial features | **My app doesn't provide any financial features** | The form is required for every app. Suffice records entries the user types. It does not lend, bank, transfer money, trade, or give financial advice. |
| Exact alarms | No restricted permission used | Neither `SCHEDULE_EXACT_ALARM` nor `USE_EXACT_ALARM` is declared (`USE_EXACT_ALARM` is explicitly blocked in `app.json`). Local reminders run best-effort without special alarm permissions. |
| App category and tags | Finance; Expense tracker, Budget, Personal finance | |

### Data safety answers

| Question | Answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | No |
| Data types collected | None |
| Data types shared with third parties | None |
| Is all user data encrypted in transit? | Not applicable — the app makes no network calls and transmits no data |
| Does your app allow users to create accounts? | No |
| Data deletion request | Users delete everything in the app with **Settings → Delete all data**, or by uninstalling. There is no account and no server-side data. |
| Ads or analytics | None |
| Crash reporting SDK | None |
| Bank connection | No |
| Permissions | Notifications (optional), biometrics (optional, handled by the OS), document picker and share sheet (user initiated). No microphone, camera, location, contacts or advertising ID. |
| Device backup | Android cloud backup is disabled (`android.allowBackup: false`). |

The app config declares `USE_BIOMETRIC` and `USE_FINGERPRINT` (`SCHEDULE_EXACT_ALARM` is not
declared, and `USE_EXACT_ALARM`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE`
and `WRITE_EXTERNAL_STORAGE` are blocked in `app.json`). In a compiled Android release build,
libraries merge `INTERNET`, `VIBRATE`, `POST_NOTIFICATIONS` and `RECEIVE_BOOT_COMPLETED` (and
`expo-notifications` transitively bundles `firebase-messaging` / `ShortcutBadger` manifest entries
even though remote notifications are disabled on iOS and no push server or token registration runs
in the app).

## Review notes

Suffice has no login. To review the full app:

1. Complete onboarding with the default region and currency.
2. Add an expense from the + button on Overview (tap **More details** to also try an optional fee).
3. Add a backdated expense in a previous calendar month so a closed month exists in Reports.
4. Set a budget from Budgets.
5. Open Settings → Data → Export CSV to see the share sheet.
6. Open Settings → Monthly reports to see the closed month and its PDF card.
7. Open Settings → Debts to see the debt tracker.
8. App lock is optional and uses the device's own authentication.

No special hardware is required. Local bill reminders and the month-end report notification need
notification permission; denying it leaves the in-app Bills due card and Reports screen working.

## App Store copy (kept for a later iOS release)

**Promotional text (170):**
> Know what is left before you spend it. Suffice turns your own entries into a daily safe-to-spend
> number, calm budgets and clear patterns — all stored on your phone.

**Keywords (100):**
`expense tracker,budget,offline,private,spending,money,finance,recurring,no bank,local`

## Privacy and support URLs

- Privacy policy: publish `store/privacy-policy.md` at a stable public HTTPS URL (e.g.
  `https://taylancetech.com/suffice/privacy`).
- Support email: `support@taylancetech.com` (ensure this mailbox is active and monitored).
- Marketing URL: optional; omit until a dedicated site exists.
- **The live HTTPS privacy policy URL is a submission blocker until it resolves publicly.**
