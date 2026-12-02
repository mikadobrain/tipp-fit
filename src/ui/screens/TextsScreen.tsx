import { useMemo, useState } from 'preact/hooks';
import {
  MAX_TEXT_CHARS,
  type AppFacade,
  type AppState,
  type TextImportResult,
} from '../../application';

const ERRORS: Record<Exclude<TextImportResult, { ok: true }>['error'], string> = {
  empty: 'Der Text ist leer.',
  tooLarge: `Der Text ist zu lang (höchstens ${MAX_TEXT_CHARS.toLocaleString('de-DE')} Zeichen).`,
  nothingUsable: 'In diesem Text habe ich nichts gefunden, das sich zum Tippen eignet.',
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

export function TextsScreen({ app, state }: { app: AppFacade; state: AppState }) {
  const [unlocked, setUnlocked] = useState(false);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!unlocked)
    return <ParentGate onPass={() => setUnlocked(true)} onCancel={() => app.showMap()} />;

  const report = (result: TextImportResult) =>
    setMessage(
      result.ok
        ? `Gespeichert: ${result.words} Wörter und ${result.sentences} Sätze zum Üben.`
        : ERRORS[result.error],
    );

  const importPasted = async () => {
    setBusy(true);
    const result = await app.importText(title, text, 'paste');
    setBusy(false);
    report(result);
    if (result.ok) {
      setTitle('');
      setText('');
    }
  };

  const importFile = async (file: File) => {
    setBusy(true);
    const content = await file.text();
    const result = await app.importText(file.name.replace(/\.txt$/i, ''), content, 'txt');
    setBusy(false);
    report(result);
  };

  const sources = state.sources.filter((s) => s.deletedAt === undefined);

  return (
    <main class="screen texts">
      <header class="topbar">
        <button class="link" onClick={() => app.showMap()}>
          ← Karte
        </button>
      </header>

      <section class="card">
        <h2>Eigene Texte</h2>
        <p class="small muted">
          Texte bleiben auf diesem Gerät. Lektionen und Fit-Training wählen daraus passende Wörter
          und Sätze aus, sobald die nötigen Buchstaben gelernt sind.
        </p>
        {sources.length === 0 ? (
          <p class="muted">Noch keine eigenen Texte.</p>
        ) : (
          <table class="data">
            <thead>
              <tr>
                <th>Titel</th>
                <th>Wörter</th>
                <th>Sätze</th>
                <th>Aktiv</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sources.map((s) => (
                <tr key={s.id}>
                  <td>{s.title}</td>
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
        )}
      </section>

      <section class="card">
        <h2>Text einfügen</h2>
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
            rows={8}
            value={text}
            onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
          />
        </label>
        <div class="actions">
          <label class="file-button">
            TXT-Datei wählen
            <input
              type="file"
              accept=".txt,text/plain"
              onChange={(e) => {
                const file = (e.currentTarget as HTMLInputElement).files?.[0];
                if (file) void importFile(file);
              }}
            />
          </label>
          <button
            class="primary"
            disabled={busy || text.trim().length === 0}
            onClick={importPasted}
          >
            Text speichern
          </button>
        </div>
        {message && (
          <p role="status" class="small">
            {message}
          </p>
        )}
      </section>
    </main>
  );
}
