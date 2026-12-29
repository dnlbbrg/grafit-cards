# Limits and checks

What does not work or was not tried, and what the checks cover.

## Honest limits

- Not in the community catalog of the Marketplace or HACS yet, so it is added as a custom repository. This README changes when that happens.
- Tested against the demo homes in headless Chromium. Real houses are different: very long names, many entities and unusual setups can still break a layout. Please open an issue with a screenshot (hide private names).
- Not tried on a real e-ink display or a real TV (see [Screens](screens.md)). The login of an e-ink screenshot server is untested.
- Cameras stay off unless you turn them on. Arrange mode and the wizard need an administrator.
- German and English only. Another Home Assistant language shows English.
- Room, device and event names come from your Home Assistant and are shown as they are.

## What is checked and how

Everything below runs on the built-in demo homes in headless Chromium (or in jsdom), with no Home Assistant and no token. It runs locally; this repository has no test workflow in GitHub Actions, and the one workflow only validates the repository for HACS. See [`CONTRIBUTING.md`](../../CONTRIBUTING.md) for the commands.

- **Layout matrix** (`node tests/layout.mjs`): the demo homes times screens, palettes and sizes. It checks that text does not overflow its box, that nothing overlaps or scrolls by accident, that touch targets are 48 by 48 pixels and 8 pixels apart, text size (12 px, 16 px on e-ink), contrast (4.5:1 for text, 3:1 for glyphs), that e-ink has no colour and no motion, and that a rotating wall tablet lays out in a bounded number of passes.
- **Accessibility guard** (`node tests/a11y.mjs`): axe-core with the WCAG 2.0 to 2.2 A and AA rules on every card and view, Tab order, that everything clickable can take focus, a visible focus outline of at least 2 pixels, state shown by more than colour in forced-colors and high-contrast modes, and reflow at 200 % zoom without a horizontal scroll. This is automated checking, not a test with a screen reader.
- **Performance budgets** (`node tests/perf.mjs`): planning a house, generating the dashboard and a view, an unrelated Home Assistant state change (which must not touch the DOM), and parse and define time of the bundle at 6x CPU throttle, each against a fixed limit.
- **Unit tests** (`npm test`) cover the configuration, the household planning, the strategies, the editors, arrange mode and the demo worlds.

The bundle is one file of about 1.3 MB (about 430 KB gzipped, `gzip -9`) with the font embedded. Here 1 KB is 1024 bytes and 1 MB is 1024 KB.

---

Previous: [Dashboard in YAML, phases and labels](dashboard.md) · [All chapters](../../README.md#guide) · [Deutsch](../guide.de.md#gut-zu-wissen)
