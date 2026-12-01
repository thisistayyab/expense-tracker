# 02 — Monthly reports (1.0.1)

**Status:** built in phase **P8**; awaiting device verification (see `README.md`). This document was
the contract for the build and is the whole content of release **1.0.1**.

**Revised 2026-12-01 — the report is a PDF.** The long scrolling statement was replaced by a short
summary screen plus a locally rendered PDF (`expo-print`). §8.2, §9 and §10 below describe the
current build; the PDF supersedes the frozen "no PDF" ban recorded in §2 and §15.

**Fixed 2026-12-01 — "missing read permission" on Save or share PDF.** The first build moved the print
module's temp file into the cache with `File.move`, which throws `Missing 'read' permission for
accessing the file` where the file system is scoped (Expo Go keeps it inside the experience
directory). The PDF is now requested with
`base64: true` and written into a file the app creates, so no permissions on the print temp file are
needed at all.

**One line:** when a month closes, the app tells the user once; the report is a calm, structured
reading of the month that is worth the tap.

This document is self-contained on purpose. The frozen root blueprints describe 1.0.0 and are not
edited; `01-changes-since-1.0.md` lists where this feature makes them stale (routes, migration 007,
settings key, reminders fix, ADRs, risks).

---

## 1. Why this, and why now

v1 answers *"can I spend today?"* live. It never answers *"how did the month actually go?"* without
the user opening Insights and choosing a period. The end of a month is the one moment a tracker
user is naturally reflective, and it is the only moment the app can lead with something the user
did not ask for and still be welcome.

The report is the retention loop of the post-1.0 line: a reason to come back after the novelty of
logging fades, built entirely from data the user already has. No server, no model, no export, no
account.

Success is measured locally, in the product, not with analytics (ADR-001/ADR-016):

| Signal | Target |
| --- | --- |
| Report opened within 7 days of month close | ≥ 40% of active users |
| Second report opened the following month | ≥ 60% of users who opened the first |
| Report read time | 45–120 s (not a 5-second bounce, not a 5-minute scroll) |
| Entries with an item name in reported months | ≥ 60% (ADR-012), because a report of unnamed rows reads "Food & Drink" five times |

## 2. Scope

**In**

- One local notification per month boundary, on the 1st of the next month at 08:00 device-local time
  where the device allows exact alarms (see §7.7).
- Automatic report rows for every closed month that has reportable entries — created on the first
  foreground after the boundary, idempotently.
- A reports list (`/reports`) and a report screen (`/reports/[month]`).
- An unread "your month is ready" card on Overview, and a Reports entry on Insights.
- A deterministic closing note (2–3 sentences) computed from thresholds, never AI.
- Currency, transfer, fee and budget exclusions explained in the report, not hidden.
- Tests for every rule in this document that is not a colour.

**Out (explicitly, for this release)**

- PNG or image reports; server-rendered PDFs, emails or uploads. (The local PDF statement added on
  2026-12-01 is in scope — it is rendered on the device from the same report object and leaves it
  only if the user picks a destination in the share sheet.)
- Weekly, yearly or custom-range reports.
- AI-written summaries, forecasting or "advice".
- Emails, push (remote) notifications or a server of any kind.
- Background generation while the app is closed. The OS fires the notification; the numbers are
  computed when the report is opened.
- Editing, pinning or annotating a report.
- Combined multi-currency totals. Same rule as everywhere else: never convert, never sum.
- Reports for a month with no entries (see §5).

## 3. The two constraints that shape everything

1. **Nothing runs at midnight.** iOS and Android will not wake the app to compute a report, and v1
   deliberately has no background task (ADR-009). `expo-notifications` *can* deliver a scheduled
   local notification while the app is closed. So the notification is the app's only month-end
   action; the report is derived from SQLite the moment it is opened.
2. **A report may never disagree with Insights.** The report reuses the same repository queries and
   the same currency/transfer rules. A second aggregation path is how two screens start quoting
   different totals to the same user.

## 4. Lifecycle

```
last day of month, 23:59 ── nothing happens (app may be closed)
1st, 08:00 local (approx) ── OS delivers "Your November report is ready" (no numbers)
first foreground after    ── ensureClosedMonthReports(): insert missing rows
                            newest closed month: seen_at NULL (unread)
                            older backfilled months: seen_at = generated_at
report screen opened      ── markReportSeen() once; card and dot disappear
late edit / backdate      ── no regeneration: the screen recomputes from the ledger
reset all data            ── monthly_reports cleared, scheduled report notification cancelled
restore from backup       ── reports are not in the backup; regenerated on next foreground
```

The state table is deliberately tiny — it records *that* a month closed, in which currency, and
whether it was seen. It does not record the numbers (ADR-017).

## 5. When a month is "ready"

- **Closed month:** `local_date < startOfMonth(today)`, evaluated in the device's local calendar
  (`toIsoDate(new Date())`), never UTC.
- **Reportable month:** at least one row in that month that contributes money to a report — an
  `expense` (amount + fee), an `income`, or a `transfer` with `fee_minor > 0`. This is the same
  predicate `monthlyTotals` uses, so a month with only transfers is not "a month".
- A closed month with no reportable rows gets **no row and no notification**. The list says so once
  at the bottom: *"Months without entries don't get a report."*
- **Backfill on first run after upgrade:** every closed reportable month gets a row so the list is
  complete, but only the newest is unread and no notification is scheduled for a past boundary. A
  user with a year of history must not be greeted by twelve unread reports.

## 6. One report per month, in the month's own currency

A report is keyed by `month` (`YYYY-MM`), one row per month. Its `currency` is resolved from the
month's own rows, not from whatever is active today:

```
resolveReportCurrency(rows, activeCurrency):
  most reportable rows in the month  →  that currency
  tie                                →  activeCurrency if it is among the tied
  still tied                         →  alphabetical, so the result is deterministic
  no rows                            →  activeCurrency (only reachable if all rows vanished)
```

- The report renders in its stored currency with the existing `CurrencyTag` when it differs from
  the active one, plus one line: *"November was saved in USD. Your active currency is EUR — nothing
  is converted."*
- Entries in **other** currencies in the same month are counted and named in the footnote, exactly
  like Insights: *"3 entries in EUR are not included."*
- This makes a currency switch honest: the months lived in USD keep reading in USD, and the first
  EUR month starts a new report rather than rewriting an old one.

## 7. Notification

| Field | Value |
| --- | --- |
| Channel (Android) | `reports`, `AndroidImportance.DEFAULT`, created before any prompt |
| Trigger | `DATE` on the 1st of the next month at **08:00 device-local** when exact alarms are granted, otherwise approximate (§7.7) |
| Identifier | `report-YYYY-MM` (deterministic, so re-scheduling replaces, never duplicates) |
| Title | `Your November report is ready` |
| Body | `Spending, budgets and what changed. A two-minute read.` |
| Data | `{ url: "/reports/2026-11" }` |
| Permission | Requested only from a deliberate action, never on launch |

Rules:

1. **The copy carries no numbers.** The report is recomputed from the ledger and late edits are a
   supported, common action (backfilling a missed bill). A notification that says "$1,284.20" would
   become a lie the moment the user fixes an old row. Title and body name the month only.
2. **One boundary ahead.** On every foreground, `refreshReportNotification()` schedules the *next*
   boundary only, replacing the same identifier. If the app is never opened for months, the one
   schedule already delivered still fires; the rest is backfilled on the next open (§5).
3. **08:00, not 09:00.** Bill reminders fire at 09:00; two notification families at the same minute
   read like a bug. Reports lead the morning.
4. **Coexistence fix (required, part of this release).** `src/features/recurring/reminders.ts`
   currently calls `Notifications.cancelAllScheduledNotificationsAsync()` before rescheduling bills,
   which would delete the report notification on every foreground. Change bill reminders to use
   identifiers `bill-<ruleId>` and cancel only identifiers with that prefix (via
   `getAllScheduledNotificationsAsync()`), never "all". Add a test or a documented manual check that
   both families survive one another.
5. **Tap routing needs no new handler.** `RecurringRuntime` already takes
   `useLastNotificationResponse()` and pushes `data.url` when it starts with `/`. The report keeps
   that contract. Do **not** add a second response listener; two listeners double-push.
6. **Permission flow.** `settings.reports_notifications` defaults to `'1'`, but scheduling is
   effective only when permission is `granted`. The first visit to Overview after setup calls
   `requestReportPermission()` directly: the user answers the OS dialog itself, with no in-app
   pre-prompt to read first. The gate is `canAskAgain`, **not** `undetermined`: Android 13 reports
   a never-asked notification permission as `denied` (`areNotificationsEnabled()` is false) until
   the dialog has been shown, so checking the status string silently skips the prompt forever.
   Permission is requested **before** channel setup: Android 13's runtime dialog does not need a
   channel, and Expo Go 58.0.x on Android 13 throws a NullPointerException from channel reads and
   writes (expo/expo#53907), which must not be allowed to suppress the dialog. The channel is then
   created best-effort; if it fails, scheduling reports `failed` instead of pretending. On older
   Android the channel is still created before any notification is scheduled. `settings.reports_prompted`
   is written once the OS has been asked, so a dismissed dialog is not re-shown on every launch.
   Once a denial stops the OS asking (`canAskAgain` false), the Reports row offers "Open settings"
   and the in-app card remains the reminder (mirrors R10). The Reports "Turn on" row and the
   Overview card's "Turn on" are the manual retry paths while `canAskAgain` is true.
7. **Android exact timing, stated honestly.** Minute-accurate delivery needs
   `android.permission.SCHEDULE_EXACT_ALARM`, declared in `app.json`. Android 14+ denies it by
   default for new installs and the user can revoke it, so the app neither requests it on its own
   nor promises 08:00 in that state: `getExactAlarmState()` decides whether the row reads "at 08:00
   on the 1st" or just "on the 1st". Without the permission the notification is still delivered by
   the default `bestEffort` trigger, possibly later than requested.
8. **Web:** no scheduling, no notification. Report rows are generated on web too — `ReportsRuntime`
   runs the ensure pass on every platform and only scheduling is native — so the list and report
   render from SQLite exactly as on device.

## 8. Screens and entry points

| Entry point | Condition | Destination |
| --- | --- | --- |
| Overview card | newest report unseen, reports enabled | `/reports/[month]` |
| Insights entry card | any report exists | `/reports` (or the newest month with a "New" dot) |
| Settings → Library → Monthly reports | always | `/reports` |
| Notification tap | month boundary | `/reports/[month]` |
| Report row in the list | — | `/reports/[month]` |

### 8.1 Reports list — `reports/index.tsx`

**Purpose:** the index of closed months; proof that the app has been keeping the record all along.

**Layout:** back + `Reports` title → one card per year → a 60 pt row per month: month name
(15.5/600), `N entries` beneath in `textSecondary`, total spent right-aligned in `Money`, a hairline
delta pill against the previous month, and a 6 pt accent dot when unseen. A report saved in another
currency carries the existing `CurrencyTag`.

**Behavior:** rows open `/reports/[month]`. The newest unread report is pinned above its year group
as a `New` row, so a returning user does not have to scan. The list is computed from
`monthly_reports` joined with the month's spend — an edited month shows its current total, even if
it was generated weeks ago.

**States:** no reports yet ("Your first report arrives after your first full month" + "Log an
expense"); loading (two skeleton cards); error (retry, keeps the last list on screen); months without
entries are not listed, with one footnote saying so.

**Acceptance:** a fixture with three closed months shows exactly three rows, newest first, each
total equal to the report screen and to Insights for that month; the unread dot disappears after
opening the report and stays gone across a restart.

### 8.2 Monthly report — `reports/[month].tsx`

**Purpose:** the month as a bank statement — a document the user can read in under two minutes.

**Layout (revised 2026-12-01):** a short summary card, then the PDF card.

1. **Summary card** — masthead (eyebrow, month, period · currency · entries, the currency sentence
   when it differs), the three summary rows (Money in, Money out, Net change with the previous month
   and the delta), and the fine print. That is the whole on-screen statement.
2. **PDF card** — `PDF STATEMENT`, "The full month, set like a bank statement", one line naming what
   is inside, a primary **Save or share PDF** button, and "Made on this device. Nothing is uploaded."
   The button shows "Preparing PDF…" while `printToFileAsync` runs; a failure shows the reason and
   leaves the summary untouched. On web the button is replaced by "PDF statements are made in the
   mobile app." (`expo-print` on web opens a print dialog, which is not the same document.)

**Behavior:** opening the screen marks the report seen **after** a successful load. The native header
shows the month name; one sentence under the masthead appears when the report's currency differs from
the active one (*"November was saved in USD. Nothing is converted."*). The only action is the PDF:
the file is rendered from the same `MonthlyReport`, written to the cache directory as
`suffice-statement-YYYY-MM.pdf` and handed to the system share sheet (save, print, send). The PDF
comes back from `printToFileAsync` as base64 and is written to a file the app created itself; the
print module's own temp URI is not readable on every install (Expo Go scopes the file system to the
app's experience directory, so moving it fails with "Missing 'read' permission") — see §10. There is
nothing to edit, and nothing is fetched.

**States:** loading; error + Retry (report stays unread); a month with no report row (never
reportable, or removed with a restore) shows "No report for November" and the reason rather than a
blank screen — and the screen creates a missing row for a closed month itself, so a notification
tapped on a cold start never renders as "no report"; a month without income still shows its Net
change as a negative movement — it is never labelled savings.

**Acceptance:** every number equals Insights for the same month and currency to the minor unit (fees
in, transfers and other currencies out); the screen is reachable from the notification, the Overview
card, Insights and Settings; the report is never marked seen by a failed query.

### 8.3 Entry-point behaviour

- The Overview card is one line plus a `New` pill, above Recent activity. An `×` marks the report seen
  and removes the card without opening it — dismissing is not a trap.
- The Insights entry sits between the screen title and the period control, because it is month-scoped
  while the control is period-scoped. It reads *"November report is ready"* (unread) or *"Monthly
  reports"* (seen), with the report count as its value.

## 9. What the report says

The PDF is a statement, not a magazine page: one document, read top to bottom. Amounts are
`formatMoney` (tabular on paper), never a bare number. The screen shows sections 1, 2 and 9 only;
the other sections exist in the PDF, in the same order and from the same report object.

1. **Masthead**: eyebrow `MONTHLY STATEMENT`, `November 2026`, and one line
   `1–30 November 2026 · USD · 24 entries`. A month in another currency adds one sentence that it was
   saved that way and nothing is converted.
2. **Summary**: three rows — Money in, Money out, Net change — this month's amount with the previous
   month's beneath it, and a percentage delta on the right when the previous value was positive. Net
   change is income − spending and may be negative: it is a movement, not a claim of savings.
3. **Activity**: every reportable row in the report's currency, oldest first — a date gutter
   (`NOV 9`), the item name (falling back to place, then category, then `Expense`/`Income`/`Transfer
   fee`), `Category · Account` beneath it, and the signed amount right (`−$86.40`, `+$2,400.00` in
   income green). The signed lines sum exactly to Net change. A month whose entries were deleted
   renders "No entries in USD this month" under the header rather than a blank sheet.
4. **Details**: six rows — entries, spend days, no-spend days, busiest day (date + amount), average
   per spend day, fees paid. Derived from `sumSpentByDay`, not new SQL.
5. **Spending by category**: name, share, amount — one row per category plus `Other`; tapping a
   category opens Activity filtered to that month and category. Same query as Insights, therefore the
   same total to the cent.
6. **Bills**: `4 bills posted · $560.99` when any row has a `recurring_id`. No auto/manual split in
   this release.
7. **Budgets** (only when monthly limits existed in that currency): the overall result ("Stayed under
   by $86.20" / "Over by $12.00") and up to four category rows with the month's own limit — a
   `budgets.month` override wins over the standing limit, using the same `buildBudgetPlan` composition
   with `isCurrentPeriod: false`.
8. **Notes**: up to three deterministic sentences, in priority order: biggest category share ≥ 40%;
   spend change ≥ 10% either way; ≥ 10 no-spend days; over budget; ≥ 3 bills posted; named share
   ≥ 60% (praise, not a nag). No sentence when nothing qualifies — a silent month is allowed to say
   nothing.
9. **Fine print**: transfers excluded; other-currency count excluded; and one honesty line that
   distinguishes this screen from a printed statement: *"Calculated from your entries — editing an old
   entry updates this report."*

Empty and error states are real (§8.2): a month with no report row shows a quiet "No report for
November", not a blank screen (a month whose entries were deleted *after* the row existed still
lists, at zero); a failed query shows the error and a Retry, and does **not** mark the report seen.

## 10. Design composition and measurements

*(The mockup exists: `blueprints/designs/mockups/png/report.png` and `dark-report.png`, generated by
`blueprints/designs/build.mjs` from the tokens in `04-design-system.md`. It is the long-form page —
the whole statement in one frame — so it is excluded from the 390 × 844 contact sheets. The example
month in it is internally consistent: the 24 signed lines sum to `$886.20`, the category rows sum to
`$1,513.80`, and 21 spend days + 9 no-spend days = 30. It doubles as the expected copy of a real
report.)*

**Composition (revised 2026-12-01):** the long sheet moved to paper. The screen is a summary card
(masthead → summary → fine print) plus one card that makes the PDF; the PDF is the statement —
masthead → summary → dated ledger → details → categories → bills → budgets → notes → fine print, in
that fixed order, separated by hairlines.

1. **Screen sheet**: one `Card variant="glass"` holding the masthead, the three summary rows and the
   fine print. The ledger is not mounted in the app, so a month with hundreds of entries costs
   nothing to open and the screen never becomes a scroll.
2. **Masthead**: 20/18 padding; eyebrow 11/700 letter-spaced `text3`; month 24/700 `textPrimary`;
   period/currency/entry line 12.5 `text2`, tabular. No ink cover and no hero amount.
3. **Summary**: a `SUMMARY` label, then three rows — label 14.5 left, amount 15.5/600 right with the
   previous month 11.5 `text3` beneath, delta 10.5/700 in a 44 pt column. Net change is 20/600 and the
   only emphasized row. Delta colour: spending up coral, spending down income-green; net change
   inverted.
4. **Activity ledger**: 10/18 rows with a 48 pt date gutter at 10/700 `text3`; title 14.5/600 with
   `Category · Account` at 11.5 `text2`; amount 14.5/600 tabular right. Income is the only green
   amount. Full-width hairlines between rows.
5. **Details and categories**: 38 pt table rows, label 14 `text2` (categories in `textPrimary`),
   amount 14/600 tabular. Category rows add a 38 pt share column at 11.5 `text3` and are pressable.
6. **Budgets**: overall line 14.5/600 income-green or `danger`, then up to four rows with
   `spent of limit` and a 5 px progress bar using the existing threshold colours.
7. **Notes**: 14/20 body after a `NOTES` hairline, bold only on the numbers. No accent-soft box.
8. **Fine print**: 11.5 `text3` at 17 line height, the last block in the sheet.

**Print sheet (PDF, added 2026-12-01).** A4 at 72 PPI —
`printToFileAsync({ width: 595, height: 842, base64: true })` and
`@page { size: 595px 842px; margin: 42px 46px 46px }` — one ink colour on white, no gradients, no
images, so it prints cleanly and its text is selectable. `SUFFICE` and `MONTHLY STATEMENT` sit on a
deep rule, the month follows at 25 px, then the nine blocks of §9. Ledger rows are `break-inside:
avoid` under a repeating `thead`, and a `tfoot` restates Net change so the printed column visibly adds
up. Income is the only coloured amount (emerald); an overspend is the only red. Budget bars are 4 px
divs rather than images. Every dynamic string passes through `escapeHtml` first — a merchant named
`<b>Lunch</b>` prints as that name.

The screen is read-only: no FAB, no overflow menu, no pull-to-refresh. Its only action is the PDF.

Checklist for the report screen, in addition to the shared rules in `07-page-designs.md`:

- [ ] The screen is a short summary card (masthead, three summary rows, fine print) and a PDF card; it
      is not a scroll through the ledger.
- [ ] At 200 % text the summary amounts wrap rather than clip and nothing scrolls horizontally.
- [ ] The PDF opens in a viewer with selectable text, the ledger's signed lines sum to Net change, and
      the file is named `suffice-statement-YYYY-MM.pdf`.

## 11. Flow

```mermaid
flowchart TD
  A["Month ends (device local)"] --> B["OS delivers local notification<br/>1st, 08:00 · month name only"]
  B --> C{"App opened?"}
  C -- "no" --> C
  C -- "yes" --> D["ReportsRuntime on foreground"]
  D --> E{"Closed month reportable<br/>and no row?"}
  E -- "yes" --> F["INSERT monthly_reports<br/>currency = majority currency of that month"]
  E -- "no" --> G["Nothing to insert"]
  F --> H{"Newest closed month?"}
  H -- "yes" --> I["seen_at NULL<br/>Overview card + Insights dot"]
  H -- "no" --> J["seen_at = generated_at<br/>backfilled, quiet"]
  I --> K["Tap: card · notification · Insights · Settings"]
  K --> L["/reports/2026-11<br/>useMonthlyReport"]
  L --> M["Same queries as Insights<br/>+ daily stats, budgets, bills"]
  M --> N["buildMonthlyReport<br/>statement → sections → notes"]
  N --> O["markReportSeen() once"]
  O --> P["Card and dot disappear"]
  L --> Q{"Query failed?"}
  Q -- "yes" --> R["Error + Retry<br/>stays unread"]
```

Guarantees:

- Nothing is computed while the app is closed. The OS delivers the notification; the report is derived
  from SQLite the moment it is opened (ADR-018).
- The notification never contains an amount, so a late backdated entry cannot make it wrong; the report
  recomputes and stays the only source of figures (ADR-017).
- Generation is idempotent: launching four times after a boundary leaves one row per month, and a month
  with only transfers never gets a report.
- Only the newest closed month is unread; upgrading with a year of history does not produce twelve
  alarms, and no notification is scheduled for a boundary that already passed.
- The report and Insights share queries, so their totals cannot drift; a failed load never marks a
  report seen.
- One report per month in the month's own majority currency; other currencies are counted in the
  footnote and never converted.
- Bill reminders and the report notification coexist: each cancels only its own identifier prefix,
  never the whole scheduled set.

## 12. Data and code shape

**Migration 007** (append-only; `006` is debts) — register in `src/lib/db/migrate.ts` after
`migration006`; `LATEST_SCHEMA_VERSION` then reads 7:

```sql
CREATE TABLE monthly_reports (
  month        TEXT PRIMARY KEY
               CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'
                      AND substr(month, 6, 2) BETWEEN '01' AND '12'),
  currency     TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  seen_at      TEXT
);
CREATE INDEX idx_reports_month_desc ON monthly_reports(month DESC);
```

**Derived report formulas** for a closed month `m` (`YYYY-MM`):

```
reportable(m)      = EXISTS a row in m, in the report currency, with
                     type='expense' OR type='income' OR (type='transfer' AND fee_minor > 0)
reportCurrency(m)  = currency of the most reportable rows in m;
                     ties → active currency, then alphabetical   (pure, tested)
spent(m)           = SUM(amount_minor + fee_minor) WHERE type='expense'
                   + SUM(fee_minor) WHERE type='transfer'       -- same as `sumSpent`
income(m)          = SUM(amount_minor) WHERE type='income'      -- same as `monthlyTotals`
net(m)             = income(m) - spent(m)                       -- the statement's Net change
spendDays(m)       = COUNT(DISTINCT local_date) where spent(day) > 0
noSpendDays(m)     = daysInMonth(m) - spendDays(m)
avgSpendDay(m)     = spent(m) / spendDays(m)                    -- null when spendDays = 0
daysInMonth(m)     = COUNT(DISTINCT local_date) in m that have any transaction
                     observed, else the calendar length of m
```

Fees sit inside `spent`; a transfer's principal never does. `monthly_reports` records only `month`,
`currency`, `generated_at` and `seen_at` (ADR-017), and is **not** in the JSON backup.

**Settings:** `reports_notifications` — `'1'` (default when absent) or `'0'`;
`reports_prompted` — `'1'` once the OS notification permission has been requested;
`notification_cleanup` — `'1'` once pre-identifier bill reminders were cancelled after the upgrade.

**Domain** — `src/lib/domain/monthly-report.ts`, pure, no React/SQLite:

```
resolveReportCurrency(rows: CurrencyCount[], activeCurrency: string): string
reportMonthRange(month: string): {month, from, to, previous: {month, from, to}}
reportMonthLabel(month: string): string
buildMonthlyReport(input: MonthlyReportInput): MonthlyReport   // statement + details + narrative
buildReportStatement(entries): ReportStatement                 // dated, signed ledger lines
buildReportNarrative(input): string[]                          // thresholds in §9.8
```

**Repositories**

- `src/lib/db/repos/reports.ts` (new): `listReportMonths`, `getReport`, `markReportSeen`,
  `ensureClosedMonthReports({today, activeCurrency})` → `{created, markedUnread}`,
  `listReportableMonths(db, {beforeMonth})` returning `{month, currencies}`, and
  `listReportStatement(db, {currency, fromDate, toDate})` for the dated ledger.
- Add to `transactions.ts`: `reportEntryStats(db, {currency, fromDate, toDate})` returning
  `{entries, expenseEntries, namedExpenses, recurringPosts, recurringMinor, transferCount}` in one
  pass.
- Reused unchanged: `sumSpent`, `sumSpentByCategory`, `sumSpentByDay`, `sumFees`, `monthlyTotals`,
  `countSpentInOtherCurrencies`, `listBudgets`, `listCategories`, `buildBudgetPlan`.

**Features / routes**

```
src/lib/domain/monthly-report.ts             pure composition + narrative
src/lib/db/migrations/007-monthly-reports.ts migration 007
src/lib/db/repos/reports.ts                  lifecycle + readiness queries
src/features/reports/useMonthlyReport.ts     one load, parallel queries, request-id guard
src/features/reports/statementHtml.ts        pure, escaped HTML for the PDF statement (tested)
src/features/reports/exportReport.ts         printToFileAsync (base64) → named cache file → share sheet
src/features/reports/ReportsRuntime.tsx      foreground: ensureClosedMonthReports + refresh notification
src/features/reports/notifications.ts        channel, schedule, cancel, permission mapping
src/app/reports/index.tsx                    list, grouped by year
src/app/reports/[month].tsx                  detail; marks seen on successful load
```

Mount `ReportsRuntime` beside `RecurringRuntime` in `src/app/_layout.tsx`. Register both routes in the
root `Stack` with `detailOptions` (titles `Reports` and the month name). Keep `src/app/` thin: no SQL,
no math.

## 13. Edge cases and their rulings

| Case | Ruling |
| --- | --- |
| App not opened for 3 months | Only the already-scheduled notification fires. All closed months backfill on next open; newest unread. No burst. |
| User travels across timezones at the boundary | Month membership uses `local_date`; the notification fires at 08:00 in the device's *current* zone. A 23:59 entry on the 31st stays in that month. |
| Currency switched mid-month | Report currency = majority currency of that month (§6). A tie resolves to the active currency. Other-currency footnote always shown. |
| Month has only transfers | Not reportable, no row. Transfer **fees** are reportable, so a fee-only month does get a report. |
| All entries of a closed month deleted later | Row stays and the statement renders at zero with "No entries in USD this month"; the list still lists the month so the user is not confused by a disappearing report. |
| Reset all data | `monthly_reports` is cleared in the same typed reset; the scheduled report notification is cancelled. |
| Restore from backup | Reports are derived state and stay **out** of the JSON backup (no format/version change); `ensureClosedMonthReports` rebuilds them, with `seen_at` reset. |
| Permission denied | No scheduling, no error; in-app card and Insights entry remain. |
| Notification tap while app locked | Existing app-lock overlay wins; the report route is already pushed underneath and is visible after unlock. |
| > 60 recurring bill reminders | iOS keeps the 64 soonest pending notifications; the report is scheduled last and may be dropped. Accepted: bills are more urgent than a report, and the card still appears. |
| Report currency no longer in `currencies.ts` | Fails loudly in the domain test table rather than defaulting to 2 decimals (same rule as ADR-011). |

## 14. Acceptance criteria

1. With fixtures in three closed months, a fresh launch creates exactly three report rows, one per
   month, all with the correct majority currency; running it again creates zero.
2. Only the newest closed month is unread after a first run with history; opening it sets `seen_at` once
   and removes both the Overview card and the Insights dot.
3. Every report total equals the Insights total for the same month and currency, to the minor unit,
   including fees and excluding transfers and other currencies.
4. A month with only transfers produces no row; a month with a transfer fee does.
5. The next boundary is scheduled exactly once with identifier `report-YYYY-MM` (08:00 local when
   the device grants exact alarms), survives a bill-reminder refresh, and is absent when permission
   is denied or the closing month has no entries.
6. Tapping the notification lands on the right month even from a cold start, without an extra push or a
   keyboard (ADR-010).
7. Late backdating an entry into a closed month changes the report on next open — and the notification
   copy cannot become stale because it contains no numbers.
8. Report build stays under 100 ms on the 16k-row fixture (measured like the P5 perf test).
9. Light and dark, 100% and 200% text: no clipped amount, the statement never scrolls horizontally, and
   the summary keeps its label and amount in their columns (design rules in `04-design-system.md`).
10. The PDF statement's summary, ledger total and sections equal the screen and Insights for the same
    month to the minor unit; an entry named `<b>Lunch</b>` prints as text; the PDF is generated with
    the device offline.

## 15. Build plan — P8 (3 days, post-1.0)

Phase map addition: `P8 | Monthly reports (1.0.1) | 3 days | Month-end notification + report screens |
Report equals Insights to the cent; notification carries no amount`. P8 is **off the launch critical
path** and depends on P6 (scheduler, backups, runtime pattern).

| Step | Output | Blocks |
| --- | --- | --- |
| 1 | Migration 007, `reports` repo, `reportEntryStats`, migration + repo tests | everything |
| 2 | `domain/monthly-report.ts` + narrative + currency resolution tests | 3, 4 |
| 3 | `useMonthlyReport`, `/reports`, `/reports/[month]` with real data | 4 |
| 4 | `ReportsRuntime`, unread card, Insights and Settings entries | 5 |
| 5 | Notification channel, schedule/cancel, bill-identifier fix, permission row | 6 |
| 6 | Polish: empty/error states, a11y summary, perf test, docs parity | done |

Checklist:

- [ ] Migration 007 `monthly_reports` (lifecycle only) + `repos/reports.ts`: `listReportableMonths`,
      `ensureClosedMonthReports`, `listReportMonths`, `getReport`, `markReportSeen`; `reportEntryStats`
      in `repos/transactions.ts`.
- [ ] `domain/monthly-report.ts` pure: month range + previous month, currency resolution (majority →
      active → alphabetical), reportable-month predicate, section composition, narrative thresholds.
      Tests for every branch, including a 0-exponent currency.
- [ ] `useMonthlyReport` (one load, parallel queries, request-id guard), `/reports` list grouped by
      year, `/reports/[month]` detail with the statement ledger and summary sections.
- [ ] `ReportsRuntime` beside `RecurringRuntime`: foreground → `ensureClosedMonthReports` +
      `refreshReportNotification`; do not add a second notification-response listener.
- [ ] Notification: `reports` channel, `report-YYYY-MM` identifier, DATE trigger on the next 1st at
      08:00 local where exact alarms are granted; the OS permission is requested once after setup,
      with the Reports row as the retry path.
- [ ] **Fix the scheduler conflict:** give bill reminders `bill-<ruleId>` identifiers and cancel by
      prefix; `refreshReminders` currently calls `cancelAllScheduledNotificationsAsync()` and would
      delete the report notification on every foreground.
- [ ] Entry points: Overview unread card with a dismiss that marks seen; Insights entry between title
      and period control; Settings → Library → Monthly reports.
- [ ] Reset clears `monthly_reports` and cancels the scheduled report notification; backup deliberately
      excludes it (rebuild on next foreground).
- [ ] States, a11y (spoken money, one accessible node per section summary), dark mode, 200 % text; perf
      test: report build < 100 ms on the 16k-row fixture.
- [ ] `statementHtml.ts` + `exportReport.ts`: the PDF is built from the same `MonthlyReport`, every
      dynamic string escaped, shared as `application/pdf` under `suffice-statement-YYYY-MM.pdf`; tests
      cover escaping, the ledger total, omitted sections and the file name.

Files: `src/lib/domain/monthly-report.ts`, `src/lib/db/migrations/007-monthly-reports.ts`,
`src/lib/db/repos/reports.ts`, `src/features/reports/*`, `src/app/reports/*`, `src/app/_layout.tsx`,
`src/app/(tabs)/insights.tsx`, `src/app/(tabs)/overview.tsx`, `src/app/settings/index.tsx`,
`src/features/recurring/reminders.ts`.

Demo: with fixtures in three closed months, launch once → three rows, newest unread; open it from
Overview; tap a category → the month's filtered Activity; change the device clock past a month boundary
and confirm the scheduled notification and the new report.

Gate: report total = Insights total to the minor unit for both months; exactly one row per closed month
across four launches; a month of only transfers produces no row; 08:00 notification survives a
bill-reminder refresh and carries no amount; a failed query leaves the report unread.

Risk: timezone and boundary math — drive every date through `toIsoDate`/`startOfMonth`, never a UTC
timestamp; test 31-day, 30-day, February and leap-February months.

Forbidden in P8: image reports, server-rendered PDFs, AI copy, background compute, weekly/yearly
reports, report editing. (The local PDF statement was added by the 2026-12-01 revision — it is
rendered on the device, never uploaded, and the screen keeps an accessible summary.)

## 16. Open questions for the build (defaults chosen, change only with a reason)

1. **Report time** — 08:00 local. A per-user time is a later option, not worth a settings key now.
2. **Dismiss vs open** — the Overview card's `×` marks seen. If usage shows dismissal racing the open,
   drop the `×` and let the card persist until opened.
3. **Ledger depth** — the statement lists every reportable entry rather than a sample. If months with
   hundreds of rows feel long, collapse after the first 50; never hide rows from the totals.
4. **Report retention** — every month is kept, no pruning. A 10-year history is ~120 tiny rows.
