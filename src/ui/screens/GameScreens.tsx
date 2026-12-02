import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  allowedKeys,
  applauseOf,
  gameRecordOf,
  GAME_IDS,
  GAME_RULES,
  GOOD_WINDOW,
  highestCompleted,
  hitsToNextStep,
  isInWindow,
  locateChar,
  nextAnimal,
  racePositions,
  RACE_PROMOTE,
  SPEED_ANIMALS,
  speedAnimal,
  stepsToNextAnimal,
  travelOf,
  WINDOW_SHARE,
  type AppFacade,
  type AppState,
  type BeatGame,
  type BeatTarget,
  type Finger,
  type GameResultView,
  type GameView,
  type KeyboardLayout,
  type KeyInput,
  type Pace,
  type RaceGame,
} from '../../application';
import { Keyboard } from '../components/Keyboard';
import { Mascot, MascotSay, type Mood } from '../components/Mascot';
import { TempoBadge } from '../components/TempoBadge';
import { TextLine } from '../components/TextLine';
import {
  ANIMAL_ACCUSATIVE,
  ANIMAL_DATIVE,
  ANIMAL_NOMINATIVE,
  FEEDBACK_CLASS,
  FEEDBACK_TEXT,
  GAME_TEXT,
} from '../games';

const RALLY_ZONE_X = 0.25;
const BAND_HIT_Y = 0.82;
const FEEDBACK_MS = 900;
const LANES: Finger[] = ['L5', 'L4', 'L3', 'L2', 'T', 'R2', 'R3', 'R4', 'R5'];

const show = (char: string) => (char === ' ' ? '␣' : char);

/** Übersicht der Spiele mit dem aktuellen Tempo je Spiel. */
export function GamesScreen({ app, state }: { app: AppFacade; state: AppState }) {
  const unlocked = state.progress ? highestCompleted(app.course, state.progress) !== null : false;
  return (
    <main class="screen games">
      <header class="topbar">
        <button class="link" onClick={() => app.showMap()}>
          ← Karte
        </button>
      </header>
      <h1>Spiele</h1>
      {!unlocked ? (
        <MascotSay>Schaff zuerst die erste Lektion. Dann spielen wir mit deinen Tasten.</MascotSay>
      ) : (
        <>
          <MascotSay>Jedes Spiel merkt sich dein Tempo. Wer gut trifft, wird schneller.</MascotSay>
          <ul class="game-cards">
            {GAME_IDS.map((id) => {
              const record = gameRecordOf(state.progress, id);
              const animal = speedAnimal(record.cpm);
              return (
                <li key={id}>
                  <button class="game-card" onClick={() => app.startGame(id, performance.now())}>
                    <TempoBadge animal={animal.id} />
                    <span class="game-card-text">
                      <strong class="display">{GAME_TEXT[id].title}</strong>
                      <span>{GAME_TEXT[id].about}</span>
                      <small>
                        Tempo: {animal.name}, {record.cpm} {GAME_TEXT[id].unit}
                        {record.plays > 0 && record.best > record.cpm
                          ? `, Bestwert ${record.best}`
                          : ''}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </main>
  );
}

function TempoLadder({ cpm }: { cpm: number }) {
  const current = speedAnimal(cpm);
  return (
    <ol class="tempo-ladder" aria-label="Tempo-Stufen">
      {SPEED_ANIMALS.map((a) => (
        <li
          key={a.id}
          class={a.id === current.id ? 'is-current' : a.minCpm < current.minCpm ? 'is-done' : ''}
        >
          <span class="tempo-badge" data-animal={a.id} role="img" aria-label={a.name} />
        </li>
      ))}
    </ol>
  );
}

function beatNextText(beat: BeatGame): string {
  const steps = stepsToNextAnimal(beat.cpm, beat.rules.step);
  const next = nextAnimal(beat.cpm);
  if (steps === null || !next) return 'Gepard! Schneller geht es kaum.';
  const hits = (steps - 1) * beat.rules.series + hitsToNextStep(beat);
  const unit = beat.game === 'band' ? 'Noten im Takt' : 'Treffer';
  return `Noch ${hits} ${unit} bis ${ANIMAL_DATIVE[next.id]}`;
}

function raceNextText(race: RaceGame): string {
  const now = speedAnimal(race.cpm);
  const after = speedAnimal(race.cpm + GAME_RULES.race.step);
  const share = Math.round(RACE_PROMOTE * 100);
  return after.id !== now.id
    ? `Ab ${share} % im Windschatten wartet ${ANIMAL_NOMINATIVE[after.id]}`
    : `Ab ${share} % im Windschatten wird es schneller`;
}

/** Letzte Treffer als Punkte auf der Treffpunkt-Leiste. */
function TimingMeter({ beat }: { beat: BeatGame }) {
  const hits = beat.targets
    .filter((t) => t.offset !== undefined && t.result !== 'miss')
    .slice(-5)
    .reverse();
  return (
    <div
      class="timing-meter"
      style={{ '--window': String(GOOD_WINDOW) }}
      aria-label="Treffpunkt der letzten Schläge"
    >
      <span class="tm-track" />
      <span class="tm-zone" />
      <span class="tm-center" />
      {hits.map((t, i) => (
        <span
          key={t.due}
          class="tm-hit"
          style={{ '--at': String(t.offset ?? 0), '--age': String(1 - i * 0.18) }}
        />
      ))}
      <span class="tm-label early">zu früh</span>
      <span class="tm-label exact">genau</span>
      <span class="tm-label late">zu spät</span>
    </div>
  );
}

function Feedback({ beat, now }: { beat: BeatGame; now: number }) {
  const f = beat.feedback;
  if (!f || now - f.at > FEEDBACK_MS) return null;
  return (
    <p key={f.at} class={`game-feedback ${FEEDBACK_CLASS[f.kind]}`} role="status">
      {FEEDBACK_TEXT[beat.game][f.kind]}
    </p>
  );
}

function moodOf(beat: BeatGame, now: number): Mood {
  const f = beat.feedback;
  if (f && now - f.at < 700) {
    if (f.kind === 'miss' || f.kind === 'slower') return 'oops';
    if (f.kind === 'perfect' || f.kind === 'faster') return 'cheer';
  }
  return applauseOf(beat) >= 2 ? 'cheer' : 'neutral';
}

/** Ziele, die gerade im Bild sind, mit ihrer Position (1 = Start, 0 = Sollzeitpunkt). */
function visibleTargets(beat: BeatGame, now: number, keepMs: number, minTravel: number) {
  const result: { target: BeatTarget; index: number; travel: number }[] = [];
  beat.targets.forEach((target, index) => {
    if (target.resolvedAt !== undefined) {
      if (now - target.resolvedAt > keepMs) return;
      const travel =
        target.result === 'miss' ? travelOf(target, now) : travelOf(target, target.resolvedAt);
      if (travel < minTravel) return;
      result.push({ target, index, travel });
      return;
    }
    const travel = travelOf(target, now);
    if (travel <= 1.02) result.push({ target, index, travel });
  });
  return result;
}

function Rally({ beat, now }: { beat: BeatGame; now: number }) {
  const swing =
    beat.feedback !== null &&
    now - beat.feedback.at < 150 &&
    (beat.feedback.kind === 'perfect' || beat.feedback.kind === 'good');
  const balls = visibleTargets(beat, now, 700, -1);
  return (
    <div
      class="game-stage rally-court"
      style={{
        '--zone-x': String(RALLY_ZONE_X),
        '--window': String(WINDOW_SHARE * (1 - RALLY_ZONE_X)),
      }}
    >
      <div class="rally-player">
        <Mascot mood={moodOf(beat, now)} />
        <span class={swing ? 'rally-racket is-swing' : 'rally-racket'} />
      </div>
      <div class="rally-window">
        <span class="rally-window-core" />
      </div>
      {balls.map(({ target, index, travel }) => {
        const state =
          target.result === undefined
            ? index === beat.next
              ? 'is-active'
              : 'is-queued'
            : target.result === 'miss'
              ? 'is-missed'
              : 'is-returned';
        return (
          <span
            key={target.due}
            class={`rally-ball ${state}`}
            style={{ '--x': String(RALLY_ZONE_X + travel * (1 - RALLY_ZONE_X)) }}
          >
            {show(target.char)}
          </span>
        );
      })}
      <Feedback beat={beat} now={now} />
    </div>
  );
}

function homeLabels(layout: KeyboardLayout): Record<Finger, string> {
  const labels: Partial<Record<Finger, string>> = { T: '␣' };
  for (const row of layout.rows) {
    for (const key of row) {
      if (key.home && key.finger && key.finger !== 'T' && key.base) {
        labels[key.finger] = key.base.toUpperCase();
      }
    }
  }
  return labels as Record<Finger, string>;
}

function Band({ beat, now, layout }: { beat: BeatGame; now: number; layout: KeyboardLayout }) {
  const labels = useMemo(() => homeLabels(layout), [layout]);
  const notes = visibleTargets(beat, now, 900, -0.2);
  const laneOf = (char: string): Finger => locateChar(layout, char)?.key.finger ?? 'T';
  const lastHit = [...beat.targets]
    .reverse()
    .find((t) => t.resolvedAt !== undefined && isInWindow(t.result));
  const litLane =
    lastHit?.resolvedAt !== undefined && now - lastHit.resolvedAt < 200
      ? laneOf(lastHit.char)
      : null;
  return (
    <div
      class="game-stage band-stage"
      data-applause={String(applauseOf(beat))}
      style={{ '--window': String(WINDOW_SHARE * BAND_HIT_Y) }}
    >
      <div class="band-leader">
        <Mascot mood={moodOf(beat, now)} />
        <span class="band-drum" />
      </div>
      <div class="band-lanes">
        {LANES.map((finger) => (
          <div key={finger} class="lane" data-finger={finger}>
            {notes
              .filter(({ target }) => laneOf(target.char) === finger)
              .map(({ target, index, travel }) => {
                const state =
                  target.result === undefined
                    ? index === beat.next
                      ? 'note is-next'
                      : 'note'
                    : target.result === 'miss'
                      ? 'note is-missed'
                      : 'note is-hit';
                return (
                  <span key={target.due} class={state} style={{ '--y': String(1 - travel) }}>
                    {show(target.char)}
                  </span>
                );
              })}
            <span class={litLane === finger ? 'lane-pad is-hit' : 'lane-pad'}>
              {labels[finger]}
            </span>
          </div>
        ))}
        <div class="band-window" />
        <div class="band-hitline" />
      </div>
      <Feedback beat={beat} now={now} />
    </div>
  );
}

function BeatDots({ beat, now }: { beat: BeatGame; now: number }) {
  let on = -1;
  beat.targets.forEach((t, i) => {
    if (t.due <= now && now - t.due < 0.3 * t.interval) on = i % 4;
  });
  return (
    <ol class="beat-dots" aria-label="Takt">
      {[0, 1, 2, 3].map((i) => (
        <li key={i} class={i === on ? 'is-on' : ''} />
      ))}
    </ol>
  );
}

const PACE_TEXT: Record<Pace, [string, string]> = {
  in: ['Im Windschatten!', 'is-perfect'],
  behind: ['Dranbleiben!', 'is-late'],
  ahead: ['Ruhig, genau bleiben', 'is-early'],
};

function Race({
  race,
  now,
  highlight,
  scroll,
}: {
  race: RaceGame;
  now: number;
  highlight: boolean;
  scroll: boolean;
}) {
  const { player, animal, pace } = racePositions(race, now);
  const tier = speedAnimal(race.cpm);
  const [text, cls] =
    race.startAt === null ? ['Tipp los, dann läuft auch das Tier', 'is-good'] : PACE_TEXT[pace];
  return (
    <>
      <div class="game-stage race-track" data-pace={race.startAt === null ? 'in' : pace}>
        <div class="race-lanes">
          <div class="race-lane">
            <span class="race-lane-label">{tier.name}</span>
            <span
              class="tempo-badge race-token"
              data-animal={tier.id}
              style={{ '--p': String(animal) }}
            />
          </div>
          <div class="race-lane">
            <span class="race-lane-label">Du</span>
            <span
              class="mascot-figure race-token"
              data-mood={pace === 'behind' && race.startAt !== null ? 'oops' : 'neutral'}
              style={{ '--p': String(player) }}
            />
          </div>
          <div class="race-zone" style={{ '--p': String(animal) }} />
          <div class="race-marks" />
          <span class="race-flag" />
        </div>
        <p class={`game-feedback ${cls}`} role="status">
          {text}
        </p>
      </div>
      <section class="exercise">
        <TextLine
          text={race.engine.target}
          pos={race.engine.pos}
          errorAt={null}
          errorPositions={race.engine.errorPositions}
          tick={race.engine.strokes.length}
          highlight={highlight}
          scroll={scroll}
        />
      </section>
    </>
  );
}

export function GameScreen({
  app,
  game,
  keyInput,
  highlight,
  scroll,
}: {
  app: AppFacade;
  game: GameView;
  keyInput: KeyInput;
  highlight: boolean;
  scroll: boolean;
}) {
  const [now, setNow] = useState(() => performance.now());
  // Anteil der Laufzeit im Windschatten, nur für die Anzeige; das Ergebnis rechnet die Domäne.
  const zone = useRef({ startAt: -1, last: 0, inside: 0, total: 0 });

  useEffect(
    () =>
      keyInput.attach({
        onStroke: (stroke) => app.stroke(stroke),
        onBackspace: () => undefined,
        onCapsLock: () => undefined,
      }),
    [app, keyInput],
  );

  useEffect(() => {
    let frame = 0;
    const loop = (t: number) => {
      setNow(t);
      app.gameTick(t);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [app]);

  const known = useMemo(() => allowedKeys(app.course, game.lessonIndex), [app, game.lessonIndex]);
  const noFresh = useMemo(() => new Set<string>(), []);

  let share = 0;
  if (game.kind === 'race' && game.race.startAt !== null) {
    const z = zone.current;
    if (z.startAt !== game.race.startAt) {
      zone.current = { startAt: game.race.startAt, last: 0, inside: 0, total: 0 };
    }
    const zr = zone.current;
    const { pace } = racePositions(game.race, now);
    if (zr.last > 0) {
      const dt = Math.max(0, now - zr.last);
      zr.total += dt;
      if (pace === 'in') zr.inside += dt;
    }
    zr.last = now;
    share = zr.total > 0 ? Math.round((100 * zr.inside) / zr.total) : 100;
  }

  const cpm = game.kind === 'beat' ? game.beat.cpm : game.race.cpm;
  const animal = speedAnimal(cpm);
  const text = GAME_TEXT[game.id];
  const nextChar =
    game.kind === 'beat'
      ? (game.beat.targets[game.beat.next]?.char ?? null)
      : (game.race.engine.target[game.race.engine.pos] ?? null);

  return (
    <main class="screen game-screen">
      <header class="topbar">
        <button class="link" onClick={() => app.abortGame()}>
          ← Spiele
        </button>
        <strong class="display">{text.title}</strong>
      </header>
      <div class="game" data-game={game.id}>
        <header class="game-hud">
          <div class="hud-tempo">
            <TempoBadge animal={animal.id} />
            <div>
              <strong>
                {game.kind === 'race' ? `Lauf gegen ${ANIMAL_ACCUSATIVE[animal.id]}` : animal.name}
              </strong>
              <small>
                {game.kind === 'race' ? 'Ziel: ' : ''}
                {cpm} {text.unit}
              </small>
            </div>
          </div>
          {game.kind === 'beat' && game.id === 'band' && <BeatDots beat={game.beat} now={now} />}
          <div class="hud-count">
            <span>{text.counter}</span>
            <strong>
              {game.kind === 'race'
                ? `${share} %`
                : game.id === 'band'
                  ? game.beat.streak
                  : game.beat.hits}
            </strong>
          </div>
          <div>
            <TempoLadder cpm={cpm} />
            <p class="tempo-next">
              {game.kind === 'beat' ? beatNextText(game.beat) : raceNextText(game.race)}
            </p>
          </div>
        </header>
        {game.kind === 'beat' && game.id === 'rally' && <Rally beat={game.beat} now={now} />}
        {game.kind === 'beat' && game.id === 'band' && (
          <Band beat={game.beat} now={now} layout={app.layout} />
        )}
        {game.kind === 'beat' && <TimingMeter beat={game.beat} />}
        {game.kind === 'race' && (
          <Race race={game.race} now={now} highlight={highlight} scroll={scroll} />
        )}
        <Keyboard layout={app.layout} nextChar={nextChar} known={known} fresh={noFresh} />
      </div>
    </main>
  );
}

function pct(v: number): string {
  return `${Math.round(v * 100)} %`;
}

export function GameResultScreen({ app, result }: { app: AppFacade; result: GameResultView }) {
  const text = GAME_TEXT[result.id];
  const good =
    result.race !== null
      ? result.nextCpm >= result.startCpm
      : result.total > 0 && result.inWindow / result.total >= 0.5;
  const praise = result.newBest
    ? `Neuer Rekord: ${result.best} ${text.unit}!`
    : result.nextCpm > result.startCpm
      ? 'Du wirst schneller!'
      : good
        ? 'Gut gespielt!'
        : 'Schon gut. Beim nächsten Mal geht es etwas ruhiger los.';
  return (
    <main class="screen result">
      <div class="card result-card" data-mood={good ? 'cheer' : 'oops'}>
        <h1>{text.title}</h1>
        <p class="praise">{praise}</p>
        <dl class="facts">
          {result.race ? (
            <>
              <div>
                <dt>Im Windschatten</dt>
                <dd>{pct(result.race.inZone)}</dd>
              </div>
              <div>
                <dt>Vor dem Tier</dt>
                <dd>{pct(result.race.ahead)}</dd>
              </div>
              <div>
                <dt>Genauigkeit</dt>
                <dd>{pct(result.race.accuracy)}</dd>
              </div>
              <div>
                <dt>Dein Tempo</dt>
                <dd>{result.race.cpm} Anschläge pro Minute</dd>
              </div>
            </>
          ) : (
            <>
              <div>
                <dt>Getroffen</dt>
                <dd>
                  {result.hits} von {result.total}
                </dd>
              </div>
              <div>
                <dt>Im Fenster</dt>
                <dd>
                  {result.inWindow}, davon {result.perfect} perfekt
                </dd>
              </div>
              <div>
                <dt>Schnellstes Tempo</dt>
                <dd class="tempo">
                  <TempoBadge animal={result.animal.id} />
                  <span>
                    {result.animal.name}
                    <small>
                      {' '}
                      ({result.reachedCpm} {text.unit})
                    </small>
                  </span>
                </dd>
              </div>
            </>
          )}
          <div>
            <dt>Nächste Runde</dt>
            <dd>
              {result.nextCpm} {text.unit}
            </dd>
          </div>
        </dl>
        <div class="actions">
          <button onClick={() => app.openGames()}>Andere Spiele</button>
          <button onClick={() => app.showMap()}>Zur Karte</button>
          <button class="primary" onClick={() => app.startGame(result.id, performance.now())}>
            Nochmal
          </button>
        </div>
      </div>
    </main>
  );
}
