<!-- Repo-Fassung des Claude-Dokuments "tippdichfit - Technisches Konzept" (https://claude.ai/artifact/HdSnFfMjnXn2ftJBHgvJYp). Beide Fassungen werden gemeinsam aktuell gehalten; Aktualisieren mit scripts/sync-konzept.ts. -->

# tippdichfit - Technisches Konzept

Dec 2, 2026 · @Michael

## 1. Ziel und Rahmenbedingungen

tippdichfit ist ein Tipptrainer, der komplett im Browser läuft und Kindern das 10-Finger-System auf deutscher QWERTZ-Tastatur beibringt. Kein Server, Fortschritt lokal gespeichert, optional mit eigenen Texten aus Büchern, PDFs oder Webseiten.

**Zielgruppe:** Kinder im Grundschul- und Unterstufenalter (8 bis 12 Jahre, bestätigt). Erwachsene über einen eigenen Modus.

**Rahmenbedingungen**

- Kein Backend in der ersten Ausbaustufe. Auslieferung als statische Dateien über beliebiges Static Hosting.
- Alle Daten bleiben im Browser des Geräts. Keine Konten, kein Tracking, keine Drittanbieter-CDNs.
- Lose Kopplung: Die Fachlogik kennt weder UI-Framework noch Speichertechnik noch Parser-Bibliotheken. Jede Bibliothek sitzt hinter einer eigenen Schnittstelle.
- Ein leichtgewichtiges Backend muss später ergänzbar sein, ohne Fachlogik oder UI umzubauen.
- Zielgeräte: Rechner (Windows, Mac, Linux) mit physischer Tastatur. Tablets wie das iPad sind vorerst nicht im Scope. Bildschirmtastaturen sind grundsätzlich kein Ziel, weil das 10-Finger-System physische Tasten voraussetzt.
- Tastaturlayout: im ersten Wurf nur Deutsch QWERTZ (entschieden), in Windows- und Mac-Variante. Weitere Layouts (Schweiz, US) später über Layout-Dateien nachrüstbar.
- Oberfläche auf Deutsch, alle Texte aus Katalogen und damit übersetzbar.

**Didaktische Leitlinien**

- Genauigkeit vor Tempo: Die Freischaltung hängt an der Genauigkeit, Tempo bringt nur Zusatzsterne.
- Kurze Einheiten: Eine Lektion dauert 3 bis 6 Minuten.
- Jede Übung wird zur Laufzeit erzeugt und ist nie zweimal gleich.
- Belohnen statt bestrafen: Sterne, Abzeichen, sichtbarer Fortschritt, keine Verlustmeldungen.

**Nicht-Ziele der ersten Ausbaustufe:** Tablets, Mehrspieler, Klassen- und Lehrkraftverwaltung, Texterkennung (OCR) für gescannte PDFs, native Apps.

## 2. Architektur

Die Architektur folgt dem Muster Ports & Adapters (hexagonal): Ein Fachkern in reinem TypeScript enthält alle Regeln, jede Technik (UI, Speicher, Parser, Netzwerk) hängt als austauschbarer Adapter an einer Schnittstelle (Port).

```mermaid
flowchart LR
  subgraph treibend[Treibende Adapter]
    UI[UI - Preact, ruft AppFacade]
    IN[Eingabe - DOM-Tasten zu KeyStroke]
  end
  subgraph kern[Kern - reines TypeScript]
    APP[application - Use Cases, AppFacade, Store]
    DOM[domain - Kurs, Tipp-Engine, Generatoren, Selektor, Bewertung, Statistik, Zaubercode, Sicherung]
    PORTS[ports - Repositories, TextExtractor, TextSegmenter, UrlFetcher, RandomSource, Clock, SoundPlayer, QrEncoder]
  end
  subgraph getrieben[Getriebene Adapter]
    ST[Speicher - localStorage, IndexedDB]
    EX[Textextraktion - pdf.js, fflate, Import-Worker]
    NET[Netzwerk - MediaWikiFetcher]
    INF[Infrastruktur - Zufall, Web Audio, QR]
  end
  UI --> APP
  IN --> APP
  APP --> DOM
  APP --> PORTS
  ST --> PORTS
  EX --> PORTS
  NET --> PORTS
  INF --> PORTS
```

`bootstrap.ts` (Composition Root) erzeugt alle Adapter und verdrahtet sie mit den Use Cases.

Jeder Pfeil zeigt in Richtung der Abhängigkeit. Der Kern importiert nichts von außen, deshalb lässt sich jeder Adapter tauschen, ohne den Kern anzufassen.

**Schichten**

| Schicht | Inhalt | Darf importieren |
| --- | --- | --- |
| `domain` | Kurs, Tipp-Engine, Bewertung, Übungsgeneratoren, Textfilter, Merge-Regeln, Zaubercode | nur `domain` |
| `ports` | TypeScript-Interfaces für alles Externe | `domain`-Typen |
| `application` | Use Cases wie `StartLesson`, `ProcessKeystroke`, `FinishLesson`, `ImportTextSource`, `ApplyProgressCode` | `domain`, `ports` |
| `adapters` | Implementierungen der Ports mit Bibliotheken (IndexedDB, pdf.js, fflate, qrcode-generator, Web Audio) | `ports`, `domain`, Bibliotheken |
| `ui` | Screens und Komponenten, rendert View-State | nur `application` (über `AppFacade`) |
| `bootstrap.ts` | Composition Root: erzeugt Adapter und verdrahtet sie mit den Use Cases | alles |

**Abhängigkeitsregel:** Abhängigkeiten zeigen nur nach innen. Bibliotheken werden ausschließlich in `adapters` importiert. Ein Lint-Schritt im CI (dependency-cruiser) bricht den Build, wenn eine Regel verletzt wird. Damit bleibt der Technologiewechsel ein lokaler Eingriff: neuen Adapter schreiben, eine Zeile in `bootstrap.ts` ändern.

**Ports (Auszug)**

```ts
// Persistenz: ein Repository je Aggregat, immer asynchron (auch bei localStorage),
// damit ein Remote-Adapter später ohne Signaturänderung passt.
interface ProfileRepository {
  list(): Promise<Profile[]>;
  get(id: Id): Promise<Profile | null>;
  save(profile: Profile): Promise<void>;
  remove(id: Id): Promise<void>; // setzt deletedAt (Tombstone)
}
interface ProgressRepository {
  get(profileId: Id): Promise<Progress | null>;
  save(progress: Progress): Promise<void>;
}
interface KeyStatsRepository {
  get(profileId: Id): Promise<KeyStats | null>;
  save(stats: KeyStats): Promise<void>;
}
interface TextLibraryRepository {
  listSources(profileId: Id): Promise<TextSource[]>;
  saveSource(source: TextSource, segments: TextSegment[]): Promise<void>;
  querySegments(q: { profileId: Id; maxLesson: number; kind: SegmentKind; limit: number }): Promise<TextSegment[]>;
  removeSource(id: Id): Promise<void>;
}

// Textquellen
interface TextExtractor {
  supports(input: SourceInput): boolean;
  extract(input: SourceInput, signal: AbortSignal): Promise<RawDocument>;
}
interface UrlFetcher {
  fetchDocument(url: string, signal: AbortSignal): Promise<RawDocument>;
}

// Infrastruktur
interface RandomSource { next(): number }          // gleichverteilt in [0, 1)
interface Clock { now(): number }                  // Millisekunden, monoton
interface SoundPlayer { play(cue: SoundCue): void }
interface QrRenderer { toSvg(text: string): string }
interface StoragePersistence { requestPersistent(): Promise<boolean> }
```

**UI-Kopplung:** Die UI spricht nur mit einer `AppFacade` (Use Cases plus beobachtbarer View-State). Der State-Container ist ein eigener, framework-neutraler `Store<T>` mit `get`, `set` und `subscribe` (rund 30 Zeilen). Ein dünner Binding-Adapter verbindet ihn mit dem UI-Framework, z.B. als Hook `useStore`. Ein Framework-Wechsel betrifft nur `ui/`.

**Worker:** Rechenintensive Adapter (PDF- und EPUB-Extraktion, Segmentierung großer Texte) laufen in einem Web Worker. Die Brücke dorthin ist selbst ein Adapter, der denselben `TextExtractor`-Port erfüllt. Die UI bleibt während eines Imports bedienbar.

## 3. Technologie-Stack

Empfehlung: TypeScript, Vite und Preact als schlanke Basis, alle Spezialbibliotheken hinter Ports und erst bei Bedarf nachgeladen. Jede Zeile nennt den Weg, wie der Baustein später ersetzt wird.

| Baustein | Empfehlung | Grund | Austauschpfad |
| --- | --- | --- | --- |
| Sprache | TypeScript (strict) | Ports als Interfaces, Fehler früh | - |
| Build | Vite | schneller Dev-Server, statischer Build, Worker- und Lazy-Import-Support | nur Build-Konfiguration betroffen |
| UI | Preact mit TSX | wenige KB, React-kompatible API | React per Alias `preact/compat`; anderes Framework: nur `ui/` neu |
| State | eigener `Store<T>` | keine Framework-Bindung im Kern | - |
| Speicher klein | localStorage | synchron, einfach, reicht für Profile und Fortschritt | Repository-Adapter |
| Speicher groß | IndexedDB über `idb` (dünner Promise-Wrapper) | Texte, Statistik, Index-Abfragen | Dexie oder Remote-Repository |
| PDF | pdf.js (`pdfjs-dist`), im Worker, lazy | verbreiteter Standard für Textextraktion | anderer `TextExtractor` |
| EPUB | fflate (ZIP) plus eigener XHTML-Tokenizer ohne DOM | EPUB ist ZIP mit XHTML; ein EPUB-Reader wie epub.js ist unnötig, weil nichts gerendert wird. Ohne DOM läuft alles im Import-Worker | JSZip |
| Webseiten | nur MediaWiki-API (Textauszug, sonst HTML über denselben Tokenizer) | andere Seiten erlauben keinen Abruf aus dem Browser (CORS); Readability erst mit Abrufdienst | anderer Extraktor oder Backend-Proxy |
| Zufall | eigener seeded PRNG (sfc32 oder mulberry32) | reproduzierbar und testbar | - |
| Segmentierung | `Intl.Segmenter` (Satz, Wort) | im Browser eingebaut, keine Bibliothek | Regex-Fallback |
| QR-Code | qrcode-generator, erst bei Bedarf geladen | klein, ohne Abhängigkeiten; QR-Code auf der Fortschrittskarte | `QrEncoder`-Port |
| Audio | Web Audio API | keine Bibliothek nötig | `SoundPlayer`-Port |
| Validierung | eigener Prüfer im Kern (`domain/backup`) | Sicherungsdateien prüfen; der Kern bleibt ohne Bibliothek, kaputte Einträge werden einzeln übersprungen | valibot oder zod im Adapter |
| PWA | vite-plugin-pwa (Workbox) | Manifest und Service Worker, offline | handgeschriebener Service Worker |
| Tests | Vitest, fast-check, Playwright | Unit, Property-based, E2E inklusive WebKit | - |
| Architekturprüfung | dependency-cruiser | erzwingt Schichtregeln im CI | eslint-plugin-boundaries |

**Lizenzen:** geprüft, alle frei und für eine öffentliche Seite unkritisch (Stand npm-Registry, 02.12.2026).

| Paket | Zweck | Lizenz | Wird ausgeliefert |
| --- | --- | --- | --- |
| preact | UI | MIT | ja |
| idb | IndexedDB | ISC | ja |
| fflate | EPUB entpacken | MIT | ja |
| pdfjs-dist | PDF | Apache-2.0 | ja |
| @mozilla/readability | Webseiten | Apache-2.0 | nein, erst mit Abrufdienst |
| qrcode-generator | QR-Code | MIT | ja |
| valibot | Validierung | MIT | nein, eigener Prüfer |
| ulid | IDs | MIT | ja |
| workbox-window | PWA | MIT | ja |
| @fontsource/atkinson-hyperlegible, @fontsource/andika | Schriften | OFL-1.1 | ja |
| vite, vite-plugin-pwa, vitest, fast-check, dependency-cruiser | Build, Tests | MIT | nein |
| typescript, @playwright/test | Build, Tests | Apache-2.0 | nein |

Pflichten beim Ausliefern: Copyright- und Lizenzhinweise beibehalten (MIT, ISC), Lizenztext und ggf. NOTICE mitliefern (Apache-2.0), Schriften nicht einzeln verkaufen (OFL). Umsetzung: Der Build erzeugt automatisch eine Datei `third-party-licenses.txt`, verlinkt in der Info-Seite.

**Bundle-Strategie:** Start-Bundle nur mit Kern, UI und Grundkurs. pdf.js (rund 130 KB gzip plus Worker) und qrcode-generator laden per `import()` erst beim ersten PDF bzw. der ersten Fortschrittskarte; der Service Worker cacht pdf.js erst dann. fflate steckt nur im Import-Worker.

## 4. Didaktisches Kurskonzept

Der Kurs führt in 7 Welten mit 32 Lektionen von der Grundreihe über Ober- und Unterreihe, Großschreibung und Satzzeichen bis zu Ziffern und Sonderzeichen. Die Reihenfolge verbindet Fingernähe mit deutscher Buchstabenhäufigkeit, damit Kinder möglichst früh echte Wörter und Sätze tippen.

**Prinzipien**

- Grundstellung zuerst: Finger ruhen auf `a s d f` und `j k l ö`, die Tastmarken auf F und J dienen als Orientierung.
- Höchstens zwei neue Tasten je Lektion, meist spiegelbildlich (gleicher Finger links und rechts).
- Häufige Buchstaben früh: `e`, `n`, `i`, `r`, `s`, `t` kommen vor seltenen wie `q`, `x`, `y`. Deshalb macht `n` als zweithäufigster deutscher Buchstabe einen frühen Abstecher in die Unterreihe.
- Großschreibung früh (Welt 3), weil deutsche Substantive groß geschrieben werden und Sätze sonst unnatürlich wirken.
- Kumulativ: Jede Lektion nutzt alle bisher gelernten Tasten, neue Tasten bekommen höheres Gewicht.
- Jede Welt endet mit einer Boss-Lektion ohne neue Tasten, die die nächste Welt freischaltet.

**Lektionsfolge** (Weltnamen sind Platzhalter; im ersten Wurf sehen alle Welten gleich aus, ein Standard-Maskottchen, Design folgt später)

| Welt | Nr. | Neue Tasten | Finger | Beispiele ab hier |
| --- | --- | --- | --- | --- |
| 1 Grundreihen-Insel | 1 | `f` `j` Leertaste | Zeigefinger, Daumen | nur Fingerübungen |
|  | 2 | `d` `k` | Mittelfinger | nur Fingerübungen |
|  | 3 | `s` `l` | Ringfinger | nur Fingerübungen |
|  | 4 | `a` `ö` | kleine Finger | das, als, fall, lass |
|  | 5 | `g` `h` | Zeigefinger seitlich | glas, hals, jagd, lag |
|  | 6 | Boss |  | gemischte Wörter |
| 2 Bergpfad (Oberreihe) | 7 | `e` `i` | Mittelfinger oben | die, sie, eis, geld |
|  | 8 | `n` | rechter Zeigefinger unten | ein, nein, kind, sind |
|  | 9 | `r` `u` | Zeigefinger oben | rad, rund, hund, frau |
|  | 10 | `t` `z` | Zeigefinger schräg oben | zeit, satz, tier, zug |
|  | 11 | `w` `o` | Ringfinger oben | wolf, wort, oder, dort |
|  | 12 | Boss |  | gemischte Wörter |
| 3 Riesenstadt (Groß) | 13 | Umschalttaste, `.` | kleine Finger (Gegenhand-Regel), rechter Ringfinger unten | Der Hund ist rund. |
|  | 14 | `,` `-` | rechter Mittelfinger und kleiner Finger unten | Ja, die Tante ist da. |
|  | 29 | Enter | rechter kleiner Finger | Zeilen, Absatz nach dem Satz |
|  | 15 | Boss |  | erste Sätze |
| 4 Höhle (Unterreihe) | 16 | `c` `m` | linker Mittelfinger, rechter Zeigefinger unten | ich, nicht, Schule |
|  | 17 | `b` `v` | linker Zeigefinger unten | Baum, Vogel, viel |
|  | 18 | `y` `x` | linker kleiner Finger und Ringfinger unten | Hexe, Taxi, Baby |
|  | 19 | Boss |  | Sätze |
| 5 Kletterwald (kleine Finger) | 20 | `p` `ü` | rechter kleiner Finger oben | Papier, über, grün |
|  | 21 | `ä` `ß` | rechter kleiner Finger gestreckt | Bär, Käse, Straße |
|  | 22 | `q` | linker kleiner Finger oben | Quelle, Qualle |
|  | 23 | `?` `:` `;` | Umschalttaste plus `ß` `.` `,` | Wie heißt du? |
|  | 24 | Boss |  | freie Texte |
| 6 Zahlenturm | 25 | `1` bis `5` | linke Hand Zahlenreihe | 3 Hunde, 12 Kinder |
|  | 26 | `6` bis `0` | rechte Hand Zahlenreihe | 1990, 75 Seiten |
|  | 27 | `!` `"` `§` `$` `%` `&` `/` `(` `)` `=` | Umschalttaste plus Ziffer | Toll! 50 % |
|  | 28 | Boss |  | Texte mit Zahlen |
| 7 Geheimlabor (optional) | 30 | `@` `€` | AltGr (Windows) bzw. Wahltaste (Mac) | info@beispiel.de |
|  | 31 | `+` `*` `#` `'` `<` `>` `\|` `~` | rechter kleiner Finger, Kombinationen | 3 + 4 = 7 |
|  | 32 | Boss |  | Mischtexte |

Welt 7 richtet sich vor allem an Erwachsene. Weil Sonderzeichen auf Mac und Windows unterschiedlich liegen, gibt es dafür zwei Layout-Dateien.

**Enter** (Nr. 29, Dezember 2026) steht in Welt 3 vor der Prüfung, trägt aber den nächsten freien Index. Die Generatoren setzen Enter nur an Wort- oder Satzgrenzen, nie in ein Wort und nie neben ein Leerzeichen (`placeReturns`):

- In der Enter-Lektion: Kennenlernen und Fingerübung an jeder Lücke, Misch- und Wortübung an etwa jeder zweiten (mindestens 6), Sätze und Prüfung nach jedem Satzende (mindestens 2, notfalls nach einem Komma).
- Danach: in Sätzen und Prüfungen nach etwa jedem dritten Satzende, auch im Fit-Training.
- Spiele bleiben ohne Enter. Die Statistik zählt Enter als Taste, bildet aber keine Buchstabenpaare darüber hinweg.

**Ablauf einer Lektion**

1. Vorstellen: Tastatur und Hand zeigen neue Taste und Finger. Das Kind tippt jede neue Taste fünfmal mit Anleitung, ohne Wertung.
2. Fingerübung: Zeichengruppen aus neuen Tasten und Grundstellung, z.B. `fjf jfj ffj`.
3. Mischübung: Gruppen aus allen bekannten Tasten, neue Tasten verstärkt.
4. Silben und Kunstwörter: aussprechbare Kombinationen aus erlaubten Buchstaben, z.B. `laki dafo`.
5. Wörter: echte Wörter aus Wortliste und eigenen Quellen.
6. Sätze: ab Welt 3.
7. Prüfung: feste Länge (im MVP 60 Zeichen, Boss 120, damit Lektionen kurz bleiben), ergibt die Sterne.

Phasen 4 bis 6 laufen nur, wenn für die Lektion genug Material existiert (im MVP mindestens 8 verschiedene Wörter, sonst wären Wörter in Welt 1 kaum möglich). Sonst ersetzt der Generator sie durch Kunstwörter. Boss-Lektionen bestehen nur aus Phasen 5 bis 7. Alle Phasen speisen die Tastenstatistik, nur die Prüfung vergibt Sterne.

**Bewertung und Freischaltung**

| Sterne | Bedingung |
| --- | --- |
| 1 | Genauigkeit mindestens 90 % |
| 2 | Genauigkeit mindestens 95 % und Zieltempo der Welt erreicht |
| 3 | Genauigkeit mindestens 98 % und 125 % des Zieltempos |

- Zieltempo für Kinder (Anschläge pro Minute): Welt 1: 30, Welt 2: 40, Welt 3: 50, Welt 4: 60, ab Welt 5: 70. Erwachsene: Faktor 1,5. Alle Werte stehen in der Kursdatei und sind ohne Codeänderung justierbar.
- Die nächste Lektion öffnet sich ab 1 Stern, die nächste Welt ab 1 Stern in der Boss-Lektion.
- Wiederholen geht jederzeit; gespeichert wird immer das beste Ergebnis.
- Erwachsene können per Einstufungstest Welten überspringen.

**Kurs als Daten:** Der Kurs ist eine versionierte JSON-Datei, kein Code. Der feste `index` jeder Lektion bestimmt ihre Position im Zaubercode und darf sich nie ändern; neue Lektionen bekommen den nächsten freien Index (Nr. in der Tabelle = Index + 1). Wo eine Lektion im Kurs steht, ist davon getrennt: Was davor gelernt wurde, ergibt der Rang, also die Position in der Kursreihenfolge (`lessonRank`). Erlaubte Tasten, Großschreibung, Wortlänge, Schwierigkeit und `minLesson` richten sich nach dem Rang. Eine Lektion mit Stern bleibt offen, auch wenn davor später eine neue eingeschoben wird; die Karte schlägt dann die neue vor.

```json
{
  "id": "de-kids",
  "version": 1,
  "layoutId": "de-qwertz",
  "scoring": { "stars": [[0.90, 0], [0.95, 1.0], [0.98, 1.25]] },
  "worlds": [
    {
      "id": "w1", "name": "Grundreihen-Insel", "targetCpm": 30,
      "lessons": [
        { "id": "w1-l1", "index": 0, "newKeys": ["f", "j", " "], "phases": ["intro", "drill", "mix", "test"] },
        { "id": "w1-l4", "index": 3, "newKeys": ["a", "ö"], "phases": ["intro", "drill", "mix", "pseudo", "words", "test"] },
        { "id": "w1-boss", "index": 5, "newKeys": [], "boss": true, "phases": ["words", "test"] }
      ]
    }
  ]
}
```

## 5. Randomisierung, adaptive Übungen und Übungsmodus

Jede Übung entsteht zur Laufzeit aus Generatoren, gesteuert von einem Seed: Zwei Durchgänge sehen nie gleich aus, derselbe Seed erzeugt aber exakt dieselbe Übung (für Tests und Geschwister-Challenges).

**Zufallsquelle**

- Eigener seeded PRNG (sfc32 oder mulberry32) hinter dem Port `RandomSource`. `Math.random()` ist nicht seedbar und wird im Kern nie verwendet.
- Seed wird beim Start einer Übung zufällig gezogen und im Sitzungsprotokoll gespeichert.
- Challenge-Code (optional): Lektion plus Seed als kurzer Code. Geschwister tippen dieselbe Übung und vergleichen Sterne, ganz ohne Server.

**Generatoren** (je Phase eine Implementierung von `ExerciseGenerator`)

```ts
interface ExerciseContext {
  lesson: Lesson;
  allowedKeys: ReadonlySet<string>;   // kumulativ bis zu dieser Lektion
  newKeys: ReadonlySet<string>;
  keyWeights: ReadonlyMap<string, number>;
  pool: { words: TextSegment[]; sentences: TextSegment[] };
  recent: ReadonlySet<string>;        // zuletzt geübte Wörter
  targetLength: number;
}
interface ExerciseGenerator {
  readonly phase: Phase;
  canGenerate(ctx: ExerciseContext): boolean;
  generate(ctx: ExerciseContext, rng: RandomSource): Exercise;
}
```

| Generator | Erzeugt | Regel |
| --- | --- | --- |
| `DrillGenerator` | Gruppen aus 2 bis 5 Zeichen, z.B. `fjf jjf` | nur neue Tasten plus Grundstellung |
| `MixGenerator` | Gruppen aus allen erlaubten Tasten | gewichtete Ziehung nach Tastengewicht |
| `PseudoWordGenerator` | aussprechbare Kunstwörter, z.B. `laki dafo` | Markov-Kette über deutsche Buchstabenpaare, beschränkt auf erlaubte Zeichen |
| `WordGenerator` | echte Wörter | Auswahl über den didaktischen Selektor (unten) |
| `SentenceGenerator` | ganze Sätze | Auswahl über den didaktischen Selektor, Länge passend zur Zielgröße |
| `WarmupGenerator` | Aufwärmrunde | Wörter mit den schwächsten Tasten und Buchstabenpaaren |

Die Buchstabenpaar-Häufigkeiten für die Kunstwörter berechnet ein Build-Skript einmalig aus dem eingebauten Korpus und legt sie als JSON ab.

**Gewichtung**

Jede Taste k bekommt ein Gewicht aus Neuheit und Schwäche:

```latex
w(k) = 1 + \alpha \cdot n(k) + \beta \cdot s(k)
```

- n(k) = 1 für neue Tasten der aktuellen Lektion, sonst 0.
- s(k) zwischen 0 und 1: Schwäche aus gleitender Fehlerquote und relativer Reaktionszeit der Taste.
- α und β stehen in der Kursdatei (Vorschlag α = 2, β = 1,5).
- Ein Wort erhält den Mittelwert der Gewichte seiner Zeichen. Wörter werden proportional zu diesem Wert gezogen.

**Regeln gegen Monotonie und Frust**

- Kein Wort wiederholt sich innerhalb der letzten 20 Wörter.
- Jede neue Taste kommt in einer Übung mindestens 8-mal vor; der Generator ergänzt sonst gezielt.
- Keine Dreifachwiederholung gleicher Zeichen außerhalb der Fingerübung.
- Zeilen brechen an Wortgrenzen und passen sich der Bildschirmbreite an.

**Adaptives Training**

- Tastenstatistik je Profil: Treffer, Fehler, gleitende Fehlerquote, gleitende Reaktionszeit, Verwechslungen (erwartet `d`, getippt `k`).
- Aufwärmen: Vor jeder Sitzung 1 bis 2 Minuten mit den drei schwächsten Tasten.
- Schwachstellen-Training als eigener Übungsmodus "Fit-Training" (unten).
- Häufige Verwechslungspaare (oft spiegelbildlich, z.B. `d` und `k`) werden gezielt im Kontrast geübt: `dk kd dkd`.
- Wiederholungsplan nach Leitner-Prinzip: Jede abgeschlossene Lektion bekommt eine Fälligkeit (1, 3, 7, 14 Tage). Fällige Lektionen fließen ins Aufwärmen ein, bei Fehlern rutscht die Fälligkeit zurück.

**Statistik für Buchstabenpaare**

Viele Fehler entstehen erst beim Übergang zwischen zwei Tasten. Deshalb zählt jeder Anschlag zusätzlich für das Paar aus vorigem und aktuellem Zielzeichen, z.B. `ie` oder `rt`.

- Je Paar: Versuche, Fehler, gleitende Übergangszeit. Im Deutschen kommen nur wenige hundert Paare wirklich vor, die Datenmenge bleibt klein.
- Ein Paar gilt erst ab 5 Versuchen und nur dann als schwach, wenn es deutlich schlechter ist als seine zweite Taste allein. Sonst würde ein schwaches `e` jedes Paar mit `e` schwach aussehen lassen.
- Die Schwäche s(p) eines Paares wird wie s(k) berechnet, aber relativ zu seiner Taste. Sie fließt in den Selektor und ins Fit-Training ein.
- Dreierkombinationen werden nicht erfasst: zu viele Möglichkeiten, zu wenig Daten je Kombination.

**Fehlerarten**

Jeder Fehler wird beim Auswerten einer Art zugeordnet. Die Art bestimmt, wie das Fit-Training übt.

| Fehlerart | Erkennung | Übung dagegen |
| --- | --- | --- |
| Dreher | getippt wurde das nächste Zielzeichen (`ei` statt `ie`) | Paar und Umkehrung im Wechsel: `ie ei ie` |
| Spiegelfehler | derselbe Finger der anderen Hand (`d` statt `k`) | Kontrastreihen: `dk kd dkd` |
| Nachbartaste | Taste direkt daneben im Layout | Taste mit Nachbarn im Wechsel |
| Gleicher Finger nacheinander | Paar mit demselben Finger (`rt`, `ju`), oft langsam | Paar isoliert, dann in Wörtern |
| Sonstiges | alles andere | normale Gewichtung |

**Didaktischer Selektor**

Ein gemeinsamer Selektor wählt aus allen Kandidaten, eingebaut wie aus eigenen Texten, die Wörter und Sätze, die zum Lernstand und zum Übungsziel passen. Lektionen und Fit-Training nutzen denselben Mechanismus, nur mit anderen Zielen: in Lektionen die neuen Tasten, im Fit-Training die schwachen Tasten und Paare.

1. Kandidaten holen: Segmente mit `minLesson` kleiner oder gleich der aktuellen Lektion (Index-Abfrage), getrennt nach Quelle.
2. Harte Filter: nur erlaubte Zeichen, Schreibweise (klein vor der Umschalttaste), Längenband je Welt (Welt 1 und 2: 2 bis 6 Buchstaben, später bis 12), Sperrliste, nichts aus den letzten 20 Einheiten.
3. Bewertung je Kandidat nach der Formel und Tabelle unten.
4. Ziehung mit Zufall: Kandidaten werden proportional zu ihrer Bewertung gezogen (Softmax mit Temperatur), nicht stur der beste. Nach jeder Ziehung sinkt das Gewicht der Ziele, die schon oft genug vorkamen. So verteilt sich eine Übung auf alle Ziele.
5. Quellenmischung: Zuerst wird die Quelle nach Mischquote gezogen (Standard 70 % eigene Texte), dann innerhalb der Quelle ausgewählt. Hat die eigene Quelle keinen Kandidaten über einem Mindestwert, springt der eingebaute Korpus ein.

```latex
score(w) = a \cdot Ziel(w) + b \cdot Passung(w) + c \cdot Bekanntheit(w) - d \cdot Wiederholung(w)
```

| Merkmal | Bedeutung | Grundlage |
| --- | --- | --- |
| Ziel(w) | Anteil der Zielzeichen und Zielpaare im Wort | neue Tasten bzw. Tasten- und Paarstatistik |
| Passung(w) | Schwierigkeit knapp über dem aktuellen Können: nicht zu leicht, nicht zu schwer | Wortschwierigkeit gegen Können des Profils |
| Bekanntheit(w) | häufige Wörter bevorzugt, seltene Eigennamen abgewertet | Häufigkeit in der Quelle und im Grundwortschatz |
| Wiederholung(w) | gleiches Wort oder gleicher Wortstamm kürzlich geübt | Liste der zuletzt geübten Einheiten |

- Wortschwierigkeit wird beim Import berechnet: Länge, Anteil Tasten außerhalb der Grundreihe, seltene Tasten, Gleich-Finger-Paare, Großbuchstaben und Satzzeichen.
- Das Können des Profils ergibt sich aus Tempo und Genauigkeit der letzten Übungen.
- Die Gewichte a bis d und die Temperatur stehen in der Kursdatei.
- Sätze laufen durch denselben Selektor; ein Satz zählt mit dem Mittel seiner Wörter, im Fit-Training braucht er mindestens zwei Zielvorkommen.

**Übungsmodus Fit-Training**

Neben den Lektionen gibt es einen eigenen Modus, der gezielt Schwachstellen trainiert. Er ist jederzeit von der Weltkarte aus startbar, sobald genug Daten vorliegen (etwa 300 Anschläge).

- Ziele: bis zu 3 Tasten und 3 Paare mit der höchsten Schwäche, dazu fällige Lektionen aus dem Wiederholungsplan. Das Kind sieht sie vorab: "Heute trainierst du: ie, k, rt".
- Alternativ wählt das Kind selbst eine Taste oder ein Paar auf der Statistik-Tastatur.
- Es kommen nur bereits gelernte Tasten vor, nie neue.

Ablauf, insgesamt 3 bis 5 Minuten:

1. Messlauf: 30 Zeichen mit den Zielen, ergibt den Ausgangswert je Ziel.
2. Gezielte Fingerübung je nach Fehlerart (Tabelle oben), z.B. `ie ei ie` oder `dk kd`.
3. Wörter aus dem Selektor mit hoher Zielabdeckung, bevorzugt aus eigenen Texten.
4. Sätze aus eigenen Texten mit den Zielen, sobald alle nötigen Zeichen gelernt sind; sonst Wortreihen.
5. Abschlusslauf wie Schritt 1, zeigt die Verbesserung je Ziel.

- Belohnung: keine Sterne, die bleiben den Lektionen. Stattdessen Vorher-nachher je Ziel und ein Fit-Balken.
- Ein Ziel, das in drei Trainings hintereinander gut lief, gilt als erledigt und fällt aus der Auswahl.
- Zu wenig Daten: freies Training mit eigenen Texten auf dem aktuellen Niveau.

**Spielmodi**

Drei Spiele trainieren ein Zieltempo mit sichtbarem Zeitfenster. Sie sind ab der ersten geschafften Lektion frei und nutzen nur die Tasten der höchsten geschafften Lektion; schwache Tasten kommen öfter.

| Spiel | trainiert | Ablauf | Tempo-Regel |
| --- | --- | --- | --- |
| Ballwechsel | einzelne Zeichen, Reaktion | 30 Bälle je Runde; die richtige Taste in der Schlagzone schlägt den Ball zurück | Schnellstart: je 3 Treffer im Fenster ein Schritt, bis zum ersten Patzer und höchstens 4 Schritte; danach je 6 in Folge. 3 verpasste in Folge: ein Schritt zurück |
| Tier-Kapelle | gleichmäßiger Rhythmus | 32 Noten je Runde, jede fällt in der Spur ihres Fingers zur Taktlinie | Schnellstart: je 4 Noten im Fenster ein Schritt, höchstens 4 Schritte; danach je 8 in Folge. 3 verpasste in Folge: ein Schritt zurück |
| Wettlauf | Ausdauer im Fließtext | Wörter oder Sätze wie im freien Training; das Tempo-Tier läuft ab dem ersten Anschlag im Zieltempo | mindestens 75 % im Windschatten oder davor und 90 % Genauigkeit: nächster Lauf einen Schritt schneller, wer klar schneller tippt, gleich mit 90 % seines Tempos; unter 35 %: ein Schritt langsamer |

- Zeitfenster der Takt-Spiele: Abstand zweier Ziele = 60000 / Tempo ms. Perfekt bis ±12 % davon, gut bis ±35 %, bis ±50 % zählt der Anschlag als früh oder spät, danach ist das Ziel verpasst. Falsche Tasten zählen als Fehler, das Ziel bleibt offen.
- Jedes Ziel fliegt vier Abstände lang ins Bild. So ist die Zone bei jedem Tempo gleich breit; ein neues Tempo gilt ab dem nächsten Ziel, das auftaucht.
- Tempo 20 bis 240 Anschläge pro Minute. Start bei 25, aber nie unter 60 % des Lektionstempos (Median der Bestwerte der fünf zuletzt gespielten Lektionen mit Stern). Ein Schritt ist etwa 10 % des Tempos, auf 5 gerundet, mindestens 5 (Wettlauf 10): Schnecke +5, Hase +10, Gepard +20. Hat eine Runde mindestens 85 % der Ziele im Fenster, startet die nächste einen Schritt schneller. Die Tempo-Tiere aus Abschnitt 11 benennen die Stufe, die Anzeige nennt die Treffer bis zum nächsten Tier.
- Windschatten beim Wettlauf: ±7 % der Strecke um das Tempo-Tier.
- Domain-Modul `games` mit reinen Zuständen ohne Uhr: Zeiten kommen von außen in der Zeitbasis der Anschläge (`performance.now()`), die UI ruft je Bild `gameTick` auf. Damit sind alle Spiele deterministisch testbar.
- Gespeichert je Profil und Spiel: Starttempo der nächsten Runde, Bestwert, Anzahl Runden (`Progress.games`), zusammengeführt mit dem Maximum wie bei Lektionen. Der Zaubercode trägt die Spielstände nicht.
- Der Wettlauf schreibt die Tastenstatistik fort, die Takt-Spiele nicht: Dort misst die Reaktionszeit etwas anderes als beim Tippen.

## 6. Tipp-Engine

Die Tipp-Engine ist eine reine Zustandsmaschine ohne DOM-Zugriff: Sie bekommt normalisierte Tastenereignisse mit Zeitstempel und liefert neuen Zustand plus Effekte. Dadurch ist sie vollständig per Unit-Test prüfbar und unabhängig vom UI-Framework.

**Eingabeerfassung (Adapter `input/`)**

- Ein unsichtbares, fokussiertes Eingabefeld fängt alle Tasten ab, damit keine Browser-Shortcuts oder Scrollen dazwischenfunken.
- `keydown` liefert `event.key` (erzeugtes Zeichen) und `event.code` (physische Taste, für Fingerzuordnung und Hervorhebung).
- Tote Tasten (`^`, `´`, `` ` ``) und Mac-Wahltasten-Kombinationen melden bei `keydown` nur `"Dead"`. Das fertige Zeichen kommt aus `compositionend` bzw. `input`. Der Adapter führt beide Wege zu einem Ereignis zusammen.
- `event.repeat` (gehaltene Taste) wird ignoriert.
- Zeitstempel über `performance.now()`, monoton.
- Caps Lock über `getModifierState('CapsLock')` erkennen und freundlich darauf hinweisen.
- Fokusverlust und Tab-Wechsel (`blur`, `visibilitychange`) pausieren die Übung.

Ergebnis des Adapters:

```ts
interface KeyStroke {
  char: string;                       // erzeugtes Zeichen, z.B. "Ä"
  code: string;                       // physische Taste, z.B. "Quote"
  shiftSide: 'left' | 'right' | null; // für die Gegenhand-Regel
  t: number;                          // ms, monoton
}
```

**Layout-Erkennung:** Die Layout-API des Browsers (`navigator.keyboard.getLayoutMap()`) gibt es nur in Chromium-Browsern. Daher wählt man das Layout beim Onboarding per Bild und bestätigt mit einem Mini-Test: "Drück das Z". Liefert die Taste `event.code === 'KeyY'`, ist es QWERTZ; bei `KeyZ` QWERTY.

**Zustandsmaschine**

```ts
type EngineStatus = 'ready' | 'running' | 'paused' | 'done';
interface EngineState {
  target: string;
  pos: number;
  mode: 'block' | 'flow';
  status: EngineStatus;
  strokes: StrokeRecord[];   // je Anschlag: erwartet, getippt, korrekt, Latenz
  startedAt?: number;
  pausedMs: number;
}
type EngineEvent =
  | { type: 'stroke'; stroke: KeyStroke }
  | { type: 'backspace'; t: number }
  | { type: 'pause' | 'resume'; t: number };
type Effect =
  | { type: 'correct'; index: number }
  | { type: 'error'; index: number; expected: string; typed: string }
  | { type: 'finished'; result: LessonMetrics };

function reduce(state: EngineState, ev: EngineEvent): [EngineState, Effect[]];
```

Die UI und der `SoundPlayer` reagieren nur auf Effekte, nie direkt auf DOM-Ereignisse.

**Fehlermodi**

| Modus | Verhalten | Standard für |
| --- | --- | --- |
| Block | Falsche Taste zählt als Fehler, Cursor bleibt stehen, richtige Taste und Finger blinken. Kein Backspace nötig. | Kinder |
| Fluss | Fehler wird markiert, Cursor läuft weiter, Backspace erlaubt. Nicht korrigierte Fehler zählen extra. | Erwachsene |

**Metriken**

- Anschläge pro Minute = korrekte Zeichen / aktive Minuten (Pausen abgezogen). Wörter pro Minute = Anschläge / 5, nur im Erwachsenenmodus angezeigt.
- Genauigkeit = korrekte Anschläge / alle Anschläge.
- Reaktionszeit je Taste = Zeit seit dem vorigen korrekten Anschlag. Werte über 2 Sekunden gelten als Denkpause und werden gekappt.
- Verwechslungsmatrix: erwartet gegen getippt.
- Gegenhand-Regel: Über `shiftSide` prüft die Engine, ob die Umschalttaste der anderen Hand benutzt wurde. Verstöße sind Hinweise, in Welt 3 optional Fehler.
- Nach 5 Sekunden ohne Anschlag stoppt die Uhr automatisch.

**Performance:** Die Statistik wird im Speicher gesammelt und erst am Ende der Übung geschrieben, nicht je Anschlag. Ziel: Verarbeitung eines Anschlags inklusive Darstellung unter einem Frame (16 ms).

## 7. Eigene Textquellen

Eigene Texte (Buch, PDF, Webseite, eingefügter Text) laufen durch eine lokale Pipeline und landen als tippbare Segmente in IndexedDB. Übungen ziehen sie bevorzugt, sobald die Buchstaben der Lektion dafür ausreichen. Die Originaldatei verlässt nie das Gerät und wird nach dem Import verworfen.

**Quellenarten**

| Quelle | Weg | Adapter | Einschränkung |
| --- | --- | --- | --- |
| Eingefügter Text | Textfeld | `PasteExtractor` | keine |
| TXT, Markdown | Datei-Upload, Drag & Drop | `PlainTextExtractor` | UTF-8, Fallback Windows-1252 über `TextDecoder` |
| PDF | Datei-Upload | `PdfJsExtractor` (Worker, lazy) | nur PDFs mit Textebene; gescannte PDFs brauchen OCR, nicht im ersten Wurf |
| EPUB | Datei-Upload | `extractEpub` (fflate plus XHTML-Tokenizer, im Import-Worker) | DRM-geschützte EPUBs sind nicht lesbar |
| Weblink | Link im Elternbereich | `MediaWikiFetcher` | nur Wikipedia, Wikisource, Wikibooks, Klexikon und MiniKlexikon (siehe unten) |
| Eingebauter Korpus | mitgeliefert | `BuiltinCorpus` | nur gemeinfreie Texte (entschieden); aktuell 1318 Sätze aus Grimms Märchen (Gutenberg 77905) und Die Biene Maja (Gutenberg 21021), aufbereitet mit scripts/build-sentences.ts: alte Schreibung modernisiert oder aussortiert, Plattdeutsch und für Kinder ungeeignete Sätze gefiltert |

**Pipeline**

1. Import: Datei, Link oder Text entgegennehmen, Format an den ersten Bytes erkennen (`detectFormat`), Größenlimit prüfen (50 MB Datei, 2 Mio. Zeichen Text; längere Bücher werden am letzten ganzen Absatz gekürzt).
2. Extraktion: Der Format-Adapter liefert `RawDocument { title, blocks: string[] }`, also Absätze in Lesereihenfolge.
   - PDF: pdf.js in seinem eigenen Worker, `getTextContent()` je Seite, Zeilen über die y-Koordinaten rekonstruieren, wiederkehrende Kopf- und Fußzeilen sowie Seitenzahlen entfernen (Zeilen, die oben oder unten auf über der Hälfte der Seiten gleich vorkommen), Absätze an großen Abständen trennen, über Seitenwechsel fortsetzen, solange der Satz nicht zu Ende ist. Kennwortgeschützte PDFs melden "geschützt", PDFs ohne Textebene "kein Text".
   - EPUB im Import-Worker: ZIP entpacken (nur Text-Dateien, Grenzen gegen ZIP-Bomben), `META-INF/container.xml` lesen, OPF-Datei finden, XHTML-Dateien in Spine-Reihenfolge, `linear="no"` und Inhaltsverzeichnis überspringen, Absätze über einen XHTML-Tokenizer ohne DOM. Fußnoten, Anmerkungszeichen, Bilder, Skripte fallen weg. `encryption.xml` mit mehr als Font-Verschleierung heißt Kopierschutz.
   - Web: MediaWiki-API mit `origin=*`, zuerst Textauszug (`prop=extracts`), sonst HTML der Seite über denselben Tokenizer; Anhänge wie Einzelnachweise und Weblinks fallen weg.
3. Normalisierung (Tabelle unten).
4. Segmentierung mit `Intl.Segmenter` in Sätze und Wörter, Regex als Fallback; im Browser im Import-Worker (Port `TextSegmenter`).
5. Indexierung je Segment: benötigte Tasten, Länge, Schwierigkeit, Buchstabenpaare, Häufigkeit in der Quelle, Inhaltsfilter-Flag und `minLesson`.
6. Speicherung der Segmente plus Quell-Metadaten (Art, Herkunft) in IndexedDB. Die Datei selbst wird nicht gespeichert.
7. Auswahl zur Übungszeit über den Index `minLesson`.

Ein Import läuft mit Zeitlimit (120 s, im Worker 90 s) und lässt sich abbrechen; die Oberfläche bleibt dabei bedienbar.

**Kernidee `minLesson`:** Weil der Kurs kumulativ ist, gibt es für jedes Segment genau eine früheste Lektion, ab der alle seine Zeichen bekannt sind. Dieser Wert wird beim Import berechnet und indiziert. Die Abfrage "alle Sätze für Lektion 17" ist dann eine einfache Bereichsabfrage `minLesson <= 17`, ohne Textanalyse zur Laufzeit. Ein zweiter Wert `minLessonLower` gilt für die kleingeschriebene Variante (siehe unten). Beide Werte sind Ränge in der Kursreihenfolge, nicht Lektionsindizes (Abschnitt 4). Gespeicherte Segmente eigener Texte werden beim Laden neu bewertet, damit eine geänderte Kursreihenfolge sofort gilt.

**Normalisierung**

| Original | Ersetzung |
| --- | --- |
| „ “ ” » « | `"` |
| ‚ ‘ ’ › ‹ | `'` |
| Halbgeviert- und Geviertstrich (U+2013, U+2014) | `-` |
| Auslassungszeichen (U+2026) | `...` |
| Ligaturen wie ﬁ, ﬂ | `fi`, `fl` |
| geschützte und schmale Leerzeichen | normales Leerzeichen |
| weiches Trennzeichen (U+00AD) | entfernt |
| Emoji und Zeichen ohne Taste im Layout | Zeichen entfernt, Segment bei zu vielen Lücken verworfen |
| mehrere Leerzeichen, Zeilenumbrüche im Absatz | ein Leerzeichen |

Außerdem Unicode-Normalform NFC, damit `ä` immer ein Zeichen ist und nicht `a` plus Kombinationszeichen.

**Bevorzugung eigener Texte**

- Mischquote je Profil einstellbar, Standard 70 % eigene Texte (entschieden), 30 % eingebauter Korpus. Der eingebaute Anteil sorgt dafür, dass die neuen Tasten oft genug vorkommen.
- Frühe Lektionen: Aus eigenen Texten kommen nur einzelne passende Wörter ("Wörter aus deinem Buch"), ab Welt 3 ganze Sätze.
- Option "Kleinschreibung bis Welt 3": Texte werden kleingeschrieben, damit Wörter aus Büchern schon vor der Umschalttaste nutzbar sind.
- Zu wenig Treffer (unter der Mindestmenge aus Abschnitt 4): automatisch eingebauter Korpus, mit Hinweis "Dein Buch hat noch zu wenige Wörter mit diesen Buchstaben".
- Modus "Buch abtippen" ab Welt 5: Kapitel der Reihe nach, Leseposition wird gespeichert. Das verbindet Üben mit Weiterlesen.
- Jede Quelle ist einzeln aktivierbar und einem oder allen Profilen zuordenbar.

Welche Wörter und Sätze aus eigenen Texten drankommen, entscheidet der didaktische Selektor aus Abschnitt 5, in Lektionen genauso wie im Fit-Training.

**Weblinks ohne Backend**

Browser lassen Skripte fremde Seiten nur lesen, wenn diese per CORS-Header zustimmen. Die meisten Seiten tun das nicht. Deshalb eine Kette von Fetchern hinter dem Port `UrlFetcher`:

1. `MediaWikiFetcher` für Wikipedia, Wikisource, Wikibooks, Klexikon und MiniKlexikon: Die Action API erlaubt anonyme Abrufe von jeder Herkunft, wenn der Parameter `origin=*` gesetzt ist ([MediaWiki: API:Cross-site requests](https://www.mediawiki.org/wiki/API:Cross-site_requests)). Klexikon und MiniKlexikon liefern keinen Textauszug, dort kommt das HTML der Seite. Dieselbe Liste steht in der Content Security Policy (`connect-src`).
2. Andere Seiten: nicht umgesetzt. Ein direkter Abruf scheitert meist an CORS und bräuchte eine offene CSP.
3. Fehlschlag: Die UI rät, den Text auf der Seite zu markieren, zu kopieren und einzufügen.
4. Später mit Backend: `ProxyFetcher` als eigener Abrufdienst für beliebige Seiten. Öffentliche CORS-Proxys werden bewusst nicht genutzt (Datenschutz, Zuverlässigkeit).

Der Abruf geht direkt vom Browser zum Wiki; die Datenschutzerklärung nennt die Betreiber.

**Kinderschutz und Rechte**

- Quellenverwaltung und Weblinks nur im Elternbereich, gesichert durch eine einfache Sperre (Rechenaufgabe).
- Optional, niedrige Priorität: Sperrliste unpassender Wörter, die Segmente vom Ausspielen ausschließt. Weil Eltern die Quellen auswählen, ist das Risiko gering.
- Fremdinhalte werden ausschließlich als Text verarbeitet (`textContent`), nie als HTML eingefügt.
- Eigene Texte bleiben lokal und werden nicht weitergegeben. Der JSON-Export enthält standardmäßig nur Quell-Metadaten, keine Texte.

## 8. Datenmodell

Alle veränderlichen Daten tragen von Anfang an Metadaten für Versionierung und spätere Synchronisation; statische Inhalte (Kurs, Layout, Korpus) sind versionierte JSON-Dateien im Build.

**Veränderliche Daten**

```ts
type Id = string; // ULID: zeitlich sortierbar, ohne Server erzeugbar

interface Meta {
  id: Id;
  schema: number;      // Datenformat-Version für Migrationen
  updatedAt: number;   // ms seit Epoch
  deviceId: string;    // zufällige Geräte-ID, einmal erzeugt
  deletedAt?: number;  // Tombstone statt physischem Löschen
}

interface Profile extends Meta {
  name: string;
  avatar: string;                          // Tier-ID
  mode: 'kid' | 'adult';
  layoutId: 'de-qwertz' | 'de-qwertz-mac';
  settings: {
    errorMode: 'block' | 'flow';
    sound: boolean;
    userTextShare: number;                 // 0..1, Anteil eigener Texte
    lowercaseUntilShift: boolean;
    font: 'default' | 'dyslexia';
    theme?: 'forest' | 'ocean' | 'night';  // Begleiter-Welt, fehlt = 'forest'
    highlightCurrent?: boolean;            // aktuellen Buchstaben hervorheben, fehlt = true
    scrollLine?: boolean;                  // Tippzeile läuft mit, fehlt = true
  };
}

interface LessonResult {
  lessonIndex: number;
  stars: 0 | 1 | 2 | 3;
  bestAccuracy: number;
  bestCpm: number;
  attempts: number;
  lastPlayedAt: number;
  dueAt?: number;                          // Wiederholungsplan
  box?: number;                            // Leitner-Fach
}

interface Progress extends Meta {
  profileId: Id;
  courseId: string;
  courseVersion: number;
  lessons: Record<number, LessonResult>;   // Schlüssel = stabiler Lektionsindex
  readingPositions: Record<Id, number>;    // Modus "Buch abtippen"
  games?: Partial<Record<'rally' | 'band' | 'race', GameRecord>>; // Spielmodi
}

interface KeyStat {
  hits: number;
  misses: number;
  errorEma: number;                        // gleitende Fehlerquote
  latencyEma: number;                      // gleitende Reaktionszeit in ms
  confusions: Record<string, number>;      // getipptes Zeichen -> Anzahl
}
interface KeyStats extends Meta {
  profileId: Id;
  keys: Record<string, KeyStat>;
}

interface SessionLog extends Meta {
  profileId: Id;
  lessonIndex: number;
  seed: number;
  startedAt: number;
  durationMs: number;
  cpm: number;
  accuracy: number;
  stars: 0 | 1 | 2 | 3;
}

interface TextSource extends Meta {
  title: string;
  kind: 'paste' | 'txt' | 'md' | 'pdf' | 'epub' | 'web';
  origin?: string;             // Dateiname oder Adresse, nur zur Anzeige
  origin?: string;                         // URL oder Dateiname
  profileIds: Id[] | 'all';
  enabled: boolean;
  status: 'importing' | 'ready' | 'failed';
  segmentCount: number;
}

interface TextSegment {
  id: Id;
  sourceId: Id;
  kind: 'word' | 'sentence';
  text: string;
  order: number;                           // Position im Original
  minLesson: number;                       // früheste Lektion mit allen Zeichen
  minLessonLower: number;                  // dasselbe für Kleinschreibung
  flagged: boolean;                        // Sperrliste getroffen
}
```

**Statische Inhalte**

```ts
type Finger = 'L5' | 'L4' | 'L3' | 'L2' | 'T' | 'R2' | 'R3' | 'R4' | 'R5'; // 2 = Zeigefinger, 5 = kleiner Finger, T = Daumen

interface KeyDef {
  code: string;          // event.code, z.B. "KeyY" für das deutsche Z
  base: string;          // Zeichen ohne Modifier
  shift?: string;
  altgr?: string;        // Windows AltGr bzw. Mac Wahltaste
  row: 0 | 1 | 2 | 3 | 4;
  col: number;
  width?: number;        // für die Darstellung, 1 = Standardtaste
  finger: Finger;
  home?: boolean;        // Grundstellung
  bump?: boolean;        // Tastmarke (F, J)
}
interface KeyboardLayout { id: string; name: string; keys: KeyDef[] }

interface Lesson { id: string; index: number; newKeys: string[]; phases: Phase[]; boss?: boolean }
interface World { id: string; name: string; targetCpm: number; lessons: Lesson[] }
interface Course { id: string; version: number; layoutId: string; scoring: ScoringRules; worlds: World[] }
```

**Erweiterungen für Phase 2**

```ts
interface PairStat {
  attempts: number;
  misses: number;
  latencyEma: number;                      // gleitende Übergangszeit in ms
}
type ErrorKind = 'swap' | 'mirror' | 'neighbor' | 'sameFinger' | 'other';

interface KeyStats extends Meta {
  profileId: Id;
  keys: Record<string, KeyStat>;
  pairs: Record<string, PairStat>;         // Schlüssel = zwei Zeichen, z.B. "ie"
  errorKinds: Record<ErrorKind, number>;
}

interface TextSegment {
  // ... wie oben, zusätzlich:
  difficulty: number;                      // beim Import berechnet
  pairs: string[];                         // enthaltene Buchstabenpaare
  frequency: number;                       // Häufigkeit des Wortes in der Quelle
}

interface TrainingTarget { kind: 'key' | 'pair'; value: string; streak: number }
interface TrainingLog extends Meta {
  profileId: Id;
  targets: TrainingTarget[];
  before: Record<string, number>;          // Fehlerquote je Ziel im Messlauf
  after: Record<string, number>;           // im Abschlusslauf
}
```

**Speicherorte**

| Daten | Speicher | Größenordnung |
| --- | --- | --- |
| Profile, Fortschritt | localStorage | wenige KB |
| Tastenstatistik, Sitzungsprotokoll (Ringpuffer, letzte 200) | IndexedDB | unter 1 MB |
| Textquellen und Segmente | IndexedDB, Index auf `[sourceId]` und `[kind, minLesson]` | je Buch einige MB |
| Kurs, Layouts, Wortliste, Sätze, Buchstabenpaare | statische JSON-Dateien, nach Welten aufgeteilt und nachgeladen | gesamt wenige 100 KB |

Im MVP laufen alle Repositories auf localStorage. IndexedDB kommt mit Statistik und Textimport dazu; nur die Adapter in `bootstrap.ts` ändern sich.

**Migrationen:** Beim Start prüft eine Migrationskette das Feld `schema` jedes Datensatzes und hebt ihn Schritt für Schritt an (`migrations[n]` wandelt Version n in n + 1). Vor jeder Migration entsteht automatisch ein JSON-Backup im Speicher, das bei Fehler zurückgespielt wird.

## 9. Persistenz, Fortschritt und Gerätewechsel

Der Browser-Speicher ist Primärspeicher und schreibt automatisch nach jeder Übung. Zaubercode, Link, QR-Code und JSON-Export decken Gerätewechsel und Backup ab, alles ohne Server.

**Lokale Absicherung**

- Nach dem ersten Fortschritt `navigator.storage.persist()` anfragen, damit der Browser die Daten bei Speicherknappheit nicht still entfernt.
- Safari ist der kritische Fall, auch auf dem Mac: Es löscht IndexedDB, localStorage und Service-Worker-Daten einer Seite, wenn sie sieben Safari-Nutzungstage lang nicht besucht wurde. Ausgenommen sind laut WebKit auf dem Home-Bildschirm installierte Web-Apps, also iPad und iPhone, vorerst nicht im Scope ([WebKit-Blog](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)). Gegenmittel auf dem Rechner: persist() anfragen und Zaubercode-Hinweis. Ob eine im Dock installierte Web-App auf dem Mac ebenfalls ausgenommen ist, vor Umsetzung prüfen.
- Nach jeder abgeschlossenen Welt erscheint ein Hinweis "Sichere deinen Fortschritt" mit Zaubercode.

**Zaubercode**

Der Zaubercode packt den Kernfortschritt in 16 Zeichen, die ein Kind abschreiben oder ein Elternteil fotografieren kann.

| Feld | Bits | Inhalt |
| --- | --- | --- |
| Formatversion | 4 | Codeformat (0 bis 15) |
| Kursversion | 4 | Kursstand, für das Mapping der Lektionen |
| Sterne | 64 | 32 Lektionsplätze à 2 Bit (0 bis 3 Sterne), Position = Lektionsindex; 29 belegt (Welten 1 bis 6 und Enter), mit Welt 7 alle 32 |
| Prüfsumme | 8 | CRC-8 über alle vorigen Bits |
| Summe | 80 | 16 Zeichen Base32 |

- Alphabet: Crockford-Base32 (ohne I, L, O, U). Die Eingabe ist tolerant: Kleinbuchstaben erlaubt, O wird als 0 gelesen, I und L als 1, Bindestriche und Leerzeichen werden ignoriert.
- Anzeige in Vierergruppen: `K7FM-QX2P-9TRA-B4HD`.
- Die Prüfsumme erkennt jeden einzelnen falschen Buchstaben und sehr wahrscheinlich Vertauschungen. Dann kommt eine freundliche Meldung statt eines falschen Fortschritts.
- Freischaltungen werden aus den Sternen abgeleitet und brauchen kein eigenes Feld.
- Name, Avatar und Tastenstatistik stehen nicht im Code. Auf dem neuen Gerät gibt man Namen und Avatar neu ein, die Statistik baut sich nach wenigen Übungen wieder auf.
- Bei mehr als 32 Lektionen: neue Formatversion mit längerem Code, alte Codes bleiben lesbar.

**Link als Spielstand**

- Format: `https://<domain>/#p=K7FMQX2P9TRAB4HD`. Der Teil nach `#` wird vom Browser nie an einen Server geschickt.
- Beim Öffnen: Dialog "Fortschritt übernehmen: als neues Profil oder in Profil X zusammenführen". Danach entfernt `history.replaceState` den Code aus der Adresszeile.
- Der Dialog "Fortschritt sichern" zeigt den Link zum Kopieren und als Lesezeichen.

**QR-Code**

- Derselbe Link als QR-Code über den Port `QrEncoder` (qrcode-generator, Fehlerkorrektur M). Die UI zeichnet die Modulmatrix selbst als SVG.
- Druckbare Fortschrittskarte (umgesetzt): Name, Avatar, Sterne und geschaffte Lektionen je Welt, Zaubercode, Link und QR-Code auf einer Seite (Druck-CSS). Erreichbar über "Fortschritt sichern", dann "Karte drucken".

**JSON-Export und Import**

- Datei `tippdichfit-<name>-<datum>.json` (bei mehreren Profilen `alle`) mit allen Profilen samt Tombstones, Fortschritt mit Spielständen und Tastenstatistik. Ein Sitzungsprotokoll gibt es noch nicht.
- Kopf: `{ "format": "tippdichfit-export", "schema": 1, "exportedAt": …, "courseId", "courseVersion" }`. Beim Import prüft ein eigener Prüfer im Kern (`parseBackup`) jeden Datensatz; kaputte Einträge werden übersprungen und gezählt, ein neueres Schema wird abgelehnt. Danach laufen die Merge-Regeln (`mergeBackup`).
- Textquellen nur als Metadaten; Option "Eigene Texte mitnehmen" legt die Segmente bei. Ohne Segmente wird eine Quelle auf dem neuen Gerät nicht angelegt.
- Speichern und Einlesen im Elternbereich; Einlesen geht auch auf dem Profilbildschirm, damit ein neues Gerät kein leeres Profil braucht.

**Ganzer Spielstand im Link** (`#s=...`)

- Inhalt: Profil (ID, Name, Begleiter, Einstellungen), je Lektion Sterne, Bestwerte, Versuche und Wiederholungsplan, Spielstände, Tastenstatistik gerundet: je Taste Anschläge und Fehler logarithmisch, Fehlerquote über die Wurzel, Reaktionszeit logarithmisch; die 40 wichtigsten Buchstabenpaare (erst die schwachen, dann die meistgeübten), Fehlerarten, Trainingsserien. Es fallen weg: Verwechslungen, seltene Paare, Nachkommastellen.
- Bitweise gepackt (`domain/codec/full-state.ts`), Base64 für Adressen, CRC-8. Die Statistik verweist auf die Zeichen des Layouts, nach Codepunkt sortiert; eine Prüfsumme dieser Liste steht im Link.
- Länge: rund 430 Zeichen nach Welt 1, 610 nach Welt 3, 880 nach dem ganzen Kurs. Das passt in Mail, Messenger und QR-Code. Die Schwächen, die das Fit-Training daraus berechnet, bleiben fast gleich (Test: mindestens 6 der 8 größten).
- Beim Öffnen fragt die App mit Name, Sternen und Stand nach. "Übernehmen" legt das Profil mit derselben ID an oder führt es mit dem vorhandenen zusammen: Sterne und Bestwerte mit dem Maximum, Profil und Statistik nach Zeitstempel. Danach entfernt `history.replaceState` den Code aus der Adresse.
- Ein Formular mit POST aus der Mail geht nicht: Die Seite ist statisch und kann POST-Daten nicht lesen, und viele Mailprogramme blockieren Formulare. Der Teil hinter `#` geht nie an den Server.

**Teilen**

- Knopf "Teilen" auf der Karte und auf dem Ergebnis einer Lektion (ab einem Stern).
- Erzählen: Text mit Sternen, Lektionen und Tempo-Tier, ohne Namen, mit Link zur Startseite. Wege: Teilen-Menü des Systems (Web Share API, wo vorhanden), Text kopieren, WhatsApp (`wa.me`), E-Mail (`mailto:`). Keine fremden Skripte.
- Ganzen Spielstand schicken: "Für E-Mail kopieren" legt HTML mit einem Knopf und denselben Inhalt als Text in die Zwischenablage; eingefügt ins Mailprogramm bleibt der Knopf. Dazu "Per E-Mail" (`mailto:` mit Link), "Link kopieren", das Teilen-Menü und ein QR-Code.
- Die Fortschrittskarte zeigt einen zweiten, größeren QR-Code mit dem ganzen Spielstand.

**Merge-Regeln** (gleich für Code, Link, JSON und später Sync)

| Daten | Regel |
| --- | --- |
| Sterne, Bestwerte je Lektion | Maximum |
| Versuche je Lektion | Maximum (verhindert Doppelzählung bei wiederholtem Import) |
| Tastenstatistik | neuerer Datensatz gewinnt (`updatedAt`) |
| Sitzungsprotokoll | Vereinigung über `id` |
| Profil-Einstellungen | neuerer Datensatz gewinnt |
| gelöschte Datensätze | Tombstone gewinnt, wenn jünger als die letzte Änderung |

Alle Regeln sind idempotent und reihenfolgeunabhängig: Derselbe Import zweimal ergibt dasselbe Ergebnis. Genau diese Eigenschaft braucht später auch eine Synchronisation.

## 10. Backend-Fähigkeit

Ein Backend lässt sich später als zusätzlicher Adapter ergänzen, ohne Fachkern oder UI umzubauen. Die Voraussetzungen kosten heute fast nichts und sind ab dem MVP Pflicht.

**Heute schon umgesetzt**

- IDs als ULID im Client erzeugt; kein Server muss IDs vergeben.
- Jeder Datensatz trägt `updatedAt`, `deviceId`, `schema` und ggf. `deletedAt`.
- Löschen setzt einen Tombstone, damit eine Löschung später auf andere Geräte übertragbar ist.
- Merge-Regeln sind idempotent und reihenfolgeunabhängig (Abschnitt 9).
- Alle Repository-Methoden sind asynchron, auch über localStorage. Ein Remote-Adapter passt ohne Signaturänderung.
- Netzwerkzugriffe laufen ausschließlich über Ports (`UrlFetcher`), nie direkt aus Kern oder UI.
- Die Domain-Typen sind zugleich das Austauschformat (DTOs) und versioniert. Eine OpenAPI-Beschreibung lässt sich später daraus ableiten.

**Mögliche Backend-Funktionen**

| Funktion | Nutzen | Ansatz | Berührter Port |
| --- | --- | --- | --- |
| Abrufdienst für Weblinks | beliebige Webseiten statt nur CORS-fähiger | Serverless-Funktion, die eine Seite abruft und nur den extrahierten Text zurückgibt | `UrlFetcher` (neuer `ProxyFetcher`) |
| Sync ohne Konto | Fortschritt automatisch auf mehreren Geräten | Sync-Code als Schlüssel; der Server speichert nur einen im Browser verschlüsselten Datenblock | neuer `SyncService` über den Repositories |
| Kuratierte Textsammlungen | geprüfte Kindertexte zum Auswählen | oft reicht eine statische JSON-Datei, also kein Backend | `TextLibraryRepository` |
| Klassenmodus | Lehrkraft sieht Fortschritt der Klasse | Konten und Rollen, Datenschutzprüfung und Verträge mit Schulen | neue Ports |

**Sync nach dem Local-first-Prinzip**

1. Lokal bleibt die Quelle der Wahrheit; die App funktioniert jederzeit offline.
2. Der `SyncService` sammelt alle Datensätze mit `updatedAt` nach dem letzten Sync-Zeitpunkt.
3. Er verschlüsselt sie mit einem aus dem Sync-Code abgeleiteten Schlüssel (Web Crypto API) und lädt sie hoch.
4. Er holt fremde Änderungen, entschlüsselt und führt sie mit denselben Merge-Regeln wie beim Import zusammen.

Der Server sieht dabei nur verschlüsselte Daten. Sobald dennoch personenbezogene Daten von Kindern auf einem Server landen, ist eine rechtliche Prüfung nötig (DSGVO, insbesondere Einwilligung bei Kindern).

**Umschalten per Konfiguration:** `bootstrap.ts` liest eine Build-Variable (z.B. `VITE_BACKEND_URL`). Ist sie leer, bleibt alles lokal. Ist sie gesetzt, werden `ProxyFetcher` und `SyncService` zusätzlich verdrahtet.

## 11. UI und UX für Kinder

Die Oberfläche zeigt eine Aufgabe pro Bildschirm, große Schrift und eine Tastatur mit Fingerfarben; Rückmeldung kommt über Sterne und Tiere statt über Zahlen.

**Screens**

| Screen | Inhalt |
| --- | --- |
| Profilwahl | Avatare der Profile, "Neues Profil" mit Wahl des Begleiters, "Fortschritt laden" (Zaubercode oder QR) |
| Weltkarte | Welten als Stationen, Lektionen als Punkte mit Sternen, nächste Lektion hervorgehoben, Knöpfe für Fit-Training, Spiele und Aufwärmen |
| Übung | Textzeile, virtuelle Tastatur, Hände, Fortschrittsbalken |
| Ergebnis | Sterne, Tempo-Tier, Genauigkeit, schwächste Taste, "Nochmal" und "Weiter" |
| Statistik | Tastatur als Farbkarte der Fehler je Taste, Tempoverlauf |
| Elternbereich | Textquellen, Zaubercode, QR, Fortschrittskarte, Export, Einstellungen; gesichert durch Rechenaufgabe |

**Übungsbildschirm**

- Textzeile: aktuelles Zeichen groß und unterstrichen, getippte Zeichen grün, Fehler rot markiert. Die Zeile läuft seitlich weiter statt umzubrechen, damit der Blick an einer Stelle bleibt.
- Virtuelle Tastatur als SVG, gerendert aus der Layout-Datei: jede Taste in der Farbe ihres Fingers, die nächste Taste pulsiert, Tastmarken auf F und J sichtbar.
- Handgrafik unter der Tastatur, der nächste Finger leuchtet. Nach einigen Welten blendet sich die Hilfe schrittweise aus, damit Kinder nicht auf den Bildschirm statt auf die Hand schauen lernen.
- Schrift mit klar unterscheidbaren Zeichen (l, I, 1 sowie 0, O), z.B. Atkinson Hyperlegible oder Andika (beide SIL Open Font License), selbst gehostet.
- In frühen Welten läuft keine sichtbare Uhr, um Zeitdruck zu vermeiden.

**Tempo als Tier** (Anschläge pro Minute, Werte in der Kursdatei justierbar)

| Tier | Bereich |
| --- | --- |
| Schnecke | unter 40 |
| Schildkröte | 40 bis 79 |
| Hase | 80 bis 119 |
| Pferd | 120 bis 179 |
| Gepard | ab 180 |

**Motivation**

- Sterne je Lektion, Abzeichen je Welt, ein Begleiter mit kurzen, wechselnden Kommentaren.
- Tagesserie ohne Druck: ein Pausentag pro Woche zählt nicht als Abbruch, keine Verlustmeldungen.
- Geister-Rennen (später): Das Kind tippt gegen die eigene Bestleistung, die als Geist mitläuft.
- Pausenhinweis nach 15 Minuten am Stück.

**Aussehen und Begleiter**

| Aussehen | `data-theme` | Begleiter | Besonderheit |
| --- | --- | --- | --- |
| Waldlichtung | `forest` (Standard) | Flinn, Fuchs | Tastatur als Holzbrett, Flinn schaut über die Kante |
| Korallenriff | `ocean` | Okti, Krake | Tasten als Kiesel, Oktis Arme halten die Tastatur |
| Sternennacht | `night` | Uli, Eule | dunkel für den Abend, Uli sitzt auf einem Ast |

- Die Wahl der Welt ist der erste Schritt beim Anlegen des Profils, die ganze Seite zeigt sie sofort als Vorschau; auf der Karte lässt er sich über "Begleiter" wechseln. Gespeichert in `Profile.settings.theme`.
- Technisch: `<html data-theme="…">` folgt dem aktiven Profil. Theme-CSS und Grafiken liegen unter `src/ui/theme` und `src/ui/assets`; Komponenten bleiben unverändert und greifen über ihre Klassen.
- Tippzeile: Der Schalter "Markierung" im Kopf der Übung blendet die Hervorhebung des aktuellen Buchstabens aus. Dann ist nur das Getippte grau, der Rest in Textfarbe, ohne Rahmen oder Unterstreichung; bei einem Fehler wackelt der Buchstabe und wird rot. Gilt je Profil, auch im Wettlauf. Gespeichert in `Profile.settings.highlightCurrent`, fehlt = an.
- Mitlaufen: Der Schalter "Mitlaufen" im Kopf der Übung schaltet zwischen mitlaufender und fester Tippzeile. Fest heißt: Der Text wird an Wortgrenzen umbrochen, höchstens 30 Zeichen je Zeile (`LINE_WIDTH`, `src/domain/text/lines.ts`). Getippt wird von links nach rechts; nach dem letzten Zeichen springt die Zeile zur nächsten. Ist Enter Teil des Vokabulars (`\n` in den `newKeys` bis zur aktuellen Lektion), steht am Zeilenende Enter statt Leerzeichen; der Text der Engine wird dazu beim Start jeder Übung umgeschrieben, ein Umschalten wirkt also ab der nächsten Übung. Die Enter-Taste im Layout erzeugt dazu `\n` (rechter kleiner Finger). Seit der Enter-Lektion (Abschnitt 4) setzen auch die Generatoren Enter, nur an Wort- und Satzgrenzen. Gilt je Profil, auch im Wettlauf (dort ohne Enter). Gespeichert in `Profile.settings.scrollLine`, fehlt = an.
- Begleiter in drei Stimmungen: normal, jubelt (Erfolg), hoppla (null Sterne, aufmunternd). Tempo-Tiere erscheinen als Abzeichen.
- Übungstext und Tasten bleiben in Atkinson Hyperlegible; Fingerfarben behalten in jedem Aussehen ihre Farbfamilie. `design/tools/check-contrast.mjs` prüft alle Aussehen (Text mindestens 7:1).
- Spielmodi Ballwechsel, Tier-Kapelle und Wettlauf nutzen das Design (`src/ui/theme/games`), Regeln in Abschnitt 5 (Spielmodi).

**Barrierefreiheit**

- Kontraste nach WCAG 2.2 Stufe AA, Fingerfarben zusätzlich mit Symbolen unterscheidbar (Farbsehschwäche).
- `prefers-reduced-motion` respektieren: kein Pulsieren, keine Animationen.
- Ton abschaltbar, Schriftgröße skalierbar, alternative Schrift für Leseschwierigkeiten.
- Komplette Bedienung per Tastatur, sinnvolle Fokusreihenfolge.

**Erwachsenenmodus:** neutrales Design, Einstufungstest, Flussmodus mit Backspace, Anzeige in Wörtern pro Minute, Welt 7 standardmäßig aktiv.

## 12. Projektstruktur

Die Verzeichnisse spiegeln die Schichten aus Abschnitt 2 eins zu eins; jeder Adapter hat einen eigenen Ordner und kann ohne Seiteneffekte gelöscht oder ersetzt werden.

```text
tippdichfit/
  content/                      statische Inhalte, versioniert
    layouts/de-qwertz.json
    layouts/de-qwertz-mac.json
    courses/de-kids.json
    corpus/words.de.json        Wortliste mit Häufigkeit
    corpus/sentences.de.json    eigene und gemeinfreie Sätze
    corpus/blocklist.de.json
  scripts/                      Build-Skripte: Korpus aufbereiten, Buchstabenpaare zählen, minLesson berechnen
  public/                       Fonts, Icons, Manifest
  impressum.html                Impressum, eigene Seite ohne JavaScript
  datenschutz.html              Datenschutzerklärung, eigene Seite ohne JavaScript
  src/
    domain/
      course/                   Kurs-, Lektions-, Layout-Typen, Freischaltlogik
      engine/                   Tipp-Zustandsmaschine, Metriken
      scoring/                  Sterne, Tempo-Stufen
      generation/               Generatoren, Gewichtung, Markov-Kette
      games/                    Spielmodi: Takt-Spiele, Wettlauf, Tempo-Regeln, Spielstände
      text/                     Normalisierung, Segmentierung, minLesson, Sperrliste, Zeilenumbruch
      progress/                 Fortschritt, Merge-Regeln, Leitner-Plan
      codec/                    Zaubercode: Bitpacking, Crockford-Base32, CRC-8
      backup/                   JSON-Sicherung: Format, Prüfung, Merge
    ports/                      Interfaces aller Ports
    application/
      use-cases/                StartLesson, ProcessKeystroke, FinishLesson,
                                ImportTextSource, ExportProgress, ApplyProgressCode
      facade.ts                 AppFacade für die UI
      store.ts                  framework-neutraler Store<T>
    adapters/
      storage-local/            localStorage-Repositories
      storage-idb/              IndexedDB-Repositories (idb)
      extract-text/             TXT, eingefügter Text
      extract-pdf/              pdf.js
      extract-epub/             fflate + XHTML-Tokenizer, im Import-Worker
      extract-web/              später, mit Abrufdienst
      fetch/                    MediaWikiFetcher (Allowlist wie CSP)
      worker-bridge/            Extraktion im Worker hinter TextExtractor
      input/                    DOM-Tastenereignisse -> KeyStroke
      audio/                    Web Audio
      qr/                       QR-Bibliothek
      random/                   sfc32
    ui/
      screens/                  Profilwahl, Weltkarte, Übung, Ergebnis, Statistik, Elternbereich
      components/               Tastatur, Hände, Textzeile, Sterne, Tempo-Tier
      binding/                  Store -> Preact (useStore)
      theme/                    Tokens, gemeinsame Haut, Aussehen (forest, ocean, night), Spiel-CSS
      assets/                   Begleiter, Tempo-Tiere, Deko, Schrift Grandstander
      i18n/de.json
    legal/                      CSS der Rechtsseiten
    workers/import.worker.ts
    bootstrap.ts                Composition Root
    main.ts
  tests/
    unit/                       Domain und Use Cases
    property/                   fast-check
    contract/                   gemeinsame Testsuite für jeden Repository-Adapter
    fixtures/                   Beispiel-PDF, -EPUB, -HTML mit erwartetem Text
    e2e/                        Playwright
  .dependency-cruiser.cjs       Schichtregeln
  vite.config.ts
  tsconfig.json
```

## 13. Qualität, Sicherheit und Tooling

Der Fachkern wird fast vollständig per Unit- und Property-Tests abgesichert; Contract-Tests machen den Austausch von Adaptern sicher, E2E-Tests in drei Browser-Engines decken die Eingabe ab.

**Tests**

| Ebene | Werkzeug | Schwerpunkt |
| --- | --- | --- |
| Unit | Vitest | Engine-Reducer, Bewertung, Zaubercode, Merge-Regeln, Normalisierung, Freischaltung |
| Property-based | fast-check | Generatoren liefern nur erlaubte Zeichen; Zaubercode encode und decode verlustfrei; Merge idempotent und reihenfolgeunabhängig |
| Contract | Vitest | eine gemeinsame Testsuite, die jeder Repository- und Extractor-Adapter bestehen muss. Das ist die Absicherung für jeden Technologiewechsel. |
| Golden Files | Vitest | Beispiel-PDF und -EPUB (tests/fixtures, erzeugt mit scripts/make-fixtures.py) ergeben exakt den erwarteten Text; MediaWiki-HTML als Unit-Test |
| E2E | Playwright (Chromium, Firefox, WebKit) | Lektion durchtippen, Fehler, Umlaute, tote Tasten, Zaubercode, Import |

**Architekturregeln im CI** (dependency-cruiser)

- `domain` importiert nur `domain`.
- `application` importiert nur `domain` und `ports`.
- `ui` importiert nie aus `adapters`.
- Externe Pakete nur in `adapters`, `ui` (UI-Framework) und `bootstrap.ts`.

**Sicherheit**

- Fremdinhalte aus EPUB, PDF und Web werden nur als Text verarbeitet, nie als HTML eingefügt. Der XHTML-Tokenizer erzeugt nur Text, ohne DOM und ohne Skripte.
- Content Security Policy: `default-src 'self'`, keine Inline-Skripte, Fonts und Bibliotheken selbst gehostet. `connect-src` erlaubt nur die MediaWiki-Hosts aus Abschnitt 7 (umgesetzt); freie Weblinks erst mit Abrufdienst.
- EPUB und Segmentierung laufen im Import-Worker mit Zeitlimit und Abbruch; ein hängender Worker wird beendet und beim nächsten Import neu gestartet. PDF parst pdf.js in seinem eigenen Worker. Ein hängender Import blockiert nie die Oberfläche.
- Limits gegen ZIP-Bomben: EPUB entpackt nur Text-Dateien bis 40 MB, Dateien mit einem Kompressionsverhältnis über 100 werden abgelehnt.
- Keine Drittanbieter-Skripte, kein Tracking, keine externen Fonts.

**Performance-Budget**

- Start-Bundle höchstens 100 KB gzip ohne Inhalte; pdf.js und QR nur per `import()`.
- Anschlagverarbeitung inklusive Darstellung unter 16 ms.
- Kursinhalte und Korpus je Welt als eigene Datei, nachgeladen und vom Service Worker gecacht.

**Tooling und Auslieferung**

- TypeScript strict, ESLint, Prettier.
- Repo mikadobrain/tipp-fit; GitHub Actions prüft Lint, Typecheck, Format, Architektur, Tests und Build. Deployment über die Git-Integration von Cloudflare Pages (Build npm run build, Ausgabe dist). Lokal testen mit Docker Compose (dev, check, preview).
- Lighthouse-Prüfung im CI für PWA, Barrierefreiheit und Performance.
- Impressum und Datenschutz liegen als eigene Seiten ohne JavaScript neben der App (zusätzliche Vite-Einstiege `impressum.html` und `datenschutz.html`). Die Fußzeile jeder Ansicht verlinkt sie, der Service Worker leitet sie nicht auf die App um.
- Semantische Versionen für App, Kurs und Datenformat getrennt.

## 14. Umsetzungsphasen

Die Umsetzung läuft in fünf Ausbaustufen. Jede ist für sich nutzbar; Prüfpunkte stehen dort, wo das Risiko liegt. Im Dezember 2026 wurden die Spielmodi vorgezogen; Phase 4 (eigene Textquellen und Sicherung) folgte gleich danach. Der Prüfpunkt Gerätewechsel und Safari steht noch aus.

```mermaid
flowchart TB
  P1["Phase 1: Spielbarer Kern (MVP), fertig - Welten 1 und 2, Tipp-Engine, Profile, Zaubercode"]
  G1{{"Gate: Praxistest mit Kindern, Schwellen kalibriert (bestanden)"}}
  P2["Phase 2: Kompletter Kurs, adaptives Training, Design, fertig - Welten 3 bis 6, Tasten- und Paarstatistik, Fit-Training, Selektor, eigene Texte, PWA, drei Welten"]
  P3["Phase 3: Spielmodi (vorgezogen), fertig - Ballwechsel, Tier-Kapelle, Wettlauf, Tempo je Spiel und Profil; Enter-Lektion"]
  G2{{"Gate: Fortschritt übersteht Gerätewechsel, Safari-Test auf dem Mac (offen)"}}
  P4["Phase 4: Eigene Textquellen und Sicherung, fertig - PDF, EPUB, MediaWiki, Fortschrittskarte mit QR-Code, JSON-Export und -Import"]
  G3{{"Gate: Golden-File-Tests grün, Import blockiert nie die Oberfläche (bestanden)"}}
  P5["Phase 5: Ausbau (optional) - Statistik im Code, Welt 7, weitere Layouts, Tablets, Backend bei Bedarf"]
  P1 --> G1 --> P2 --> P3 --> G2 --> P4 --> G3 --> P5
```

Phase 1 ist bewusst klein: Sie beweist Engine, Kursaufbau und Architektur, bevor Import und Backend Komplexität bringen.

**Umsetzungsstand**

| Phase | Stand | Ort |
| --- | --- | --- |
| 1 Spielbarer Kern | umgesetzt | `main` |
| Prüfpunkt Praxistest mit Kindern | bestanden (Dezember 2026) | - |
| 2 Kurs und adaptives Training | umgesetzt: Welten 3 bis 6, Tasten- und Paarstatistik mit Fehlerarten (IndexedDB), didaktischer Selektor, Fit-Training, Aufwärmen, Wiederholungsplan, Statistik-Seite, eigene Texte (Einfügen, TXT), Offline-Betrieb (PWA), Lizenzdatei im Build | `main` |
| 2 Design | eingebunden: drei Welten mit Begleiter, Wahl als erster Schritt beim Anlegen, Stimmungen, Tempo-Abzeichen | `main`, Quelle Branch `design/themes-und-spiele` |
| 3 Spielmodi | umgesetzt: Ballwechsel, Tier-Kapelle, Wettlauf mit Tempo je Spiel und Profil | `main` |
| Enter und Spieltempo | umgesetzt: Enter-Lektion in Welt 3, Lektionen nach Rang, Spieltempo mit Start nach Lektionstempo, Schnellstart und wachsender Schrittweite | `main` |
| Live-Betrieb | Cloudflare Pages mit Git-Anbindung, Produktion aus `main` | tipp-fit.pages.dev |
| Prüfpunkt Gerätewechsel, Safari | später | - |
| 4 Eigene Textquellen und Sicherung | umgesetzt: PDF (pdf.js, erst bei Bedarf geladen), EPUB und Segmentierung im Import-Worker, Wiki-Links über die MediaWiki-API mit Allowlist in der CSP, TXT und Markdown, Fortschrittskarte mit QR-Code, JSON-Sicherung mit Merge (Elternbereich und Profilbildschirm) | `main` |
| Teilen | umgesetzt: öffentlicher Post ohne Namen, ganzer Spielstand mit Statistik im Link (#s=, unter 1000 Zeichen), HTML für E-Mail über die Zwischenablage, QR-Code im Dialog und auf der Karte | Branch teilen |
| Prüfpunkt Golden Files, Import ohne Ruckeln | bestanden (Dezember 2026): Beispiel-PDF und -EPUB ergeben exakt den erwarteten Text, Import läuft im Worker mit Zeitlimit | - |
| 5 Ausbau | später | - |
| Diktat- und Rechtschreibmodus | Idee, nicht eingeplant (Abschnitt 16) | - |

## 15. Risiken und offene Fragen

Die größten Risiken liegen bei Weblinks (CORS), beim Speicherverlust auf dem iPad und bei Tastatur-Unterschieden zwischen Betriebssystemen; für alle gibt es eine Gegenmaßnahme im Konzept.

| Risiko | Auswirkung | Gegenmaßnahme |
| --- | --- | --- |
| CORS blockiert die meisten Weblinks | viele Seiten nicht importierbar | MediaWiki-Fetcher, Einfügen als Fallback, später eigener Abrufdienst |
| Safari löscht Daten nach sieben Nutzungstagen ohne Besuch | Fortschritt in Safari weg, auch auf dem Mac | persist() anfragen, Zaubercode-Hinweis nach jeder Welt, Dock-Web-App auf dem Mac prüfen |
| Sonderzeichen liegen auf Mac und Windows unterschiedlich | falsche Anleitung in Welt 7 | zwei Layout-Dateien, Auswahl beim Onboarding (entschieden) |
| Tote Tasten und Komposition verhalten sich je Browser anders | falsch gewertete Anschläge | Input-Adapter mit E2E-Tests in drei Engines |
| Gescannte PDFs ohne Textebene | Import liefert nichts | klare Fehlermeldung (entschieden), z.B. "In dieser PDF steckt kein Text, nur Bilder"; OCR (z.B. tesseract.js) später als eigener Extractor-Adapter |
| Unpassende Inhalte aus eigenen Quellen | Kinderschutz | einfacher Elternbereich genügt, Risiko gering, da Eltern die Quellen wählen; Sperrliste optional mit niedriger Priorität |
| Rechte am eingebauten Korpus (von uns mitgelieferte Wörter und Sätze, nicht Nutzertexte) | rechtliches Risiko bei Veröffentlichung | nur gemeinfreie Texte (entschieden) |
| Kursänderung macht Zaubercodes ungültig | Kinder verlieren Fortschritt | stabile Lektionsindizes, Kursversion im Code, Mapping-Tabelle |
| Content Security Policy gegen freie Weblinks | Sicherheit oder Funktion leidet | Allowlist bis zum Abrufdienst (Abschnitt 13) |

**Offene Fragen**

- [x] Altersspanne der Zielgruppe festlegen (Annahme: 8 bis 12 Jahre).
- [x] Nur Deutsch QWERTZ im ersten Wurf oder auch Schweiz und US?
- [x] Thema **der** Welten, Maskottchen, Gestaltung: drei Aussehen mit je einem Begleiter, Wahl im Profil (umgesetzt, Abschnitt 11).
- [x] Herkunft von Wortliste und Sätzen: gemeinfreie Quellen (entschieden).
- [x] Standardanteil eigener Texte: 70 % (entschieden).
- [x] Zieltempi und Sternschwellen mit Kindern im Praxistest kalibrieren.
- [x] Einstufungstest auch für Kinder anbieten?
- [x] Domain und Hosting: Hosting auf Cloudflare Pages (entschieden), Domain offen.
- [x] Lizenzen der Bibliotheken: geprüft, alle frei (Abschnitt 3).

**Quellen**

- [WebKit-Blog: Full Third-Party Cookie Blocking and More](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) (Sieben-Tage-Regel, Ausnahme für Home-Bildschirm-Apps)
- [MediaWiki: API:Cross-site requests](https://www.mediawiki.org/wiki/API:Cross-site_requests) (anonyme CORS-Abrufe mit `origin=*`)

## 16. Ausblick: Diktat- und Rechtschreibmodus

Idee für die Zeit nach dem Kurs (Stand Dezember 2026, nicht eingeplant): Wer alle Tasten kann, trainiert Tempo und Präzision im Diktat. Die App liest Sätze vor, das Kind tippt sie ohne Vorlage, und die App trainiert gezielt die persönlichen Rechtschreibschwächen. Alles bleibt im Frontend; die Architektur aus Abschnitt 2 trägt das ohne Umbau des Kerns.

**Ablauf einer Diktatrunde**

1. Die App wählt einen Text (ein oder mehrere Sätze) passend zu Altersstufe und Schwächen und liest den ersten Satz vor.
2. Das Kind tippt frei, ohne sichtbaren Zieltext. Anders als in Lektionen blockiert ein Fehler nie: Jeder Anschlag wird angenommen, auch falsche, und es gibt während des Tippens keine Fehlermarkierung. Korrigieren mit Rücktaste ist erlaubt, Wiederholen und langsameres Tempo jederzeit.
3. Geprüft wird nach jedem abgeschlossenen Satz. Abgeschlossen ist ein Satz, wenn ein Satzzeichen am Satzende getippt ist (Punkt, Ausrufezeichen oder Fragezeichen) oder wenn an einer Wortgrenze (Leerzeichen, Enter) das letzte Wort des Zielsatzes erreicht ist, auch ohne Satzzeichen. Die App prüft dazu an jeder Wortgrenze, ob sie dort ein Satzzeichen erwartet hätte. Ein fehlendes oder falsches Satzzeichen (z.B. Punkt statt Fragezeichen) zählt als Fehler der Kategorie Satzende.
4. Die App vergleicht den Satz wortweise und zeigt die Korrektur mit einem kurzen Merksatz, z.B. "dass: lässt sich nicht durch 'dieses' oder 'welches' ersetzen". Danach liest sie den nächsten Satz vor.
5. Das Ergebnis jedes Satzes fließt in die Rechtschreibstatistik.

Damit ein Punkt immer ein Satzende ist, enthalten Diktatsätze keine Abkürzungen mit Punkt (z.B., usw.) und keine Ordnungszahlen.

Der Diktatmodus läuft getrennt vom Tempotraining und ohne Zeitdruck. Beides zusammen erzeugt mehr Fehler und verfälscht beide Statistiken.

**Audio**

Die App erzeugt das Audio immer zur Laufzeit über die Sprachausgabe des Betriebssystems (Web Speech API, `speechSynthesis`, deutsche Stimme, Tempo einstellbar). Es gibt keine vorproduzierten Audiodateien und keinen TTS-Dienst; es gehen keine Daten an Server. Die Qualität reicht für den Anfang, auch wenn sie je Betriebssystem schwankt. Bietet das Gerät keine deutsche Stimme an, zeigt die App einen Hinweis und den Modus nicht an.

**Satzkorpus mit Rechtschreibkategorien**

- Eigene Sätze, keine Schulbuchtexte (Rechte). Vorproduktion mit KI erlaubt, jeder Satz wird von Hand geprüft.
- Jeder Satz trägt Altersstufe (Grundschule, Sek I), Kategorien und die Zielwörter, an denen geprüft wird.
- Kategorien im ersten Wurf: `das/dass`, `s/ss/ß`, Groß- und Kleinschreibung, Dehnungs-h, `ie/i`, Doppelkonsonant, `seid/seit`, `wider/wieder`, `end-/ent-`. Satzende (fehlendes oder falsches Satzzeichen) wird automatisch mitgeprüft. Kommasetzung später.
- Bewertet wird nach aktueller Rechtschreibung. `daß` zählt als Fehler der Kategorie `das/dass`.
- Ablage als statische JSON-Datei unter `content/`, wie der Kurs. Der eingebaute gemeinfreie Korpus aus Abschnitt 7 eignet sich nicht, weil ihm Kategorien und Zielwörter fehlen.

```ts
interface DictationSentence {
  id: string;                  // stabil, nie ändern
  text: string;                // ein Satz, endet mit . ! oder ?
  level: 'primary' | 'secondary';
  targets: Array<{ word: number; category: SpellingCategory; wrongForms: string[] }>;
}
```

**Fehlererkennung**

Die Tipp-Engine aus Abschnitt 6 vergleicht Anschlag für Anschlag gegen einen sichtbaren Zieltext. Im Diktat gibt es den nicht. Der Diktatmodus nutzt die Engine deshalb nicht, auch nicht im Modus \`flow\`, sondern einen eigenen Eingabepuffer ohne Zieltext und eine eigene, reine Funktion im Kern:

1. Eingabe und Zieltext wortweise ausrichten (Levenshtein auf Wortebene, dann Zeichenebene je Wortpaar).
2. Jede Abweichung einordnen:
   - Treffer in `wrongForms` eines Zielworts oder bekanntes Muster der Kategorie (`Strase` für `Straße`) → Rechtschreibfehler
   - Muster aus `classifyError` (Nachbartaste, Vertauscher, Spiegel, gleicher Finger) → Tippfehler, fließt in die Tastenstatistik
   - unklar → nur anzeigen, nicht werten
3. Diese Trennung ist Pflicht. Ohne sie wird die Schwächenstatistik unbrauchbar.

**Persönliche Schwächen**

- Neue Statistik `SpellingStats` je Profil: Treffer und Fehler je Kategorie und je Zielwort, mit `updatedAt` und Merge-Regeln wie in Abschnitt 9.
- Neuer Port `SpellingStatsRepository`, Adapter in IndexedDB.
- Auswahl gewichtet nach Schwäche: schwache Kategorien öfter, sichere seltener, aber nie ganz weg (Wiederholungsplan wie in Abschnitt 5).
- Ohne Backend hängt die Statistik am Gerät. Zaubercode und JSON-Export bekommen später einen Abschnitt dafür.

**Was der Code heute schon dafür beachtet**

- Zieltext-Quelle bleibt austauschbar: Lektion, Fit-Training oder später Diktat liefern Text an dieselbe Oberfläche.
- Eingabevergleich und Statistik bleiben eigene Module im Kern, nicht in der Engine oder UI.
- Statistik wird nach Merkmalen geführt (heute Tasten und Paare), damit Rechtschreibkategorien als weitere Merkmale dazukommen.

**Risiken**

| Risiko | Auswirkung | Gegenmaßnahme |
| --- | --- | --- |
| Tipp- und Rechtschreibfehler nicht sauber trennbar | falsche Schwächen, falsches Training | Zielwörter mit `wrongForms`, unklare Fälle nicht werten |
| Satzende ohne Satzzeichen falsch erkannt, weil das Kind ein Wort auslässt, einfügt oder das letzte Wort falsch schreibt | Prüfung zu früh oder zu spät | Ausrichtung auf Wortebene statt Wörter zählen; letztes Wort auch bei Schreibfehler erkennen (Ähnlichkeit); bei Unsicherheit kurz warten, eine Pause ohne Tippen beendet den Satz |
| Aufwand für Korpus und Prüfung | Modus startet mit zu wenigen Sätzen | klein beginnen (2 bis 3 Kategorien, je 50 Sätze), dann ausbauen |
| Stimmenqualität der Betriebssysteme schwankt | schlecht verständliche Diktate | Tempo einstellbar, Satz beliebig oft wiederholbar; vorproduzierte Audiodateien erst, wenn die Qualität nicht reicht |
