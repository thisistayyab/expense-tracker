# 01 — Changes since 1.0.0

A register, not a narrative: every place where 1.0.1 differs from the frozen root blueprints,
what the frozen document still says, and where the new authority lives.

Read a frozen document, then check this table before assuming it describes today's app.

| # | Frozen doc | What it says (still true for 1.0.0) | 1.0.1 change | Authority |
| --- | --- | --- | --- | --- |
| D1 | `package.json`, `app.json` | app version `1.0.0` | version `1.0.1` | this table; also `README.md` release identity |
| D2 | `01-architecture.md` folder tree | no `reports/` route | `src/app/reports/index.tsx`, `src/app/reports/[month].tsx` | `02` §8, §12 |
| D3 | `01-architecture.md` navigation map | root stack: tabs, `add`, `transaction/[id]`, `settings/*` | adds `reports/*` registered with `detailOptions` | `02` §12 |
| D4 | `02-data-model.md` setting keys | eight documented keys | adds `reports_notifications`, `'1'`/`'0'`, default on when absent | `02` §7.6 |
| D5 | `02-data-model.md` migrations | applied through **006** (debts) | **007** `monthly_reports` (lifecycle columns only) | `02` §12 |
| D6 | `02-data-model.md` future tables | lists `monthly_reports` as future | `monthly_reports` exists from 007; the derived-report formulas become real | `02` §12 |
| D7 | `02-data-model.md` backup | derived state is not backed up (general rule) | confirmed: reports are **not** in the JSON backup, rebuilt on next foreground; the payload is written with `schemaVersion` 6 (`BACKUP_SCHEMA_VERSION`, the newest schema whose *payload* changed) while `formatVersion` and the table list are unchanged, so a 1.0.1 backup still validates and restores in 1.0.0 | ADR-017 below, `02` §12 |
| D8 | `03-screens.md` Insights | no report entry | a Monthly reports card sits between the title and the period control | `02` §8 |
| D9 | `03-screens.md` Settings | Library: Categories, Accounts, Recurring | Library adds **Monthly reports** | `02` §8 |
| D10 | `03-screens.md` "screens planned after v1" | one flat list | the report screens leave that list and are specified in `02` §8 | `02` §8 |
| D11 | `05-roadmap.md` 1.1 candidates | "Saved filters / custom reports" is one candidate | 1.1a Monthly reports ships first (3 days, no new dependency); the candidate is now "Saved filters / custom date ranges" | `02` §15 |
| D12 | `06-decisions-and-risks.md` ADRs | 016 ADRs | ADR-017 (derived, not snapshotted) and ADR-018 (local notification + foreground generation) | below |
| D13 | `06-decisions-and-risks.md` risks | R1–R16 | R17–R19 | below |
| D14 | `06-decisions-and-risks.md` open questions | 1–10 | 11 and 12 resolved | below |
| D15 | `06-decisions-and-risks.md` glossary | terms through *Rule* | adds *Reportable month*, *Report currency* | below |
| D16 | `07-page-designs.md` | compositions for the ten v1 screens | report composition (one statement sheet: masthead, summary, dated ledger, tables, notes, fine print) | `02` §10 |
| D17 | `08-work-phases.md` phase map | P0–P7, ≈26 days | **P8** Monthly reports, 3 days, post-1.0, off the launch critical path | `02` §15 |
| D18 | `08-work-phases.md` forbidden list | per-phase bans | P8 bans image reports, server-rendered PDFs, AI copy, background compute, weekly/yearly reports, report editing. **Revised 2026-12-01:** a locally rendered PDF statement is now in scope, with the accessible summary kept on screen | `02` §15 |
| D19 | `09-flows.md` inventory | flows 1–9, 11 | flow 12: monthly report lifecycle | `02` §11 |
| D20 | `src/features/recurring/reminders.ts` | `refreshReminders` calls `Notifications.cancelAllScheduledNotificationsAsync()` | **must change**: bills get identifiers `bill-<ruleId>` and cancel by prefix, never "all", or the report notification dies on every foreground | `02` §7.4, R18 |
| D21 | `package.json`, `app.json` plugins | no PDF dependency | adds `expo-print` ~58.0.9 (included in Expo Go, no native config) for the on-device statement PDF | this table; `02` §8.2 |

## ADR-017 — Monthly reports are derived from the ledger, not snapshotted

**Status:** accepted for 1.0.1.
**Context:** A month-end report could be a frozen JSON snapshot or a recomputation from
`transactions` on open. The app already supports backdating and editing old rows and has exactly
one aggregation path per number (P4/P5 spent effort making Home, Budgets and Insights agree). A
snapshot is a second source of truth that drifts after any edit and needs a "recalculate" control
nobody understands.
**Decision:** `monthly_reports` stores lifecycle only — `month`, `currency`, `generated_at`,
`seen_at`. Every figure is computed on read through the same repository queries Insights uses. The
notification names the month and carries no amounts, so it cannot become stale.
**Consequences:** one set of formulas; late edits stay honest; no schema duplication; no
backup-format change (reports are excluded from JSON backups and rebuilt). Cost: opening a report
costs a handful of indexed queries, and a report opened months later can show a different total
than the day it was announced — accepted, and stated on the screen ("editing an old entry updates
this report"). Rejected: JSON snapshot (drift, size, recalculation UX); materialized aggregate
columns (same drift, more schema); PDF-first report (no viewer, no accessibility, no crisp text at
200%). The 2026-12-01 revision adds a PDF *companion* rendered from this same derived report; the
screen stays the accessible summary, so the PDF-first rejection still stands.

## ADR-018 — Month-end notification is scheduled locally; generation happens on the next foreground

**Status:** accepted for 1.0.1.
**Context:** "The app generates the report when the month ends" cannot be true while the app is
closed: iOS and Android do not wake a local-only app at midnight, and ADR-009 already rejected
background tasks for recurring bills. `expo-notifications` can still deliver a date-triggered local
notification with the app closed.
**Decision:** one DATE notification at 08:00 device-local on the 1st, identifier
`report-YYYY-MM`, `data.url = /reports/YYYY-MM`. The report row and its unread state are created by
`ensureClosedMonthReports` on the next foreground, backfilling every closed month with entries but
marking only the newest unread. Scheduling is one boundary ahead, refreshed on foreground.
**Consequences:** "you will hear about it" is kept without a server or a background job; "it was
built at midnight" is not promised. A user who never opens the app hears about one month only —
acceptable, because a report is only useful to someone who opens the app. Requires the bill
scheduler to cancel by `bill-` prefix instead of `cancelAllScheduledNotificationsAsync()` (D20).

## Risks added

| # | Risk | Impact | Mitigation |
| --- | --- | --- | --- |
| R17 | The report quotes different totals than Insights | Users stop trusting both screens | One composition: the report reuses `sumSpent`, `sumSpentByCategory`, `sumSpentByDay`, `sumFees` and `monthlyTotals`; an acceptance test compares report and Insights for the same month to the minor unit |
| R18 | Bill reminders and report notification delete each other | Silent loss of the month-end nudge | Deterministic identifiers (`bill-<ruleId>`, `report-YYYY-MM`); never `cancelAllScheduledNotificationsAsync()`; a test or documented device check runs a foreground refresh and asserts both families still exist |
| R19 | A month-end prompt feels like spam, or permission is demanded without context | Uninstall or denied notifications | The first Overview after setup shows the OS dialog directly once (no custom pre-prompt); a denial is respected and the Reports row is the retry path; the in-app Overview card is the permission-free reminder; the copy names the month and never a number |

## Open questions resolved

11. **Report currency when a month spans two currencies —** the majority currency of that month's
    reportable rows; ties go to the active currency, then alphabetical (`02` §6). One report per
    month; other-currency rows are counted in the footnote, never converted.
12. **Should reports travel in the JSON backup? —** no. Derived state, rebuilt on the next
    foreground after a restore, so the backup format and its validators stay untouched.

## Glossary additions

- **Reportable month** — a closed calendar month containing at least one expense, income or
  transfer fee in the report currency. Months with only transfers get no report.
- **Report currency** — the currency a month was mostly lived in, resolved from that month's own
  rows; a report never converts or mixes currencies.
