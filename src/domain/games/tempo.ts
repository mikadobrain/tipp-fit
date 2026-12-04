import { SPEED_ANIMALS, type SpeedAnimal } from '../scoring/scoring';
import type { GameId } from './types';

/** Tempo in Anschlägen pro Minute; Stufen wie die Tempo-Tiere, dazwischen kleine Schritte. */
export const TEMPO_MIN = 20;
export const TEMPO_MAX = 240;
export const START_TEMPO = 25;

export interface GameRules {
  /** Ziele je Runde (Takt-Spiele); 0 beim Wettlauf, dort zählt der Text. */
  roundLength: number;
  /** Treffer im Fenster in Folge bis zum nächsten Tempo-Schritt. */
  series: number;
  /** Schnellstart: Bis zum ersten Patzer einer Runde reichen so viele Treffer in Folge ... */
  quickSeries: number;
  /** ... für höchstens so viele Schritte. */
  quickSteps: number;
  /** Verpasste Ziele in Folge bis zu einem Schritt zurück. */
  dropAfter: number;
  /** Kleinste Schrittweite in Anschlägen pro Minute; bei hohem Tempo wird der Schritt größer. */
  step: number;
}

export const GAME_RULES: Record<GameId, GameRules> = {
  rally: { roundLength: 30, series: 6, quickSeries: 3, quickSteps: 4, dropAfter: 3, step: 5 },
  band: { roundLength: 32, series: 8, quickSeries: 4, quickSteps: 4, dropAfter: 3, step: 5 },
  race: { roundLength: 0, series: 0, quickSeries: 0, quickSteps: 0, dropAfter: 0, step: 10 },
};

/** Ein Schritt ist etwa ein Zehntel des Tempos, auf 5 gerundet. */
export const STEP_SHARE = 0.1;
/** So viele Ziele einer Runde im Fenster: Die nächste Runde startet einen Schritt schneller. */
export const ROUND_BONUS_SHARE = 0.85;
/** Startet ein Spiel, gilt mindestens dieser Anteil des Lektionstempos (siehe `startTempo`). */
export const LESSON_START_SHARE = 0.6;
/** So viele zuletzt gespielte Lektionen bestimmen das Lektionstempo. */
const LESSON_SAMPLE = 5;

const round5 = (cpm: number) => Math.round(cpm / 5) * 5;

/** Schrittweite bei diesem Tempo: 5 bei der Schnecke, 10 beim Hasen, 20 beim Gepard. */
export function stepFor(cpm: number, minStep: number): number {
  return Math.max(minStep, round5(cpm * STEP_SHARE));
}

/** Tempo einen Schritt schneller oder langsamer. */
export function stepTempo(cpm: number, minStep: number, direction: 1 | -1): number {
  return clampTempo(cpm + direction * stepFor(cpm, minStep));
}

/**
 * Typisches Tempo aus den Lektionen: Median der Bestwerte der zuletzt gespielten Lektionen.
 * Null, solange es keine gibt (z.B. nur per Zaubercode übernommen).
 */
export function lessonTempo(
  lessons: readonly { stars: number; bestCpm: number; lastPlayedAt: number }[],
): number | null {
  const recent = lessons
    .filter((l) => l.stars >= 1 && l.bestCpm > 0)
    .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, LESSON_SAMPLE)
    .map((l) => l.bestCpm)
    .sort((a, b) => a - b);
  if (recent.length === 0) return null;
  const mid = Math.floor(recent.length / 2);
  return recent.length % 2
    ? (recent[mid] as number)
    : ((recent[mid - 1] as number) + (recent[mid] as number)) / 2;
}

/**
 * Starttempo eines Spiels: das gespeicherte Tempo, aber nie weit unter dem, was das Kind in
 * Lektionen schon schafft. So beginnt niemand bei der Schnecke, der längst Hase ist.
 */
export function startTempo(recordCpm: number, lessonCpm: number | null): number {
  if (lessonCpm === null) return clampTempo(recordCpm);
  return clampTempo(Math.max(recordCpm, round5(lessonCpm * LESSON_START_SHARE)));
}

export function clampTempo(cpm: number): number {
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(cpm)));
}

/** Das nächste Tempo-Tier über diesem Tempo, oder null beim Gepard. */
export function nextAnimal(cpm: number): SpeedAnimal | null {
  return SPEED_ANIMALS.find((a) => a.minCpm > cpm) ?? null;
}

/** Wie viele Schritte bis zum nächsten Tier fehlen (mindestens 1), oder null beim Gepard. */
export function stepsToNextAnimal(cpm: number, minStep: number): number | null {
  const next = nextAnimal(cpm);
  if (!next) return null;
  let steps = 0;
  for (let t = cpm; t < next.minCpm && steps < 100; t = stepTempo(t, minStep, 1)) steps++;
  return Math.max(1, steps);
}
