# Setup wizard and arrange mode

The first dashboard, the demo homes, the wizard of the first visit, the editor and drag and drop.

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

## Setup wizard

The first time a Grafit dashboard opens (and whenever you start it again from the editor) it walks through four steps, each with a live preview. **Next** moves on and **Done** ends the last one:

1. **Your rooms.** Switch off rooms that do not belong on the dashboard.
2. **Keys at the top of Home.** Grafit picks the scenes and devices you use most; you can replace them. Devices with the label `Grafit favorite` join by themselves.
3. **Is there a tablet on the wall?** If yes, Grafit makes a calm wall view for it at `/wand`, outside the top bar.
4. **How should Grafit look?** Colours (automatic, Grafit, your theme, by time of day) and the typeface (Archivo or your theme's).

<table align="center"><tr>
<td align="center" valign="top"><img width="440" alt="Step 2 of the setup wizard: the keys at the top of Home, with a live preview of the dashboard" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/wizard.png"><br><sub>Setup wizard, step 2 of 4</sub></td>
<td align="center" valign="top"><img width="440" alt="Arrange mode on the Rooms view: rooms and keys can be dragged, a bar at the bottom offers Undo and Cancel" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/arrange.png"><br><sub>Arrange mode</sub></td>
</tr></table>

The wizard and arrange shots are rendered on a test page that draws Home Assistant's own buttons and switches itself, so those controls look a little different in Home Assistant.

## Settings later

Pencil, **Edit dashboard** opens the same editor as the create dialog, with the live preview beside the settings on a wide screen. Every field shows its effective value. Only differences from the automatic setup are saved, and one link at the end resets everything.

| Section | What it does |
|---|---|
| Grafit has read your home | What was found: rooms, floors, lights, blinds, thermostats, weather, calendars. |
| Preview | The dashboard live as phone, tablet or wall. |
| Views | Which views sit in the top bar and in which order, Home included. The top view is where the dashboard opens, and at least one view stays visible. |
| Start page | The sections of Home (home card, now, weather, energy, agenda, media, rooms): shown or hidden, their order and full width, the parts of the home card, and which rooms appear on Home. |
| Rooms | Which rooms appear, their order per floor, merging small rooms into larger ones. |
| Favourites | Keys at the top of the start page. |
| Wall tablet | Its room, the good night scene, dim time, the address with a QR code. |
| E-ink display | Address and refresh time for an e-ink display. |
| Appearance | Colours, typeface, language, which switches show, cameras. |
| Hidden devices | Technical devices Grafit leaves out; each can be shown again. |

## Arrange mode

In the editor, **Arrange** closes the dialog and shows a bar at the bottom of the dashboard. Drag rooms and keys into place (on touch, hold a card and drag; with the keyboard, arrow keys move and Space drops), then **Save**, or **Cancel** and **Undo**. The order is stored in the dashboard's settings (`areas.order` and `layout`), so devices you add later still appear on their own. A device moves to another room through its area in Home Assistant, not through arranging. Arranging needs an administrator and does not work in demo mode.

---

Previous: [Install and uninstall](installation.md) · [All chapters](../../README.md#guide) · [Deutsch](../guide.de.md#einrichtungsassistent-und-anordnen) · Next: [Cards and views](cards.md)
