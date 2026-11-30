# Security policy

## Supported versions

Security fixes go into the latest release of Grafit Cards. Please update before you report a problem.

## Reporting a vulnerability

Do not report vulnerabilities in public issues, discussions, screenshots or logs. Private reporting is enabled: use [Report a vulnerability](https://github.com/dnlbbrg/grafit-cards/security/advisories/new) on this repository's Security tab.

Include the Grafit Cards version, your Home Assistant version, the browser, the impact and a minimal reproduction. Reproduce it in the demo (`?grafit-demo`) where you can, and never include a real access token, your address or names you want to keep private. Do not test against another person's installation.

The maintainer acknowledges a report within a week, coordinates a fix and publishes an advisory once a fixed release is available.

## Scope

Grafit Cards runs in the browser inside the Home Assistant frontend, with the permissions of the logged-in user. It has no server part, stores no credentials and talks to nothing but Home Assistant's own connection. The font is embedded and the demo calls nothing.

In scope, for example:

- script or markup injection through entity names, attributes, calendar events or media titles,
- a card calling a service the user did not trigger,
- data from Home Assistant leaking into URLs, logs or anything stored outside Home Assistant.

Out of scope: vulnerabilities in Home Assistant (including its Marketplace), HACS, the companion apps or the browser. Please report those to their projects.

## Conduct reports

Concerns under the [code of conduct](CODE_OF_CONDUCT.md) use the same private form. Start the title with "Conduct report". Only the maintainer can read it.
