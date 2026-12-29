# Card configuration

Every option of `grafit-card` and the other four cards.

## Configuration reference

The strategy dashboard needs no YAML; the editors write what differs from automatic. This list is checked against the code by `tests/readme-config.test.mjs`: every key of the card, the room, key, glance and media cards and the dashboard appears here. Everything is optional. Entity values are entity ids such as `light.living_room`. Unknown keys are ignored and shown as a hint in the editor. The first sections belong to `grafit-card`; the other cards follow after the examples, the dashboard has [its own chapter](dashboard.md).

| Section | What it sets |
|---|---|
| [Header](#header) | Weather, temperatures, door, weather warnings |
| [Agenda](#agenda) | Calendars and public holidays |
| [Scenes, lights, cover](#scenes-lights-cover) | Scene buttons, light tiles, one blind |
| [Music](#music) | Player, favourites, volume |
| [Phases and night](#phases-and-night) | Times of day, alarm, night view |
| [Energy footer](#energy-footer) | Power, solar, battery |
| [Display and look](#display-and-look) | View, screen, language, colours, hidden devices |
| [Examples](#examples) | A minimal and a fuller card |
| [Other cards](#other-cards) | Keys of Room, Key, Overview and Music |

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
| `demo` | boolean or demo home | `false` | Show the generated demo world. `true`, or one of the [demo home names](setup.md#quick-start). |
| `view` | `now`, `rooms`, `media`, `weather`, `energy`, `house` | `now` | What the card shows. `now` is the start page. |
| `views` | list | none | Views of a card that carries its own navigation; the dashboard uses `views.hide` and `views.order`. |
| `auto` | boolean | on when no entity is set | Grafit finds devices, events and music itself; fields you set add to that. |
| `parts` | list of `masthead`, `attention`, `lead`, `keys`, `now`, `controls`, `energy` | all | Parts of the start page. |
| `screen` | `auto`, `ha`, `wall`, `tv`, `eink` | `auto` | Forces a screen, see [Screens](screens.md). |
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

---

Previous: [Screens](screens.md) · [All chapters](../../README.md#guide) · [Deutsch](../guide.de.md#konfiguration) · Next: [Dashboard in YAML, phases and labels](dashboard.md)
