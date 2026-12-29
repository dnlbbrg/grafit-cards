# Cards and views

The five cards and the views of the dashboard.

## The five cards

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

<p align="center"><img width="220" alt="Grafit Music: now playing, the players of the house and the volume" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/music.png"><br><sub>Music</sub></p>

## Views of the dashboard

The dashboard has these views, each only when there is something to show: **Home** (clock, weather, notices, events and the rooms of the wall tablet's floor or the ground floor, or the rooms you pick; the blocks are yours to choose, see [Home view and landing page](dashboard.md#home-view-and-landing-page)), **Rooms** (every floor, every room, and a **No room** card for devices that have no area in Home Assistant yet), **Lights**, **Climate**, **Security**, **Media**, **Energy**, **Weather**, **Agenda**, **House** and one view per room.

<p align="center"><img width="720" alt="The Rooms view of the dashboard in a Home Assistant sections layout: room cards with their keys on the ground floor" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/rooms.png"><br><sub>The Rooms view, ground floor</sub></p>

<table align="center"><tr>
<td align="center" valign="top"><img width="560" alt="The Ohne Raum card (No room): two devices that have no area in Home Assistant yet, with a button to assign rooms" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/no-room.png"><br><sub>The <b>No room</b> card</sub></td>
<td align="center" valign="top"><img width="330" alt="The Energy card: solar yield and grid import in kilowatt hours" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/energy.png"><br><sub>Energy</sub></td>
</tr></table>

The demo homes have no devices without a room, so the **No room** shot adds two loose devices (a garden lamp and a terrace outlet) to the demo home in the page; the card treats them like real ones.

---

Previous: [Setup wizard and arrange mode](setup.md) · [All chapters](../../README.md#guide) · [Deutsch](../guide.de.md#karten-und-ansichten) · Next: [Screens](screens.md)
