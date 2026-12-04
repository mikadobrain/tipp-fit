import { useState } from 'preact/hooks';
import type { AppFacade, ResultView, ThemeId } from '../../application';
import { COMPANIONS } from '../companions';
import { ShareDialog } from '../components/ShareDialog';
import { Stars } from '../components/Stars';
import { TempoBadge } from '../components/TempoBadge';

interface Props {
  app: AppFacade;
  result: ResultView;
  theme: ThemeId;
}

function praise(result: ResultView, theme: ThemeId): string {
  if (result.stars === 0)
    return 'Fast! Schau genau hin und tippe ruhig. Genauigkeit ist wichtiger als Tempo.';
  if (result.stars > result.previousStars) return 'Neuer Rekord für diese Lektion!';
  if (result.stars === 3) return COMPANIONS[theme].cheer;
  return 'Gut gemacht!';
}

export function ResultScreen({ app, result, theme }: Props) {
  const accuracy = Math.round(result.accuracy * 100);
  const [sharing, setSharing] = useState(false);
  const name = app.store.get().profile?.name ?? '';
  return (
    <main class="screen result">
      <div class="card result-card" data-mood={result.stars === 0 ? 'oops' : 'cheer'}>
        <Stars count={result.stars} size="large" />
        <p class="praise">{praise(result, theme)}</p>
        <dl class="facts">
          <div>
            <dt>Genauigkeit</dt>
            <dd>{accuracy} %</dd>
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
          {result.weakestKey !== null && (
            <div>
              <dt>Übe noch</dt>
              <dd>
                <kbd>
                  {result.weakestKey === ' ' ? 'Leertaste' : result.weakestKey.toUpperCase()}
                </kbd>
              </dd>
            </div>
          )}
        </dl>
        {result.stars > 0 && result.stars < 3 && (
          <p class="small">
            Für mehr Sterne: noch genauer tippen und etwa {result.targetCpm} Anschläge pro Minute
            schaffen.
          </p>
        )}
        <div class="actions">
          <button onClick={() => app.retryLesson()}>Nochmal</button>
          {result.stars > 0 && <button onClick={() => setSharing(true)}>Teilen</button>}
          <button class="primary" onClick={() => app.continueFromResult()}>
            {result.nextLessonIndex !== null ? 'Nächste Lektion' : 'Zur Karte'}
          </button>
        </div>
      </div>
      {sharing && <ShareDialog app={app} profileName={name} onClose={() => setSharing(false)} />}
    </main>
  );
}
