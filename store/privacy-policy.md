# Suffice — Privacy Policy

**Effective date:** 17 December 2026

Suffice is a local-first expense tracker published as a mobile application. This policy describes
what the app does with information on your device. It is written to match the shipped v1.0.1 app.

## The short version

- Suffice does not require an account.
- It does not connect to your bank.
- It does not send your financial data to us or to a third party.
- It contains no advertising, analytics or crash-reporting SDK.
- Your entries live in the app's private database on your device.

## Information you enter

You may enter transactions (including optional fees), accounts, debts, categories, budgets, recurring
bills, notes, places, dates, amounts, currencies and settings. Suffice stores this information in a
SQLite database inside the app's private storage. The developer cannot access it.

Monthly reports are calculated on your device from entries already in the database. Amounts are
stored as integers in each currency's minor unit. The app does not convert currencies or fetch
exchange rates.

## Information the app does not collect

Suffice does not collect, transmit or sell:

- your name, email address, phone number or postal address;
- your bank credentials, card numbers or account numbers;
- your contacts, precise location, photos, microphone or advertising identifier;
- usage analytics, behavioral events, crash reports or diagnostics.

The app has no user account, no server-side profile and no cloud sync. It makes no network calls.

## Device permissions

Suffice never sends network requests. It checks permission only for local device features:

- **Notifications** — used for optional local bill reminders and one optional month-end report
  reminder. On your first visit to Overview after setup, Suffice asks once for notification
  permission via the system dialog (and otherwise only asks if you enable reminders in Reports or
  Recurring). Reminders are scheduled locally on your device with no push-notification server, and
  report notifications never contain amounts. You can deny permission and still use the in-app Bills
  due card and the Reports screen.
- **Fingerprint, face or biometrics** — used only when you turn on App lock. Authentication is
  performed by your operating system. Suffice receives a success or failure result, never your
  face data, fingerprint or device passcode.
- **Files and sharing** — the system document picker is used when you restore a backup. The system
  share sheet is used only when you choose to export, back up or share a file. The receiving app
  or service is chosen by you and is governed by its own privacy policy.
- **Photo library, camera and microphone** — not requested. Receipt capture is not shipped.

## Backups, exports and reports

CSV exports, JSON backups and monthly report PDFs are created in the app's cache and handed to the
system share sheet only when you ask. They contain your financial entries and are not encrypted by
Suffice. Store them somewhere you trust, and delete copies you no longer need.

## App lock and storage security

App lock prevents casual access to the app after it is backgrounded. It does not encrypt the
database. The database is protected by the operating system's app sandbox and device encryption.
Anyone who can unlock your phone and bypass the app lock may be able to access the app's data.

Android cloud backup is disabled for the app, so the app's database is not copied to Google Drive
by the operating system. On iOS, the operating system may include the app's data in a device
backup if you have enabled device backup.

## Retention and deletion

Your data remains on the device until you delete it. You can:

- delete individual transactions, debts, accounts or other records in the app;
- use **Settings → Delete all data** and type `DELETE` to delete your financial rows and cached
  export files, reset your starter categories and Cash account, and keep your region, currency and
  theme preferences;
- uninstall the app, which removes its private app data according to the operating system.

Deletion is immediate and cannot be undone by Suffice. Export a backup first if you may want the
data later.

## Children

Suffice is a general-purpose finance tool and is not directed to children under 13. The app does
not knowingly collect personal information from anyone, including children.

## Changes

If a future version adds a network feature, analytics, crash reporting or cloud sync, this policy
and the store data-safety answers will be updated before that version ships. The effective date at
the top will change.

## Contact

**Developer:** Taylance Tech
**Privacy contact:** `support@taylancetech.com`

*(Publish this policy at a stable public HTTPS URL — for example,
`https://taylancetech.com/suffice/privacy` — before store submission.)*

This document is the source copy for the public privacy policy. The in-app
`Settings → Privacy` screen is a plain-language summary of the same practices.
