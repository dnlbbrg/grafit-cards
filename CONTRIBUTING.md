# Contributing

Thank you for helping with Grafit Cards. Bug reports, translations, screenshots of real walls and pull requests are all welcome.

## Before you start

- Open an issue or a discussion first for larger changes, so the direction is agreed before you invest time.
- Keep a change focused on one topic. A bug fix comes with a test that fails without the fix.
- Grafit works without configuration. A new option needs a good reason; a better automatic default is preferred.
- Report security problems privately as described in [`SECURITY.md`](.github/SECURITY.md), never in a public issue.

## Setup

You need Node.js 22 or newer, Python 3 and git.

```sh
git clone https://github.com/dnlbbrg/grafit-cards.git
cd grafit-cards
npm ci
npx playwright-core install chromium
git config core.hooksPath .githooks
```

The last line activates the pre-commit hook. It checks that `README.md` and `docs/guide.de.md` change together, rebuilds `dist/grafit-card.js` from the sources, stages it and runs the unit tests, so every commit carries a bundle that matches its sources.

## Build and test

| What | Command |
|---|---|
| Build `dist/grafit-card.js` | `python3 tools/build-card.py` |
| Unit tests | `npm test` |
| Layout guard (headless Chromium, demo world) | `node tests/layout.mjs` |
| Browser checks | `node tests/browser.mjs` |
| Accessibility guard | `node tests/a11y.mjs` |
| Performance budgets | `node tests/perf.mjs` |
| Every card at 13 widths, light and dark | `npm run sweep -- --out out/sweep` |
| One screenshot of the demo | `node tools/shot.mjs out/home.png --demo --view now` |
| A wall screenshot of one demo home | `node tools/shot.mjs out/home.png --demo --house family --language en --host wall --screen wall` |
| README and German page are equal | `node tools/readme-pair.mjs` |
| Private data scan | `node tools/private-scan.mjs --no-external` |

All of them run against the demo world and need no Home Assistant. Tests run locally only: this repository has no test workflow in GitHub Actions. The one workflow validates the repository for HACS.

To try a change in your own Home Assistant, copy `dist/grafit-card.js` to `/config/www/` and add `/local/grafit-card.js` as a JavaScript module resource, or add `?grafit-demo` to a Grafit dashboard address.

## How the code is organised

- `card/src/*.js` are concatenated in name order into one bundle by `tools/build-card.py`; `card/*.css` lives in the card's shadow root; `card/fonts/` holds the embedded Archivo subsets (SIL Open Font License).
- Strings live in `card/src/04-strings-de-*.js` and `card/src/04-strings-en-*.js`. Every text a user sees exists in both languages.
- Demo households are `card/src/08-house-*.js`. A layout bug that depends on a kind of home gets a demo household or a state in `tools/states.mjs` that reproduces it, then the fix.
- `dist/grafit-card.js` is committed and is the only file Home Assistant loads. Do not edit it by hand.

## Documentation

`README.md` and `docs/guide.de.md` are two front pages of equal rank: change both in the same commit, with the same badges, pictures, videos, sections and links. The details live in one chapter per topic under `docs/guide/`; the README stays short (about 100 lines, at most 12 KB).

## Style

- Source, comments, commit messages and documentation are in English. German appears only in text a user reads on screen and in `docs/guide.de.md`.
- German text uses real umlauts and ß, no dashes as punctuation and no comma next to "und".
- Commit messages: one short imperative summary line, then the why if it is not obvious.
- No tokens, passwords, personal data, private names or hostnames, also not in screenshots and fixtures. `node tools/private-scan.mjs --no-external` must stay clean.

## Pull requests

Fill in the pull request template. For a visual change, attach screenshots in light and dark, from the demo or with private names removed. Add a line under "Unreleased" in [`CHANGELOG.md`](CHANGELOG.md) for every change a user notices. Pull requests are squash merged.

## Conduct

Everyone taking part follows the [code of conduct](.github/CODE_OF_CONDUCT.md). Questions about using Grafit go to [Discussions](https://github.com/dnlbbrg/grafit-cards/discussions), see [`SUPPORT.md`](.github/SUPPORT.md).
