# 02 — Monthly reports (1.0.1)

**Status:** planned, not built. This is the contract for the build; it lands in phase **P8** (§15)
and is the whole content of release **1.0.1**.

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

- One local notification per month boundary, at 08:00 device-local time, on the next month.
- Automatic report rows for every closed month that has reportable entries — created on the first
  foreground after the boundary, idempotently.
- A reports list (`/reports`) and a report screen (`/reports/[month]`).
- An unread "your month is ready" card on Overview, and a Reports entry on Insights.
- A deterministic closing note (2–3 sentences) computed from thresholds, never AI.
- Currency, transfer, fee and budget exclusions explained in the report, not hidden.
- Tests for every rule in this document that is not a colour.

**Out (explicitly, for this release)**

- PDF, PNG or shareable report images; any share sheet. (P5 forbade these; still forbidden.)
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
next day 08:00 local     ── OS delivers "Your November report is ready" (no numbers)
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
| Trigger | `DATE` at **08:00 device-local** on the 1st of the next month |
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
   effective only when permission is `granted`. If permission is `undetermined`, the Reports screen
   shows one quiet opt-in row ("Tell me when a report is ready") whose button requests permission
   once; if it is `denied`, the row explains the system setting and the in-app card remains the
   reminder (mirrors R10). Enabling never opens a modal on launch (ADR-010).
7. **Web:** no scheduling, no notification; list and report still render from SQLite.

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

**Purpose:** the month, told once, in a shape the user can read in under two minutes.

**Layout:** the nine sections in §9, in that fixed order.

**Behavior:** opening the screen marks the report seen **after** a successful load. The native header
shows the month name; a `CurrencyTag` and one sentence appear when the report's currency differs from
the active one (*"November was saved in USD. Nothing is converted."*). No share, export or edit
actions exist in this release.

**States:** loading; error + Retry (report stays unread); a month whose entries were deleted shows
"Nothing recorded in November any more" inside the cover rather than a blank screen; no-income months
omit the Left over row instead of showing a negative "saved".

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

Order is fixed so the screen is the same shape every month. Amounts are `Money` (tabular, spoken
label), never a bare number.

1. **Cover** (one ink surface, no gradient): eyebrow `MONTHLY REPORT`, `November 2026`, the total
   spent as the hero, a delta pill against October, and `24 entries · USD`.
2. **Compared to October**: three rows — Spent, Money in, Left over — each with this month, last
   month and a delta. "Left over" (income − expense) appears only when income > 0; calling a negative
   difference "savings" would be a lie.
3. **Where it went**: the existing `BreakdownBars`, six categories plus `Other`, tapping a category
   opens Activity filtered to that month and category. Same query as Insights, therefore the same
   total to the cent.
4. **Top items**: five named items (case-insensitive grouping, as Insights already does), with unnamed
   rows folded in as "Uncategorized items". This is the section that makes naming entries pay off.
5. **Your month in numbers**: six stats — entries, spend days, no-spend days, busiest day (date +
   amount), average per spend day, fees paid. Derived from `sumSpentByDay`, not new SQL.
6. **Budgets** (only when monthly limits existed in that currency): the overall result ("Stayed under
   by $86.20" / "Over by $12.00") and up to four category rows with the month's own limit — a
   `budgets.month` override wins over the standing limit, using the same `buildBudgetPlan` composition
   with `isCurrentPeriod: false`.
7. **Bills**: `N bills posted automatically · $X` when any row has a `recurring_id`. No auto/manual
   split in this release.
8. **Closing note** (accent-soft card): up to three deterministic sentences, in priority order:
   biggest category share ≥ 40%; spend change ≥ 10% either way; ≥ 10 no-spend days; over budget; ≥ 3
   bills posted; named share ≥ 60% (praise, not a nag). No sentence when nothing qualifies — a silent
   month is allowed to say nothing.
9. **Footnote**: transfers excluded; other-currency count excluded; and one honesty line that
   distinguishes this screen from a printed statement: *"Calculated from your entries — editing an old
   entry updates this report."*

Empty and error states are real (§8.2): a month whose entries were all deleted after it closed shows a
quiet "Nothing recorded in November any more" inside the cover, not a blank screen; a failed query
shows the error and a Retry, and does **not** mark the report seen.

## 10. Design composition and measurements

*(No mockup exists for this screen yet. The composition below is the spec; generate the PNG from the
tokens in `04-design-system.md` before starting P8, never hand-draw it.)*

**Composition:** ink cover → comparison card → breakdown card → top items → stat grid → budgets →
bills → closing note → footnote. Every section uses the standard `Card` and section rhythm; the only
new shapes are the cover and the 2×3 stat grid.

1. **Cover** is the page's single ink surface (`ink`, radius 18, padding 20, no gradient, no glow).
   Eyebrow `MONTHLY REPORT` at 13/500 `onInkMuted`, month at 24/700 `onInk`, hero amount at 40/700
   with `adjustsFontSizeToFit` (0.7 floor) and tabular figures, then one 13 `onInkMuted` line `24
   entries · USD`. The delta pill sits on the hero line, right-aligned, hairline border on a 10% white
   fill: `−8% vs Oct`, income green when spending fell, coral when it rose.
2. **Comparison card** (`Compared to October`): three 52 pt rows — label 15/500, this month 17/600,
   last month 12.5 `text3`, delta pill right. Rows separated by hairlines inset to the label. Left over
   is omitted, not dashed, when income is zero.
3. **Where it went** reuses `BreakdownBars` unchanged: 36 pt category tile, 15.5/600 label, `Money` and
   percent pill, 6 px bar. Six rows plus `Other`. Tappable when a category exists.
4. **Top items** reuses the Insights row shape (28 pt rank tile, label, `N entries`, amount).
5. **Stat grid**: two columns × three rows inside one card, 4-pt gaps; value 20/600 tabular, label
   12.5/400 `text2`, no dividers between cells (dividers read as a table, not a summary). Long values
   (busiest day) wrap to two lines instead of shrinking.
6. **Budgets**: one overall line (`Stayed under by $86.20`) in income green or `danger`, then up to four
   rows with category name, `spent of limit`, and a 6 px progress bar using the existing threshold
   colours. No budget editor link from here.
7. **Bills**: one 52 pt row — `4 bills posted in November`, amount right. Omitted when zero.
8. **Closing note** is the only accent-soft surface (`accentSoft`, radius 12, padding 16): up to three
   sentences at 15/21, bold only on the numbers. No icon, no exclamation mark.
9. **Footnote** is 12.5 `text3`, 4 pt inset, 16 above the tab-bar clearance: transfer exclusion,
   other-currency count, and the "editing an old entry updates this report" line.

The report is read-only: no FAB, no share, no overflow menu, no pull-to-refresh. Scroll only.

Checklist for the report screen, in addition to the shared rules in `07-page-designs.md`:

- [ ] The report cover is the only ink surface on the screen, and the closing note is the only
      accent-soft surface.
- [ ] The report reads top-to-bottom without horizontal scrolling at 200% text; the cover hero shrinks
      rather than colliding with its entries/currency line.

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
  M --> N["buildMonthlyReport<br/>cover → sections → note"]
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
               CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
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
leftOver(m)        = income(m) - spent(m)                       -- shown only when income(m) > 0
spendDays(m)       = COUNT(DISTINCT local_date) where spent(day) > 0
noSpendDays(m)     = daysInMonth(m) - spendDays(m)
avgSpendDay(m)     = spent(m) / spendDays(m)                    -- null when spendDays = 0
daysInMonth(m)     = COUNT(DISTINCT local_date) in m that have any transaction
                     observed, else the calendar length of m
```

Fees sit inside `spent`; a transfer's principal never does. `monthly_reports` records only `month`,
`currency`, `generated_at` and `seen_at` (ADR-017), and is **not** in the JSON backup.

**Settings:** `reports_notifications` — `'1'` (default when absent) or `'0'`.

**Domain** — `src/lib/domain/monthly-report.ts`, pure, no React/SQLite:

```
resolveReportCurrency(rows: CurrencyCount[], activeCurrency: string): string
isReportableMonth(row: {expenseMinor, incomeMinor, feeMinor}): boolean
reportMonthRange(month: string): {month, from, to, previous: {month, from, to}}
reportCoverage(month, activeCurrency, otherCurrencyRows)
buildMonthlyReport(input: MonthlyReportInput): MonthlyReport   // sections + narrative
buildReportNarrative(input): string[]                          // thresholds in §9.8
```

**Repositories**

- `src/lib/db/repos/reports.ts` (new): `listReportMonths`, `getReport`, `markReportSeen`,
  `ensureClosedMonthReports({today, activeCurrency})` → `{created, markedUnread}`, plus
  `listReportableMonths(db, {toDate})` returning `{month, currencyCounts}`.
- Add to `transactions.ts`: `reportEntryStats(db, {currency, fromDate, toDate})` returning
  `{entries, namedExpenses, recurringPosts, recurringMinor}` in one pass.
- Reused unchanged: `sumSpent`, `sumSpentByCategory`, `sumSpentByDay`, `sumFees`, `monthlyTotals`,
  `topItemTotals`, `unnamedItemTotals`, `countSpentInOtherCurrencies`, `listBudgets`,
  `listCategories`, `buildBudgetPlan`.

**Features / routes**

```
src/lib/domain/monthly-report.ts             pure composition + narrative
src/lib/db/migrations/007-monthly-reports.ts migration 007
src/lib/db/repos/reports.ts                  lifecycle + readiness queries
src/features/reports/useMonthlyReport.ts     one load, parallel queries, request-id guard
src/features/reports/ReportsRuntime.tsx      foreground: ensureClosedMonthReports + refresh notification
src/features/reports/notifications.ts        channel, schedule, cancel, permission mapping
src/features/reports/ReportCover.tsx         ink cover + delta pill
src/features/reports/ReportSection.tsx       eyebrow + card wrapper used by every section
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
| All entries of a closed month deleted later | Row stays, report shows the empty state; the list still lists the month so the user is not confused by a disappearing report. |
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
5. The next boundary is scheduled exactly once at 08:00 local with identifier `report-YYYY-MM`,
   survives a bill-reminder refresh, and is absent when permission is denied.
6. Tapping the notification lands on the right month even from a cold start, without an extra push or a
   keyboard (ADR-010).
7. Late backdating an entry into a closed month changes the report on next open — and the notification
   copy cannot become stale because it contains no numbers.
8. Report build stays under 100 ms on the 16k-row fixture (measured like the P5 perf test).
9. Light and dark, 100% and 200% text: no clipped amount, no card wider than the gutter, the cover hero
   shrinks rather than collides with its unit (design rules in `04-design-system.md`).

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
      year, `/reports/[month]` detail with the nine fixed sections.
- [ ] `ReportsRuntime` beside `RecurringRuntime`: foreground → `ensureClosedMonthReports` +
      `refreshReportNotification`; do not add a second notification-response listener.
- [ ] Notification: `reports` channel, `report-YYYY-MM` identifier, DATE trigger at 08:00 local on the
      next 1st, permission row on Reports (never a launch prompt).
- [ ] **Fix the scheduler conflict:** give bill reminders `bill-<ruleId>` identifiers and cancel by
      prefix; `refreshReminders` currently calls `cancelAllScheduledNotificationsAsync()` and would
      delete the report notification on every foreground.
- [ ] Entry points: Overview unread card with a dismiss that marks seen; Insights entry between title
      and period control; Settings → Library → Monthly reports.
- [ ] Reset clears `monthly_reports` and cancels the scheduled report notification; backup deliberately
      excludes it (rebuild on next foreground).
- [ ] States, a11y (spoken money, one accessible node per section summary), dark mode, 200 % text; perf
      test: report build < 100 ms on the 16k-row fixture.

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

Forbidden in P8: PDF/PNG/share-image reports, AI copy, background compute, weekly/yearly reports,
report editing.

## 16. Open questions for the build (defaults chosen, change only with a reason)

1. **Report time** — 08:00 local. A per-user time is a later option, not worth a settings key now.
2. **Dismiss vs open** — the Overview card's `×` marks seen. If usage shows dismissal racing the open,
   drop the `×` and let the card persist until opened.
3. **Top-item drill-through** — R1 leaves top items static; if the report proves sticky, add an item
   filter to Activity rather than a second list screen.
4. **Report retention** — every month is kept, no pruning. A 10-year history is ~120 tiny rows.
