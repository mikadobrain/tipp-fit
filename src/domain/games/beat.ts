import {
  clampTempo,
  GAME_RULES,
  ROUND_BONUS_SHARE,
  stepsToNextAnimal,
  stepTempo,
  type GameRules,
} from './tempo';

/**
 * Takt-Spiele Ballwechsel und Tier-Kapelle: Ziele kommen in festem Abstand, jedes hat einen
 * Sollzeitpunkt. Wer die richtige Taste nah am Sollzeitpunkt drückt, trifft.
 * Reiner Zustand ohne Uhr: Zeiten kommen von außen (ms, gleiche Zeitbasis wie die Anschläge).
 */

/** Fenster als Anteil des Abstands zwischen zwei Zielen (Design-Vorschlag). */
export const PERFECT_WINDOW = 0.12;
export const GOOD_WINDOW = 0.35;
/** Bis hierhin zählt ein Anschlag noch für das Ziel, danach ist es verpasst. */
export const CATCH_WINDOW = 0.5;
/** Flugzeit eines Ziels in Abständen. Damit ist die Zone im Bild immer gleich breit. */
export const TRAVEL_BEATS = 4;
/** Vorlauf vor dem ersten Ziel in ms. */
export const LEAD_MS = 600;

export type HitGrade = 'perfect' | 'good' | 'early' | 'late';
export type BeatResult = HitGrade | 'miss';
export type BeatGameId = 'rally' | 'band';

export interface BeatTarget {
  char: string;
  /** Sollzeitpunkt in ms. */
  due: number;
  /** Abstand zum Vorgänger beim Planen in ms; bestimmt die Flugzeit. */
  interval: number;
  result?: BeatResult;
  /** Versatz zum Sollzeitpunkt in Abständen, -0.5 (früh) bis 0.5 (spät). */
  offset?: number;
  resolvedAt?: number;
}

export type BeatFeedback =
  | { kind: BeatResult; at: number }
  | { kind: 'too-early'; at: number }
  | { kind: 'faster' | 'slower'; at: number; cpm: number };

export interface BeatGame {
  game: BeatGameId;
  rules: GameRules;
  /** Aktuelles Tempo in Anschlägen pro Minute. */
  cpm: number;
  startCpm: number;
  /** Höchstes Tempo in dieser Runde. */
  maxCpm: number;
  /** Noch nicht geplante Zeichen. */
  pending: string[];
  targets: BeatTarget[];
  /** Index des ersten offenen Ziels. */
  next: number;
  /** Treffer im Fenster in Folge seit dem letzten Tempo-Schritt. */
  series: number;
  /** Schnellstart: Schritte mit kurzer Serie, die noch übrig sind; der erste Patzer beendet ihn. */
  quickLeft: number;
  /** Treffer im Fenster in Folge (Beifall). */
  streak: number;
  missesInRow: number;
  hits: number;
  inWindow: number;
  perfect: number;
  misses: number;
  wrong: number;
  feedback: BeatFeedback | null;
  finished: boolean;
}

export function intervalOf(cpm: number): number {
  return 60_000 / cpm;
}

export function gradeOf(dt: number, interval: number): HitGrade {
  const a = Math.abs(dt) / interval;
  if (a <= PERFECT_WINDOW) return 'perfect';
  if (a <= GOOD_WINDOW) return 'good';
  return dt < 0 ? 'early' : 'late';
}

export function isInWindow(result: BeatResult | undefined): boolean {
  return result === 'perfect' || result === 'good';
}

/** Plant Ziele, sobald sie ins Bild kommen; ein neues Tempo gilt ab dem nächsten Ziel. */
function schedule(state: BeatGame, now: number): BeatGame {
  let { pending, targets } = state;
  const interval = intervalOf(state.cpm);
  while (pending.length > 0) {
    const last = targets[targets.length - 1];
    const due = last
      ? Math.max(last.due + interval, now + TRAVEL_BEATS * interval)
      : now + LEAD_MS + TRAVEL_BEATS * interval;
    if (last && due - TRAVEL_BEATS * interval > now) break;
    const [char, ...rest] = pending;
    targets = [...targets, { char: char as string, due, interval }];
    pending = rest;
  }
  return pending === state.pending ? state : { ...state, pending, targets };
}

export function createBeatGame(
  game: BeatGameId,
  chars: readonly string[],
  cpm: number,
  t0: number,
): BeatGame {
  const tempo = clampTempo(cpm);
  return schedule(
    {
      game,
      rules: GAME_RULES[game],
      cpm: tempo,
      startCpm: tempo,
      maxCpm: tempo,
      pending: [...chars],
      targets: [],
      next: 0,
      series: 0,
      quickLeft: GAME_RULES[game].quickSteps,
      streak: 0,
      missesInRow: 0,
      hits: 0,
      inWindow: 0,
      perfect: 0,
      misses: 0,
      wrong: 0,
      feedback: null,
      finished: chars.length === 0,
    },
    t0,
  );
}

function resolve(state: BeatGame, result: BeatResult, offset: number | null, t: number): BeatGame {
  const index = state.next;
  const target = state.targets[index];
  if (!target) return state;
  const resolved: BeatTarget = {
    ...target,
    result,
    resolvedAt: t,
    ...(offset !== null ? { offset } : {}),
  };
  const targets = state.targets.map((x, i) => (i === index ? resolved : x));
  const { rules } = state;
  let { cpm, series, quickLeft, streak, missesInRow, hits, inWindow, perfect, misses } = state;
  let feedback: BeatFeedback = { kind: result, at: t };

  if (result === 'miss') {
    misses += 1;
    series = 0;
    streak = 0;
    quickLeft = 0;
    missesInRow += 1;
    if (missesInRow >= rules.dropAfter) {
      missesInRow = 0;
      const slower = stepTempo(cpm, rules.step, -1);
      if (slower < cpm) feedback = { kind: 'slower', at: t, cpm: slower };
      cpm = slower;
    }
  } else {
    hits += 1;
    missesInRow = 0;
    if (isInWindow(result)) {
      inWindow += 1;
      if (result === 'perfect') perfect += 1;
      series += 1;
      streak += 1;
      if (series >= (quickLeft > 0 ? rules.quickSeries : rules.series)) {
        series = 0;
        quickLeft = Math.max(0, quickLeft - 1);
        const faster = stepTempo(cpm, rules.step, 1);
        if (faster > cpm) feedback = { kind: 'faster', at: t, cpm: faster };
        cpm = faster;
      }
    } else {
      series = 0;
      streak = 0;
      quickLeft = 0;
    }
  }

  const next = index + 1;
  return {
    ...state,
    targets,
    next,
    cpm,
    maxCpm: Math.max(state.maxCpm, cpm),
    series,
    quickLeft,
    streak,
    missesInRow,
    hits,
    inWindow,
    perfect,
    misses,
    feedback,
    finished: state.pending.length === 0 && next >= targets.length,
  };
}

/** Zeit vergeht: verpasste Ziele abschließen, neue Ziele planen. Ohne Änderung derselbe Zustand. */
export function beatTick(state: BeatGame, now: number): BeatGame {
  if (state.finished) return state;
  let s = state;
  for (;;) {
    const target = s.targets[s.next];
    if (!target || now <= target.due + CATCH_WINDOW * target.interval) break;
    s = resolve(s, 'miss', null, target.due + CATCH_WINDOW * target.interval);
    if (s.finished) return s;
  }
  return schedule(s, now);
}

/** Ein Anschlag. Falsche Tasten zählen nur als Fehler, das Ziel bleibt offen. */
export function beatPress(state: BeatGame, char: string, t: number): BeatGame {
  const s = beatTick(state, t);
  if (s.finished) return s;
  const target = s.targets[s.next];
  if (!target) return s;
  const dt = t - target.due;
  if (char !== target.char) return { ...s, wrong: s.wrong + 1 };
  if (dt < -CATCH_WINDOW * target.interval) {
    return { ...s, feedback: { kind: 'too-early', at: t } };
  }
  return resolve(s, gradeOf(dt, target.interval), dt / target.interval, t);
}

/** Wie weit ein Ziel noch fliegt: 1 beim Auftauchen, 0 am Sollzeitpunkt, negativ danach. */
export function travelOf(target: BeatTarget, now: number): number {
  return (target.due - now) / (TRAVEL_BEATS * target.interval);
}

/** Breite des Fensters "gut" als Anteil der Flugstrecke; gleich bei jedem Tempo. */
export const WINDOW_SHARE = (2 * GOOD_WINDOW) / TRAVEL_BEATS;

/** Beifall 0 bis 3 aus der Serie im Fenster. */
export function applauseOf(state: BeatGame): 0 | 1 | 2 | 3 {
  return Math.min(3, Math.floor(state.streak / 4)) as 0 | 1 | 2 | 3;
}

/** Treffer in Folge, die gerade für einen Tempo-Schritt nötig sind. */
export function seriesLength(state: BeatGame): number {
  return state.quickLeft > 0 ? state.rules.quickSeries : state.rules.series;
}

/** Treffer bis zum nächsten Tempo-Schritt in dieser Serie. */
export function hitsToNextStep(state: BeatGame): number {
  return seriesLength(state) - state.series;
}

/** Treffer bis zum nächsten Tempo-Tier, oder null beim Gepard. */
export function hitsToNextAnimal(state: BeatGame): number | null {
  const steps = stepsToNextAnimal(state.cpm, state.rules.step);
  if (steps === null) return null;
  let hits = hitsToNextStep(state);
  for (let i = 1; i < steps; i++) {
    hits += i < state.quickLeft ? state.rules.quickSeries : state.rules.series;
  }
  return hits;
}

/**
 * Starttempo der nächsten Runde: das Tempo am Ende, nach einer sehr sicheren Runde
 * (mindestens ROUND_BONUS_SHARE der Ziele im Fenster) einen Schritt schneller.
 */
export function nextRoundCpm(state: BeatGame): number {
  const total = state.targets.length;
  const sure = total > 0 && state.inWindow / total >= ROUND_BONUS_SHARE;
  return sure ? stepTempo(state.cpm, state.rules.step, 1) : clampTempo(state.cpm);
}
