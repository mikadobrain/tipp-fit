# tipp-fit

Zehn-Finger-Tippen lernen, für Kinder gemacht. Läuft komplett im Browser, ohne Server und ohne Konto.
Der Fortschritt liegt im Browser und lässt sich per Zaubercode oder Link auf andere Geräte mitnehmen.

Konzept: Technisches Konzept (Claude-Dokument "tippdichfit - Technisches Konzept").

## Stand

Phase 1 (MVP):

- Welt 1 (Grundreihe) und Welt 2 (Oberreihe) mit 12 Lektionen, deutsche QWERTZ-Tastatur
- jede Übung zufällig erzeugt (Seed), Phasen: Kennenlernen, Fingerübung, Mischübung, Fantasiewörter, Wörter, Prüfung
- Tipp-Engine im Blockmodus, Sterne nach Genauigkeit und Tempo, Tempo als Tier
- Profile mit Tier-Avatar, Fortschritt in `localStorage`
- Zaubercode (16 Zeichen, Crockford-Base32 mit CRC-8) und Spielstand-Link (`#p=...`)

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
  adapters/      localStorage, DOM-Tastatur, Browser-Zufall
  ui/            Preact-Screens und -Komponenten
  bootstrap.ts   Composition Root: verdrahtet Adapter mit Use Cases
content/         Kurs, Tastaturlayout, Wortliste (versionierte JSON-Dateien)
tests/           Unit-, Property- (fast-check) und Contract-Tests
```

Regeln, die man beim Weiterbauen kennen sollte:

- Der Lektions-`index` in `content/courses/de-kids.json` bestimmt die Position im Zaubercode. Nie ändern, neue Lektionen nur anhängen.
- Bibliotheken nur in `adapters/` (und das UI-Framework in `ui/`). Der Kern bleibt frei davon.
- Neue Speicher-Adapter müssen die Contract-Tests in `tests/contract/` bestehen.

## Lizenzen der Abhängigkeiten

Alle frei (MIT, ISC, Apache-2.0, Schrift Atkinson Hyperlegible unter OFL-1.1), siehe Konzept Abschnitt 3.
