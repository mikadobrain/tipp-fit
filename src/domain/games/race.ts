import { createEngine, reduce, type EngineState, type KeyStroke } from '../engine/engine';
import { clampTempo, GAME_RULES, stepTempo } from './tempo';

/**
 * Wettlauf: Das Tempo-Tier läuft im Zieltempo durch den Text, jeder richtige Buchstabe bringt
 * den Begleiter weiter. Der Lauf startet mit dem ersten Anschlag.
 */

/** Halbe Breite des Windschattens als Anteil der Strecke. */
export const RACE_ZONE = 0.07;
/** Ab diesem Anteil im Windschatten oder davor geht es beim nächsten Mal schneller. */
export const RACE_PROMOTE = 0.75;
/** Darunter geht es beim nächsten Mal langsamer. */
export const RACE_DROP = 0.35;
/** Genauigkeit vor Tempo: schneller nur mit mindestens 90 % richtigen Anschlägen. */
export const RACE_MIN_ACCURACY = 0.9;
/** Wer klar schneller tippt als das Tier, läuft beim nächsten Mal mit so viel vom eigenen Tempo. */
export const RACE_CATCH_UP = 0.9;
const SAMPLE_MS = 25;

export type Pace = 'in' | 'behind' | 'ahead';

export interface RaceGame {
  cpm: number;
  engine: EngineState;
  /** Zeit des ersten Anschlags; vorher steht das Tier am Start. */
  startAt: number | null;
  /** Zeitpunkt, an dem Zeichen i fertig war. */
  advances: number[];
  finishedAt: number | null;
}

export interface RaceSummary {
  /** Anteile der Laufzeit: im Windschatten, davor, dahinter. */
  inZone: number;
  ahead: number;
  behind: number;
  accuracy: number;
  /** Tatsächliches Tempo in Anschlägen pro Minute. */
  cpm: number;
  /** Tempo für den nächsten Lauf. */
  nextCpm: number;
}

export function createRace(text: string, cpm: number): RaceGame {
  return {
    cpm: clampTempo(cpm),
    engine: createEngine(text, 'block'),
    startAt: null,
    advances: [],
    finishedAt: null,
  };
}

export function raceStroke(state: RaceGame, stroke: KeyStroke): RaceGame {
  if (state.finishedAt !== null) return state;
  const [engine, effects] = reduce(state.engine, { type: 'stroke', stroke });
  const advanced = effects.some((e) => e.type === 'correct');
  const finished = effects.some((e) => e.type === 'finished');
  return {
    ...state,
    engine,
    startAt: state.startAt ?? stroke.t,
    advances: advanced ? [...state.advances, stroke.t] : state.advances,
    finishedAt: finished ? stroke.t : null,
  };
}

/** Position des Tempo-Tiers 0..1 zur Zeit `now`. */
export function animalAt(state: RaceGame, now: number): number {
  if (state.startAt === null) return 0;
  const chars = ((now - state.startAt) * state.cpm) / 60_000;
  return Math.min(1, Math.max(0, chars / state.engine.target.length));
}

function playerAt(state: RaceGame, now: number): number {
  let count = 0;
  for (const t of state.advances) if (t <= now) count += 1;
  return count / state.engine.target.length;
}

export function paceOf(player: number, animal: number): Pace {
  if (player < animal - RACE_ZONE) return 'behind';
  if (player > animal + RACE_ZONE) return 'ahead';
  return 'in';
}

export function racePositions(
  state: RaceGame,
  now: number,
): { player: number; animal: number; pace: Pace } {
  const player = state.engine.pos / state.engine.target.length;
  const animal = animalAt(state, state.finishedAt ?? now);
  return { player, animal, pace: paceOf(player, animal) };
}

export function raceSummary(state: RaceGame): RaceSummary {
  const strokes = state.engine.strokes;
  const correct = strokes.filter((s) => s.correct).length;
  const accuracy = strokes.length > 0 ? correct / strokes.length : 0;
  const start = state.startAt;
  const end = state.finishedAt ?? state.advances[state.advances.length - 1] ?? start;
  let inZone = 0;
  let ahead = 0;
  let samples = 0;
  if (start !== null && end !== null && end > start) {
    for (let t = start; t <= end; t += SAMPLE_MS) {
      const pace = paceOf(playerAt(state, t), animalAt(state, t));
      if (pace === 'in') inZone += 1;
      if (pace === 'ahead') ahead += 1;
      samples += 1;
    }
  }
  const share = (n: number) => (samples > 0 ? n / samples : 0);
  const minutes = start !== null && end !== null && end > start ? (end - start) / 60_000 : 0;
  const cpm = minutes > 0 ? Math.round(state.advances.length / minutes) : 0;
  const good = share(inZone) + share(ahead);
  const { step } = GAME_RULES.race;
  const nextCpm =
    good >= RACE_PROMOTE && accuracy >= RACE_MIN_ACCURACY
      ? Math.max(
          stepTempo(state.cpm, step, 1),
          clampTempo(Math.round((cpm * RACE_CATCH_UP) / 5) * 5),
        )
      : good < RACE_DROP
        ? stepTempo(state.cpm, step, -1)
        : state.cpm;
  return {
    inZone: share(inZone),
    ahead: share(ahead),
    behind: samples > 0 ? 1 - share(inZone) - share(ahead) : 0,
    accuracy,
    cpm,
    nextCpm,
  };
}
