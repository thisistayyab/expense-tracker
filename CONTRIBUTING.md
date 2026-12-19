# Contributing to Suffice

Thank you for your interest in Suffice. This repository is source-available and maintained by Taylance Tech. Contributions are welcome, but please open an issue first for large changes so we can agree on the scope.

## Before you start

- Search existing issues before you open a new one.
- Use the bug report or feature request template.
- For security problems, do not open a public issue. Follow [SECURITY.md](SECURITY.md).
- Keep the product privacy-first: no accounts, no analytics, no backend and no bank connections.

## Development setup

Requirements: Node.js 20.19 or newer and npm.

```bash
git clone https://github.com/thisistayyab/Suffice.git
cd Suffice
npm install
npx expo start
```

Use `npx expo install <package>` to add Expo packages. Do not use `npm install <package>` for Expo or React Native packages.

## Checks before a pull request

Run these checks and make sure they pass:

```bash
npx tsc --noEmit
npm run lint
npm test -- --ci
npx expo-doctor
```

## Code style

- Use TypeScript and keep strict types.
- Put routes in `src/app/` and shared code outside it.
- Follow the existing theme tokens and shared UI components.
- Do not hard-code colors in screens. Use the theme.
- Keep copy short and simple. Do not use em dashes or en dashes in text.
- Add tests for changes to domain logic or database behavior.
- Do not edit `ios/` or `android/` folders by hand. Use `app.json` and config plugins.

## Pull requests

- Keep each pull request focused on one problem.
- Link the related issue, for example `Fixes #12`.
- Describe what changed and how you checked it.
- Note any device or platform checks you could not do.
