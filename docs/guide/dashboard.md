# Dashboard in YAML, phases and labels

What the dashboard stores, how Home is built and what steers the automatic setup.

| Section | What it covers |
|---|---|
| [The dashboard in YAML](#the-dashboard-in-yaml) | Keys next to `type: custom:grafit` |
| [Home view and landing page](#home-view-and-landing-page) | Blocks, parts and rooms of Home |
| [Phases](#phases) | Morning, day, evening, night |
| [Labels](#labels) | Steer the automatic setup from Home Assistant |
| [Room temperature](#room-temperature) | Which sensor a room shows |

## The dashboard in YAML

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
| `night.scene` | a script or scene with a word such as "night" or "Nacht" in the name | Scene or script for the good night button. |
| `night.checks` | automatic | Things to check before sleeping. |
| `phases.entity`, `phases.times`, `phases.night_entity` | none | The same as `phase_entity`, `phase_times` and `night_entity`. |
| `eink.refresh` | `15` | Minutes between e-ink refreshes. |
| `setup` | none | Version stamp of the setup wizard; the wizard writes it. |
| `screen`, `language`, `palette`, `font`, `demo` | as for the card | Look, see [Display and look](configuration.md#display-and-look). |

## Home view and landing page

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

## Phases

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

## Labels

Devices with these labels in Home Assistant steer the automatic setup: `grafit_hide` (leave out), `grafit_favorite` (key at the top of Home), `grafit_scene`, `grafit_morning`, `grafit_day`, `grafit_evening`, `grafit_night` (scenes for a phase), `grafit_main` (near the front of its room, and a switch Grafit would leave out appears), `grafit_night_check` (checked before sleeping), `grafit_attention` (listed with the notices while its state is `on` or `problem`) and `grafit_wall` (reserved, no effect yet).

## Room temperature

A room shows the temperature and humidity sensor that is set for its area in Home Assistant (Settings, Areas, the area, Temperature sensor and Humidity sensor), even when that sensor is hidden. Without such a setting it shows a temperature sensor in the room, and only then the thermostat's own reading. The heating key always shows the thermostat.

---

Previous: [Card configuration](configuration.md) · [All chapters](../../README.md#guide) · [Deutsch](../guide.de.md#dashboard-in-yaml) · Next: [Limits and checks](limits.md)
