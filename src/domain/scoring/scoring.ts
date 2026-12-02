import type { StarRule } from '../course/types';

export type Stars = 0 | 1 | 2 | 3;

/** Sterne aus Genauigkeit und Tempo; Regeln kommen aus der Kursdatei. */
export function starsFor(
  accuracy: number,
  cpm: number,
  targetCpm: number,
  rules: readonly [StarRule, StarRule, StarRule],
): Stars {
  let stars: Stars = 0;
  rules.forEach((rule, i) => {
    const fastEnough = rule.speedFactor === 0 || cpm >= targetCpm * rule.speedFactor;
    if (accuracy >= rule.minAccuracy && fastEnough) stars = (i + 1) as Stars;
  });
  return stars;
}

export interface SpeedAnimal {
  id: 'snail' | 'turtle' | 'rabbit' | 'horse' | 'cheetah';
  name: string;
  minCpm: number;
}

/** Tempo als Tier, Grenzen in Anschlägen pro Minute (Konzept, Abschnitt 11). */
export const SPEED_ANIMALS: readonly SpeedAnimal[] = [
  { id: 'snail', name: 'Schnecke', minCpm: 0 },
  { id: 'turtle', name: 'Schildkröte', minCpm: 40 },
  { id: 'rabbit', name: 'Hase', minCpm: 80 },
  { id: 'horse', name: 'Pferd', minCpm: 120 },
  { id: 'cheetah', name: 'Gepard', minCpm: 180 },
];

export function speedAnimal(cpm: number): SpeedAnimal {
  let result = SPEED_ANIMALS[0] as SpeedAnimal;
  for (const animal of SPEED_ANIMALS) if (cpm >= animal.minCpm) result = animal;
  return result;
}
