# World Atlas

[![World-Atlas-Karte mit der Länderkarte der USA, markierten Ländern und der Atlas-Symbolleiste](../screenshots/map.png)](../screenshots/map.png)

**Ein persönlicher Atlas zum Erkunden von Ländern, Vergleichen veröffentlichter Statistiken und Festhalten von Rechercheergebnissen.** Nutze ihn als Windows-App oder starte ihn aus dem Quellcode in einem Desktopbrowser.

[English](../../README.md) · [Русский](ru.md) · [Français](fr.md) · [Español](es.md) · [Português](pt.md) · **Deutsch**

[Erste Schritte](#erste-schritte) · [Funktionen](#funktionen) · [Screenshots](#screenshots) · [Daten und Speicherung](#daten-und-speicherung) · [Entwicklungsgeschichte](#entwicklungsgeschichte)

## Erste Schritte

### Aus dem Quellcode im Desktopbrowser starten

1. Lade das [ZIP-Archiv mit dem Quellcode aus desktop/electron](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/desktop/electron.zip) herunter und wähle **Alle extrahieren**. Der Download ist etwa **73 MiB** groß. Entpackt benötigt der Quellcode etwa **92 MiB**.
2. Installiere [Node.js 24 LTS](https://nodejs.org/en/download/) mit npm.
3. Falls Windows die heruntergeladene Datei **Start World Atlas.bat** blockiert, öffne per Rechtsklick die **Eigenschaften**. Aktiviere auf der Registerkarte **Allgemein** die Option **Zulassen**, sofern sie angezeigt wird, und bestätige mit **Übernehmen** und **OK**.
4. Doppelklicke auf **Start World Atlas.bat**. Lass das Fenster des Startprogramms geöffnet, während du den Atlas verwendest.

Wenn deine Windows-Richtlinie Batchdateien blockiert, öffne ein Terminal im Ordner mit `package.json` und führe `npm.cmd ci` und anschließend `npm.cmd start` aus. Das Standard-Startprogramm stellt den [Atlas im Browser](http://127.0.0.1:39173/) bereit. Das Startprogramm mit integriertem Node verwendet Port 5173 für sein vorhandenes Browserprofil.

### Windows-App

Die aktuelle Version für Windows x64 findest du unter [GitHub Releases](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest). Verwende **WorldAtlas-Setup.exe** zur Installation oder **WorldAtlas.exe** für die portable Version.

## Funktionen

| Ansicht | Was du tun kannst |
| --- | --- |
| **Karte und Globus** | Suche nach Ländern, Städten und Orten, rufe kürzlich ausgewählte Länder erneut auf und markiere Länder und Gebiete. Öffne Länderkarten mit Quellenangaben, Notizen, einer persönlichen Bewertung und einer separaten Vergleichsfunktion. Miss Entfernungen, zeichne auf der Karte oder lege Länderumrisse übereinander, um ihre Größe zu vergleichen. |
| **Übersicht** | Erkunde die Verbindungen zwischen markierten Ländern und Gebieten. Ziehe die Knoten und öffne Ländernotizen. In den Einstellungen steuerst du die Startanimation und die Bewegung der Knoten im Ruhezustand getrennt. |
| **Diagramme** | Zeige persönliche Bewertungen als Diagramm an, sortiere und filtere gespeicherte Länder und sieh dir den Verlauf der hinzugefügten und entfernten Länder nach Datum an. Der weltweite Zähler erfasst die 193 UN-Mitgliedstaaten und zwei Beobachterstaaten. |
| **Vergleich** | Vergleiche bis zu sechs Länder anhand von 30 Kriterien in sieben Bereichen. Prüfe veröffentlichte Werte, Einheiten, Erhebungsjahre und Datenabdeckung. Wechsle zwischen Daten, gleicher Gewichtung und persönlichen Bewertungen. Bei begrenzter Datenabdeckung erscheinen vorläufige Platzierungen. Die Anzeige macht auch nahe beieinanderliegende Punktzahlen unterscheidbar. |
| **Markierungen, Tabelle und Favoriten** | Verwende farbige Kategorien, öffne die Tabelle der gespeicherten Länder und filtere oder sortiere die Favoriten. Favoriten und Vergleich haben eigene Bedienelemente. |
| **Notizen** | Schreibe Ländernotizen mit formatiertem Text, Bildern, Tabellen und Zeichnungen. Spiele Audioaufnahmen ab, die bereits in Notizen gespeichert sind oder aus einer Sicherung wiederhergestellt wurden. |
| **Arbeitsbereiche** | Pflege getrennte Sammlungen für einen Umzug, Reisen oder das Studium. Exportiere eine vollständige Sicherung des Atlas mit Arbeitsbereichen, Ländernotizen, Audio, Vergleichen und Einstellungen. |

## Screenshots

### Ländervergleich

Veröffentlichte Statistiken, persönliche Bewertungen und die finale Platzierung von sechs Ländern.

[![Vergleich von Irland, den USA, Kanada, Australien, Italien und Japan](../screenshots/comparison-current.png)](../screenshots/comparison-current.png)

### Atlas-Übersicht

Der Graph gruppiert gespeicherte Länder und Gebiete nach Markierung und zeigt Favoriten und die Durchschnittsbewertung an.

[![Graph mit markierten Ländern und Gebieten](../screenshots/overview.png)](../screenshots/overview.png)

### Ringdiagramm der Bewertungen

Das Ringdiagramm zeigt die Durchschnittsbewertung in der Mitte und die einzelnen Länderbewertungen daneben. Die Farben entsprechen den Markierungen.

[![Ringdiagramm mit der Durchschnittsbewertung in der Mitte und den Länderbewertungen daneben](../screenshots/charts-ring.png)](../screenshots/charts-ring.png)

### Weitere Screenshots

| Verlauf der Einträge | Bewertungen nach Land |
| --- | --- |
| [![Tägliche hinzugefügte und entfernte Einträge mit Gesamtstand je Datum](../screenshots/charts-addition-timeline.png)](../screenshots/charts-addition-timeline.png) | [![Liniendiagramm der persönlichen Bewertungen mit gleitenden Durchschnitten über drei und sieben Länder](../screenshots/charts.png)](../screenshots/charts.png) |

| 3D-Diagramm der Bewertungen | Notizeditor |
| --- | --- |
| [![3D-Diagramm der persönlichen Bewertungen mit Länderliste](../screenshots/charts-3d.png)](../screenshots/charts-3d.png) | [![Editor für Ländernotizen mit Formatierungswerkzeugen](../screenshots/notes-current.png)](../screenshots/notes-current.png) |

[Galerie mit früheren Screenshots und Originaldateien](../screenshots/gallery.md)

## Daten und Speicherung

- **Länderdaten.** Der Katalog umfasst 250 Länder und Gebiete. Länderinformationen, Flaggen und Grenzen sind enthalten. Die Länderinformationen wurden am 4. Dezember 2026 geprüft. [Prüfung der Länderinformationen](../country-facts-audit.md)
- **Vergleichsdaten.** Der Datenstand vom 5. Dezember 2026 umfasst 7.500 Länder-Kriterien-Zellen. Davon enthalten 6.182 veröffentlichte Werte und 5.373 sind für Einzelbewertungen geeignet. Von den 30 Kriterien fließen 28 in die Bewertung ein und zwei dienen als Referenz. [Prüfung der Vergleichsdaten](../compare-verification/expansion.md) · [Methodik und API](../comparison-api.md)
- **Lokale Profile.** Beim Start aus dem Quellcode wird das aktuelle Browserprofil genutzt. Die Windows-Pakete verwenden `%APPDATA%\WorldAtlas` und bewahren bis zu drei Sicherungskopien von Local Storage und IndexedDB unter `Backups` auf. Nutze Export und Import in den Arbeitsbereichen, um einen vollständigen Atlas zwischen Profilen zu übertragen. [Windows-Anleitung](../windows-desktop.md)
- **Netzwerk.** Länderumrisse, Flaggen, die Ersatzgrundkarte und gespeicherte persönliche Inhalte sind lokal verfügbar. Detaillierte Kartenkacheln, Geocodierung, einige Länderinformationen und die Aktualisierung externer Statistiken benötigen eine Internetverbindung. Für bereits abgerufene Statistiken gelten weiterhin die Verfügbarkeits- und Aktualitätsgrenzen.

### Projektstruktur

| Pfad | Inhalt |
| --- | --- |
| `src/` | React-Oberfläche, MapLibre-Karte, Visualisierungen mit D3 sowie der Notizeditor Tiptap |
| `server/` | API mit Node.js und Express, Vergleichsquellen und Länderinformationen |
| `desktop/` | Electron-Anwendung, Paketerstellung und Windows-Prüfungen |
| `public/` und `country-data/` | Grafiken, Flaggen, Länderkatalog und mitgelieferte Kartendaten |
| `scripts/` und `tests/` | Startwerkzeuge, Datenprüfungen und automatisierte Tests |
| `docs/` | Windows-Anleitung, Screenshots, Quellenprüfungen und Hinweise zur Leistung |

Standardmäßig werden Daten im Browser oder im Electron-Profil gespeichert. Die Synchronisierung mit PostgreSQL steht im ausdrücklich konfigurierten Einbenutzer-Webmodus zur Verfügung. [Windows-Anleitung](../windows-desktop.md) · [Überprüfung der Karteninteraktion](../map-interaction-review.md) · [Hinweise zur Leistung](../performance-2026-11-26.md)

## Entwicklungsgeschichte

Der älteste erhaltene Commit stammt vom **21. Oktober 2026**. Die verfügbaren World-Atlas-Protokolle bis zum **2. Januar 2027** verzeichnen rund **55 Stunden und 31 Minuten** Codex-Aktivität und **2.249.715.341 Tokens** einschließlich zwischengespeicherter Eingaben. Diese Zahlen betreffen die Entwicklung. Die App läuft ohne OpenAI-Schlüssel und ohne Modelldownload.

Die aktualisierte Schätzung für externe Entwicklungsarbeit im aktuellen Umfang beträgt **565–980 Stunden** beziehungsweise **14.125–48.020 USD**. [Aufschlüsselung nach Modellen, Aufwandsschätzung und Methodik](../development-history.md)

## Build und Tests

Unter Windows x64 mit Node.js 24.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build:desktop
npm.cmd run dist:portable
node desktop/smoke.mjs release/WorldAtlas.exe
npm.cmd run dist:installer
.\desktop\verify-installer.ps1
```

Die erzeugten Dateien liegen in `dist/` und `release/`. Der Windows-Workflow von GitHub Actions baut aus `desktop/electron`. Release-Tags beginnen mit `desktop-v`. [Anleitung zu Build und Signierung](../windows-desktop.md)

Die Flaggen stammen von Flagpedia / Flagcdn und basieren auf Grafiken von Wikimedia Commons. [Flaggengrafiken und Quellenangaben](../flags.md)
