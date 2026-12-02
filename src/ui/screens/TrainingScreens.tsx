import type { AppFacade, TrainingIntroView, TrainingResultView } from '../../application';
import { MascotSay } from '../components/Mascot';
import { TempoBadge } from '../components/TempoBadge';

/** Prozent mit ganzer Zahl. */
const pct = (v: number | undefined) => (v === undefined ? '-' : `${Math.round(v * 100)} %`);

export function TrainingIntroScreen({ app, intro }: { app: AppFacade; intro: TrainingIntroView }) {
  return (
    <main class="screen training">
      <div class="card">
        <h1>Fit-Training</h1>
        {!intro.ready ? (
          <>
            <MascotSay>
              Für ein gezieltes Training brauche ich noch mehr Daten: {intro.strokes} von{' '}
              {intro.needed} Anschlägen. Bis dahin übst du frei mit Wörtern und Sätzen.
            </MascotSay>
            <div class="actions">
              <button onClick={() => app.showMap()}>Zurück</button>
              <button class="primary" onClick={() => app.startTraining()}>
                Freies Training
              </button>
            </div>
          </>
        ) : intro.targets.length === 0 ? (
          <>
            <MascotSay mood="cheer">
              Gerade gibt es keine deutlichen Schwachstellen. Prima!
            </MascotSay>
            <div class="actions">
              <button onClick={() => app.showMap()}>Zurück</button>
              <button class="primary" onClick={() => app.startTraining()}>
                Freies Training
              </button>
            </div>
          </>
        ) : (
          <>
            <MascotSay>Heute trainierst du:</MascotSay>
            <p class="targets">
              {intro.targets.map((t) => (
                <kbd key={t.value} title={t.kind === 'pair' ? 'Buchstabenpaar' : 'Taste'}>
                  {t.value === ' ' ? 'Leertaste' : t.value}
                </kbd>
              ))}
            </p>
            <p class="small muted">
              Ablauf: Messlauf, gezielte Fingerübung, Wörter, Sätze, Abschlusslauf. Etwa 3 bis 5
              Minuten.
            </p>
            <div class="actions">
              <button onClick={() => app.showMap()}>Zurück</button>
              <button class="primary" onClick={() => app.startTraining()}>
                Los geht's
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

export function TrainingResultScreen({
  app,
  result,
}: {
  app: AppFacade;
  result: TrainingResultView;
}) {
  const improved = result.targets.filter(
    (t) => t.before !== undefined && t.after !== undefined && t.after < t.before,
  ).length;
  return (
    <main class="screen training">
      <div class="card result-card" data-mood="cheer">
        <h1>{result.mode === 'warmup' ? 'Aufgewärmt!' : 'Training geschafft!'}</h1>
        {result.targets.length > 0 && (
          <>
            <p class="praise">
              {improved > 0
                ? `Bei ${improved} von ${result.targets.length} Zielen hast du weniger Fehler gemacht.`
                : 'Dranbleiben lohnt sich, beim nächsten Mal klappt es besser.'}
            </p>
            <table class="data">
              <thead>
                <tr>
                  <th>Ziel</th>
                  <th>Fehler vorher</th>
                  <th>Fehler nachher</th>
                </tr>
              </thead>
              <tbody>
                {result.targets.map((t) => (
                  <tr key={t.value}>
                    <td>
                      <kbd>{t.value}</kbd>
                    </td>
                    <td>{pct(t.before)}</td>
                    <td>{pct(t.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        <dl class="facts">
          <div>
            <dt>Genauigkeit</dt>
            <dd>{pct(result.accuracy)}</dd>
          </div>
          <div>
            <dt>Tempo</dt>
            <dd class="tempo">
              <TempoBadge animal={result.animal.id} />
              <span>
                {result.animal.name}
                <small> ({result.cpm} Anschläge pro Minute)</small>
              </span>
            </dd>
          </div>
        </dl>
        <div class="actions">
          <button onClick={() => app.openTraining()}>Nochmal</button>
          <button class="primary" onClick={() => app.showMap()}>
            Zur Karte
          </button>
        </div>
      </div>
    </main>
  );
}
