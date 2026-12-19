<p align="center">
  <img src="assets/images/icon.png" width="112" alt="Suffice app icon" />
</p>

<h1 align="center">Suffice</h1>

<p align="center">
  <strong>Know what is left, not just what is gone.</strong><br />
  A private, offline expense tracker for Android, iOS and web.
</p>

<p align="center">
  <a href="https://github.com/thisistayyab/Suffice/stargazers"><img src="https://img.shields.io/github/stars/thisistayyab/Suffice?style=for-the-badge&logo=github&label=Stars" alt="GitHub stars" /></a>
  <a href="https://github.com/thisistayyab/Suffice/issues"><img src="https://img.shields.io/github/issues/thisistayyab/Suffice?style=for-the-badge&logo=github&label=Issues" alt="GitHub issues" /></a>
  <img src="https://img.shields.io/badge/Expo-SDK%2058-000020?style=for-the-badge&logo=expo&logoColor=white" alt="Expo SDK 58" />
  <img src="https://img.shields.io/badge/React%20Native-0.88-61DAFB?style=for-the-badge&logo=react&logoColor=0B1F33" alt="React Native 0.88" />
  <img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 6" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-Source%20Available-orange?style=for-the-badge" alt="Source available license" /></a>
</p>

<p align="center">
  <img src="store/assets/play-feature-graphic.png" alt="Suffice banner: Know what is left, not just what is gone. Private, offline expense tracking." width="100%" />
</p>

<p align="center">
  <strong>No account.</strong> &nbsp; <strong>No bank connection.</strong> &nbsp; <strong>No ads.</strong> &nbsp; <strong>No tracking.</strong> &nbsp; <strong>No cloud.</strong>
</p>

<p align="center">
  <a href="#why-suffice"><strong>Why Suffice</strong></a> &nbsp;|&nbsp;
  <a href="#see-it-in-action"><strong>Screenshots</strong></a> &nbsp;|&nbsp;
  <a href="#features"><strong>Features</strong></a> &nbsp;|&nbsp;
  <a href="#privacy-by-design"><strong>Privacy</strong></a> &nbsp;|&nbsp;
  <a href="#quick-start"><strong>Quick start</strong></a>
</p>

---

## Why Suffice

Most expense trackers want your email, your bank login, or your data. Then they show you charts about last month. Suffice takes a different path.

It asks one question: **how much can I safely spend today?**

Open the app, see one honest number, and get on with your day. Logging a purchase takes seconds. Your money data stays on your device. That is the whole idea.

| Most expense apps | Suffice |
| --- | --- |
| Ask you to create an account | Opens straight to your money |
| Ask for a bank connection | You stay in control of every entry |
| Show ads or track usage | No ads, no analytics, no tracking SDK |
| Store your data on a server | Local SQLite database on your device |
| Need a network to work | Works fully offline |
| Make you decode a dashboard | Gives you one clear daily number |

> **The name.** *Suffice* means "to be enough." It is a promise, not a feature list. You do not need to track every detail of your life. You need enough clarity to make the next decision.

## See it in action

<p align="center">
  <img src="store/assets/screenshots/phone/01-safe-to-spend.png" width="19%" alt="Overview screen with safe to spend for the day" />
  <img src="store/assets/screenshots/phone/02-quick-entry.png" width="19%" alt="Add expense screen with amount pad and category chips" />
  <img src="store/assets/screenshots/phone/03-calm-budgets.png" width="19%" alt="Budgets screen with overall and category limits" />
  <img src="store/assets/screenshots/phone/04-clear-insights.png" width="19%" alt="Insights screen with trends and category breakdown" />
  <img src="store/assets/screenshots/phone/05-reports-privacy.png" width="19%" alt="Reports and privacy screen" />
</p>

<p align="center">
  <sub><strong>Safe to spend</strong> &nbsp;|&nbsp; <strong>Fast entry</strong> &nbsp;|&nbsp; <strong>Calm budgets</strong> &nbsp;|&nbsp; <strong>Clear insights</strong> &nbsp;|&nbsp; <strong>Private reports</strong></sub>
</p>

## Features

| | Feature | What it gives you |
| --- | --- | --- |
| 🎯 | **Safe to spend** | Your remaining budget, minus upcoming bills, spread across the days left. One number you can trust. |
| ⚡ | **Fast entry** | Amount first. Then category. Name, place and note stay optional. Save in seconds. |
| 🧾 | **Activity** | Search, filter, edit, delete and undo your history. Grouped by day. |
| 📊 | **Budgets** | One overall monthly limit, plus category limits for the things that matter. |
| 💡 | **Insights** | Six-month trend, top items, category breakdown, fee summary and simple written insights. |
| 📄 | **Reports** | Monthly summaries and clean PDF statements, created on your device. |
| 💳 | **Debts** | Credit cards, loans and mortgages with limits, APR and due dates, per currency. |
| 🔁 | **Recurring bills** | Local reminders for bills. Missed bills post when you return to the app. |
| 🛡️ | **App lock** | Lock the app with Face ID, Touch ID, fingerprint or your device passcode. |
| 💱 | **Global currencies** | ISO 4217 currencies with 0, 2 or 3 decimals. No surprise conversion. |
| 📤 | **Your data, your way** | CSV export, JSON backup and restore. No account needed. |

## Privacy by design

Suffice is built so that we cannot see your data.

| Promise | How it works |
| --- | --- |
| **No account** | There is no sign-up and no sign-in. |
| **No bank link** | You enter each transaction yourself. No bank credentials ever touch the app. |
| **No tracking** | No analytics SDK, no ads SDK, no crash reporting SDK. |
| **No backend** | There is no Suffice server that holds your financial records. |
| **Local storage** | Your data lives in a local SQLite database on your device. |
| **On demand sharing** | Export, backup and PDF files are made only when you ask. |
| **Android backup off** | `android.allowBackup` is set to `false`. |
| **App lock** | Uses your device authentication. It is an access barrier, not database encryption. |

Read the full privacy policy in [`store/privacy-policy.md`](store/privacy-policy.md).

## Built with modern tools

**Expo SDK 58** · **React Native 0.88** · **React 19** · **TypeScript 6** · **Expo Router** · **SQLite** · **Reanimated** · **React Native SVG** · **Jest**

- Native feeling UI with glass surfaces, haptics and smooth motion.
- Pure domain logic for money, budgets, dates and safe to spend.
- Local first data layer with migrations, indexes and transactional writes.
- Web build for fast review, with Android and iOS as the main targets.
- Clean theme tokens with light and dark mode support.

## Quick start

Requirements: Node.js 20.19 or newer and npm.

```bash
git clone https://github.com/thisistayyab/Suffice.git
cd Suffice
npm install
npx expo start
```

Open the app in Expo Go, an Android emulator, an iOS simulator or a web browser.

```bash
npm run android        # start on Android
npm run ios            # start on iOS
npm run web            # start on web
```

### Checks

```bash
npx tsc --noEmit       # typecheck
npm run lint           # lint
npm test -- --ci       # unit tests
npx expo-doctor        # dependency and config check
```

Use `npx expo install <package>` for Expo and React Native packages so versions match SDK 58.

## Project structure

```text
src/app/          Expo Router routes only
src/components/   shared UI kit, including BrandMark and AppSwitch
src/features/     feature screens, sheets and logic
src/lib/          database, domain rules, formatting, theme and tokens
assets/           app icons, splash, notification icon and font license
blueprints/       product, data, design and phase documentation
store/            listing copy, store art, screenshots and privacy policy
scripts/          brand, store asset and screenshot generators
.github/          issue templates, pull request template and CI workflow
```

## Frequently asked questions

**Is Suffice free?**
Yes. Version 1.0.1 has no ads and no in-app purchases.

**Does it sync with my bank?**
No. Suffice does not connect to banks and does not ask for bank login details.

**Does it work offline?**
Yes. Every core feature works without a network connection.

**Where is my data stored?**
In a local SQLite database on your device. It is not sent to a server.

**Can I move my data to another phone?**
Yes. Use JSON backup and restore, or export CSV. You control the file and where it goes.

**Does app lock encrypt my database?**
No. App lock uses device authentication to block casual access. The database is protected by your device sandbox and device encryption.

**Is this open source?**
The source is public and available to read, but the license is source available, not an OSI open source license. See [`LICENSE`](LICENSE).

## Status and roadmap

Version **1.0.1** (`com.taylancetech.suffice`) is prepared for Google Play internal testing. Identity, icons, splash art, store graphics, accessibility work, currency coverage, EAS profiles, listing copy, privacy policy and the release checklist are in the repo.

Cloud backup and sync are not part of 1.0.1. They are postponed to a later version.

See [`RELEASE_CHECKLIST.md`](RELEASE_CHECKLIST.md), [`store/play-launch.md`](store/play-launch.md) and [`CHANGELOG.md`](CHANGELOG.md).

## Contributing

Ideas, bug reports and pull requests are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first. For security problems, follow [`SECURITY.md`](SECURITY.md) and report them privately.

- [Open an issue](https://github.com/thisistayyab/Suffice/issues)
- [Report a bug](https://github.com/thisistayyab/Suffice/issues/new?template=bug_report.yml)
- [Request a feature](https://github.com/thisistayyab/Suffice/issues/new?template=feature_request.yml)

If Suffice helps you, a star helps others find it.

## License

Copyright © 2026 Taylance Tech. All rights reserved. This repository is source available, not open source under an OSI license. See [`LICENSE`](LICENSE).

## Contact

- **Maintainer:** Tayyab Aslam, Taylance Tech
- **Support:** support@taylancetech.com
- **Website:** https://taylancetech.com

<p align="center">
  <strong>Your money. Your phone. Your business.</strong><br />
  <sub>Built with care by Taylance Tech.</sub>
</p>
