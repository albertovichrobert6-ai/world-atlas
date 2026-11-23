# World Atlas

[Русский](README.md) · [English](README.en.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · **Deutsch**

**Ein persönlicher Atlas zum Erkunden von Ländern, Vergleichen von Lebensbedingungen und Festhalten von Notizen.** World Atlas läuft im Desktop-Browser und bietet eine englische und eine russische Oberfläche.

[Funktionen](#funktionen) · [Bildschirmfotos](#bildschirmfotos) · [Entwicklung](#entwicklung) · [Erste Schritte](#erste-schritte)

[![Weltkarte mit der Länderkarte der Vereinigten Staaten](docs/screenshots/map.png)](docs/screenshots/map.png)

## Funktionen

| Ansicht | Möglichkeiten |
| --- | --- |
| **Karte und Globus** | Länder, Städte und andere Orte suchen, Länderinfos ansehen und Orte in Kategorien speichern. Entfernungen messen, auf der Karte zeichnen und Länderumrisse übereinanderlegen. |
| **Overview** | Gespeicherte Länder und Gebiete als Graph erkunden, Knoten verschieben und zugehörige Notizen öffnen. |
| **Charts** | Eigene Bewertungen filtern und sortieren, das Ringdiagramm ansehen und den Zeitraum im Verlauf der hinzugefügten Orte eingrenzen. |
| **Compare** | Bis zu sechs Länder vergleichen. Werte, Einheiten, Jahre, Quellen und Datenabdeckung prüfen. Nach veröffentlichten Daten, eigenen Bewertungen oder einer gleich gewichteten Kombination sortieren. |
| **Notes** | Notizen mit Bildern, Tabellen, Zeichnungen und Audioaufnahmen formatieren. Die Seitenleiste lässt sich auf eine Flaggenleiste reduzieren. Nach Installation des Sprachmodells funktioniert die Diktierfunktion lokal. |
| **Tags, Table und Favorites** | Orte farblich gekennzeichneten Kategorien zuordnen, in Tabellen ansehen und Favoriten öffnen. |
| **Workspaces** | Orte, Notizen und Ländervergleiche für unterschiedliche Projekte in getrennten Arbeitsbereichen verwalten. |

Die JSON-Sicherung der Länderdaten enthält gespeicherte Orte, Favoriten, Notizen, Audioaufnahmen und alle Kategorien samt Farben und Reihenfolge. Die Sicherung der Einstellungen überträgt Einstellungen und Kategorien, während die gespeicherten Länder erhalten bleiben. Beide Importe gelten für den ausgewählten Arbeitsbereich.

## Bildschirmfotos

Ein Klick auf ein Bild öffnet es in voller Größe.

| Ländervergleich | Ringdiagramm |
| --- | --- |
| [![Ländervergleich](docs/screenshots/comparison-current.png)](docs/screenshots/comparison-current.png) | [![Ringdiagramm](docs/screenshots/charts-ring.png)](docs/screenshots/charts-ring.png) |

| Notizeditor | Verlauf der hinzugefügten Orte |
| --- | --- |
| [![Notizeditor](docs/screenshots/notes-current.png)](docs/screenshots/notes-current.png) | [![Verlauf der hinzugefügten Orte](docs/screenshots/charts-addition-timeline.png)](docs/screenshots/charts-addition-timeline.png) |

| Übersicht als Graph | Bewertungen nach Land |
| --- | --- |
| [![Übersicht als Graph](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Bewertungen nach Land](docs/screenshots/charts.png)](docs/screenshots/charts.png) |

## Architektur

Die Oberfläche verwendet React, TypeScript und Vite. Karte und Visualisierungen basieren auf MapLibre GL JS, OpenFreeMap, D3, Recharts und Canvas. Fällt die Hauptkarte aus, nutzt die Anwendung zunächst eine alternative Quelle und danach die eingebauten Länderumrisse. Die sichtbare Kartenfläche passt sich an die Höhe des unteren Panels an. Der Graph verwendet ein räumliches Raster und speichert Beschriftungen zwischen. [Leistungsmessungen](docs/performance-2026-11-14.md) · [Karteninteraktionen](docs/map-interaction-review.md)

Der Atlos-Index verwendet die Indikatoren, die für alle verglichenen Länder verfügbar sind, und gewichtet die Abschnitte gleich. Zusätzliche Indikatoren bleiben zur Einordnung sichtbar. Die wichtigsten Quellen sind WDI und WGI der Weltbank sowie HDR-Daten des UNDP. [Methodik und API](docs/comparison-api.md) · [Quellenprüfung](docs/comparison-source-review-2026-11-05.md)

Der Editor basiert auf Tiptap und ProseMirror. Der Server verwendet Node.js und Express, mit Browserspeicherung und optionalem PostgreSQL. Jeder Arbeitsbereich hat eigene Speicherschlüssel. Die lokale Diktierfunktion nutzt whisper.cpp und das Modell Whisper Small.

## Entwicklung

Der älteste erhaltene Commit stammt vom **21. Oktober 2026**. Am **22. November 2026** umfasste der Branch `main` vor der Aktualisierung der Dokumentation **73 Commits**.

Die Protokolle vom **4. bis zum 21. November** weisen rund **19 Std. 48 Min. Codex-Aktivität** aus. Darin enthalten sind 14 Std. 35 Min. aus der vorherigen Erfassung und rund 5 Std. 13 Min. zusätzlich. Überschneidende Zeiträume zählen einmal. Pausen von mehr als 15 Minuten, manuelle Arbeit und nicht mehr verfügbare Chats sind in der Auswertung nicht erfasst.

## Modelle und Tokens

Die erhaltenen Protokolle belegen **mindestens 924.771.545 Tokens** für sieben Modelle, davon **321.460.031** vom 18. bis zum 21. November. Zwischengespeicherte Tokens sind Teil der Eingabe und Reasoning-Tokens Teil der Ausgabe. Die Auswertung basiert auf Änderungen der kumulierten Zähler und berücksichtigt wiederholte Messwerte einmal.

| Modell | Eingabe | Cache | Ausgabe | Reasoning | Gesamt | API-Schätzung, USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | 381.986.992 | 376.881.792 | 685.976 | 169.821 | 382.672.968 | 88,64 |
| `gpt-6.1-sol` | 345.613.374 | 338.555.008 | 1.286.244 | 571.626 | 346.899.618 | 89,93 |
| `gpt-6.1-terra` | 154.409.180 | 151.439.232 | 140.612 | 22.127 | 154.549.792 | 17,84 |
| `gpt-6-astra` | 25.560.153 | 23.577.344 | 40.538 | 5.183 | 25.600.691 | 45,43 |
| `gpt-6-sol` | 7.578.422 | 7.296.768 | 19.886 | 7.881 | 7.598.308 | 2,22 |
| `gpt-6-luna` | 7.028.788 | 6.619.648 | 10.173 | 3.504 | 7.038.961 | 0,07 |
| `gpt-6.2-astra` | 410.246 | 320.384 | 961 | 94 | 411.207 | 0,89 |
| **Gesamt** | **922.587.155** | **904.690.176** | **2.184.390** | **780.236** | **924.771.545** | **245,01** |

Der geschätzte Gegenwert zu den Standardtarifen der API beträgt **245,01 USD**. Davon stammen 163,44 USD aus der früheren Erfassung und 81,57 USD aus dem Zeitraum vom 18. bis zum 21. November. Die Schätzung berücksichtigt Eingabe, Cache, Ausgabe und lange Kontexte. Die tatsächlichen Codex- und Abonnementkosten sind unbekannt. [OpenAI-API-Preise](https://developers.openai.com/api/docs/pricing)

## Entwicklungskosten

Die Entwicklung einer vergleichbaren Anwendung würde schätzungsweise **500 bis 900 Stunden** dauern und bei einem Stundensatz von 25 bis 49 USD **12.500 bis 44.100 USD** kosten. Die Schätzung umfasst Karte, statistische Vergleiche, Visualisierungen, Notizen, Diktieren, Arbeitsbereiche, Gestaltung und Tests. Mit dem geschätzten API-Gegenwert ergibt sich ein Gesamtbetrag von rund **12.750 bis 44.350 USD**. Hosting und Wartung kommen hinzu. [Clutch-Preisübersicht](https://clutch.co/developers/pricing)

## Erste Schritte

Öffnen Sie nach der Installation von Node.js die Datei `Start World Atlas.bat`, sofern Windows die Ausführung erlaubt. Beim ersten Start installiert sie die Abhängigkeiten und öffnet den Atlas im Browser. Falls Smart App Control die Datei blockiert, können Sie die folgenden Befehle verwenden.

1. Laden Sie das [GitHub-ZIP](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/main.zip) herunter und entpacken Sie es vollständig oder klonen Sie das Repository.
2. Installieren Sie [Node.js 24 LTS](https://nodejs.org/en/download/) und npm mit dem offiziellen Windows-Installer (.msi).
3. Öffnen Sie im Explorer den Ordner mit `package.json`, geben Sie in der Adressleiste `cmd` ein und drücken Sie die Eingabetaste.

```bat
npm.cmd ci
npm.cmd start
```

Öffnen Sie [den Atlas im Browser](http://127.0.0.1:39173/) und lassen Sie das Terminal geöffnet. Für weitere Starts genügt `npm.cmd start`. Die Datei [Start Here.html](Start%20Here.html) enthält ebenfalls Hinweise zur Einrichtung.

Die heruntergeladene Version verwendet Port 39173. Der Entwicklungsserver verwendet Port 5173, die API Port 39174. Daten bleiben im jeweiligen Browserprofil. Ein neues Profil startet mit einem leeren Atlas. JSON-Sicherungen übertragen Daten zwischen Profilen oder Arbeitsbereichen. Die optionale PostgreSQL-Synchronisierung für einzelne Nutzer verwendet `ATLAS_SINGLE_USER_SYNC=1`, `DATABASE_URL` und `npm.cmd run dev`. Detaillierte Karten und Datenaktualisierungen benötigen eine Internetverbindung. Unter Windows x64 installiert `npm.cmd run setup:speech` die lokale Diktierfunktion. `npm.cmd run build` erstellt den Produktionsbuild.
