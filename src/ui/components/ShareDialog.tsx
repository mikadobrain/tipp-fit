import { useState } from 'preact/hooks';
import type { AppFacade } from '../../application';
import { QrCode } from './QrCode';

interface Props {
  app: AppFacade;
  profileName: string;
  onClose: () => void;
}

const enc = encodeURIComponent;

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Systemweites Teilen, wo es das gibt (Handy, Tablet, Safari); Abbrechen ist kein Fehler. */
async function systemShare(data: ShareData): Promise<boolean> {
  try {
    await navigator.share(data);
    return true;
  } catch {
    return false;
  }
}

/**
 * Für das Mailprogramm: ein Knopf mit Link als HTML und derselbe Inhalt als reiner Text.
 * Eingefügt in Apple Mail, Outlook oder Gmail bleibt der Knopf erhalten.
 */
async function copyForMail(html: string, text: string): Promise<void> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(text);
}

/**
 * Teilen (Konzept, Abschnitt 9): öffentlich nur Sterne, Lektionen und Tempo mit Link zur
 * Startseite; persönlich der ganze Spielstand als Link `#s=...` für das eigene andere Gerät.
 */
export function ShareDialog({ app, profileName, onClose }: Props) {
  const [message, setMessage] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const canShare = typeof navigator.share === 'function';

  const site = `${window.location.origin}/`;
  const post = app.publicPost() ?? '';
  const postWithLink = `${post} ${site}`;

  const code = app.fullStateCode();
  const link = code ? `${window.location.origin}${window.location.pathname}#s=${code}` : '';
  const date = new Date().toLocaleDateString('de-DE');
  const subject = `tipp-fit: Spielstand von ${profileName}`;
  const mailText =
    `Spielstand von ${profileName} in tipp-fit, Stand ${date}.\n\n` +
    `Diesen Link auf dem anderen Gerät öffnen, dann geht es genau hier weiter:\n${link}\n\n` +
    'Der Link enthält Sterne, Spieltempo und Statistik. Die Daten stehen nur im Link, nicht auf einem Server.';
  const mailHtml =
    `<p>Spielstand von <b>${escapeHtml(profileName)}</b> in tipp-fit, Stand ${date}.</p>` +
    `<p><a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:12px;` +
    `background:#2f6b3a;color:#ffffff;font-weight:bold;text-decoration:none;font-family:sans-serif">` +
    `Spielstand in tipp-fit öffnen</a></p>` +
    '<p style="font-size:12px;color:#666666">Öffnet tipp-fit und übernimmt Sterne, Spieltempo und ' +
    'Statistik. Die Daten stehen nur im Link, nicht auf einem Server.</p>';

  const done = (text: string) => setMessage(text);
  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      done(label);
    } catch {
      done('Kopieren ging nicht. Markiere den Text und kopiere ihn von Hand.');
    }
  };

  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-labelledby="share-title">
      <div class="overlay-card share">
        <h2 id="share-title">Teilen</h2>

        <section>
          <h3>Erzählen</h3>
          <p class="post-preview">
            {post} <span class="muted">{site}</span>
          </p>
          <div class="share-buttons">
            {canShare && (
              <button class="primary" onClick={() => void systemShare({ text: post, url: site })}>
                Teilen …
              </button>
            )}
            <button onClick={() => void copy(postWithLink, 'Text kopiert.')}>Text kopieren</button>
            <a
              class="button-like"
              href={`https://wa.me/?text=${enc(postWithLink)}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
            </a>
            <a
              class="button-like"
              href={`mailto:?subject=${enc('Zehn-Finger-Tippen mit tipp-fit')}&body=${enc(postWithLink)}`}
            >
              E-Mail
            </a>
          </div>
          <p class="small muted">Ohne Namen und ohne Spielstand. Der Link führt zur Startseite.</p>
        </section>

        {link && (
          <section>
            <h3>Ganzen Spielstand schicken</h3>
            <p class="small">
              Ein Link mit allem: Sterne, Spieltempo und Statistik. Wer ihn öffnet, macht dort
              weiter, wo {profileName} aufgehört hat. Schick ihn nur an dich oder deine Eltern.
            </p>
            <div class="share-buttons">
              <button
                class="primary"
                onClick={() =>
                  void copyForMail(mailHtml, `${subject}\n\n${mailText}`).then(
                    () => done('Kopiert. Jetzt in eine neue E-Mail einfügen.'),
                    () => done('Kopieren ging nicht. Nimm "Per E-Mail".'),
                  )
                }
              >
                Für E-Mail kopieren
              </button>
              <a class="button-like" href={`mailto:?subject=${enc(subject)}&body=${enc(mailText)}`}>
                Per E-Mail
              </a>
              <button onClick={() => void copy(link, 'Link kopiert.')}>Link kopieren</button>
              {canShare && (
                <button
                  onClick={() =>
                    void systemShare({
                      title: subject,
                      text: `Spielstand von ${profileName}`,
                      url: link,
                    })
                  }
                >
                  Teilen …
                </button>
              )}
              <button onClick={() => setShowQr(!showQr)}>
                {showQr ? 'QR-Code ausblenden' : 'QR-Code zeigen'}
              </button>
            </div>
            {showQr && (
              <QrCode
                app={app}
                text={link}
                label={`QR-Code mit dem ganzen Spielstand von ${profileName}`}
                class="qr share-qr"
              />
            )}
            <p class="small muted">
              Die Daten stehen nur im Link hinter dem #. tipp-fit schickt nichts an einen Server.
            </p>
          </section>
        )}

        {message && (
          <p role="status" class="small">
            {message}
          </p>
        )}
        <div class="actions">
          <button class="primary" onClick={onClose}>
            Fertig
          </button>
        </div>
      </div>
    </div>
  );
}
