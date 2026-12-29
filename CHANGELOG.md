# Changelog

Every change a user notices is listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- The README is much shorter; details are now in one guide chapter per topic.
- New German guide: install, setup, cards, screens and settings on one page.

## [0.2.0] - 2026-12-13

### Added

- Home view: show, hide, order and widen its blocks, including the weather forecast, in the new Start page panel of the editor ([#9](https://github.com/dnlbbrg/grafit-cards/issues/9)).
- Home view: pick the parts of the Home card and which rooms appear on Home ([#9](https://github.com/dnlbbrg/grafit-cards/issues/9)).
- Landing page: Home can be ordered and hidden like any view, and the first visible view is where the dashboard opens ([#9](https://github.com/dnlbbrg/grafit-cards/issues/9)).

### Fixed

- Home no longer takes the lowest floor (the basement) for its rooms ([#9](https://github.com/dnlbbrg/grafit-cards/issues/9)).
- The Home card's "Also:" line and the wall tabs now follow hidden and ordered views ([#9](https://github.com/dnlbbrg/grafit-cards/issues/9)).

## [0.1.5] - 2026-12-11

### Changed

- Evening palette and the night view in a light profile: neutral greys instead of a warm tint.

### Fixed

- Alarm and other option sheets: a long mode name such as "Abwesend" stays inside its button.
- Editor: the wake time hint sits below its field, hidden group headings wrap, and lone text buttons line up with the text.

## [0.1.4] - 2026-12-11

### Added

- People: tap "N people away" or the People row to see who is home, who is away and in which zone ([#7](https://github.com/dnlbbrg/grafit-cards/issues/7)).

### Changed

- Rooms: temperature and humidity come from the area's sensors in Home Assistant first, then a room sensor, the thermostat last ([#8](https://github.com/dnlbbrg/grafit-cards/issues/8)).

### Fixed

- House glance: a person whose state is unknown or unavailable no longer counts in "N of M at home" ([#7](https://github.com/dnlbbrg/grafit-cards/issues/7)).

## [0.1.3] - 2026-12-11

> [!IMPORTANT]
> Security update: please install it. A media player name could carry markup into the Musik view.

### Security

- Music: the media player name is now shown as text in the Musik view and its header. A device that names itself could inject markup there before.
- Home card: a cover position that is not a number shows as a dash instead of being placed in the page.

### Fixed

- Home card: a tap on a weather key or on a key with a `navigate` tap action now opens its view. It did nothing before.

## [0.1.2] - 2026-12-10

### Added

- Batteries: "N batteries low" now lists each device once with room and charge, weakest first, and the battery type with Battery Notes. Tap a device to open it.
- Cameras: with `cameras: true`, camera images show in their room view and in the Security view, grouped by room. Tap for live view ([#4](https://github.com/dnlbbrg/grafit-cards/issues/4)).
- Room card: the room name opens the room view, so small rooms are reachable without "+N" ([#5](https://github.com/dnlbbrg/grafit-cards/issues/5)).

### Fixed

- Batteries: home batteries, power stations and phones no longer count as low, and a device with several battery sensors counts once.
- Water alarm: a rain sensor (moisture sensor named rain or Regen) is no longer announced as a water hazard.

## [0.1.1] - 2026-11-30

### Changed

- Install: the instructions start with the Home Assistant Marketplace (2026.11 and newer). HACS stays for older versions, manual install is unchanged.

### Fixed

- Documentation link: in the Home Assistant card and dashboard pickers it opened a missing page. It now opens the Grafit Cards page on GitHub.

## [0.1.0] - 2026-11-30

First release: a Home Assistant dashboard and cards for wall tablets, phones and tablets.

### Added

- Dashboard: `custom:grafit` builds itself from your areas, with Home, Rooms, Lights, Climate, Security, Media, Energy, Weather, Agenda and House views.
- Setup: a wizard with live preview, an arrange mode and a visual editor.
- Cards for your own dashboards: `grafit-card` (Home), `grafit-room`, `grafit-key`, `grafit-glance` and `grafit-media`.
- Looks: four day phases and a night view, light and dark, German and English.
- Layouts for phone, tablet and wall tablet, plus a demo home at `?grafit-demo`.

[Unreleased]: https://github.com/dnlbbrg/grafit-cards/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.5...v0.2.0
[0.1.5]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.4...v0.1.5
[0.1.4]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.3...v0.1.4
[0.1.3]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/dnlbbrg/grafit-cards/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/dnlbbrg/grafit-cards/releases/tag/v0.1.0
