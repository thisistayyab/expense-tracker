# v1.0.1 — Version folder

Blueprints for **Suffice 1.0.1**, the first post-1.0 release.

## Why a version folder

The `blueprints/` root documents describe **1.0.0 exactly as it shipped**. They are frozen: a
reader who wonders "what does 1.0.0 do?" must get a straight answer from them forever. Rewriting
`03-screens.md` to add a screen that does not exist in 1.0.0 quietly destroys that answer.

So post-1.0 work does not edit the frozen documents. It is recorded here:

| File | Answers |
| --- | --- |
| this file | what ships in 1.0.1, and the rules for versioned docs |
| [`01-changes-since-1.0.md`](./01-changes-since-1.0.md) | every delta to the frozen docs: routes, schema, settings, ADRs, risks, phases — with a pointer to the frozen section it supersedes |
| [`02-monthly-reports.md`](./02-monthly-reports.md) | the one feature of 1.0.1, specified end to end: lifecycle, notification, screens, design, data, build plan |

**Precedence.** Where a versioned document and a frozen document disagree, the versioned document
wins for 1.0.x behaviour, and the frozen document remains correct for 1.0.0. `01` names every such
conflict, so no one has to diff the two by memory.

**Next release.** 1.0.2 (or 1.1.0) gets its own folder. A folder is never edited after its release
ships; a correction lands as a new version folder that points back at it.

## Release identity

| Field | 1.0.0 | 1.0.1 |
| --- | --- | --- |
| `package.json` `version` | `1.0.0` | `1.0.1` |
| `app.json` `expo.version` | `1.0.0` | `1.0.1` |
| SQLite `user_version` | 6 | **7** (migration 007) |
| JSON backup `schemaVersion` | 6 | **6** (unchanged: reports are derived state and never exported, so the payload — and the version a 1.0.0 app reads — is identical; `BACKUP_SCHEMA_VERSION`) |
| New dependencies | — | `expo-print` ~58.0.9 (Expo Go–included, no native config) |

`ios.buildNumber` / `android.versionCode` stay at `1` in the repo and are bumped by the release
that actually uploads a build (EAS `autoIncrement`, or manually before `eas build`). A repo version
is not a store build number.

## What 1.0.1 contains

Exactly one feature: **automatic monthly reports**.

- At each month boundary the app delivers one local notification — *"Your November report is
  ready"* — on the 1st at 08:00 device-local where exact alarms are granted (otherwise later that
  day), with no amounts in the copy.
- The first foreground after the boundary creates a report row for every closed month that has
  entries, idempotently, backfilling history with only the newest month unread.
- `/reports` lists closed months by year; `/reports/[month]` is a short statement summary (masthead,
  money-in/money-out/net change, fine print) whose one action renders the full statement as a local
  PDF — dated ledger, details, categories, bills, budgets, notes — to save, print or send. Nothing is
  uploaded.
- Entries: the Overview unread card, an Insights card, Settings → Library → Monthly reports, and
  the notification tap.
- Reports are **derived from the ledger on open**, never snapshotted, so a backdated entry stays
  honest and the backup format does not change.

Spec: `02-monthly-reports.md`. Nothing else is in scope — no image reports, no server-rendered PDFs,
no AI copy, no background compute, no weekly/yearly reports.

## Definition of done for 1.0.1

- [ ] Every acceptance criterion in `02` §14 passes, with tests for each non-colour rule.
- [ ] A report's total equals Insights for the same month and currency to the minor unit.
- [ ] The month-end notification survives a bill-reminder refresh and carries no amount.
- [ ] The PDF statement opens with selectable text, matches the screen to the minor unit, and is named
      `suffice-statement-YYYY-MM.pdf`.
- [ ] Upgrading an existing 1.0.0 database applies migration 007 cleanly, twice-safe, with rows
      preserved; a restore from a 1.0.0 backup rebuilds reports on the next foreground.
- [ ] `npx tsc --noEmit` and `npx expo lint` exit 0; jest green; Expo Doctor unchanged.
- [ ] The whole statement reviewed in light and dark at 100% and 200% text on a device.

## Still missing

- **No device/emulator verification** of a real month boundary. The notification timing and the
  cold-start tap need a dev build (`npx expo run:android|ios` or `eas build --profile development`).
  The statement mockups themselves exist: `blueprints/designs/mockups/png/report.png` and
  `dark-report.png`.
