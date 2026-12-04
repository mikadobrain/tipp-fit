import { useEffect, useState } from 'preact/hooks';
import {
  DEFAULT_THEME,
  formatCode,
  type AppFacade,
  type AppState,
  type ImportResult,
  type PendingFullView,
  type ThemeId,
} from '../../application';
import { AVATARS } from '../avatars';
import { Mascot } from '../components/Mascot';
import { ThemePicker } from '../components/ThemePicker';

interface Props {
  app: AppFacade;
  state: AppState;
}

const ERROR_TEXT: Record<Exclude<ImportResult, { ok: true }>['error'], string> = {
  length: 'Der Code hat nicht die richtige Länge. Er besteht aus 16 Zeichen.',
  characters: 'Im Code steckt ein Zeichen, das es dort nicht gibt.',
  checksum: 'Da hat sich ein Tippfehler eingeschlichen. Bitte vergleiche den Code noch einmal.',
  version: 'Dieser Code stammt aus einer anderen Version und passt nicht.',
};

function NewProfileForm({
  submitLabel,
  onSubmit,
}: {
  submitLabel: string;
  onSubmit: (name: string, avatar: string, theme: ThemeId) => void;
}) {
  const [name, setName] = useState('');
  const [avatar, setAvatar] = useState(AVATARS[0] as string);
  const [theme, setTheme] = useState<ThemeId>(DEFAULT_THEME);

  // Vorschau: die ganze Seite zeigt sofort die gewählte Welt.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.dataset.theme;
    root.dataset.theme = theme;
    return () => {
      if (before) root.dataset.theme = before;
    };
  }, [theme]);

  return (
    <form
      class="new-profile"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSubmit(name.trim(), avatar, theme);
      }}
    >
      <ThemePicker value={theme} onChange={setTheme} legend="Wähle deine Welt" />
      <label>
        Wie heißt du?
        <input
          value={name}
          maxLength={20}
          autoFocus
          onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <fieldset class="avatar-pick">
        <legend>Such dir ein Tier aus</legend>
        {AVATARS.map((a) => (
          <button
            type="button"
            key={a}
            class={a === avatar ? 'avatar selected' : 'avatar'}
            onClick={() => setAvatar(a)}
            aria-pressed={a === avatar}
          >
            {a}
          </button>
        ))}
      </fieldset>
      <button class="primary" type="submit" disabled={!name.trim()}>
        {submitLabel}
      </button>
    </form>
  );
}

export function ProfilesScreen({ app, state }: Props) {
  const [wantsNew, setCreating] = useState(false);
  // Ohne Profile gleich das Formular, außer ein Link bringt schon einen Spielstand mit.
  const creating =
    wantsNew || (state.profiles.length === 0 && !state.pendingCode && !state.pendingFull);
  const [codeInput, setCodeInput] = useState('');
  const [codeTarget, setCodeTarget] = useState<'new' | string>('new');
  const [error, setError] = useState<string | null>(null);
  const [showCodeEntry, setShowCodeEntry] = useState(false);

  const code = state.pendingCode ?? (showCodeEntry ? codeInput : null);

  /** Sicherung aus dem Elternbereich eines anderen Geräts: alle Profile auf einmal. */
  const restoreBackup = async (file: File) => {
    const result = await app.importBackup(await file.text());
    if (!result.ok) {
      setError(
        result.error === 'schema'
          ? 'Diese Sicherung stammt aus einer neueren Version. Bitte die Seite neu laden.'
          : 'Das ist keine Sicherungsdatei von tipp-fit.',
      );
      return;
    }
    setError(null);
    setCreating(false);
  };

  const runImport = async (target: Parameters<AppFacade['importCode']>[1]) => {
    if (!code) return;
    const result = await app.importCode(code, target);
    setError(result.ok ? null : ERROR_TEXT[result.error]);
  };

  return (
    <main class="screen profiles">
      <h1 class="brand">
        <Mascot mood="cheer" />
        tipp-fit
      </h1>
      <p class="lead">Lerne mit allen zehn Fingern zu tippen.</p>

      {state.profiles.length > 0 && !creating && (
        <section>
          <h2>Wer übt heute?</h2>
          <ul class="profile-list">
            {state.profiles.map((p) => (
              <li key={p.id}>
                <button class="profile-card" onClick={() => app.selectProfile(p.id)}>
                  <span class="avatar big">{p.avatar}</span>
                  <span>{p.name}</span>
                </button>
                <button
                  class="link small"
                  onClick={() => {
                    if (window.confirm(`Profil ${p.name} wirklich entfernen?`))
                      void app.removeProfile(p.id);
                  }}
                >
                  entfernen
                </button>
              </li>
            ))}
            <li>
              <button class="profile-card add" onClick={() => setCreating(true)}>
                <span class="avatar big">＋</span>
                <span>Neues Profil</span>
              </button>
            </li>
          </ul>
        </section>
      )}

      {creating && (
        <section class="card">
          <h2>Neues Profil</h2>
          <NewProfileForm
            submitLabel="Los geht's"
            onSubmit={(n, a, t) => void app.createProfile(n, a, t)}
          />
          {state.profiles.length > 0 && (
            <button class="link" onClick={() => setCreating(false)}>
              Abbrechen
            </button>
          )}
        </section>
      )}

      {state.pendingFull && <PendingFull app={app} state={state} />}

      {state.pendingCode ? (
        <section class="card import">
          <h2>Im Link steckt ein Spielstand</h2>
          <p class="code">{formatCode(state.pendingCode)}</p>
          <ImportChoices
            state={state}
            target={codeTarget}
            onTarget={setCodeTarget}
            onImport={runImport}
          />
          <button class="link" onClick={() => app.dismissPendingCode()}>
            Nicht übernehmen
          </button>
        </section>
      ) : (
        <section class="code-entry">
          {!showCodeEntry ? (
            <div class="restore-links">
              <button class="link" onClick={() => setShowCodeEntry(true)}>
                Ich habe einen Zaubercode
              </button>
              <label class="link file-link">
                Ich habe eine Sicherungsdatei
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const input = e.currentTarget as HTMLInputElement;
                    const file = input.files?.[0];
                    input.value = '';
                    if (file) void restoreBackup(file);
                  }}
                />
              </label>
            </div>
          ) : (
            <div class="card import">
              <h2>Zaubercode eingeben</h2>
              <input
                class="code-input"
                value={codeInput}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                maxLength={24}
                onInput={(e) => setCodeInput((e.currentTarget as HTMLInputElement).value)}
              />
              <ImportChoices
                state={state}
                target={codeTarget}
                onTarget={setCodeTarget}
                onImport={runImport}
              />
            </div>
          )}
        </section>
      )}
      {error && (
        <p class="warn" role="alert">
          {error}
        </p>
      )}
    </main>
  );
}

const FULL_ERRORS: Record<NonNullable<PendingFullView['error']>, string> = {
  characters: 'Der Link ist unvollständig. Vielleicht wurde er beim Kopieren abgeschnitten.',
  checksum: 'Der Link ist beschädigt. Vielleicht wurde er beim Kopieren abgeschnitten.',
  version: 'Dieser Link stammt aus einer neueren Version. Bitte die Seite neu laden.',
  charset: 'Dieser Link passt nicht zu dieser Tastatur.',
  broken: 'Der Link ist beschädigt.',
};

/** Ganzer Spielstand aus einem Link `#s=...`: Überblick und "Übernehmen". */
function PendingFull({ app, state }: Props) {
  const pending = state.pendingFull;
  const [error, setError] = useState<string | null>(null);
  if (!pending) return null;
  if (!pending.summary) {
    return (
      <section class="card import">
        <h2>Im Link steckt ein Spielstand</h2>
        <p class="warn">{FULL_ERRORS[pending.error ?? 'broken']}</p>
        <button class="link" onClick={() => app.dismissPendingFull()}>
          Schließen
        </button>
      </section>
    );
  }
  const s = pending.summary;
  const same = state.profiles.some((p) => p.name === s.name);
  return (
    <section class="card import">
      <h2>
        Spielstand von {s.avatar} {s.name}
      </h2>
      <p>
        {s.stars === 1 ? '1 Stern' : `${s.stars} Sterne`},{' '}
        {s.lessons === 1 ? '1 Lektion' : `${s.lessons} Lektionen`} geschafft, mit Spieltempo und
        Statistik. Stand {new Date(s.exportedAt).toLocaleDateString('de-DE')}.
      </p>
      {same && (
        <p class="small muted">
          Ist es dasselbe Profil wie hier, wird zusammengeführt. Es geht nichts verloren.
        </p>
      )}
      {error && <p class="warn">{error}</p>}
      <div class="actions">
        <button onClick={() => app.dismissPendingFull()}>Nicht übernehmen</button>
        <button
          class="primary"
          onClick={() =>
            void app.importFullState().then((r) => {
              if (!r.ok) setError(FULL_ERRORS[r.error]);
            })
          }
        >
          Übernehmen
        </button>
      </div>
    </section>
  );
}

function ImportChoices({
  state,
  target,
  onTarget,
  onImport,
}: {
  state: AppState;
  target: 'new' | string;
  onTarget: (t: 'new' | string) => void;
  onImport: (target: Parameters<AppFacade['importCode']>[1]) => Promise<void>;
}) {
  return (
    <div class="import-choices">
      {state.profiles.length > 0 && (
        <div class="choice-row">
          <label>
            <input type="radio" checked={target === 'new'} onChange={() => onTarget('new')} /> als
            neues Profil
          </label>
          {state.profiles.map((p) => (
            <label key={p.id}>
              <input type="radio" checked={target === p.id} onChange={() => onTarget(p.id)} /> zu{' '}
              {p.avatar} {p.name} hinzufügen
            </label>
          ))}
        </div>
      )}
      {target === 'new' ? (
        <NewProfileForm
          submitLabel="Spielstand übernehmen"
          onSubmit={(name, avatar, theme) => void onImport({ newProfile: { name, avatar, theme } })}
        />
      ) : (
        <button class="primary" onClick={() => void onImport({ profileId: target })}>
          Spielstand übernehmen
        </button>
      )}
    </div>
  );
}
