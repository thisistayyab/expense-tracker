# Suffice — Release Checklist (Google Play, v1.0.1)

Status on 17 December 2026. `[x]` means verified in this repository or by a command run here.
`[ ]` means it needs an installed build, a device, store accounts or a public URL that this
environment does not have. Nothing build-, device- or store-gated is claimed as done.

The step-by-step Play submission guide is `store/play-launch.md`. Store copy and console answers
are in `store/listing.md`, and the privacy policy source is `store/privacy-policy.md`.

## 0. Building a test APK

The `preview` profile sets `distribution: "internal"`, which makes EAS produce a signed APK rather
than an AAB. The `production` profile produces the `.aab` for Google Play.

```bash
npx eas-cli@latest login
npx eas-cli@latest build -p android --profile preview
npx eas-cli@latest build -p android --profile production
```

Commit the working tree before building. EAS archives the project through git, so uncommitted work
is left out of a build.

Expo Go data is sandboxed and does not move into `com.taylancetech.suffice`. Before switching, use
Settings → Data → Backup (JSON) in Expo Go, install, then restore the file.

- [ ] EAS `preview` APK built and downloaded.
- [ ] APK or internal-testing install runs as `com.taylancetech.suffice` on a clean device or emulator.

## 1. Build and code

- [x] `npx tsc --noEmit` — zero errors.
- [x] `npx expo lint` — zero errors and no new warnings.
- [x] `npx expo-doctor` — 20/20 checks pass.
- [x] Jest suite green — 31 suites, 230 tests.
- [x] SDK 58 package versions aligned (`npx expo install --fix`); unused packages removed.
- [x] Expo SDK 58 targets Android 16 (API 36) — meets Play's target API level requirement.
- [x] `eas.json` production profile produces an Android App Bundle and auto-increments version code.
- [x] `android.allowBackup` is `false`.
- [x] Unneeded permissions blocked in `app.json`: `USE_EXACT_ALARM`, `RECORD_AUDIO`, `SYSTEM_ALERT_WINDOW`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`; `SCHEDULE_EXACT_ALARM` omitted (`expo-notifications` merges `POST_NOTIFICATIONS` and `RECEIVE_BOOT_COMPLETED`).
- [x] Dev-only `dev-data` route redirects in release builds; dev status card is debug-only.
- [x] No network calls in `src/`.
- [ ] Production AAB built on EAS.
- [ ] No errors during the clean-device walkthrough on Android.

## 2. Identity and assets

- [x] User-facing name is **Suffice** in the app, lock screen, About and store copy (`Taylance Tech`).
- [x] Android package set to `com.taylancetech.suffice` (reverse-DNS for `taylancetech.com`).
- [x] 1024 × 1024 opaque app icon; adaptive foreground, monochrome icon, notification small icon, and `#0B0C10` background matching `BrandMark`.
- [x] Splash mark and `#0B0C10` launch background.
- [x] Play store icon 512 × 512: `store/assets/play-icon-512.png`.
- [x] Play feature graphic 1024 × 500: `store/assets/play-feature-graphic.png` (generated with Urbanist + BrandMark).
- [x] Brand & store asset generators updated (`scripts/generate-brand-assets.py`, `scripts/generate-store-assets.py`).
- [ ] Name **Suffice** trademark-cleared before public store rollout.
- [ ] Icon and splash reviewed on a physical home screen and in both OS icon shapes.
- [ ] Phone screenshots captured from the shipped build, at least two, 1080 × 1920 or taller.

## 3. Core behavior on a clean device

- [ ] Fresh install → onboarding → first transaction (and transaction/transfer fees) → budget → export.
- [ ] Airplane mode from first launch; add, edit, delete, budget and reports still work.
- [ ] Launch and resume never show a keyboard or the add sheet.
- [ ] A three-month-old recurring rule posts each missed occurrence exactly once.
- [ ] Notification permission grant and denial both leave a usable Bills due card.
- [ ] Month-end report notification and Reports screen work; PDF share sheet opens.
- [ ] Debts totals stay in each currency.
- [ ] Fingerprint / face / device passcode lock works (and share sheet / restore file picker does not falsely lock the app).
- [ ] CSV opens in a spreadsheet with correct signs and decimals.
- [ ] JSON backup restores on a second clean device with identical totals.
- [ ] Delete all data requires `DELETE`, clears rows and leaves a usable app.
- [ ] TalkBack sweep of the add flow and main tabs.

## 4. Play store package

- [x] Listing copy, character counts and console answers drafted in `store/listing.md`.
- [x] Privacy policy source written in `store/privacy-policy.md`.
- [x] Data-safety and content-rating answers prepared.
- [x] Screenshot scene list and capture commands prepared.
- [x] Play store icon and feature graphic generated.
- [x] Play launch guide written in `store/play-launch.md`.
- [ ] Privacy policy published at a public HTTPS URL (e.g. `https://taylancetech.com/suffice/privacy`).
- [ ] `support@taylancetech.com` confirmed active and monitored for store & privacy inquiries.
- [ ] Google Play Console account created and verified.
- [ ] App created in Play Console; AAB uploaded to internal testing.
- [ ] Closed test completed if the account is a personal account created after 13 Nov 2023
      (12 testers, 14 continuous days) and production access approved.
- [ ] App content forms complete (privacy, app access, ads, content rating, target audience,
      data safety, financial features declaration).
- [ ] Store listing complete with screenshots, icon and feature graphic.
- [ ] Production release reviewed and rolled out.

## 5. Decision and go/no-go

Crash reporting: **no third-party SDK** (ADR-016). The app has a local error boundary and Expo/OS
logs only. Revisit only after launch evidence and a new privacy review.

The release is **not go** until the device and console items above are checked. The repository is
code-complete for Play; the remaining items need hardware, accounts and public URLs.
