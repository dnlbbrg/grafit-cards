# Changelog

Every change a user notices is listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.2] - 2026-12-10

### Added

- "N batteries low" now shows which ones: a tap on the line under the clock, on the House row or in the System view lists each device once with its room, its charge and, with Battery Notes, its battery type, weakest first. A tap on a device opens it in Home Assistant.
- With `cameras: true`, camera images appear in their room view and in the Security view, grouped by room. A tap opens the live view ([#4](https://github.com/dnlbbrg/grafit-cards/issues/4)).
- The room name on a room card opens the room view, so small rooms are reachable without "+N" ([#5](https://github.com/dnlbbrg/grafit-cards/issues/5)).
- The README shows the videos about Grafit Cards on the Alles Automatisch YouTube channel, each with its written guide.

### Fixed

- Home batteries, power stations and phones no longer count as low batteries, and a device with several battery sensors counts once.
- A rain sensor (moisture sensor named rain or Regen) is no longer announced as a water hazard.

## [0.1.1] - 2026-11-30

### Fixed

- The documentation link of the Grafit dashboard and of the cards in the Home Assistant pickers opened a missing page. It now opens https://github.com/dnlbbrg/grafit-cards.

### Changed

- The install instructions start with the Marketplace of Home Assistant 2026.11 and newer. HACS stays for older versions, and the manual install is unchanged.

## [0.1.0] - 2026-11-30

First public release.

### Added

- Grafit dashboard (`custom:grafit`): builds itself from your areas, with Home, Rooms, Lights, Climate, Security, Media, Energy, Weather, Agenda and House views.
- Setup wizard with live preview, arrange mode and visual editor.
- Cards for your own dashboards: `grafit-card` (Home), `grafit-room`, `grafit-key`, `grafit-glance` and `grafit-media`.
- Four day phases and a night view, light and dark, German and English.
- Layouts for phone, tablet and wall tablet, and a demo home (`?grafit-demo`).

[Unreleased]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.2...HEAD
[0.1.2]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/dnlbbrg/grafit-cards/releases/tag/v0.1.0
