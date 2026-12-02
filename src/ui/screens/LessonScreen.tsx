import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  allowedKeys,
  FINGER_NAMES_DATIVE,
  locateChar,
  PHASE_LABELS,
  type AppFacade,
  type KeyInput,
  type LessonView,
} from '../../application';
import { Keyboard } from '../components/Keyboard';
import { TextLine } from '../components/TextLine';

interface Props {
  app: AppFacade;
  lesson: LessonView;
  keyInput: KeyInput;
  /** Aktuellen Buchstaben in der Tippzeile hervorheben (Einstellung im Profil). */
  highlight: boolean;
  /** Tippzeile läuft mit (Einstellung im Profil). */
  scroll: boolean;
}

function keyName(char: string): string {
  if (char === ' ') return 'Leertaste';
  if (char === '\n') return 'Enter';
  if (char === '⇧') return 'Umschalttaste';
  return char.length === 1 && char.toUpperCase().length === 1 ? char.toUpperCase() : char;
}

export function LessonScreen({ app, lesson, keyInput, highlight, scroll }: Props) {
  // Abbruch nur nach Nachfrage: Esc öffnet sie, ein zweites Esc bestätigt, jede andere Taste tippt weiter.
  const [confirming, setConfirming] = useState(false);
  const confirmingRef = useRef(false);
  const setConfirm = (value: boolean) => {
    confirmingRef.current = value;
    setConfirming(value);
  };

  useEffect(
    () =>
      keyInput.attach({
        onStroke: (stroke) => {
          if (confirmingRef.current) setConfirm(false);
          else app.stroke(stroke);
        },
        onBackspace: (t) => {
          if (confirmingRef.current) setConfirm(false);
          else app.backspace(t);
        },
        onCapsLock: (active) => app.capsLock(active),
        onEscape: () => {
          if (confirmingRef.current) app.abortLesson();
          else setConfirm(true);
        },
      }),
    [app, keyInput],
  );

  const known = useMemo(
    () => allowedKeys(app.course, lesson.lessonIndex),
    [app, lesson.lessonIndex],
  );
  const fresh = useMemo(() => new Set(lesson.newKeys), [lesson.newKeys]);

  const exercise = lesson.exercises[lesson.phaseIndex];
  const { engine } = lesson;
  const nextChar = lesson.phaseDone ? null : (engine.target[engine.pos] ?? null);
  const location = nextChar !== null ? locateChar(app.layout, nextChar) : undefined;
  const finger = location?.key.finger;
  const progress = engine.target.length > 0 ? engine.pos / engine.target.length : 0;
  const title = lesson.title;
  const needsShift = location?.level === 'shift';

  return (
    <main class="screen lesson">
      <header class="lesson-head">
        <button class="link" onClick={() => setConfirm(true)} title="Abbrechen (Esc)">
          ✕ Abbrechen
        </button>
        <div class="lesson-title">
          {lesson.worldName && <span class="world-name">{lesson.worldName}</span>}
          <strong>{title}</strong>
          {lesson.newKeys.filter((k) => k !== ' ').length > 0 && (
            <span class="new-keys">
              Neu:{' '}
              {lesson.newKeys.map((k) => (
                <kbd key={k}>{keyName(k)}</kbd>
              ))}
            </span>
          )}
          {lesson.targets.length > 0 && (
            <span class="new-keys">
              Ziele:{' '}
              {lesson.targets.map((t) => (
                <kbd key={t.value}>{t.value}</kbd>
              ))}
            </span>
          )}
        </div>
        <ol class="phases" aria-label="Übungsschritte">
          {lesson.exercises.map((ex, i) => (
            <li
              key={i}
              class={i < lesson.phaseIndex ? 'done' : i === lesson.phaseIndex ? 'current' : ''}
              title={PHASE_LABELS[ex.phase]}
            />
          ))}
        </ol>
        <button
          class="mark-toggle"
          role="switch"
          aria-checked={highlight}
          title="Aktuellen Buchstaben hervorheben"
          onClick={(e) => {
            // Fokus abgeben, damit Leertaste und Enter weiter als Anschlag zählen.
            e.currentTarget.blur();
            void app.setHighlight(!highlight);
          }}
        >
          <span class="switch" aria-hidden="true" />
          Markierung
        </button>
        <button
          class="mark-toggle"
          role="switch"
          aria-checked={scroll}
          title="Zeile läuft beim Tippen mit"
          onClick={(e) => {
            e.currentTarget.blur();
            void app.setScrollLine(!scroll);
          }}
        >
          <span class="switch" aria-hidden="true" />
          Mitlaufen
        </button>
      </header>

      <section class="exercise">
        <p class="phase-label">{exercise ? PHASE_LABELS[exercise.phase] : ''}</p>
        <TextLine
          text={engine.target}
          pos={engine.pos}
          errorAt={lesson.lastError?.index ?? null}
          errorPositions={engine.errorPositions}
          tick={engine.strokes.length}
          highlight={highlight}
          scroll={scroll}
        />
        <div class="bar" role="progressbar" aria-valuenow={Math.round(progress * 100)}>
          <span style={{ width: `${progress * 100}%` }} />
        </div>
        <p class="hint">
          {lesson.capsLock ? (
            <strong class="warn">Die Feststelltaste (⇪) ist an. Bitte ausschalten.</strong>
          ) : finger && nextChar !== null ? (
            <>
              {needsShift && (
                <>
                  Halte <kbd>⇧</kbd> mit der anderen Hand und{' '}
                </>
              )}
              {needsShift ? 'drück' : 'Drück'} <kbd>{keyName(nextChar)}</kbd> mit dem{' '}
              <span class={`finger f-${finger}`}>{FINGER_NAMES_DATIVE[finger]}</span>
            </>
          ) : (
            ' '
          )}
        </p>
      </section>

      <Keyboard layout={app.layout} nextChar={nextChar} known={known} fresh={fresh} />

      {lesson.phaseDone && !confirming && (
        <div class="overlay" role="dialog" aria-live="polite">
          <div class="overlay-card">
            <p class="big">Geschafft!</p>
            <p>
              Weiter mit der <kbd>Leertaste</kbd>
            </p>
            <button class="primary" onClick={() => app.nextPhase()}>
              Weiter
            </button>
          </div>
        </div>
      )}

      {confirming && (
        <div class="overlay" role="alertdialog" aria-labelledby="abort-title">
          <div class="overlay-card">
            <p class="big" id="abort-title">
              Wirklich aufhören?
            </p>
            <p>Diese Runde zählt dann nicht.</p>
            <p>
              Aufhören mit <kbd>Esc</kbd>, weiter mit jeder anderen Taste
            </p>
            <div class="overlay-buttons">
              <button onClick={() => app.abortLesson()}>Aufhören</button>
              <button class="primary" onClick={() => setConfirm(false)} autoFocus>
                Weiter tippen
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
