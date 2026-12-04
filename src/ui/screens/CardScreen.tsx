import { useEffect, useState } from 'preact/hooks';
import { formatCode, type AppFacade } from '../../application';

/** QR-Code als SVG aus der Modulmatrix; ein Pfad, damit der Druck scharf bleibt. */
function QrCode({ modules, label }: { modules: boolean[][]; label: string }) {
  const size = modules.length;
  const quiet = 4;
  let d = '';
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }),
  );
  return (
    <svg
      class="qr"
      viewBox={`0 0 ${size + 2 * quiet} ${size + 2 * quiet}`}
      role="img"
      aria-label={label}
      shape-rendering="crispEdges"
    >
      <rect width="100%" height="100%" fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/** Druckbare Fortschrittskarte (Konzept, Abschnitt 9): Name, Sterne je Welt, Zaubercode, QR-Code. */
export function CardScreen({ app }: { app: AppFacade }) {
  const card = app.progressCard();
  const link = card ? `${window.location.origin}${window.location.pathname}#p=${card.code}` : '';
  const [qr, setQr] = useState<boolean[][] | null>(null);

  useEffect(() => {
    let alive = true;
    if (link) void app.qrMatrix(link).then((m) => alive && setQr(m));
    return () => {
      alive = false;
    };
  }, [link]);

  if (!card) return null;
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
          {qr && <QrCode modules={qr} label={`QR-Code mit dem Spielstand von ${card.name}`} />}
        </section>
        <p class="small muted">
          Der Code enthält nur die Sterne. Tastenstatistik und Spielstände nimmt die Sicherung im
          Elternbereich mit.
        </p>
      </article>
    </main>
  );
}
