# tipp-fit

Zehn-Finger-Tippen lernen, für Kinder gemacht. Läuft komplett im Browser, ohne Server und ohne Konto.
Der Fortschritt liegt im Browser und lässt sich per Zaubercode oder Link auf andere Geräte mitnehmen.

Konzept: [`docs/konzept.md`](docs/konzept.md), gespiegelt aus dem Claude-Dokument "tippdichfit - Technisches Konzept".

## Stand

Phase 1 (MVP):

- Welt 1 (Grundreihe) und Welt 2 (Oberreihe), deutsche QWERTZ-Tastatur
- jede Übung zufällig erzeugt (Seed), Tipp-Engine im Blockmodus, Sterne, Tempo als Tier
- Profile, Fortschritt in `localStorage`, Zaubercode und Spielstand-Link (`#p=...`)

Phase 2 (technisch):

- Welten 3 bis 6: Großbuchstaben, Satzzeichen, Unterreihe, Umlaute, Ziffern und Sonderzeichen
- echte Sätze aus gemeinfreien Texten (`content/corpus/sentences.de.json`, gebaut mit `scripts/build-sentences.ts`)
- Statistik je Taste und Buchstabenpaar mit Fehlerarten (IndexedDB)
- didaktischer Selektor: wählt Wörter und Sätze nach Zielen, Schwierigkeit, Bekanntheit und Abwechslung
- Fit-Training (Messlauf, gezielte Übung, Wörter, Sätze, Abschlusslauf), Aufwärmen, Wiederholungsplan
- eigene Texte (Einfügen, TXT) im Elternbereich, fließen in Lektionen und Fit-Training ein
- Offline-Betrieb als PWA, `third-party-licenses.txt` im Build

Design (Branch `design/themes-und-spiele`, eingebunden):

- drei Aussehen mit Begleiter: Waldlichtung mit Flinn (Fuchs), Korallenriff mit Okti (Krake), Sternennacht mit Uli (Eule)
- Wahl als erster Schritt beim Anlegen des Profils, später über "Begleiter" auf der Karte; gespeichert im Profil
- Begleiter in Stimmungen (normal, jubelt, hoppla), Tempo-Tiere als Abzeichen
- Theme-Dateien unter `src/ui/theme`, Grafiken unter `src/ui/assets`, Vorschau im Dev-Server unter `/design/preview/`

Spielmodi (Phase 3, vorgezogen):

- Ballwechsel und Tier-Kapelle: Zieltempo mit Zeitfenster, Tempo steigt nach einer Serie im Fenster und sinkt nach verpassten Zielen
- Wettlauf: Wörter und Sätze gegen das Tempo-Tier, Windschatten als Fenster
- frei ab der ersten geschafften Lektion, Tempo je Spiel und Profil im Fortschritt

Live: <https://tipp-fit.pages.dev> (Cloudflare Pages, baut jeden Push auf `main`).

## Lokal mit Docker

```bash
docker compose up dev                         # http://localhost:5173, Hot Reload
docker compose --profile tools run --rm check # alle Prüfungen wie in der CI
docker compose --profile preview up preview   # http://localhost:4173, Produktionsbuild mit Live-Headern
```

Ohne Docker: `npm install`, dann `npm run dev`, `npm run check`, `npm run build`, `npm run preview`.

## Deployment auf Cloudflare Pages

Einmalig im Cloudflare-Dashboard: **Workers & Pages → Erstellen → Pages → Mit Git verbinden** und dieses Repo wählen.

| Einstellung              | Wert                  |
| ------------------------ | --------------------- |
| Framework-Voreinstellung | Keine                 |
| Build-Befehl             | `npm run build`       |
| Ausgabeverzeichnis       | `dist`                |
| Umgebungsvariable        | `NODE_VERSION` = `22` |

Danach baut Cloudflare jeden Push auf `main` und legt für Pull Requests Vorschau-URLs an.
Die Sicherheits-Header (Content Security Policy usw.) kommen aus `public/_headers`;
`npm run preview` liest dieselbe Datei, damit lokal und live gleich sind.

## Architektur

Ports & Adapters, Abhängigkeiten zeigen nur nach innen. `npm run arch` (dependency-cruiser) bricht bei Verstößen ab.

```text
src/
  domain/        reines TypeScript: Kurs, Tipp-Engine, Bewertung, Generatoren, Fortschritt, Zaubercode
  ports/         Interfaces für alles Externe (Repositories, Uhr, Zufall, Tastatur)
  application/   Use Cases und AppFacade; einzige Schnittstelle für die UI
  adapters/      localStorage, IndexedDB, DOM-Tastatur, Browser-Zufall
  ui/            Preact-Screens und -Komponenten
  bootstrap.ts   Composition Root: verdrahtet Adapter mit Use Cases
content/         Kurs, Tastaturlayout, Wortliste, Sätze (versionierte JSON-Dateien)
docs/            Konzept und Diagramme
scripts/         Satzkorpus bauen, Konzept synchronisieren
tests/           Unit-, Property- (fast-check) und Contract-Tests
```

Regeln, die man beim Weiterbauen kennen sollte:

- Der Lektions-`index` in `content/courses/de-kids.json` bestimmt die Position im Zaubercode. Nie ändern, neue Lektionen nur anhängen.
- Bibliotheken nur in `adapters/` (und das UI-Framework in `ui/`). Der Kern bleibt frei davon.
- Neue Speicher-Adapter müssen die Contract-Tests in `tests/contract/` bestehen.

## Lizenzen der Abhängigkeiten

Alle frei (MIT, ISC, Apache-2.0, Schrift Atkinson Hyperlegible unter OFL-1.1), siehe Konzept Abschnitt 3.
