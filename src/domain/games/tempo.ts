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
  /** Verpasste Ziele in Folge bis zu einem Schritt zurück. */
  dropAfter: number;
  /** Schrittweite in Anschlägen pro Minute. */
  step: number;
}

export const GAME_RULES: Record<GameId, GameRules> = {
  rally: { roundLength: 30, series: 10, dropAfter: 3, step: 5 },
  band: { roundLength: 32, series: 16, dropAfter: 3, step: 5 },
  race: { roundLength: 0, series: 0, dropAfter: 0, step: 10 },
};

export function clampTempo(cpm: number): number {
  return Math.min(TEMPO_MAX, Math.max(TEMPO_MIN, Math.round(cpm)));
}

/** Das nächste Tempo-Tier über diesem Tempo, oder null beim Gepard. */
export function nextAnimal(cpm: number): SpeedAnimal | null {
  return SPEED_ANIMALS.find((a) => a.minCpm > cpm) ?? null;
}

/** Wie viele Schritte bis zum nächsten Tier fehlen (mindestens 1), oder null beim Gepard. */
export function stepsToNextAnimal(cpm: number, step: number): number | null {
  const next = nextAnimal(cpm);
  if (!next) return null;
  return Math.max(1, Math.ceil((next.minCpm - cpm) / step));
}
