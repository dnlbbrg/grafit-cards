# Screens

Grafit looks at the screen it runs on and adapts: `ha` (a normal Home Assistant dashboard on phone or desktop), `wall` (a tablet on the wall), `tv` and `eink`. It works out the screen by itself. To force one, add `?grafit-screen=<screen>` to the address once: the browser remembers it, and `?grafit-screen=auto` forgets it again. The `screen` option does the same in YAML.

## Normal Home Assistant dashboard and phone

Sections and masonry dashboards and the companion app work as they are, and the strategy dashboard follows Home Assistant's light or dark mode. Four day phases (morning, day, evening, night) change the colours and which scenes show on the wall tablet; in a normal dashboard the Grafit palette is used, with a dark variant in dark mode.

<table align="center"><tr>
<td align="center" valign="top"><img width="220" alt="Grafit Home on a phone in light mode" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone-light.png"><br><sub>Phone, light</sub></td>
<td align="center" valign="top"><img width="220" alt="Grafit Home on a phone in dark mode" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone.png"><br><sub>Phone, dark</sub></td>
</tr></table>

## Wall tablet

Open `/<dashboard>/wand` once on the tablet, or scan the QR code in the editor (Wall tablet section). For a real wall display hide the Home Assistant header and sidebar with a kiosk mode integration or a kiosk browser setting; any browser that keeps the screen on works. Adding `?kiosk` or `?grafit-wall` to a dashboard address also makes `grafit-card` take the whole screen. The wall view dims itself after the set time (default 10 minutes), and at night it shows the night view: a dimmed clock, the next alarm, what is still open and tomorrow's daylight.

<table align="center"><tr>
<td align="center" valign="top"><img width="290" alt="Grafit Home on a wall tablet in the morning, 07:10, with the Good morning scene button" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-morning.png"><br><sub>Morning, 07:10</sub></td>
<td align="center" valign="top"><img width="290" alt="Grafit Home on a wall tablet in the evening, 19:40, with two scene buttons" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-evening.png"><br><sub>Evening, 19:40</sub></td>
<td align="center" valign="top"><img width="290" alt="The night view on a wall tablet: a dimmed clock, blinds still open and the daylight of tomorrow on a ruler" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-night.png"><br><sub>Night view, 23:30</sub></td>
</tr></table>

## TV

A smart TV browser is recognised by itself, or use `?grafit-screen=tv`. Type is larger, and the remote is meant to work: arrow keys move the focus, OK taps, OK held for 0.8 seconds is the long press. This is checked in a desktop browser with the keyboard (layout guard 14). It has not been tried on a real TV.

## E-ink

For a TRMNL, a Kindle that pulls an image, or any headless screenshot server. The e-ink screen is black on white, has no motion, rounds values to whole numbers, and shows "As of 14:30" (German: "Stand 14:30") with the clock rounded down to the `eink.refresh` minutes (default 15). The layout guard checks that this screen has no colour, no animation and grey text only where it stays readable.

The still address is `/<dashboard>/home?grafit-screen=eink&grafit-still`. Set the screen through the address, because many e-ink browsers do not report a monochrome display. Grafit sets the page title `grafit-ready` once all data is in and only when the page is logged in, so a screenshot pipeline can wait for it instead of capturing a login page.

**Untested.** The logging in of a screenshot server is not covered by any test in this repository and was not tried on a real e-ink device. The usual way is a dedicated non-admin user and a long-lived access token that the screenshot browser puts into its `localStorage` before the page loads, the way the Home Assistant login stores it. Another is the `trusted_networks` auth provider. Treat both as a plan, not as a tested recipe, and please report what works.

<p align="center"><img width="220" alt="Grafit Home as a black and white e-ink still" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/eink.png"><br><sub>E-ink</sub></p>

---

Previous: [Cards and views](cards.md) · [All chapters](../../README.md#guide) · [Deutsch](../guide.de.md#bildschirme) · Next: [Card configuration](configuration.md)
