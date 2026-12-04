import { formatCode, type AppFacade } from '../../application';
import { QrCode } from '../components/QrCode';

/** Druckbare Fortschrittskarte (Konzept, Abschnitt 9): Name, Sterne je Welt, Zaubercode, QR-Code. */
export function CardScreen({ app }: { app: AppFacade }) {
  const card = app.progressCard();
  if (!card) return null;
  const base = `${window.location.origin}${window.location.pathname}`;
  const link = `${base}#p=${card.code}`;
  const full = app.fullStateCode();
  const date = new Date(card.createdAt).toLocaleDateString('de-DE');

  return (
    <main class="screen card-screen">
      <header class="topbar no-print">
        <button class="link" onClick={() => app.showMap()}>
          ← Karte
        </button>
        <button class="primary" onClick={() => window.print()}>
          Drucken
        </button>
      </header>

      <article class="progress-card">
        <header>
          <span class="avatar big" aria-hidden="true">
            {card.avatar}
          </span>
          <div>
            <h1>{card.name}</h1>
            <p class="muted">
              tipp-fit Fortschrittskarte, Stand {date}: {card.stars} von {card.maxStars} Sternen
            </p>
          </div>
        </header>

        <table class="data worlds">
          <thead>
            <tr>
              <th>Welt</th>
              <th>Lektionen geschafft</th>
              <th>Sterne</th>
            </tr>
          </thead>
          <tbody>
            {card.worlds.map((w, i) => (
              <tr key={w.name}>
                <td>
                  {i + 1} {w.name}
                </td>
                <td>
                  {w.done} von {w.lessons}
                </td>
                <td>
                  <span class="star-bar" aria-hidden="true">
                    <span style={{ width: `${(100 * w.stars) / Math.max(1, w.maxStars)}%` }} />
                  </span>{' '}
                  {w.stars} / {w.maxStars}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <section class="code-box">
          <div>
            <h2>Zaubercode</h2>
            <p class="code">{formatCode(card.code)}</p>
            <p class="small">
              Auf einem anderen Gerät tipp-fit öffnen, "Ich habe einen Zaubercode" wählen und den
              Code eintippen. Oder den QR-Code mit dem Tablet scannen.
            </p>
            <p class="small muted link-text">{link}</p>
          </div>
          <QrCode app={app} text={link} label={`QR-Code mit den Sternen von ${card.name}`} />
        </section>
        {full && (
          <section class="code-box full">
            <div>
              <h2>Alles mitnehmen</h2>
              <p class="small">
                Dieser QR-Code enthält den ganzen Spielstand: Sterne, Spieltempo und
                Tastenstatistik. Scannen, und auf dem anderen Gerät geht es genau hier weiter.
              </p>
            </div>
            <QrCode
              app={app}
              text={`${base}#s=${full}`}
              label={`QR-Code mit dem ganzen Spielstand von ${card.name}`}
              class="qr big"
            />
          </section>
        )}
      </article>
    </main>
  );
}
