import { useState } from 'preact/hooks';
import { formatCode, type AppFacade } from '../../application';

interface Props {
  app: AppFacade;
  profileName: string;
  onClose: () => void;
}

/** Zeigt Zaubercode und Spielstand-Link (Konzept, Abschnitt 9). */
export function SaveDialog({ app, profileName, onClose }: Props) {
  const [copied, setCopied] = useState(false);
  const code = app.progressCode();
  if (!code) return null;
  const link = `${window.location.origin}${window.location.pathname}#p=${code}`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-labelledby="save-title">
      <div class="overlay-card save">
        <h2 id="save-title">Fortschritt von {profileName} sichern</h2>
        <p>Schreib dir diesen Zaubercode auf oder mach ein Foto davon:</p>
        <p class="code">{formatCode(code)}</p>
        <p>Oder speichere diesen Link als Lesezeichen:</p>
        <div class="link-row">
          <input
            readOnly
            value={link}
            onFocus={(e) => (e.currentTarget as HTMLInputElement).select()}
          />
          <button onClick={copy}>{copied ? 'Kopiert' : 'Kopieren'}</button>
        </div>
        <p class="small muted">
          Mit Code oder Link holst du deinen Fortschritt auf einen anderen Rechner oder nach dem
          Löschen der Browserdaten zurück.
        </p>
        <div class="actions">
          <button
            onClick={() => {
              onClose();
              app.openCard();
            }}
          >
            Karte drucken
          </button>
          <button class="primary" onClick={onClose}>
            Fertig
          </button>
        </div>
      </div>
    </div>
  );
}
