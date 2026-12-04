import { useMemo, useState } from 'preact/hooks';
import {
  MAX_FILE_BYTES,
  MAX_TEXT_CHARS,
  type AppFacade,
  type AppState,
  type BackupImportResult,
  type TextImportResult,
  type TextSource,
} from '../../application';

const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);

const ERRORS: Record<Exclude<TextImportResult, { ok: true }>['error'], string> = {
  empty: 'Der Text ist leer.',
  tooLarge: `Zu groß: höchstens ${mb(MAX_FILE_BYTES)} MB je Datei bzw. ${MAX_TEXT_CHARS.toLocaleString('de-DE')} Zeichen Text.`,
  nothingUsable: 'In diesem Text habe ich nichts gefunden, das sich zum Tippen eignet.',
  unsupported: 'Dieses Dateiformat kenne ich nicht. Möglich sind TXT, Markdown, PDF und EPUB.',
  encrypted: 'Die Datei ist geschützt (Kennwort oder Kopierschutz) und lässt sich nicht lesen.',
  noText:
    'In dieser Datei steckt kein Text, nur Bilder. Gescannte Seiten kann ich noch nicht lesen.',
  broken: 'Die Datei scheint kaputt zu sein.',
  timeout: 'Abgebrochen: Das Lesen hat zu lange gedauert.',
  notAllowed:
    'Diese Seite kann ich nicht direkt laden. Markiere den Text auf der Seite, kopiere ihn und füge ihn unten ein.',
  notFound: 'Diese Seite gibt es dort nicht.',
  network: 'Die Seite ließ sich nicht laden. Bist du mit dem Internet verbunden?',
};

const BACKUP_ERRORS: Record<Exclude<BackupImportResult, { ok: true }>['error'], string> = {
  json: 'Das ist keine gültige Sicherungsdatei.',
  format: 'Das ist keine Sicherung von tipp-fit.',
  schema:
    'Diese Sicherung stammt aus einer neueren Version von tipp-fit. Bitte die Seite neu laden.',
};

const KIND_LABEL: Record<TextSource['kind'], string> = {
  paste: 'eingefügt',
  txt: 'TXT',
  md: 'Markdown',
  pdf: 'PDF',
  epub: 'EPUB',
  web: 'Webseite',
};

/** Einfache Sperre für den Elternbereich (Konzept, Abschnitt 7): eine Rechenaufgabe. */
function ParentGate({ onPass, onCancel }: { onPass: () => void; onCancel: () => void }) {
  const [a, b] = useMemo(
    () => [6 + Math.floor(Math.random() * 7), 3 + Math.floor(Math.random() * 7)],
    [],
  );
  const [answer, setAnswer] = useState('');
  const [wrong, setWrong] = useState(false);
  return (
    <div class="card">
      <h2>Elternbereich</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (Number(answer) === a * b) onPass();
          else setWrong(true);
        }}
      >
        <label>
          Wie viel ist {a} mal {b}?
          <input
            inputMode="numeric"
            value={answer}
            autoFocus
            onInput={(e) => setAnswer((e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        {wrong && <p class="warn">Das stimmt nicht.</p>}
        <div class="actions">
          <button type="button" onClick={onCancel}>
            Zurück
          </button>
          <button class="primary" type="submit">
            Weiter
          </button>
        </div>
      </form>
    </div>
  );
}

function report(result: TextImportResult): string {
  if (!result.ok) return ERRORS[result.error];
  const base = `"${result.title}" gespeichert: ${result.words.toLocaleString('de-DE')} Wörter und ${result.sentences.toLocaleString('de-DE')} Sätze zum Üben.`;
  return result.truncated ? `${base} Das Buch war sehr lang, übernommen ist der erste Teil.` : base;
}

async function readFile(file: File) {
  return { name: file.name, type: file.type, bytes: await file.arrayBuffer() };
}

/** Datei im Browser speichern, ohne Server. */
function download(fileName: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Sources({ app, sources }: { app: AppFacade; sources: TextSource[] }) {
  if (sources.length === 0) return <p class="muted">Noch keine eigenen Texte.</p>;
  return (
    <table class="data">
      <thead>
        <tr>
          <th>Titel</th>
          <th>Art</th>
          <th>Wörter</th>
          <th>Sätze</th>
          <th>Aktiv</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {sources.map((s) => (
          <tr key={s.id}>
            <td>
              {s.title}
              {s.origin && s.kind === 'web' && <small class="origin muted">{s.origin}</small>}
            </td>
            <td>{KIND_LABEL[s.kind]}</td>
            <td>{s.wordCount}</td>
            <td>{s.sentenceCount}</td>
            <td>
              <input
                type="checkbox"
                checked={s.enabled}
                onChange={() => void app.toggleSource(s.id)}
                aria-label={`${s.title} aktiv`}
              />
            </td>
            <td>
              <button
                class="link"
                onClick={() => {
                  if (window.confirm(`"${s.title}" entfernen?`)) void app.removeSource(s.id);
                }}
              >
                entfernen
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AddText({ app }: { app: AppFacade }) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const run = async (label: string, work: () => Promise<TextImportResult>) => {
    setBusy(label);
    setMessage(null);
    const result = await work();
    setBusy(null);
    setMessage(report(result));
    return result;
  };

  const importFile = (file: File) =>
    run(`Lese "${file.name}" …`, async () => app.importFile(await readFile(file)));

  const urlOk = url.trim().length === 0 || app.supportsUrl(url);

  return (
    <section class="card add-text">
      <h2>Text hinzufügen</h2>

      <div
        class={`drop-zone ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer?.files[0];
          if (file && !busy) void importFile(file);
        }}
      >
        <p>Buch oder Text als Datei: PDF, EPUB, TXT oder Markdown. Hierher ziehen oder</p>
        <label class="file-button">
          Datei wählen
          <input
            type="file"
            accept=".txt,.md,.markdown,.pdf,.epub,text/plain,text/markdown,application/pdf,application/epub+zip"
            disabled={busy !== null}
            onChange={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              const file = input.files?.[0];
              input.value = '';
              if (file) void importFile(file);
            }}
          />
        </label>
        <p class="small muted">
          Die Datei bleibt auf diesem Gerät. Gespeichert werden nur die Wörter und Sätze daraus.
          Gescannte PDFs ohne Textebene und Bücher mit Kopierschutz gehen nicht.
        </p>
      </div>

      <form
        class="url-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim() && !busy) {
            void run('Lade die Seite …', () => app.importUrl(url)).then((r) => {
              if (r.ok) setUrl('');
            });
          }
        }}
      >
        <label>
          Link zu einer Wiki-Seite
          <input
            type="url"
            inputMode="url"
            placeholder="https://klexikon.zum.de/wiki/Fuchs"
            value={url}
            onInput={(e) => setUrl((e.currentTarget as HTMLInputElement).value)}
          />
        </label>
        <button type="submit" disabled={busy !== null || url.trim().length === 0 || !urlOk}>
          Laden
        </button>
      </form>
      <p class="small muted">
        Möglich sind Wikipedia, Wikisource, Wikibooks, Klexikon und MiniKlexikon. Dein Browser fragt
        die Seite dort direkt ab. Bei anderen Seiten: Text markieren, kopieren und unten einfügen.
      </p>
      {!urlOk && <p class="warn small">{ERRORS.notAllowed}</p>}

      <h3>Text einfügen</h3>
      <label>
        Titel
        <input
          value={title}
          maxLength={80}
          onInput={(e) => setTitle((e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <label>
        Text
        <textarea
          rows={6}
          value={text}
          onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
        />
      </label>
      <div class="actions">
        <button
          class="primary"
          disabled={busy !== null || text.trim().length === 0}
          onClick={() =>
            void run('Speichere …', () => app.importText(title, text)).then((r) => {
              if (r.ok) {
                setTitle('');
                setText('');
              }
            })
          }
        >
          Text speichern
        </button>
      </div>

      {busy && (
        <p role="status" class="small busy">
          {busy}{' '}
          <button class="link" onClick={() => app.cancelImport()}>
            Abbrechen
          </button>
        </p>
      )}
      {message && !busy && (
        <p role="status" class="small">
          {message}
        </p>
      )}
    </section>
  );
}

function Backup({ app }: { app: AppFacade }) {
  const [withTexts, setWithTexts] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    const file = await app.exportBackup(withTexts);
    setBusy(false);
    download(file.fileName, file.json);
    setMessage(`Gespeichert als ${file.fileName}.`);
  };

  const restore = async (file: File) => {
    setBusy(true);
    const result = await app.importBackup(await file.text());
    setBusy(false);
    if (!result.ok) {
      setMessage(BACKUP_ERRORS[result.error]);
      return;
    }
    const changed = result.profiles + result.progress + result.stats + result.sources;
    setMessage(
      changed === 0
        ? 'Alles schon auf dem neuesten Stand.'
        : `Übernommen: ${result.profiles} Profile, ${result.progress}× Fortschritt, ${result.stats}× Statistik, ${result.sources} Texte.` +
            (result.dropped > 0 ? ` ${result.dropped} beschädigte Einträge übersprungen.` : ''),
    );
  };

  return (
    <section class="card backup">
      <h2>Sicherung</h2>
      <p class="small muted">
        Eine Datei mit allen Profilen, Sternen, Spielständen und der Tastenstatistik. Damit zieht
        alles auf einen anderen Rechner um, ohne Server. Beim Einlesen wird zusammengeführt: Es geht
        nichts verloren, was hier schon ist.
      </p>
      <label class="check">
        <input
          type="checkbox"
          checked={withTexts}
          onChange={(e) => setWithTexts((e.currentTarget as HTMLInputElement).checked)}
        />{' '}
        Eigene Texte mitnehmen (Datei wird größer)
      </label>
      <div class="actions">
        <button class="primary" disabled={busy} onClick={() => void save()}>
          Sicherung speichern
        </button>
        <label class="file-button">
          Sicherung einlesen
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={(e) => {
              const input = e.currentTarget as HTMLInputElement;
              const file = input.files?.[0];
              input.value = '';
              if (file) void restore(file);
            }}
          />
        </label>
      </div>
      {message && (
        <p role="status" class="small">
          {message}
        </p>
      )}
    </section>
  );
}

export function TextsScreen({ app, state }: { app: AppFacade; state: AppState }) {
  const [unlocked, setUnlocked] = useState(false);

  if (!unlocked)
    return <ParentGate onPass={() => setUnlocked(true)} onCancel={() => app.showMap()} />;

  const sources = state.sources.filter((s) => s.deletedAt === undefined);

  return (
    <main class="screen texts">
      <header class="topbar">
        <button class="link" onClick={() => app.showMap()}>
          ← Karte
        </button>
        <h1>Elternbereich</h1>
      </header>

      <section class="card">
        <h2>Eigene Texte</h2>
        <p class="small muted">
          Texte bleiben auf diesem Gerät. Lektionen und Fit-Training wählen daraus passende Wörter
          und Sätze aus, sobald die nötigen Buchstaben gelernt sind.
        </p>
        <Sources app={app} sources={sources} />
      </section>

      <AddText app={app} />
      <Backup app={app} />
    </main>
  );
}
