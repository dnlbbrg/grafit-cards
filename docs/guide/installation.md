# Install and uninstall

Install Grafit Cards as a custom repository, or copy the file by hand, and remove it again.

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

## Uninstall

1. Remove the dashboard, or change `strategy: type: custom:grafit` and any `custom:grafit-*` cards back to what you want.
2. Uninstall **Grafit Cards** in the Marketplace (tab **Installed**, **Uninstall**) or remove it in HACS (**Remove**), then reload the browser. For a manual install, delete `/config/www/grafit-card.js` and its resource under Settings, Dashboards, Resources.

Grafit stores nothing outside the dashboard configuration, so nothing else is left behind.

---

[All chapters](../../README.md#guide) · [Deutsch](../guide.de.md#installieren) · Next: [Setup wizard and arrange mode](setup.md)
