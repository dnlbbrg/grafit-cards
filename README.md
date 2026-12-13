<p align="center"><img width="96" alt="Grafit Cards icon: a graphite grey rounded square with a white letter G" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/icon.png"></p>

<h1 align="center">Grafit Cards</h1>

<p align="center"><strong>A Home Assistant dashboard that builds itself from your rooms.</strong><br>Clock, weather, events and keys for lights, blinds, heating and music, on the phone, the tablet and the wall. Plus five cards for the dashboards you already have.</p>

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

<p align="center"><sub><a href="#why-grafit-cards">Why</a> · <a href="#screenshots">Screenshots</a> · <a href="#videos">Videos</a> · <a href="#install">Install</a> · <a href="#quick-start">Quick start</a> · <a href="#setup-wizard-and-arrange-mode">Wizard and arrange mode</a> · <a href="#cards">Cards</a> · <a href="#screens">Screens</a> · <a href="#configuration-reference">Configuration</a> · <a href="#what-is-checked-and-how">Checks</a> · <a href="#honest-limits">Limits</a> · <a href="#uninstall">Uninstall</a> · <a href="#support-the-project">Support</a></sub></p>

## Why Grafit Cards

Grafit Cards is a dashboard strategy and five cards for Home Assistant that read your areas, devices and calendars and lay them out for you, so a new dashboard needs no YAML.

- **Nothing to configure.** Add the dashboard and Grafit finds rooms, floors, lights, blinds, thermostats, weather and calendars. A section with nothing behind it stays hidden.
- **Yours when you want it.** A first-run wizard, a visual editor and an arrange mode with drag and drop change only what differs from the automatic setup. New devices keep appearing by themselves.
- **Made for every screen.** The same dashboard is a phone page, a normal Home Assistant dashboard, a wall tablet view with day phases and a night view, and an e-ink still. The layout is fluid and fills the screen it gets.
- **Calm and readable.** One typeface (Archivo, embedded, nothing loaded from the network), colour only where it means something, light and dark.
- **German and English.** Every text exists in both languages.

## Screenshots

All screenshots show the German interface: the demo home is German, and the card speaks German and English (it follows the language of Home Assistant, or set `language`). They come from a generated demo home (the `family` home of the built-in demo), never from a real one, and are rendered by the commands in [`docs/images/README.md`](docs/images/README.md).

**Wall tablet.** Morning, evening and the dimmed night view.

<table align="center"><tr>
<td align="center" valign="top"><img width="290" alt="Grafit Home on a wall tablet in the morning, 07:10, with the Good morning scene button" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-morning.png"><br><sub>Morning, 07:10</sub></td>
<td align="center" valign="top"><img width="290" alt="Grafit Home on a wall tablet in the evening, 19:40, with two scene buttons" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-evening.png"><br><sub>Evening, 19:40</sub></td>
<td align="center" valign="top"><img width="290" alt="The night view on a wall tablet: a dimmed clock, blinds still open and the daylight of tomorrow on a ruler" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-night.png"><br><sub>Night view, 23:30</sub></td>
</tr></table>

**Phone, music and e-ink.** The phone page in light and dark, the music view and the black and white still.

<table align="center"><tr>
<td align="center" valign="top"><img width="220" alt="Grafit Home on a phone in light mode" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone-light.png"><br><sub>Phone, light</sub></td>
<td align="center" valign="top"><img width="220" alt="Grafit Home on a phone in dark mode" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone.png"><br><sub>Phone, dark</sub></td>
<td align="center" valign="top"><img width="220" alt="Grafit Music: now playing, the players of the house and the volume" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/music.png"><br><sub>Music</sub></td>
<td align="center" valign="top"><img width="220" alt="Grafit Home as a black and white e-ink still" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/eink.png"><br><sub>E-ink</sub></td>
</tr></table>

**Rooms, devices without a room and energy.**

<p align="center"><img width="720" alt="The Rooms view of the dashboard in a Home Assistant sections layout: room cards with their keys on the ground floor" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/rooms.png"><br><sub>The Rooms view, ground floor</sub></p>

<table align="center"><tr>
<td align="center" valign="top"><img width="560" alt="The Ohne Raum card (No room): two devices that have no area in Home Assistant yet, with a button to assign rooms" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/no-room.png"><br><sub>The <b>No room</b> card</sub></td>
<td align="center" valign="top"><img width="330" alt="The Energy card: solar yield and grid import in kilowatt hours" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/energy.png"><br><sub>Energy</sub></td>
</tr></table>

**Setup wizard and arrange mode.**

<table align="center"><tr>
<td align="center" valign="top"><img width="440" alt="Step 2 of the setup wizard: the keys at the top of Home, with a live preview of the dashboard" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/wizard.png"><br><sub>Setup wizard, step 2 of 4</sub></td>
<td align="center" valign="top"><img width="440" alt="Arrange mode on the Rooms view: rooms and keys can be dragged, a bar at the bottom offers Undo and Cancel" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/arrange.png"><br><sub>Arrange mode</sub></td>
</tr></table>

The demo homes have no devices without a room, so the **No room** shot adds two loose devices (a garden lamp and a terrace outlet) to the demo home in the page; the card treats them like real ones. The wizard and arrange shots are rendered on a test page that draws Home Assistant's own buttons and switches itself, so those controls look a little different in Home Assistant.

## Videos

Grafit Cards has its own video on the Alles Automatisch YouTube channel: install from the Marketplace, let the dashboard build itself from your rooms, set it up with the wizard, put it on the wall. The videos are in German; every step is also written up on the guide page below each one.

<p align="center"><a href="https://www.youtube.com/watch?v=yj47a5Sptlk"><img width="760" alt="Video on YouTube, 14:14, German: Grafit Cards: Home Assistant Dashboard ohne YAML bauen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-grafit.webp"></a><br><sub><b>The Grafit Cards walkthrough</b> · <a href="https://www.youtube.com/watch?v=yj47a5Sptlk">watch on YouTube</a> · <a href="https://alles-automatisch.de/videos/grafit-cards-dashboard">written guide</a></sub></p>

<table align="center"><tr>
<td align="center" valign="top" width="50%"><a href="https://www.youtube.com/watch?v=MZOmLSD3GLg"><img width="380" alt="Video on YouTube, 19:49, German: Home Assistant Wandtablet mit Fully Kiosk einrichten" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-wall-tablet.webp"></a><br><sub><b>The wall tablet around the card</b>: Fully Kiosk, a user of its own, brightness by time of day · <a href="https://alles-automatisch.de/videos/wandtablet-fully-kiosk-dashboard">written guide</a></sub></td>
<td align="center" valign="top" width="50%"><a href="https://www.youtube.com/watch?v=_bFEeBWryGs"><img width="380" alt="Video on YouTube, 7:31, German: HACS wird Marketplace: Das ändert sich in HA 2026.11" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-marketplace.webp"></a><br><sub><b>The Marketplace</b>, where Grafit Cards is installed from: what changed when HACS moved into Home Assistant · <a href="https://alles-automatisch.de/videos/hacs-marketplace-home-assistant">written guide</a></sub></td>
</tr></table>

## Install

Grafit Cards is not in the community catalog yet. Until it is, add it from its GitHub link as a custom repository.

### Marketplace (Home Assistant 2026.11 and newer)

Home Assistant 2026.11 brings the Marketplace, which replaces HACS. It is an entry under **Settings** (after **Apps**), not in the sidebar, and only administrators see it.

1. Open **Settings**, then **Marketplace**. On the first visit, tick **I understand the risks and agree** and choose **Continue**.
2. Choose **Add from link** at the top right (on a narrow screen it is the plus icon).
3. Enter `https://github.com/dnlbbrg/grafit-cards` as the **GitHub link** and choose **Add**. Without a GitHub connection, the Marketplace asks you to connect GitHub first. If a **Type** field appears, pick **Dashboard** and choose **Add** again.
4. Open **Grafit Cards** (it is also listed under the three dots, **Custom repositories**), choose **Install**, then **Install** in the dialog.
5. Choose **Reload** when the Marketplace asks you to reload the browser.

The button below does steps 1 to 3 in your Home Assistant: it asks to connect GitHub if needed (then open the link again), asks **Add custom repository** and opens the repository page.

[![Open the repository in the Marketplace of your Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=dnlbbrg&repository=grafit-cards&category=plugin)

The Marketplace installs `grafit-card.js` and adds it to your dashboard resources on UI-managed dashboards; no restart is needed.

### HACS (custom repository)

For Home Assistant before 2026.11 with HACS.

1. Open HACS, then the three dots at the top right, then **Custom repositories**.
2. Add `https://github.com/dnlbbrg/grafit-cards` with the type **Dashboard**.
3. Search for **Grafit Cards**, open it and choose **Download**, then reload the browser.

The button below opens the repository in HACS:

[![Open the repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=dnlbbrg&repository=grafit-cards&category=plugin)

HACS installs `grafit-card.js` and registers it as a dashboard resource on UI-managed dashboards.

### Manual

Download `grafit-card.js` from the [latest release](https://github.com/dnlbbrg/grafit-cards/releases/latest) and copy it to `/config/www/`. Then add the resource `/local/grafit-card.js` with the type **JavaScript module** (Settings, Dashboards, three dots, Resources) and hard-reload the browser.

Home Assistant 2025.7.0 or newer is required (`hacs.json`).

## Quick start

With the resource installed:

1. Settings, Dashboards, **Add dashboard**, **Community dashboards**, **Grafit**, **Create**.
2. The setup wizard opens on the first visit. Walk through it or choose **Set up later**.
3. Done. Nothing else is required.

Without the community dashboards list, create a new dashboard, open its raw configuration editor and paste:

```yaml
strategy:
  type: custom:grafit
```

To look around without any setup, add `?grafit-demo` to the dashboard address. The demo home is generated in the browser and calls nothing. `?grafit-demo=family` picks one of the demo homes (`empty`, `studio`, `flat`, `family`, `estate`, `noareas`, `messy`, `us`, `v1`, `sensors`, `longnames`), and `demo: true` does the same on a card.

## Setup wizard and arrange mode

**Setup wizard.** The first time a Grafit dashboard opens (and whenever you start it again from the editor) it walks through four steps, each with a live preview and a **Next** button:

1. **Your rooms.** Switch off rooms that do not belong on the dashboard.
2. **Keys at the top of Home.** Grafit picks the scenes and devices you use most; you can replace them. Devices with the label `Grafit favorite` join by themselves.
3. **Is there a tablet on the wall?** If yes, Grafit makes a calm wall view for it at `/wand`, outside the top bar.
4. **How should Grafit look?** Colours (automatic, Grafit, your theme, by time of day) and the typeface (Archivo or your theme's).

**Settings later.** Pencil, **Edit dashboard** opens the same editor as the create dialog, with the live preview beside the settings on a wide screen. Every field shows its effective value. Only differences from the automatic setup are saved, and one link at the end resets everything.

| Section | What it does |
|---|---|
| Grafit has read your home | What was found: rooms, floors, lights, blinds, thermostats, weather, calendars. |
| Preview | The dashboard live as phone, tablet or wall. |
| Views | Which views sit in the top bar and in which order, Home included. The top view is where the dashboard opens, and at least one view stays visible. |
| Start page | The sections of Home (home card, now, weather, energy, agenda, media, rooms): shown or hidden, their order and full width, the parts of the home card, and which rooms appear on Home. |
| Rooms | Which rooms appear, their order per floor, merging small rooms into larger ones. |
| Favourites | Keys at the top of the start page. |
| Wall tablet | Its room, the good night scene, dim time, the address with a QR code. |
| More displays | Address and refresh time for an e-ink display. |
| Appearance | Colours, typeface, language, which switches show, cameras. |
| Hidden devices | Technical devices Grafit leaves out; each can be shown again. |

**Arrange mode.** In the editor, **Arrange** closes the dialog and shows a bar at the bottom of the dashboard. Drag rooms and keys into place (on touch, hold a card and drag; with the keyboard, arrow keys move and Space drops), then **Save**, or **Cancel** and **Undo**. The order is stored in the dashboard's settings (`areas.order` and `layout`), so devices you add later still appear on their own. A device moves to another room through its area in Home Assistant, not through arranging. Arranging needs an administrator and does not work in demo mode.

## Cards

Add a card and search for **Grafit**. All five cards share one visual editor that shows the effective default of every field and saves only what you changed. The dashboard and the cards read the same data, so a card on your own dashboard looks like its counterpart on the Grafit dashboard.

| Card | What it shows | The editor offers |
|---|---|---|
| Grafit Home (`custom:grafit-card`) | The start page: clock, weather sentence, notices, events, keys. Its `view` can be `now`, `rooms`, `media`, `weather`, `energy` or `house`. | Devices (automatic or by hand), what the card shows, and sections for contents, header, events, lights and covers, music, times of day and night, weather warnings, energy and appearance. |
| Grafit Room (`custom:grafit-room`) | One room with temperature, status line and its keys. | Room, devices and their order, kinds, hidden devices, status line, temperature in the title, what "more" opens. |
| Grafit Key (`custom:grafit-key`) | One device, one tap: light, cover, heating, lock and more. | Device, name, icon, tap and long press action, ask first. |
| Grafit Overview (`custom:grafit-glance`) | One topic for the whole house: now, lights, climate, security, energy, media, weather, agenda or house. | Topic, floor, room. |
| Grafit Music (`custom:grafit-media`) | Music on one or more players, with favourites and volume. | Players, music favourites, volume on start, volume step. |

Cards in a sections or masonry dashboard are normal cards that fit their column. In a panel view `grafit-card` fills the screen.

```yaml
type: custom:grafit-room
area: living_room
```

The dashboard has these views, each only when there is something to show: **Home** (clock, weather, notices, events and the rooms of the wall tablet's floor or the ground floor, or the rooms you pick; the blocks are yours to choose, see below), **Rooms** (every floor, every room, and a **No room** card for devices that have no area in Home Assistant yet), **Lights**, **Climate**, **Security**, **Media**, **Energy**, **Weather**, **Agenda**, **House** and one view per room.

## Screens

Grafit looks at the screen it runs on and adapts: `ha` (a normal Home Assistant dashboard on phone or desktop), `wall` (a tablet on the wall), `tv` and `eink`. It works out the screen by itself. To force one, add `?grafit-screen=<screen>` to the address once: the browser remembers it, and `?grafit-screen=auto` forgets it again. The `screen` option does the same in YAML.

### Normal Home Assistant dashboard and phone

Sections and masonry dashboards and the companion app work as they are, and the strategy dashboard follows Home Assistant's light or dark mode. Four day phases (morning, day, evening, night) change the colours and which scenes show on the wall tablet; in a normal dashboard the Grafit palette is used, with a dark variant in dark mode.

### Wall tablet

Open `/<dashboard>/wand` once on the tablet, or scan the QR code in the editor (Wall tablet section). For a real wall display hide the Home Assistant header and sidebar with a kiosk mode integration or a kiosk browser setting; any browser that keeps the screen on works. Adding `?kiosk` or `?grafit-wall` to a dashboard address also makes `grafit-card` take the whole screen. The wall view dims itself after the set time (default 10 minutes), and at night it shows the night view: a dimmed clock, the next alarm, what is still open and tomorrow's daylight.

### TV

A smart TV browser is recognised by itself, or use `?grafit-screen=tv`. Type is larger, and the remote is meant to work: arrow keys move the focus, OK taps, OK held for 0.8 seconds is the long press. This is checked in a desktop browser with the keyboard (layout guard 14). It has not been tried on a real TV.

### E-ink

For a TRMNL, a Kindle that pulls an image, or any headless screenshot server. The e-ink screen is black on white, has no motion, rounds values to whole numbers, and shows "As of 14:30" (German: "Stand 14:30") with the clock rounded down to the `eink.refresh` minutes (default 15). The layout guard checks that this screen has no colour, no animation and grey text only where it stays readable.

The still address is `/<dashboard>/home?grafit-screen=eink&grafit-still`. Set the screen through the address, because many e-ink browsers do not report a monochrome display. Grafit sets the page title `grafit-ready` once all data is in and only when the page is logged in, so a screenshot pipeline can wait for it instead of capturing a login page.

**Untested.** The logging in of a screenshot server is not covered by any test in this repository and was not tried on a real e-ink device. The usual way is a dedicated non-admin user and a long-lived access token that the screenshot browser puts into its `localStorage` before the page loads, the way the Home Assistant login stores it. Another is the `trusted_networks` auth provider. Treat both as a plan, not as a tested recipe, and please report what works.

## Configuration reference

The strategy dashboard needs no YAML; the editors write what differs from automatic. This list is checked against the code by `tests/readme-config.test.mjs`: every key of the card, the room, key, glance and media cards and the dashboard appears here. Everything is optional. Entity values are entity ids such as `light.living_room`. Unknown keys are ignored and shown as a hint in the editor. The first sections belong to `grafit-card`; the other cards and the dashboard follow after the examples.

### Header

| Key | Type | Default | Description |
|---|---|---|---|
| `weather` | entity (`weather`) | none | Weather sentence, header and the weather view. |
| `temperature_outside` | entity or list of entities | the temperature of `weather` | One or more outdoor temperature sensors. |
| `temperature_inside` | entity | none | Indoor temperature. |
| `door` | entity | none | Contact sensor that reports open or closed. |
| `door_name` | text | `Haustür` | Name shown for the door. |
| `warnings` | object | none | Weather warnings, see below. |

`warnings`:

| Key | Type | Default | Description |
|---|---|---|---|
| `current` | entity | required | Sensor with the current warning. |
| `advance` | entity | none | Sensor with the advance warning. |

### Agenda

| Key | Type | Default | Description |
|---|---|---|---|
| `calendars` | list of entity or item | none | Calendars of the agenda, at most 99. |
| `holiday_calendar` | entity (`calendar`) | none | Public holidays, shown in the date line. |

A `calendars` item is an entity id or an object:

| Key | Type | Default | Description |
|---|---|---|---|
| `entity` | entity (`calendar`) | required | The calendar. |
| `name` | text | friendly name | Label in the agenda. |
| `mark` | `accent`, `filled`, `outline` | by position: accent, filled, outline, then filled | Marker style. |
| `waste` | boolean | `false` | Show the entries as waste collection. |

### Scenes, lights, cover

| Key | Type | Default | Description |
|---|---|---|---|
| `scenes` | list of item | none | Scene buttons, at most 6. |
| `lights` | list of entity or item | none | Light tiles, at most 6. |
| `cover` | entity or item | none | One cover (blind). |

A `scenes` item:

| Key | Type | Default | Description |
|---|---|---|---|
| `entity` | entity (`script`, `scene`, `automation`, `input_boolean`, `switch`) | required | What the button triggers. Other domains are dropped. |
| `name` | text | friendly name | Button label. |
| `sub` | text | empty | Second line. |
| `icon` | `morgen`, `abend`, `nacht`, `weg`, `sun`, `light`, `music`, `door`, `sofa` | `light` | Button icon. |
| `phases` | list of `morning`, `day`, `evening`, `night` | `morning`, `day`, `evening` | Phases in which the button shows. |
| `confirm` | text | none | Ask this question before running. |

A `lights` item takes `entity` (required), `name` and `sub` (text, default friendly name and empty). `cover` takes an entity id, or `entity` and `name`.

### Music

| Key | Type | Default | Description |
|---|---|---|---|
| `media_player` | entity (`media_player`) | none | The player. Without it there is no music. |
| `media_name` | text | friendly name | Room name shown on the player. |
| `favorites` | list of item | none | Quick starts, at most 8. |
| `volume_start` | number 0 to 1 | none | Volume set when a favourite starts. |
| `volume_step` | number 0.01 to 0.2 | `0.03` | Step of the volume buttons. |

A `favorites` item needs at least one of `name`, `source`, `media_content_id`:

| Key | Type | Default | Description |
|---|---|---|---|
| `name` | text | `source` or `media_content_id` | Label. |
| `meta` | text | empty | Second line. |
| `kind` | `radio`, `playlist` | `radio` | Radio favourites sit on the dial, playlists on the music view. |
| `source` | text | none | Source name on the player (for example a Sonos favourite). |
| `media_content_id` | text | none | Content id for `play_media`. |
| `media_content_type` | text | none | Content type for `play_media`. |

### Phases and night

| Key | Type | Default | Description |
|---|---|---|---|
| `phase_entity` | entity | none | Entity whose state is `morning`, `day`, `evening` or `night` (or the German `morgen`, `tag`, `abend`, `nacht`). Wins over everything else. |
| `phase_times` | object | see below | Start times of the phases. |
| `night_entity` | entity | none | When it is `on`, it is night until the next morning start. |
| `alarm` | entity | none | Timestamp sensor with the next alarm, shown in the night view. |
| `wake_time` | `HH:MM` or entity | none | Wake time when no alarm is set. |
| `night` | object | none | Night view extras, see below. |

`phase_times` (`HH:MM` or `HH:MM:SS`):

| Key | Default |
|---|---|
| `morning` | `05:00` |
| `day` | `10:00` |
| `evening` | `17:00` |
| `night` | `23:00` |

`night`:

| Key | Type | Default | Description |
|---|---|---|---|
| `scene` | entity (`script`, `scene`) | none | Run by the good night button. |
| `checks` | list of entity or item | none | Things to check before sleeping (doors, windows, locks), at most 4. |

### Energy footer

Shown only when at least one of `home`, `grid`, `solar` is set. Power sensors in W or kW. The keys sit under `energy`.

| Key | Type | Default | Description |
|---|---|---|---|
| `home` | entity | none | House consumption. |
| `grid` | entity | none | Grid power, positive means import. |
| `invert_grid` | boolean | `false` | Flip the sign of `grid`. |
| `solar` | list of entity or item | none | Solar producers, at most 3. |
| `solar_total` | entity | none | Total solar power. |
| `battery` | entity | none | Battery power. |
| `invert_battery` | boolean | `false` | Flip the sign of `battery`. |
| `battery_soc` | entity | none | Battery state of charge. |
| `batteries` | list of entity or item | none | Battery levels, at most 3. |

### Display and look

| Key | Type | Default | Description |
|---|---|---|---|
| `aspect` | `auto`, `16:10`, `16:9`, `4:3` | ignored | Accepted so old configs load, and ignored: Grafit fills every screen. The editor offers to remove it. |
| `display` | `auto`, `card`, `panel`, `wall` | `auto` | `auto` is `panel` in a panel view, `wall` with `?grafit-wall` or `?kiosk` on the address, `card` elsewhere. The old values `fullscreen` (now `wall`) and `inline` (now `card`) still work. |
| `demo` | boolean or demo home | `false` | Show the generated demo world. `true`, or one of the demo home names above. |
| `view` | `now`, `rooms`, `media`, `weather`, `energy`, `house` | `now` | What the card shows. `now` is the start page. |
| `views` | list | none | Views of a card that carries its own navigation; the dashboard uses `views.hide` and `views.order`. |
| `auto` | boolean | on when no entity is set | Grafit finds devices, events and music itself; fields you set add to that. |
| `parts` | list of `masthead`, `attention`, `lead`, `keys`, `now`, `controls`, `energy` | all | Parts of the start page. |
| `screen` | `auto`, `ha`, `wall`, `tv`, `eink` | `auto` | Forces a screen, see Screens. |
| `language` | `auto`, `de`, `en` | `auto` | `auto` follows Home Assistant. |
| `palette` | `auto`, `grafit`, `ha`, `phases`, `eink` | `auto` | Colours. `ha` uses your theme. |
| `font` | `archivo`, `ha` | `archivo` | `ha` uses your theme's font. |
| `motion` | `auto`, `full`, `reduced`, `off` | `auto` | Animation. |
| `switches` | `auto`, `all`, `outlets` | `auto` | Which switches show. |
| `cameras` | boolean | `false` | Show cameras. |
| `include`, `exclude` | list of entity id, `area:<id>` or `label:<id>` | none | Add devices to or remove them from what Grafit finds. |
| `areas` | object with `order`, `hide`, `merge` | none | Room order, hidden rooms, and small rooms merged into larger ones (`merge` items have `into` and `from`). |
| `layout` | object with `keys`, `favorites`, `flow` | none | The order that arrange mode stores: keys per room (`keys`), the favourite keys (`favorites`) and whether cards flow into columns (`flow`). Written by arrange mode, not meant to be typed. |
| `favorites_auto` | boolean | `true` | `false`: the key row of Home shows exactly the favourites you chose. |

### Examples

Minimal:

```yaml
type: custom:grafit-card
weather: weather.home
calendars:
  - calendar.family
lights:
  - light.floor_lamp
media_player: media_player.living_room
```

Fuller:

```yaml
type: custom:grafit-card
weather: weather.home
temperature_outside: sensor.garden_temperature
temperature_inside: sensor.living_room_temperature
door: binary_sensor.front_door
calendars:
  - entity: calendar.family
    name: Family
    mark: accent
  - entity: calendar.waste
    name: Waste
    waste: true
holiday_calendar: calendar.holidays
scenes:
  - entity: script.good_morning
    name: Morning
    icon: morgen
    phases: [morning]
  - entity: scene.movie
    name: Movie
    icon: sofa
    phases: [evening]
lights:
  - entity: light.floor_lamp
    name: Floor lamp
cover: cover.living_room_blind
media_player: media_player.living_room
favorites:
  - name: Morning radio
    source: Morning radio
    kind: radio
volume_start: 0.2
night:
  scene: script.good_night
  checks:
    - lock.front_door
    - binary_sensor.window_kitchen
energy:
  home: sensor.house_power
  grid: sensor.grid_power
  solar:
    - sensor.roof_power
```

### Other cards

| Card | Keys |
|---|---|
| `grafit-room` | `area` (required), `show` (`auto` or a list), `kinds`, `hide`, `sentence` (default `true`), `climate` (default `true`), `more` (`view` or `sheet`, default `view`) |
| `grafit-key` | `entity` (required), `name`, `icon`, `tap`, `hold`, `confirm` |
| `grafit-glance` | `topic` (required: `now`, `lights`, `climate`, `security`, `energy`, `media`, `weather`, `agenda` or `house`), `floor`, `area` |
| `grafit-media` | `players` (`auto` or a list), `favorites`, `volume_start`, `volume_step` |

All of them also take `screen`, `language`, `palette` and `font` as above.

### The dashboard in YAML

The dashboard editor and arrange mode write these for you, and only what differs from automatic. In a raw configuration they sit next to `type: custom:grafit`.

| Key | Default | Description |
|---|---|---|
| `views.hide`, `views.order` | none | Views to leave out and their order. `home` can be in both. The first visible view is where the dashboard opens. A hidden Home stays reachable by its path. |
| `areas.order`, `areas.hide`, `areas.merge` | none | Rooms, as for the card. |
| `favorites` | none | Entities shown as keys at the top of the start page. |
| `favorites_auto`, `layout`, `plan_favorites`, `plan_views` | as for the card | What arrange mode and the strategy store (`plan_views`: the strategy's `views`, so every card reads the same tabs). |
| `include`, `exclude`, `switches`, `cameras` | as for the card | What Grafit finds. |
| `room_views` | `true` | One view per room. |
| `home` | none | Options of the Home card on the Home view, the same keys as for `grafit-card`. Four keys belong to the view: `blocks`, `wide`, `rooms` and `parts`, see below. |
| `wall.view` | `true` | Generate the wall tablet view. |
| `wall.dim_after` | `10` | Minutes without motion until the wall dims, 0 means never. |
| `wall.area` | none | Room of the wall tablet. |
| `night.scene` | found by "night" in the name | Scene or script for the good night button. |
| `night.checks` | automatic | Things to check before sleeping. |
| `phases.entity`, `phases.times`, `phases.night_entity` | none | The same as `phase_entity`, `phase_times` and `night_entity`. |
| `eink.refresh` | `15` | Minutes between e-ink refreshes. |
| `setup` | none | Version stamp of the setup wizard; the wizard writes it. |
| `screen`, `language`, `palette`, `font`, `demo` | as for the card | Look. |

### Home view and landing page

HA opens a dashboard on its first view, so the first visible view is the landing page. Home takes part in that order and can be hidden; without a stored order it stays first. The Home view is a list of blocks:

```yaml
strategy:
  type: custom:grafit
  views:
    order: [weather, home, rooms]      # Weather is the landing page
  home:
    blocks: [main, weather, now, energy, rooms]
    wide: [weather]
    rooms: [living_room, kitchen]
    parts: [masthead, lead, keys]
```

| Key | Default | Description |
|---|---|---|
| `home.blocks` | `[main, now, rooms]` | Blocks in order: `main` (the Home card), `now` (Now), `weather` (forecast), `energy`, `agenda`, `media`, `rooms`. A block with nothing to show is left out. |
| `home.wide` | none | Blocks shown over the full width. |
| `home.parts` | `[masthead, attention, lead, keys]` | Parts of the Home card: `masthead`, `attention`, `lead`, `keys`, `energy`. |
| `home.rooms` | automatic | Rooms on Home, by area id. Automatic: the rooms of the wall tablet's floor, else of the ground floor (level 0). The order is the dashboard's room order. An empty list shows no rooms. |

### Phases

The card has four looks: morning (`morgen`), day (`tag`), evening (`abend`) and night (`nacht`). Which one shows is decided in this order:

1. `phase_entity`, when it exists and its state is one of the phase names.
2. `night_entity`, when it is `on`: night until the next `phase_times.morning` after it went on.
3. The clock and `phase_times`. Night runs from `phase_times.night` through the small hours until `phase_times.morning`.

An optional template sensor that drives `phase_entity` from the sun:

```yaml
template:
  - sensor:
      - name: "Dashboard phase"
        state: >
          {% if is_state('sun.sun', 'below_horizon') %}
            {{ 'night' if now().hour >= 22 or now().hour < 5 else 'evening' }}
          {% elif now().hour < 10 %}morning
          {% else %}day
          {% endif %}
```

### Labels

Devices with these labels in Home Assistant steer the automatic setup: `grafit_hide` (leave out), `grafit_favorite` (key at the top of Home), `grafit_scene`, `grafit_morning`, `grafit_day`, `grafit_evening`, `grafit_night` (scenes for a phase), `grafit_main`, `grafit_night_check`, `grafit_attention` and `grafit_wall`.


### Room temperature

A room shows the temperature and humidity sensor that is set for its area in Home Assistant (Settings, Areas, the area, Temperature sensor and Humidity sensor), even when that sensor is hidden. Without such a setting it shows a temperature sensor in the room, and only then the thermostat's own reading. The heating key always shows the thermostat.

## What is checked and how

Everything below runs on the built-in demo homes in headless Chromium (or in jsdom), with no Home Assistant and no token. It runs locally; this repository has no test workflow in GitHub Actions, and the one workflow only validates the repository for HACS. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the commands.

- **Layout matrix** (`node tests/layout.mjs`): the demo homes times screens, palettes and sizes. It checks that text does not overflow its box, that nothing overlaps or scrolls by accident, that touch targets are 48 by 48 pixels and 8 pixels apart, text size (12 px, 16 px on e-ink), contrast (4.5:1 for text, 3:1 for glyphs), that e-ink has no colour and no motion, and that a rotating wall tablet lays out in a bounded number of passes.
- **Accessibility guard** (`node tests/a11y.mjs`): axe-core with the WCAG 2.0 to 2.2 A and AA rules on every card and view, Tab order, that everything clickable can take focus, a visible focus outline of at least 2 pixels, state shown by more than colour in forced-colors and high-contrast modes, and reflow at 200 % zoom without a horizontal scroll. This is automated checking, not a test with a screen reader.
- **Performance budgets** (`node tests/perf.mjs`): planning a house, generating the dashboard and a view, an unrelated Home Assistant state change (which must not touch the DOM), and parse and define time of the bundle at 6x CPU throttle, each against a fixed limit.
- **Unit tests** (`npm test`) cover the configuration, the household planning, the strategies, the editors, arrange mode and the demo worlds.

The bundle is one file of about 1.3 MB (about 430 KB gzipped, `gzip -9`) with the font embedded. Here 1 KB is 1024 bytes and 1 MB is 1024 KB.

## Honest limits

- Not in the community catalog of the Marketplace or HACS yet, so it is added as a custom repository. This README changes when that happens.
- Tested against the demo homes in headless Chromium. Real houses are different: very long names, many entities and unusual setups can still break a layout. Please open an issue with a screenshot (hide private names).
- Not tried on a real e-ink display or a real TV (see Screens). The login of an e-ink screenshot server is untested.
- Cameras stay off unless you turn them on. Arrange mode and the wizard need an administrator.
- German and English only. Another Home Assistant language shows English.
- Room, device and event names come from your Home Assistant and are shown as they are.

## Uninstall

1. Remove the dashboard, or change `strategy: type: custom:grafit` and any `custom:grafit-*` cards back to what you want.
2. Uninstall **Grafit Cards** in the Marketplace (tab **Installed**, **Uninstall**) or remove it in HACS (**Remove**), then reload the browser. For a manual install, delete `/config/www/grafit-card.js` and its resource under Settings, Dashboards, Resources.

Grafit stores nothing outside the dashboard configuration, so nothing else is left behind.

## Documentation

- [`CONTRIBUTING.md`](CONTRIBUTING.md): build, tests and code layout.
- [`CHANGELOG.md`](CHANGELOG.md): changes per version.
- [`docs/images/README.md`](docs/images/README.md): how every image above was rendered.
- [`.github/SUPPORT.md`](.github/SUPPORT.md): what support to expect.

## Development

```sh
npm ci
python3 tools/build-card.py        # builds dist/grafit-card.js (committed)
npm test                           # unit tests
node tests/layout.mjs              # layout guard in headless Chromium
node tools/shot.mjs out/home.png --demo --house family --language en --host wall --screen wall
```

Contribution rules, the full command table and how the code is organised are in [`CONTRIBUTING.md`](CONTRIBUTING.md). Changes are listed in the [changelog](CHANGELOG.md).

## Support the project

Grafit Cards is free, open source and independent. Questions and ideas go to [Discussions](https://github.com/dnlbbrg/grafit-cards/discussions), bugs to [Issues](https://github.com/dnlbbrg/grafit-cards/issues); [`SUPPORT.md`](.github/SUPPORT.md) says what to expect (a hobby project, no support promise). If it makes your wall a little calmer:

- [Buy me a coffee on Ko-fi](https://ko-fi.com/allesautomatisch)
- [Become a member of the Alles Automatisch YouTube channel](https://www.youtube.com/@alles-automatisch/join)
- Star the repository and show your wall in a discussion. A photo is just as welcome.

## License

[MIT](LICENSE) for the code, SIL Open Font License 1.1 for the Archivo font ([`card/fonts/OFL.txt`](card/fonts/OFL.txt)).

<p align="center"><sub>Made by Daniel Boberg · <a href="https://alles-automatisch.de">alles-automatisch.de</a> · <a href="https://alles-automatisch.de/impressum">Imprint</a></sub></p>
