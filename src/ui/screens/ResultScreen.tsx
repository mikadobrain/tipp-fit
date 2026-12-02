import type { AppFacade, ResultView } from '../../application';
import { MASCOT } from '../avatars';
import { Stars } from '../components/Stars';

interface Props {
  app: AppFacade;
  result: ResultView;
}

const ANIMAL_ICONS: Record<ResultView['animal']['id'], string> = {
  snail: '🐌',
  turtle: '🐢',
  rabbit: '🐇',
  horse: '🐎',
  cheetah: '🐆',
};

function praise(result: ResultView): string {
  if (result.stars === 0)
    return 'Fast! Schau genau hin und tippe ruhig. Genauigkeit ist wichtiger als Tempo.';
  if (result.stars > result.previousStars) return 'Neuer Rekord für diese Lektion!';
  if (result.stars === 3) return 'Perfekt!';
  return 'Gut gemacht!';
}

export function ResultScreen({ app, result }: Props) {
  const accuracy = Math.round(result.accuracy * 100);
  return (
    <main class="screen result">
      <div class="card result-card">
        <Stars count={result.stars} size="large" />
        <p class="mascot-line">
          <span class="mascot" aria-hidden="true">
            {MASCOT}
          </span>
          {praise(result)}
        </p>
        <dl class="facts">
          <div>
            <dt>Genauigkeit</dt>
            <dd>{accuracy} %</dd>
          </div>
          <div>
            <dt>Tempo</dt>
            <dd>
              <span aria-hidden="true">{ANIMAL_ICONS[result.animal.id]}</span> {result.animal.name}
              <small> ({result.cpm} Anschläge pro Minute)</small>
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
          <button class="primary" onClick={() => app.continueFromResult()}>
            {result.nextLessonIndex !== null ? 'Nächste Lektion' : 'Zur Karte'}
          </button>
        </div>
      </div>
    </main>
  );
}
