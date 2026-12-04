import type { AppFacade, ErrorKind, StatsView } from '../../application';

const ERROR_KIND_LABELS: Record<ErrorKind, string> = {
  swap: 'Dreher',
  mirror: 'Spiegelfehler',
  neighbor: 'Nachbartaste',
  sameFinger: 'Gleicher Finger nacheinander',
  other: 'Sonstige',
};

const pct = (v: number) => `${Math.round(v * 100)} %`;
const label = (key: string) => (key === ' ' ? 'Leertaste' : key === '\n' ? 'Enter' : key);

/** Statistik-Seite: technische Fassung; die Fehler-Farbkarte kommt mit dem Design. */
export function StatsScreen({ app, stats }: { app: AppFacade; stats: StatsView }) {
  const kinds = Object.entries(stats.errorKinds) as [ErrorKind, number][];
  return (
    <main class="screen stats">
      <header class="topbar">
        <button class="link" onClick={() => app.showMap()}>
          ← Karte
        </button>
        <span class="muted">{stats.strokes} Anschläge insgesamt</span>
      </header>

      <section class="card">
        <h2>Deine Baustellen</h2>
        {stats.weaknesses.length === 0 ? (
          <p class="muted">Noch keine deutlichen Schwachstellen.</p>
        ) : (
          <table class="data">
            <thead>
              <tr>
                <th>Taste oder Paar</th>
                <th>Art</th>
                <th>Fehlerquote</th>
                <th>Schwäche</th>
              </tr>
            </thead>
            <tbody>
              {stats.weaknesses.map((w) => (
                <tr key={w.target}>
                  <td>
                    <kbd>{label(w.target)}</kbd>
                  </td>
                  <td>{w.kind === 'pair' ? 'Paar' : 'Taste'}</td>
                  <td>{pct(w.errorRate)}</td>
                  <td>
                    <meter min={0} max={1} value={w.score} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section class="card">
        <h2>Tasten</h2>
        <table class="data">
          <thead>
            <tr>
              <th>Taste</th>
              <th>Versuche</th>
              <th>Fehlerquote</th>
              <th>Reaktionszeit</th>
            </tr>
          </thead>
          <tbody>
            {stats.keys.slice(0, 20).map((k) => (
              <tr key={k.key}>
                <td>
                  <kbd>{label(k.key)}</kbd>
                </td>
                <td>{k.attempts}</td>
                <td>{pct(k.errorRate)}</td>
                <td>{k.latency > 0 ? `${k.latency} ms` : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section class="card">
        <h2>Fehlerarten</h2>
        <ul class="plain">
          {kinds.map(([kind, count]) => (
            <li key={kind}>
              {ERROR_KIND_LABELS[kind]}: {count}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
