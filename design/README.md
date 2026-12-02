# Design: drei Welten und drei Spielmodi

Reiner Design-Branch: CSS, SVG-Grafiken, Schrift und eine Vorschauseite. Keine Spiellogik.
Alle Dateien sind neu, bestehender Code ist unverändert. Der Merge mit dem Technik-Branch sollte
deshalb ohne Konflikte gehen.

**Vorschau ansehen:** `docker compose up dev` (oder `npm run dev`), dann
<http://localhost:5173/design/preview/>. Die Seite nutzt dieselben CSS-Dateien wie später die App.

## Was liegt wo

```text
src/ui/theme/
  index.css        Einstieg, importiert alles in der richtigen Reihenfolge
  fonts.css        Anzeigeschrift Grandstander, selbst gehostet
  tokens.css       Token-Vertrag mit Standardwerten (= bisheriges Aussehen)
  themed.css       gemeinsame Haut für alle Welten, nutzt nur Tokens
  themes/          forest.css, ocean.css, night.css: Tokens und Deko je Welt
  games/           game-base.css, rally.css, band.css, race.css
src/ui/assets/
  characters/      Begleiter je Welt: neutral, cheer, oops und eine Pose für die Tastatur
  tempo/           Tempo-Tiere, Dateinamen = IDs aus src/domain/scoring/scoring.ts
  games/           Schläger, Trommel, Note, Zielflagge
  decor/           Hintergründe und Muster
  fonts/           Grandstander (SIL OFL 1.1, Lizenz liegt daneben)
design/
  preview/         Vorschauseite, gehört nicht zur App
  tools/           build-assets.mjs (SVGs erzeugen), check-contrast.mjs (Lesbarkeit prüfen)
```

## Einbinden (später, Technik)

1. In `src/main.tsx` direkt nach `./ui/styles.css`: `import './ui/theme/index.css';`
2. Welt setzen: `document.documentElement.dataset.theme = 'forest' | 'ocean' | 'night'`.
   Ohne Attribut bleibt alles wie bisher. Die Wahl gehört ins Profil.
3. Maskottchen-Emoji ersetzen durch `<span class="mascot-figure" data-mood="neutral" />`.
   Stimmungen: `neutral`, `cheer` (geschafft), `oops` (Fehler, aufmunternd).
4. Optional aufräumen: harte Farbwerte in `styles.css` durch Tokens ersetzen. Dann schrumpft `themed.css`.

Für die Welten muss keine Komponente umgebaut werden. Tastatur, Textzeile, Karten, Buttons und das
Erfolgs-Overlay greifen über die vorhandenen Klassen. Getestet mit `vite build`: Pfade, Schrift und
SVGs werden korrekt gebündelt, kleine SVGs landen als `data:`-URL (von der CSP erlaubt).

## Die drei Welten

| Welt         | `data-theme` | Begleiter    | Stimmung                             | Besonderheit                                                      |
| ------------ | ------------ | ------------ | ------------------------------------ | ----------------------------------------------------------------- |
| Waldlichtung | `forest`     | Flinn, Fuchs | Bilderbuch-Wald, warm, Moos und Holz | Tastatur als Holzbrett, Flinn schaut über die Kante               |
| Korallenriff | `ocean`      | Okti, Krake  | unter Wasser, weich und rund         | Tasten als Kiesel, Buchstabe in Luftblase, Oktis Arme halten      |
| Sternennacht | `night`      | Uli, Eule    | dunkel, ruhig, für den Abend         | Tasten leuchten wie Laternen, Zieltaste im Mondlicht, Uli auf Ast |

Ein neues Theme ist eine neue Datei unter `themes/`: Tokens überschreiben, Deko ergänzen, in `index.css`
importieren, in `check-contrast.mjs` eintragen.

## Regeln für Lesbarkeit

- Übungstext und Tasten bleiben in Atkinson Hyperlegible. Größe, Laufrichtung und Position der
  Textzeile ändern sich nicht. Grandstander nur für Überschriften und Spielanzeigen.
- Fingerfarben behalten in jeder Welt ihre Farbfamilie (kleiner Finger rosa, Ring orange, Mittel gelb,
  Zeige links grün, Zeige rechts blau, Daumen grau). Welten ändern nur die Tönung.
- Begleiter sitzen nie auf Tasten oder Text. Rechts am Hinweis bleibt Platz (`--mascot-zone`).
  Unter 640 px Breite verschwindet die Deko an der Tastatur.
- Bewegung stoppt bei „Bewegung reduzieren“ (vorhandene Regel in `styles.css`, zusätzlich in den Spielen).
- `node design/tools/check-contrast.mjs` prüft alle Welten: Übungstext und Tastenbeschriftung
  mindestens 7:1, Nebentext und Fehler mindestens 4,5:1, Fokus und Markierungen mindestens 3:1,
  Fingerfarben untereinander mindestens ΔE 20. Alle drei Welten bestehen.

Hinweis: Das bisherige Standard-Aussehen erfüllt drei dieser Regeln knapp nicht (bereits getippter Text,
Sondertasten, Nebentext auf Hintergrund). Das Skript zeigt das nur zur Info.

## Spielmodi (nur Design)

Alle drei trainieren ein Zieltempo mit sichtbarem Zeitfenster und laufen in jeder Welt.

| Spiel        | Datei             | trainiert                        | Zeitfenster                    | Steuerung durch die Technik                                                                                      |
| ------------ | ----------------- | -------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Ballwechsel  | `games/rally.css` | einzelne Zeichen, Reaktion       | Schlagzone vor dem Begleiter   | `--x` je Ball, `--zone-x`, `--window`; `.is-queued/.is-active/.is-returned/.is-missed`; `.rally-racket.is-swing` |
| Tier-Kapelle | `games/band.css`  | gleichmäßiger Rhythmus           | Streifen um die Taktlinie      | `--y` je Note, `--window`; `.is-next/.is-hit/.is-missed`; `data-applause="0..3"`                                 |
| Wettlauf     | `games/race.css`  | Ausdauer im Zieltempo, Fließtext | Windschatten um das Tempo-Tier | `--p` je Figur, `--zone`; `data-pace="in/behind/ahead"`                                                          |

Gemeinsame Bausteine in `games/game-base.css`:

- `.game-hud` Anzeigeleiste mit `.hud-tempo` und `.hud-count`
- `.tempo-badge[data-animal="snail|turtle|rabbit|horse|cheetah"]` und `.tempo-ladder` (`li.is-done`, `li.is-current`)
- `.game-feedback` mit `.is-perfect`, `.is-good`, `.is-early`, `.is-late`, `.is-miss`
- `.timing-meter` (Treffpunkt der letzten Anschläge): `--window` am Element, je `.tm-hit` ein `--at` von -1 (früh) bis 1 (spät) und `--age` für das Verblassen

Das vollständige Markup steht in `design/preview/index.html`, die Zustände in den Kommentaren der CSS-Dateien.

### Vorschlag für die Tempo-Anpassung

Nur als Ausgangspunkt für die Technik:

- Stufen sind die Tempo-Tiere. Zieltempo je Stufe: Schnecke 25, Schildkröte 40, Hase 80, Pferd 120,
  Gepard 180 Anschläge pro Minute. Innerhalb einer Stufe in kleinen Schritten (etwa +5) steigern.
- Zeitfenster: etwa ±35 % des Abstands zwischen zwei Anschlägen, der Kern „perfekt“ etwa ±12 %.
  Daraus ergibt sich `--window`.
- Aufstieg nach einer Serie im Fenster (Ballwechsel 10 Treffer, Kapelle 16 Noten, Wettlauf 75 % im
  Windschatten). Nach drei Fehlschlägen in Folge eine Stufe leichter, ohne Strafe und mit freundlichem Hinweis.

## Grafiken ändern

Alle SVGs entstehen aus Bauteilen in `design/tools/build-assets.mjs`. Ändern, dann
`node design/tools/build-assets.mjs` ausführen. So bleiben alle Stimmungen einer Figur gleich gebaut.

## Offen

- Welt-Auswahl: wo und wann (Vorschlag: beim Anlegen des Profils, die drei Begleiter als Karten).
- Profil-Avatare sind noch Emojis. Später passende SVG-Tiere möglich.
- Farbsehschwäche: Fingerfarben trennen sich vor allem über den Farbton. Der Fingername steht im
  Hinweis. Wenn nötig, später ein Muster je Finger ergänzen.
