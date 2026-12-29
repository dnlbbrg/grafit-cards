# Images

Every screenshot is rendered from the generated demo home, never from a real house, and shows the German interface (the demo home is German). Build first with `python3 tools/build-card.py`, then run the commands from the repository root. Each render is recorded in `out/render-manifest.json`.

`wizard.png` and `arrange.png` come from a real Home Assistant that holds nothing but the demo home `family` (its rooms, devices, scenes and calendars as Home Assistant entities, with the German names), with the built card installed and a Grafit dashboard (`custom:grafit`, url path `grafit-lab` below) that was never set up. `HA_URL` is its base URL and `HA_TOKEN_FILE` a file with a long-lived token of an admin user.

`W` stands for `--demo --house family --language de --host wall --screen wall`, `S` for `--demo --house family --language de`.

| Image | Command |
|---|---|
| `home-day.png` | `node tools/shot.mjs docs/images/home-day.png $W --at 2026-11-23T12:30` |
| `home-morning.png` | `node tools/shot.mjs docs/images/home-morning.png $W --at 2026-11-23T07:10` |
| `home-evening.png` | `node tools/shot.mjs docs/images/home-evening.png $W --at 2026-11-23T19:40` |
| `home-night.png` | `node tools/shot.mjs docs/images/home-night.png $W --at 2026-11-23T23:30` |
| `rooms.png` | `node tools/shot.mjs docs/images/rooms.png $S --strategy-view rooms --size 1280x1032 --at 2026-11-23T12:30` |
| `music.png` | `node tools/shot.mjs docs/images/music.png $S --strategy-view media --size 480x740 --at 2026-11-23T12:30` |
| `phone.png` | `node tools/shot.mjs docs/images/phone.png $S --host ha --dark --at 2026-11-23T19:40 --size 390x1140` |
| `phone-light.png` | `node tools/shot.mjs docs/images/phone-light.png $S --host ha --at 2026-11-23T19:40 --size 390x1140` |
| `eink.png` | `node tools/shot.mjs docs/images/eink.png $S --screen eink --at 2026-11-23T14:37 --size 800x1100` |
| `energy.png` | `node tools/shot.mjs docs/images/energy.png $S --strategy-view energy --size 520x240 --at 2026-11-23T12:30` |
| `wizard.png` | `HA_URL=<base> HA_TOKEN_FILE=<file> node tools/shot-readme.mjs wizard docs/images/wizard.png --ha grafit-lab` (step 2 of 4) |
| `arrange.png` | `HA_URL=<base> HA_TOKEN_FILE=<file> node tools/shot-readme.mjs arrange docs/images/arrange.png --ha grafit-lab` |
| `no-room.png` | `node tools/shot-readme.mjs no-room docs/images/no-room.png` |
| `social-preview.png` | `node tools/social-preview.mjs` (needs `home-day.png` first; 1280 x 640, no metadata; the subline is German, the tablet shows the German interface) |
| `video-grafit.webp` | `node tools/video-cards.mjs --only yj47a5Sptlk` |
| `video-wall-tablet.webp` | `node tools/video-cards.mjs --only MZOmLSD3GLg` |
| `video-marketplace.webp` | `node tools/video-cards.mjs --only _bFEeBWryGs` |
| `icon.png` | `node tools/icon-png.mjs` (192 x 192, from `icon.svg`) |
| `icon.svg` | drawn by hand, 96 x 96: a graphite grey (`#34373a`) rounded square with a white letter G made of one arc and one bar (a path, no font needed) |

Notes on how three of them are made:

- `no-room.png`: none of the demo homes has devices without a room, so `tools/shot-readme.mjs` adds a garden lamp and a terrace outlet to the `family` home inside the page before the dashboard reads it, then crops the **Ohne Raum** card. Nothing is added to the demo world itself.
- `wizard.png` and `arrange.png` show Home Assistant's own controls (buttons, pickers, the toolbar, the dialog frame), German, in the default light theme, with Home Assistant's sidebar hidden (so no user name or avatar shows), with the page clock pinned to 12:30 of the day of the shot. The wizard opens through `?grafit-setup`, its start page and step 1 are clicked through and nothing is saved. Arrange mode starts the way a person starts it, from the dashboard editor's **Anordnen**, and is never saved. Without `--ha` both images are rendered without Home Assistant, with the stand-ins of `tests/lib/ha-standin.mjs` for its controls, as the browser tests do.
- `phone.png` and `phone-light.png`: the title bar above the card belongs to the test shell of `tests/harness/ha-shell.html` and is set to the German "Zuhause" by `tools/shot.mjs` when `--language de` is given.
- The `video-*.webp` cards are not renders of a home: each is the published YouTube thumbnail of a video on the Alles Automatisch channel, fetched from YouTube, with the length on top and the channel and title in a dark band below (`tools/video-cards.mjs`, which lists the videos). The render manifest records them with their video id. A new video about Grafit Cards gets a card and a place in the Videos sections of `README.md` and [`docs/guide.de.md`](../guide.de.md).
