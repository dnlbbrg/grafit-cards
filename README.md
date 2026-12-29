<p align="center"><img width="96" alt="Grafit Cards icon: a graphite grey rounded square with a white letter G" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/icon.png"></p>

<h1 align="center">Grafit Cards</h1>

<p align="center"><strong>A Home Assistant dashboard that builds itself from your rooms.</strong><br>Clock, weather, events and keys for lights, blinds, heating and music, on the phone, the tablet and the wall. Plus five cards for the dashboards you already have.</p>

<p align="center"><b>English</b> · <a href="https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide.de.md">Deutsche Anleitung</a></p>

<p align="center">
<a href="https://github.com/dnlbbrg/grafit-cards/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/dnlbbrg/grafit-cards?style=flat-square"></a>
<a href="https://github.com/dnlbbrg/grafit-cards/actions/workflows/validate.yml"><img alt="Validate" src="https://img.shields.io/github/actions/workflow/status/dnlbbrg/grafit-cards/validate.yml?branch=main&style=flat-square&label=validate"></a>
<a href="#install"><img alt="Marketplace and HACS: custom repository" src="https://img.shields.io/badge/Marketplace%20%C2%B7%20HACS-custom-41BDF5?style=flat-square"></a>
<img alt="Home Assistant 2025.7 or newer" src="https://img.shields.io/badge/Home%20Assistant-2025.7%2B-41BDF5?style=flat-square">
<a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/github/license/dnlbbrg/grafit-cards?style=flat-square"></a>
<img alt="Languages: German and English" src="https://img.shields.io/badge/languages-DE%20%C2%B7%20EN-555?style=flat-square">
<a href="https://www.youtube.com/watch?v=yj47a5Sptlk"><img alt="Watch the video on YouTube, 14 minutes, German" src="https://img.shields.io/badge/video-14%20min-FF0000?style=flat-square&logo=youtube&logoColor=white"></a>
<a href="https://ko-fi.com/allesautomatisch"><img alt="Support on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?style=flat-square&logo=kofi&logoColor=white"></a>
<a href="https://www.youtube.com/@alles-automatisch/join"><img alt="Join the YouTube channel" src="https://img.shields.io/badge/YouTube-join-FF0000?style=flat-square&logo=youtube&logoColor=white"></a>
</p>

<p align="center"><img width="900" alt="Grafit Home on a wall tablet at midday: a large clock, the weather sentence, a notice, the next events and a scene button" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-day.png"></p>

<p align="center"><sub><a href="#install">Install</a> · <a href="#quick-start">Quick start</a> · <a href="#guide">Guide</a> · <a href="#good-to-know">Good to know</a> · <a href="#videos">Videos</a> · <a href="#help-and-support">Help</a></sub></p>

Grafit Cards is a dashboard strategy and five cards for Home Assistant that read your areas, devices and calendars and lay them out for you, so a new dashboard needs no YAML. All screenshots show the German interface: the demo home is German, and the card speaks German and English (it follows the language of Home Assistant, or set `language`).

- **Nothing to configure.** Add the dashboard and Grafit finds rooms, floors, lights, blinds, thermostats, weather and calendars. A section with nothing behind it stays hidden.
- **Yours when you want it.** A first-run wizard, a visual editor and an arrange mode with drag and drop change only what differs from the automatic setup. New devices keep appearing by themselves.
- **Made for every screen.** The same dashboard is a phone page, a normal Home Assistant dashboard, a wall tablet view with day phases and a night view, and an e-ink still. The layout is fluid and fills the screen it gets.
- **Calm and readable.** One typeface (Archivo, embedded, nothing loaded from the network), colour only where it means something, light and dark.
- **German and English.** Every text exists in both languages.

<table align="center"><tr>
<td align="center" valign="top"><img width="440" alt="The night view on a wall tablet: a dimmed clock, blinds still open and the daylight of tomorrow on a ruler" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-night.png"><br><sub>Night view, 23:30</sub></td>
<td align="center" valign="top"><img width="440" alt="The Rooms view of the dashboard in a Home Assistant sections layout: room cards with their keys on the ground floor" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/rooms.png"><br><sub>The Rooms view</sub></td>
</tr><tr>
<td align="center" valign="top"><img width="220" alt="Grafit Home on a phone in dark mode" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone.png"><br><sub>Phone, dark</sub></td>
<td align="center" valign="top"><img width="440" alt="Step 2 of the setup wizard: the keys at the top of Home, with a live preview of the dashboard" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/wizard.png"><br><sub>Setup wizard, step 2 of 4</sub></td>
</tr></table>

## Install

Grafit Cards is not in the community catalog yet. Until it is, add it from its GitHub link as a custom repository. You need Home Assistant 2025.7.0 or newer. With the Marketplace (Home Assistant 2026.11 and newer):

1. Open **Settings**, then **Marketplace**. On the first visit, tick **I understand the risks and agree** and choose **Continue**.
2. Choose **Add from link** at the top right (on a narrow screen it is the plus icon).
3. Enter `https://github.com/dnlbbrg/grafit-cards` as the **GitHub link** and choose **Add**. Without a GitHub connection, the Marketplace asks you to connect GitHub first. If a **Type** field appears, pick **Dashboard** and choose **Add** again.
4. Open **Grafit Cards**, choose **Install**, then **Install** in the dialog, and **Reload** when asked.

The button does steps 1 to 3 in your Home Assistant:

[![Open the repository in the Marketplace of your Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=dnlbbrg&repository=grafit-cards&category=plugin)

HACS before 2026.11 and installing by hand: [Install and uninstall](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/installation.md).

## Quick start

1. Settings, Dashboards, **Add dashboard**, **Community dashboards**, **Grafit**, **Create**.
2. The setup wizard opens on the first visit. Walk through it or choose **Set up later**.
3. Done. Nothing else is required.

To look around without any setup, add `?grafit-demo` to the dashboard address. No community dashboards list? See [the first dashboard](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/setup.md#quick-start).

## Guide

| Chapter | What you find there |
|---|---|
| <a id="uninstall"></a>[**Install and uninstall**](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/installation.md) | Marketplace, HACS, by hand, removal |
| <a id="setup-wizard-and-arrange-mode"></a>[**Setup wizard and arrange mode**](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/setup.md) | First dashboard, demo homes, the four steps, drag and drop |
| <a id="cards"></a><a id="screenshots"></a>[**Cards and views**](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/cards.md) | The five cards and the views of the dashboard |
| <a id="screens"></a>[**Screens**](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/screens.md) | Phone, wall tablet, TV, e-ink |
| <a id="configuration-reference"></a>[**Card configuration**](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/configuration.md#configuration-reference) | Every key of the cards, with examples |
| [**Dashboard in YAML**](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/dashboard.md) | Home view, day phases, labels, room temperature |
| <a id="honest-limits"></a><a id="what-is-checked-and-how"></a>[**Limits and checks**](https://github.com/dnlbbrg/grafit-cards/blob/main/docs/guide/limits.md) | What does not work and what is tested |

## Good to know

- **A custom repository for now.** Grafit is not in the community catalog of the Marketplace or HACS yet. This README changes when that happens.
- **Tested on demo homes.** Real houses are different. Please open an issue with a screenshot (hide private names) when a layout breaks.
- **E-ink and TV are untested on real devices.** The login of an e-ink screenshot server is untested too.
- **Cameras stay off** unless you turn them on. Arrange mode and the wizard need an administrator.
- **German and English only.** Another Home Assistant language shows English.

## Videos

The videos are in German. Every step is also written up on the guide page of each one.

<table align="center"><tr>
<td align="center" valign="top" width="33%"><a href="https://www.youtube.com/watch?v=yj47a5Sptlk"><img width="290" alt="Video on YouTube, 14:14, German: Grafit Cards: Home Assistant Dashboard ohne YAML bauen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-grafit.webp"></a><br><sub>The Grafit Cards walkthrough · <a href="https://alles-automatisch.de/videos/grafit-cards-dashboard">written guide</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://www.youtube.com/watch?v=MZOmLSD3GLg"><img width="290" alt="Video on YouTube, 19:49, German: Home Assistant Wandtablet mit Fully Kiosk einrichten" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-wall-tablet.webp"></a><br><sub>The wall tablet around the card: Fully Kiosk, a user of its own, brightness by time of day · <a href="https://alles-automatisch.de/videos/wandtablet-fully-kiosk-dashboard">written guide</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://www.youtube.com/watch?v=_bFEeBWryGs"><img width="290" alt="Video on YouTube, 7:31, German: HACS wird Marketplace: Das ändert sich in HA 2026.11" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-marketplace.webp"></a><br><sub>The Marketplace, where Grafit Cards is installed from: what changed when HACS moved into Home Assistant · <a href="https://alles-automatisch.de/videos/hacs-marketplace-home-assistant">written guide</a></sub></td>
</tr></table>

## Help and support

Grafit Cards is free, open source and independent. Questions and ideas go to [Discussions](https://github.com/dnlbbrg/grafit-cards/discussions), bugs to [Issues](https://github.com/dnlbbrg/grafit-cards/issues); [`SUPPORT.md`](.github/SUPPORT.md) says what to expect (a hobby project, no support promise). If it makes your wall a little calmer:

- [Buy me a coffee on Ko-fi](https://ko-fi.com/allesautomatisch)
- [Become a member of the Alles Automatisch YouTube channel](https://www.youtube.com/@alles-automatisch/join)
- Star the repository and show your wall in a discussion. A photo is just as welcome.

Building or changing something starts with [`CONTRIBUTING.md`](CONTRIBUTING.md). Changes per version are in the [changelog](CHANGELOG.md), every image is rendered by the commands in [`docs/images/README.md`](docs/images/README.md).

## License

[MIT](LICENSE) for the code, SIL Open Font License 1.1 for the Archivo font ([`card/fonts/OFL.txt`](card/fonts/OFL.txt)).

<p align="center"><sub>Made by Daniel Boberg · <a href="https://alles-automatisch.de">alles-automatisch.de</a> · <a href="https://alles-automatisch.de/impressum">Imprint</a></sub></p>
