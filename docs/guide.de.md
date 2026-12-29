<p align="center"><img width="96" alt="Symbol von Grafit Cards: ein graphitgraues, abgerundetes Quadrat mit einem weißen G" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/icon.png"></p>

<h1 align="center">Grafit Cards</h1>

<p align="center"><strong>Ein Dashboard für Home Assistant, das sich aus deinen Räumen selbst baut.</strong><br>Uhr, Wetter, Termine und Tasten für Licht, Rollos, Heizung und Musik, auf dem Handy, dem Tablet und an der Wand. Dazu fünf Karten für die Dashboards, die du schon hast.</p>

<p align="center"><a href="../README.md">English</a> · <b>Deutsch</b></p>

<p align="center">
<a href="https://github.com/dnlbbrg/grafit-cards/releases"><img alt="Neueste Version" src="https://img.shields.io/github/v/release/dnlbbrg/grafit-cards?style=flat-square&label=Version"></a>
<a href="https://github.com/dnlbbrg/grafit-cards/actions/workflows/validate.yml"><img alt="Prüfung des Repositorys" src="https://img.shields.io/github/actions/workflow/status/dnlbbrg/grafit-cards/validate.yml?branch=main&style=flat-square&label=Pr%C3%BCfung"></a>
<a href="#installieren"><img alt="Marketplace und HACS: benutzerdefiniertes Repository" src="https://img.shields.io/badge/Marketplace%20%C2%B7%20HACS-benutzerdefiniert-41BDF5?style=flat-square"></a>
<img alt="Home Assistant 2025.7 oder neuer" src="https://img.shields.io/badge/Home%20Assistant-2025.7%2B-41BDF5?style=flat-square">
<a href="../LICENSE"><img alt="MIT-Lizenz" src="https://img.shields.io/github/license/dnlbbrg/grafit-cards?style=flat-square&label=Lizenz"></a>
<img alt="Sprachen: Deutsch und Englisch" src="https://img.shields.io/badge/Sprachen-DE%20%C2%B7%20EN-555?style=flat-square">
<a href="https://www.youtube.com/watch?v=yj47a5Sptlk"><img alt="Video auf YouTube ansehen, 14 Minuten" src="https://img.shields.io/badge/Video-14%20Min.-FF0000?style=flat-square&logo=youtube&logoColor=white"></a>
<a href="https://ko-fi.com/allesautomatisch"><img alt="Auf Ko-fi unterstützen" src="https://img.shields.io/badge/Ko--fi-unterst%C3%BCtzen-FF5E5B?style=flat-square&logo=kofi&logoColor=white"></a>
<a href="https://www.youtube.com/@alles-automatisch/join"><img alt="Kanalmitglied auf YouTube werden" src="https://img.shields.io/badge/YouTube-Mitglied%20werden-FF0000?style=flat-square&logo=youtube&logoColor=white"></a>
</p>

<p align="center"><img width="900" alt="Grafit auf einem Wandtablet am Mittag: eine große Uhr, der Wettersatz, ein Hinweis, die nächsten Termine und eine Szenentaste" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-day.png"></p>

<p align="center"><sub><a href="#installieren">Installieren</a> · <a href="#schnellstart">Schnellstart</a> · <a href="#anleitung">Anleitung</a> · <a href="#gut-zu-wissen">Gut zu wissen</a> · <a href="#videos">Videos</a> · <a href="#hilfe-und-unterstützung">Hilfe</a></sub></p>

Grafit Cards besteht aus einer Dashboard-Strategie und fünf Karten für Home Assistant. Sie lesen deine Bereiche, Geräte und Kalender und ordnen sie für dich an, ein neues Dashboard braucht deshalb kein YAML. Alle Bilder zeigen die deutsche Oberfläche aus einem erzeugten Beispielhaus. Die Karte spricht Deutsch und Englisch: Sie folgt der Sprache von Home Assistant, oder du setzt `language`.

- **Nichts einzustellen.** Leg das Dashboard an und Grafit findet Räume, Etagen, Lichter, Rollos, Thermostate, Wetter und Kalender. Ein Bereich ohne Inhalt bleibt ausgeblendet.
- **Deins, wenn du willst.** Der Einrichtungsassistent, ein Editor und das Anordnen per Ziehen ändern nur, was von der Automatik abweicht. Neue Geräte erscheinen weiter von selbst.
- **Für jeden Bildschirm.** Dasselbe Dashboard ist eine Seite fürs Handy, ein normales Home-Assistant-Dashboard, eine Wandansicht mit Tageszeiten und Nachtansicht sowie ein Standbild für E-Ink. Das Layout passt sich an und füllt den Bildschirm.
- **Ruhig und lesbar.** Eine Schrift (Archivo, eingebettet, nichts wird aus dem Netz geladen), Farbe nur dort, wo sie etwas bedeutet, hell und dunkel.
- **Deutsch und Englisch.** Jeden Text gibt es in beiden Sprachen.

<table align="center"><tr>
<td align="center" valign="top"><img width="440" alt="Die Nachtansicht auf einem Wandtablet: eine gedimmte Uhr, noch offene Rollos und das Tageslicht von morgen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-night.png"><br><sub>Nachtansicht, 23:30</sub></td>
<td align="center" valign="top"><img width="440" alt="Die Ansicht Räume des Dashboards: Raumkarten mit ihren Tasten im Erdgeschoss" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/rooms.png"><br><sub>Die Ansicht Räume</sub></td>
</tr><tr>
<td align="center" valign="top"><img width="220" alt="Grafit auf einem Handy im dunklen Modus" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone.png"><br><sub>Handy, dunkel</sub></td>
<td align="center" valign="top"><img width="440" alt="Schritt 2 des Einrichtungsassistenten: die Tasten oben auf der Startseite mit Vorschau" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/wizard.png"><br><sub>Einrichtung, Schritt 2 von 4</sub></td>
</tr></table>

## Installieren

Grafit Cards ist noch nicht im Community-Katalog. Bis dahin fügst du es über seinen GitHub-Link als benutzerdefiniertes Repository hinzu. Du brauchst Home Assistant 2025.7.0 oder neuer.

### Marketplace (Home Assistant 2026.11 und neuer)

Der Marketplace ersetzt HACS. Du findest ihn unter **Einstellungen** (nach **Apps**), nicht in der Seitenleiste. Nur Administratoren sehen ihn.

1. Öffne **Einstellungen**, dann **Marketplace**. Beim ersten Besuch hakst du **Ich bin mir der Risiken bewusst und stimme zu** an und wählst **Weiter**.
2. Wähle oben rechts **Über Link hinzufügen** (auf schmalen Bildschirmen ist es das Plus-Symbol).
3. Trag `https://github.com/dnlbbrg/grafit-cards` als **GitHub-Link** ein und wähle **Hinzufügen**. Ohne GitHub-Verbindung bittet dich der Marketplace zuerst, GitHub zu verbinden. Erscheint das Feld **Typ**, wähl **Dashboard** und dann noch einmal **Hinzufügen**.
4. Öffne **Grafit Cards** (auch unter den drei Punkten bei **Benutzerdefinierte Repositorys** zu finden), wähle **Installieren**, im Dialog noch einmal **Installieren** und danach **Neu laden**, wenn der Marketplace darum bittet.

Der Knopf erledigt die Schritte 1 bis 3 in deinem Home Assistant. Er bittet bei Bedarf, GitHub zu verbinden (öffne den Link danach noch einmal), fragt nach dem Hinzufügen des Repositorys und öffnet dessen Seite.

[![Das Repository im Marketplace deines Home Assistant öffnen](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=dnlbbrg&repository=grafit-cards&category=plugin)

Der Marketplace installiert `grafit-card.js` und trägt die Datei bei Dashboards, die du in der Oberfläche verwaltest, als Ressource ein. Ein Neustart ist nicht nötig.

### HACS (benutzerdefiniertes Repository)

Für Home Assistant vor 2026.11 mit HACS.

1. Öffne HACS, dann oben rechts die drei Punkte und **Benutzerdefinierte Repositories**.
2. Füge `https://github.com/dnlbbrg/grafit-cards` mit dem Typ **Dashboard** hinzu.
3. Suche **Grafit Cards**, öffne den Eintrag, wähle **Herunterladen** und lade den Browser neu.

[![Das Repository in HACS öffnen](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=dnlbbrg&repository=grafit-cards&category=plugin)

HACS installiert `grafit-card.js` und registriert die Datei bei Dashboards aus der Oberfläche als Ressource.

### Von Hand

Lade `grafit-card.js` aus dem [neuesten Release](https://github.com/dnlbbrg/grafit-cards/releases/latest) herunter und kopiere die Datei nach `/config/www/`. Füge dann die Ressource `/local/grafit-card.js` mit dem Typ **JavaScript-Modul** hinzu (Einstellungen, Dashboards, drei Punkte, Ressourcen) und lade den Browser hart neu.

## Schnellstart

Wenn die Ressource installiert ist:

1. Einstellungen, Dashboards, **Dashboard hinzufügen**, **Community-Dashboards**, **Grafit**, **Erstellen**.
2. Beim ersten Besuch startet der Einrichtungsassistent. Geh ihn durch oder wähle **Später einrichten**.
3. Fertig. Mehr ist nicht nötig.

Ohne die Liste der Community-Dashboards legst du ein neues Dashboard an, öffnest die Rohkonfiguration und fügst das ein:

```yaml
strategy:
  type: custom:grafit
```

Zum Umsehen ohne jede Einrichtung hängst du `?grafit-demo` an die Adresse des Dashboards. Das Beispielhaus entsteht im Browser und ruft nichts auf. `?grafit-demo=family` wählt eines der Beispielhäuser (`empty`, `studio`, `flat`, `family`, `estate`, `noareas`, `messy`, `us`, `v1`, `sensors`, `longnames`). Auf einer Karte macht `demo: true` dasselbe.

## Anleitung

| Ich will … | Abschnitt |
|---|---|
| loslegen | [Installieren](#installieren) · [Schnellstart](#schnellstart) |
| mein Dashboard anpassen | [Einrichtungsassistent und Anordnen](#einrichtungsassistent-und-anordnen) |
| Karten auf meine eigenen Dashboards legen | [Karten und Ansichten](#karten-und-ansichten) |
| ein Tablet an die Wand hängen, einen TV oder E-Ink nutzen | [Bildschirme](#bildschirme) |
| etwas in YAML einstellen | [Konfiguration](#konfiguration) · [Dashboard in YAML](#dashboard-in-yaml) |
| Tageszeiten, Labels und Raumtemperatur verstehen | [Tageszeiten](#tageszeiten) · [Labels](#labels) · [Raumtemperatur](#raumtemperatur) |
| wissen, was nicht geht | [Gut zu wissen](#gut-zu-wissen) |
| Grafit wieder entfernen | [Deinstallieren](#deinstallieren) |

## Einrichtungsassistent und Anordnen

**Einrichtungsassistent.** Beim ersten Öffnen eines Grafit-Dashboards (und immer, wenn du ihn im Editor neu startest) führt er dich durch vier Schritte mit Vorschau. Mit **Weiter** gehst du zum nächsten Schritt, im letzten schließt du mit **Fertig** ab:

1. **Räume.** „Welche Räume sollen aufs Dashboard?“ Schalte aus, was nicht dazugehört.
2. **Tasten.** „Welche Tasten willst du oben sehen?“ Grafit wählt die Szenen und Geräte, die du oft nutzt. Du kannst sie ersetzen. Geräte mit dem Label `Grafit Favorit` kommen von selbst dazu.
3. **Wandtablet.** „Hängt ein Tablet an der Wand?“ Bei Ja legt Grafit eine ruhige Wandansicht unter `/wand` an, außerhalb der oberen Leiste.
4. **Aussehen.** „Wie soll Grafit aussehen?“ Du wählst Farben (Automatisch, Grafit, dein Theme, nach Tageszeit) und Schrift (Archivo oder die deines Themes).

**Später ändern.** Stift, **Dashboard bearbeiten** öffnet denselben Editor wie beim Anlegen, auf breiten Bildschirmen mit Vorschau neben den Einstellungen. Jedes Feld zeigt seinen wirksamen Wert. Gespeichert wird nur, was von der Automatik abweicht. **Alles auf Automatisch** am Ende setzt alles zurück.

| Bereich im Editor | Was er macht |
|---|---|
| Gefunden | Was Grafit gelesen hat: Räume, Etagen, Lichter, Rollos, Thermostate, Wetter, Kalender. |
| Vorschau | Das Dashboard live als Handy, Tablet oder Wand. |
| Ansichten | Welche Ansichten in der oberen Leiste stehen und in welcher Reihenfolge, auch Zuhause. Die oberste öffnet sich zuerst, mindestens eine bleibt sichtbar. |
| Startseite | Die Bereiche der Startseite (Zuhause-Karte, Jetzt an, Wetter, Energie, Termine, Medien, Räume): zeigen oder ausblenden, Reihenfolge, **Ganze Breite**, die Teile der Zuhause-Karte und welche Räume erscheinen. |
| Räume | Welche Räume erscheinen, ihre Reihenfolge je Etage, kleine Räume zusammenlegen. |
| Favoriten | Tasten oben auf der Startseite. |
| Wandtablet | Raum des Tablets, Gute-Nacht-Szene, Zeit bis zum Dimmen, Adresse mit QR-Code. |
| E-Ink-Anzeige | Adresse und Aktualisierungszeit für ein E-Ink-Display. |
| Darstellung | Farben, Schrift, Sprache, welche Schalter erscheinen, Kameras. |
| Ausgeblendete Geräte | Technische Geräte, die Grafit weglässt. Jedes kannst du wieder zeigen. |

**Anordnen.** Im Editor schließt **Anordnen** den Dialog und zeigt unten eine Leiste. Zieh Räume und Tasten an ihren Platz (am Touchscreen die Karte gedrückt halten und ziehen, mit der Tastatur verschieben die Pfeiltasten und die Leertaste legt ab), dann **Speichern**, oder **Abbrechen** und **Rückgängig**. Die Reihenfolge steht in den Einstellungen des Dashboards (`areas.order` und `layout`), neue Geräte erscheinen deshalb weiter von selbst. In einen anderen Raum kommt ein Gerät über seinen Bereich in Home Assistant, nicht durch Anordnen. Anordnen braucht einen Administrator und geht nicht im Demo-Modus.

<table align="center"><tr>
<td align="center" valign="top"><img width="440" alt="Schritt 2 des Einrichtungsassistenten: die Tasten oben auf der Startseite mit Vorschau" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/wizard.png"><br><sub>Einrichtung, Schritt 2 von 4</sub></td>
<td align="center" valign="top"><img width="440" alt="Anordnen in der Ansicht Räume: Räume und Tasten lassen sich ziehen, unten eine Leiste mit Rückgängig und Abbrechen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/arrange.png"><br><sub>Anordnen</sub></td>
</tr></table>

Die Bilder von Assistent und Anordnen stammen von einer Testseite, die die Knöpfe und Schalter von Home Assistant selbst zeichnet. In Home Assistant sehen diese Bedienelemente deshalb etwas anders aus.

## Karten und Ansichten

Füge eine Karte hinzu und suche nach **Grafit**. Alle fünf Karten teilen sich einen Editor, der den wirksamen Standard jedes Feldes zeigt und nur speichert, was du änderst. Dashboard und Karten lesen dieselben Daten, eine Karte auf deinem eigenen Dashboard sieht deshalb aus wie ihr Gegenstück im Grafit-Dashboard.

| Karte | Was sie zeigt | Was der Editor bietet |
|---|---|---|
| Grafit Home (`custom:grafit-card`) | Die Startseite: Uhr, Wettersatz, Hinweise, Termine, Tasten. Ihr `view` kann `now`, `rooms`, `media`, `weather`, `energy` oder `house` sein. | Geräte (automatisch oder selbst gewählt), was die Karte zeigt, Abschnitte für Inhalt, Kopfzeile, Termine, Licht und Rollo, Musik, Tageszeiten und Nacht, Wetterwarnungen, Energie und Darstellung. |
| Grafit Room (`custom:grafit-room`) | Ein Raum mit Temperatur, Zustandszeile und seinen Tasten. | Raum, Geräte und ihre Reihenfolge, Gerätearten, ausgeblendete Geräte, Zustandszeile, Temperatur im Titel, was „Mehr“ öffnet. |
| Grafit Key (`custom:grafit-key`) | Ein Gerät, ein Fingertipp: Licht, Rollo, Heizung, Schloss und mehr. | Gerät, Name, Symbol, Aktion beim Tippen und langen Drücken, Rückfrage. |
| Grafit Overview (`custom:grafit-glance`) | Ein Thema fürs ganze Haus: Aktuell im Haus, Licht, Klima, Sicherheit, Energie, Musik und TV, Wetter, Termine oder Haus. | Thema, Etage, Raum. |
| Grafit Music (`custom:grafit-media`) | Musik auf einem oder mehreren Playern mit Favoriten und Lautstärke. | Player, Musik-Favoriten, Lautstärke beim Start, Schritt der Lautstärke. |

Karten in einem Abschnitts- oder Masonry-Dashboard sind normale Karten, die in ihre Spalte passen. In einer Panel-Ansicht füllt `grafit-card` den Bildschirm.

```yaml
type: custom:grafit-room
area: living_room
```

<p align="center"><img width="220" alt="Grafit Music: die laufende Wiedergabe, die Player im Haus und die Lautstärke" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/music.png"><br><sub>Musik</sub></p>

**Ansichten des Dashboards.** Jede erscheint nur, wenn es etwas zu zeigen gibt: **Zuhause** (Uhr, Wetter, Hinweise, Termine und die Räume der Etage des Wandtablets oder des Erdgeschosses, oder die Räume deiner Wahl, die Bereiche bestimmst du selbst, siehe [Dashboard in YAML](#dashboard-in-yaml)), **Räume** (jede Etage, jeder Raum und eine Karte **Ohne Raum** für Geräte, die in Home Assistant noch keinen Bereich haben), **Licht**, **Klima**, **Sicherheit**, **Musik**, **Energie**, **Wetter**, **Termine**, **Haus** und eine Ansicht je Raum.

<p align="center"><img width="720" alt="Die Ansicht Räume des Dashboards: Raumkarten mit ihren Tasten im Erdgeschoss" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/rooms.png"><br><sub>Die Ansicht Räume, Erdgeschoss</sub></p>

<table align="center"><tr>
<td align="center" valign="top"><img width="560" alt="Die Karte Ohne Raum: zwei Geräte ohne Bereich in Home Assistant mit einem Knopf, um Räume zuzuweisen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/no-room.png"><br><sub>Die Karte <b>Ohne Raum</b></sub></td>
<td align="center" valign="top"><img width="330" alt="Die Energie-Karte: Solarertrag und Netzbezug in Kilowattstunden" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/energy.png"><br><sub>Energie</sub></td>
</tr></table>

Die Beispielhäuser haben keine Geräte ohne Raum. Für das Bild **Ohne Raum** wurden auf der Seite zwei lose Geräte (eine Gartenlampe und eine Terrassensteckdose) ins Beispielhaus gelegt. Die Karte behandelt sie wie echte.

## Bildschirme

Grafit erkennt den Bildschirm, auf dem es läuft. Danach richtet es sich: `ha` (ein normales Home-Assistant-Dashboard auf Handy oder Desktop), `wall` (ein Tablet an der Wand), `tv` und `eink`. Das geschieht von selbst. Um einen zu erzwingen, hängst du einmal `?grafit-screen=<screen>` an die Adresse: Der Browser merkt es sich, `?grafit-screen=auto` vergisst es wieder. In YAML macht die Option `screen` dasselbe.

### Normales Dashboard und Handy

Abschnitts- und Masonry-Dashboards und die Companion-App funktionieren ohne Weiteres. Das Dashboard folgt dem hellen oder dunklen Modus von Home Assistant. Vier Tageszeiten (Morgen, Tag, Abend, Nacht) ändern die Farben und die Szenen auf dem Wandtablet. In einem normalen Dashboard gilt die Grafit-Palette, im dunklen Modus in einer dunklen Variante.

<table align="center"><tr>
<td align="center" valign="top"><img width="220" alt="Grafit auf einem Handy im hellen Modus" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone-light.png"><br><sub>Handy, hell</sub></td>
<td align="center" valign="top"><img width="220" alt="Grafit auf einem Handy im dunklen Modus" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/phone.png"><br><sub>Handy, dunkel</sub></td>
</tr></table>

### Wandtablet

Öffne einmal `/<dashboard>/wand` auf dem Tablet oder scanne den QR-Code im Editor (Bereich Wandtablet). Für ein echtes Wanddisplay blendest du Kopfzeile und Seitenleiste mit einer Kiosk-Integration oder einer Einstellung des Kiosk-Browsers aus. Jeder Browser, der den Bildschirm an lässt, funktioniert. Mit `?kiosk` oder `?grafit-wall` an der Adresse nimmt `grafit-card` den ganzen Bildschirm. Die Wandansicht dimmt sich nach der eingestellten Zeit (Standard 10 Minuten). Nachts zeigt sie die Nachtansicht: eine gedimmte Uhr, den nächsten Wecker, was noch offen ist und das Tageslicht von morgen.

<table align="center"><tr>
<td align="center" valign="top"><img width="290" alt="Grafit am Wandtablet am Morgen um 07:10 mit der Szenentaste Guten Morgen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-morning.png"><br><sub>Morgen, 07:10</sub></td>
<td align="center" valign="top"><img width="290" alt="Grafit am Wandtablet am Abend um 19:40 mit zwei Szenentasten" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-evening.png"><br><sub>Abend, 19:40</sub></td>
<td align="center" valign="top"><img width="290" alt="Die Nachtansicht auf einem Wandtablet: eine gedimmte Uhr, noch offene Rollos und das Tageslicht von morgen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/home-night.png"><br><sub>Nachtansicht, 23:30</sub></td>
</tr></table>

### TV

Ein Smart-TV-Browser wird selbst erkannt, sonst hilft `?grafit-screen=tv`. Die Schrift ist größer. Die Fernbedienung ist vorgesehen: Pfeiltasten verschieben den Fokus, OK tippt, OK 0,8 Sekunden halten ist das lange Drücken. Geprüft ist das in einem Desktop-Browser mit der Tastatur (Layout-Prüfung 14). Auf einem echten Fernseher wurde es nicht ausprobiert.

### E-Ink

Für ein TRMNL, einen Kindle, der ein Bild abholt, oder einen beliebigen Screenshot-Server. Der E-Ink-Bildschirm ist schwarz auf weiß, bewegt nichts, rundet auf ganze Zahlen und zeigt „Stand 14:30“ mit der Uhrzeit, abgerundet auf die Minuten aus `eink.refresh` (Standard 15). Die Layout-Prüfung stellt sicher, dass dieser Bildschirm keine Farbe und keine Animation hat und grauer Text nur dort steht, wo er lesbar bleibt.

Die Adresse des Standbilds ist `/<dashboard>/home?grafit-screen=eink&grafit-still`. Leg den Bildschirm über die Adresse fest, denn viele E-Ink-Browser melden keine Monochrom-Anzeige. Grafit setzt den Seitentitel `grafit-ready`, sobald alle Daten da sind und nur, wenn die Seite angemeldet ist. Ein Screenshot-Programm kann darauf warten, statt eine Anmeldeseite zu fotografieren.

**Nicht getestet.** Die Anmeldung eines Screenshot-Servers wird von keinem Test in diesem Repository abgedeckt und wurde nicht auf einem echten E-Ink-Gerät ausprobiert. Üblich ist ein eigener Benutzer ohne Adminrechte mit einem langlebigen Zugriffstoken, das der Screenshot-Browser vor dem Laden der Seite in seinen `localStorage` legt, so wie es die Anmeldung von Home Assistant speichert. Ein anderer Weg ist der Anmeldeanbieter `trusted_networks`. Sieh beides als Plan, nicht als erprobtes Rezept. Melde bitte, was funktioniert.

<p align="center"><img width="220" alt="Grafit als schwarzweißes Standbild für E-Ink" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/eink.png"><br><sub>E-Ink</sub></p>

## Konfiguration

Das Dashboard braucht kein YAML, die Editoren schreiben nur, was von der Automatik abweicht. Alles ist freiwillig. Werte für Geräte sind Entitäts-IDs wie `light.living_room`. Unbekannte Schlüssel werden ignoriert und im Editor als Hinweis gezeigt. Das sind die wichtigsten Schlüssel von `grafit-card`:

| Schlüssel | Bedeutung | Standard |
|---|---|---|
| `weather` | Wettersatz, Kopfzeile und Wetteransicht | keins |
| `temperature_outside`, `temperature_inside` | Außen- und Innentemperatur (außen auch mehrere Sensoren) | außen: die Temperatur des Wetters |
| `door`, `door_name` | Türkontakt und sein Name | Name `Haustür` |
| `warnings` | Wetterwarnungen: `current` (Pflicht) und `advance` | keine |
| `calendars`, `holiday_calendar` | Kalender für Termine (höchstens 99, je mit `entity`, `name`, `mark`, `waste`) und Feiertage | keine |
| `scenes` | Szenentasten, höchstens 6 (`entity`, `name`, `sub`, `icon`, `phases`, `confirm`) | keine |
| `lights`, `cover` | höchstens 6 Lichtkacheln und ein Rollo | keine |
| `media_player`, `favorites` | Player und höchstens 8 Schnellstarts. Ohne Player gibt es keine Musik. | keine |
| `volume_start`, `volume_step` | Lautstärke beim Start eines Favoriten und Schritt der Tasten | keine, `0.03` |
| `phase_entity`, `phase_times`, `night_entity` | wann Morgen, Tag, Abend und Nacht gelten | `05:00`, `10:00`, `17:00`, `23:00` |
| `alarm`, `wake_time`, `night` | Wecker und Nachtansicht (`scene`, `checks` mit höchstens 4 Zeilen) | keine |
| `energy` | Energiezeile (`home`, `grid`, `solar`, `battery` und mehr), sichtbar, sobald `home`, `grid` oder `solar` gesetzt ist | keine |
| `view` | was die Karte zeigt: `now`, `rooms`, `media`, `weather`, `energy`, `house` | `now` |
| `parts` | Teile der Startseite: `masthead`, `attention`, `lead`, `keys`, `now`, `controls`, `energy` | alle |
| `screen`, `language`, `palette`, `font` | Bildschirm, Sprache, Farben (`auto`, `grafit`, `ha`, `phases`, `eink`), Schrift (`archivo`, `ha`) | `auto`, `auto`, `auto`, `archivo` |
| `auto` | Grafit sucht Geräte, Termine und Musik selbst | an, wenn keine Entität gesetzt ist |
| `include`, `exclude` | Geräte, `area:<id>` oder `label:<id>` ergänzen oder weglassen | keine |
| `switches`, `cameras` | welche Schalter erscheinen (`auto`, `all`, `outlets`), Kameras zeigen | `auto`, `false` |

Ein kleines Beispiel:

```yaml
type: custom:grafit-card
weather: weather.home
calendars:
  - calendar.family
lights:
  - light.floor_lamp
media_player: media_player.living_room
```

Ein ausführlicheres:

```yaml
type: custom:grafit-card
weather: weather.home
temperature_outside: sensor.garden_temperature
door: binary_sensor.front_door
calendars:
  - entity: calendar.family
    name: Familie
    mark: accent
  - entity: calendar.waste
    name: Müll
    waste: true
scenes:
  - entity: script.good_morning
    name: Morgen
    icon: morgen
    phases: [morning]
cover: cover.living_room_blind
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

Die anderen Karten haben diese Schlüssel, dazu `screen`, `language`, `palette` und `font`:

| Karte | Schlüssel |
|---|---|
| `grafit-room` | `area` (Pflicht), `show` (`auto` oder eine Liste), `kinds`, `hide`, `sentence` (Standard `true`), `climate` (Standard `true`), `more` (`view` oder `sheet`, Standard `view`) |
| `grafit-key` | `entity` (Pflicht), `name`, `icon`, `tap`, `hold`, `confirm` |
| `grafit-glance` | `topic` (Pflicht: `now`, `lights`, `climate`, `security`, `energy`, `media`, `weather`, `agenda` oder `house`), `floor`, `area` |
| `grafit-media` | `players` (`auto` oder eine Liste), `favorites`, `volume_start`, `volume_step` |

## Dashboard in YAML

Editor und Anordnen schreiben diese Schlüssel für dich. In der Rohkonfiguration stehen sie neben `type: custom:grafit`.

| Schlüssel | Bedeutung | Standard |
|---|---|---|
| `views.hide`, `views.order` | Ansichten weglassen und ordnen. Die erste sichtbare öffnet sich zuerst, ein ausgeblendetes `home` bleibt über seinen Pfad erreichbar. | keine |
| `areas.order`, `areas.hide`, `areas.merge` | Reihenfolge, ausgeblendete und zusammengelegte Räume | keine |
| `home.blocks` | Bereiche der Startseite in dieser Reihenfolge: `main`, `now`, `weather`, `energy`, `agenda`, `media`, `rooms` | `[main, now, rooms]` |
| `home.wide` | Bereiche über die ganze Breite | keine |
| `home.parts` | Teile der Zuhause-Karte: `masthead`, `attention`, `lead`, `keys`, `energy` | `[masthead, attention, lead, keys]` |
| `home.rooms` | Räume auf der Startseite nach Bereichs-ID, eine leere Liste zeigt keine | Etage des Wandtablets, sonst Erdgeschoss |
| `wall.view`, `wall.area`, `wall.dim_after` | Wandansicht erzeugen, Raum des Tablets, Minuten ohne Bewegung bis zum Dimmen (0 heißt nie) | `true`, keiner, `10` |
| `night.scene`, `night.checks` | Gute-Nacht-Szene und Haus-Check | Szene oder Skript mit „Nacht“ oder „night“ im Namen, automatisch |
| `eink.refresh` | Minuten zwischen zwei E-Ink-Aktualisierungen | `15` |
| `room_views` | eine Ansicht je Raum | `true` |

Außerdem gelten im Dashboard `favorites`, `favorites_auto`, `include`, `exclude`, `switches`, `cameras`, `screen`, `language`, `palette`, `font`, `demo` und `phases.entity`, `phases.times`, `phases.night_entity`. Jeder Schlüssel mit allen Werten steht in der [englischen Referenz](guide/configuration.md#configuration-reference).

```yaml
strategy:
  type: custom:grafit
  views:
    order: [weather, home, rooms]      # Wetter ist die Startansicht
  home:
    blocks: [main, weather, now, energy, rooms]
    wide: [weather]
    rooms: [living_room, kitchen]
    parts: [masthead, lead, keys]
```

### Tageszeiten

Die Karte hat vier Gesichter: Morgen (`morgen`), Tag (`tag`), Abend (`abend`) und Nacht (`nacht`). Welches gilt, entscheidet sich in dieser Reihenfolge:

1. `phase_entity`, wenn es existiert und sein Zustand einer dieser Namen ist (auch `morning`, `day`, `evening`, `night`).
2. `night_entity`, wenn es `on` ist: Nacht bis zum nächsten `phase_times.morning` danach.
3. Die Uhrzeit und `phase_times`. Die Nacht läuft von `phase_times.night` durch die frühen Stunden bis `phase_times.morning`.

Ein Template-Sensor, der `phase_entity` nach dem Sonnenstand steuert:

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

Geräte mit diesen Labels in Home Assistant steuern die Automatik. Der Editor kann die fehlenden Labels anlegen, auf Deutsch heißen sie so:

| Label-ID | Deutscher Name | Wirkung |
|---|---|---|
| `grafit_hide` | Grafit verstecken | Gerät weglassen |
| `grafit_favorite` | Grafit Favorit | Taste oben auf der Startseite |
| `grafit_scene` | Grafit Szene | Szene |
| `grafit_morning`, `grafit_day`, `grafit_evening`, `grafit_night` | Grafit Morgen, Grafit Tag, Grafit Abend, Grafit Nacht | Szenen für eine Tageszeit |
| `grafit_main` | Grafit Hauptlicht | Gerät steht im Raum weit vorn. Ein Schalter, den Grafit sonst weglässt, erscheint |
| `grafit_night_check` | Grafit Nachtcheck | Prüfung vor dem Schlafen |
| `grafit_attention` | Grafit Hinweis | erscheint bei den Hinweisen, solange der Zustand `on` oder `problem` ist |
| `grafit_wall` | Grafit Wand | vorgemerkt, bisher ohne Wirkung |

### Raumtemperatur

Ein Raum zeigt den Temperatur- und Feuchtesensor, der in Home Assistant für seinen Bereich eingestellt ist (Einstellungen, Bereiche, der Bereich, Temperatursensor und Luftfeuchtigkeitssensor), auch wenn dieser Sensor versteckt ist. Ohne diese Einstellung zeigt er einen Temperatursensor im Raum und erst danach den Messwert des Thermostats. Die Heizungstaste zeigt immer das Thermostat.

## Deinstallieren

1. Entferne das Dashboard, oder ändere `strategy: type: custom:grafit` und alle Karten `custom:grafit-*` in das, was du willst.
2. Deinstalliere **Grafit Cards** im Marketplace (Tab **Installiert**, **Deinstallieren**) oder entferne es in HACS (**Entfernen**) und lade den Browser neu. Bei einer Installation von Hand löschst du `/config/www/grafit-card.js` und die Ressource unter Einstellungen, Dashboards, Ressourcen.

Grafit speichert nichts außerhalb der Dashboard-Konfiguration, es bleibt also nichts zurück.

## Gut zu wissen

- **Vorerst ein benutzerdefiniertes Repository.** Grafit ist noch nicht im Community-Katalog von Marketplace oder HACS. Diese Seite ändert sich, wenn es so weit ist.
- **Geprüft an Beispielhäusern.** Echte Häuser sind anders: sehr lange Namen, viele Entitäten und ungewöhnliche Aufbauten können ein Layout noch sprengen. Melde das bitte als Issue mit Screenshot (private Namen unkenntlich machen).
- **E-Ink und TV sind nicht an echten Geräten getestet.** Auch die Anmeldung eines Screenshot-Servers ist nicht getestet.
- **Kameras bleiben aus,** bis du sie einschaltest. Anordnen und Assistent brauchen einen Administrator.
- **Nur Deutsch und Englisch.** Eine andere Sprache von Home Assistant zeigt Englisch.
- **Namen von Räumen, Geräten und Terminen** kommen aus deinem Home Assistant und werden so gezeigt, wie sie sind.

**Was geprüft wird.** Alles läuft auf den eingebauten Beispielhäusern in einem Chromium ohne Oberfläche (oder in jsdom), ohne Home Assistant und ohne Token. Das läuft lokal. In GitHub Actions gibt es keinen Testlauf, der eine Workflow dort prüft nur das Repository für HACS. Geprüft werden Layout (Überläufe, Überlappungen, Touch-Ziele, Schriftgrößen, Kontrast, E-Ink ohne Farbe), Barrierefreiheit (axe-core mit WCAG 2.0 bis 2.2 A und AA, Tab-Reihenfolge, sichtbarer Fokus, 200 % Zoom, kein Test mit Screenreader), feste Zeitbudgets und die Unit-Tests. Das Bundle ist eine Datei von etwa 1,3 MB (etwa 430 KB mit `gzip -9`) mit eingebetteter Schrift. Die Einzelheiten und Befehle stehen auf Englisch in [Limits and checks](guide/limits.md) und in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Videos

<table align="center"><tr>
<td align="center" valign="top" width="33%"><a href="https://www.youtube.com/watch?v=yj47a5Sptlk"><img width="290" alt="Video auf YouTube, 14:14: Grafit Cards: Home Assistant Dashboard ohne YAML bauen" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-grafit.webp"></a><br><sub>Der Rundgang durch Grafit Cards · <a href="https://alles-automatisch.de/videos/grafit-cards-dashboard">Anleitung zum Video</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://www.youtube.com/watch?v=MZOmLSD3GLg"><img width="290" alt="Video auf YouTube, 19:49: Home Assistant Wandtablet mit Fully Kiosk einrichten" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-wall-tablet.webp"></a><br><sub>Das Wandtablet rund um die Karte: Fully Kiosk, ein eigener Benutzer, Helligkeit nach Tageszeit · <a href="https://alles-automatisch.de/videos/wandtablet-fully-kiosk-dashboard">Anleitung zum Video</a></sub></td>
<td align="center" valign="top" width="33%"><a href="https://www.youtube.com/watch?v=_bFEeBWryGs"><img width="290" alt="Video auf YouTube, 7:31: HACS wird Marketplace: Das ändert sich in HA 2026.11" src="https://raw.githubusercontent.com/dnlbbrg/grafit-cards/main/docs/images/video-marketplace.webp"></a><br><sub>Der Marketplace, aus dem du Grafit Cards installierst: was sich mit dem Umzug von HACS geändert hat · <a href="https://alles-automatisch.de/videos/hacs-marketplace-home-assistant">Anleitung zum Video</a></sub></td>
</tr></table>

## Hilfe und Unterstützung

Grafit Cards ist kostenlos, quelloffen und unabhängig. Fragen und Ideen kannst du auf Deutsch in den [Discussions](https://github.com/dnlbbrg/grafit-cards/discussions) stellen, Fehler als [Issue](https://github.com/dnlbbrg/grafit-cards/issues) melden. Was du erwarten darfst, steht in [`SUPPORT.md`](../.github/SUPPORT.md): Es ist ein Hobbyprojekt ohne Zusage für Support. Wenn es deine Wand ein bisschen ruhiger macht:

- [Spendier mir einen Kaffee auf Ko-fi](https://ko-fi.com/allesautomatisch)
- [Werde Kanalmitglied bei Alles Automatisch auf YouTube](https://www.youtube.com/@alles-automatisch/join)
- Gib dem Repository einen Stern und zeig deine Wand in einer Diskussion. Ein Foto ist genauso willkommen.

Du willst etwas bauen oder ändern? Fang mit [`CONTRIBUTING.md`](../CONTRIBUTING.md) an. Was sich je Version geändert hat, steht im [Changelog](../CHANGELOG.md). Wie jedes Bild entsteht, beschreibt [`docs/images/README.md`](images/README.md). Diese Dateien sind auf Englisch.

## Lizenz

[MIT](../LICENSE) für den Code, SIL Open Font License 1.1 für die Schrift Archivo ([`card/fonts/OFL.txt`](../card/fonts/OFL.txt)).

<p align="center"><sub>Von Daniel Boberg · <a href="https://alles-automatisch.de">alles-automatisch.de</a> · <a href="https://alles-automatisch.de/impressum">Impressum</a></sub></p>
