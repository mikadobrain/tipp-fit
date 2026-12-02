import { pickWeighted, type RandomSource } from '../random/random';

/** Gewicht der Leertaste in den Takt-Spielen: kommt vor, aber nicht dauernd. */
const SPACE_WEIGHT = 0.3;

/**
 * Zufällige Zeichenfolge für die Takt-Spiele aus den bekannten Tasten.
 * Schwache Tasten kommen öfter (Gewichte aus der Statistik), dasselbe Zeichen nie dreimal in Folge.
 */
export function gameChars(
  weights: ReadonlyMap<string, number>,
  count: number,
  rng: RandomSource,
): string[] {
  const keys = [...weights.keys()].filter((k) => [...k].length === 1);
  if (keys.length === 0) return [];
  const weight = (k: string) => (k === ' ' ? SPACE_WEIGHT : (weights.get(k) ?? 1));
  const result: string[] = [];
  while (result.length < count) {
    const a = result[result.length - 1];
    const b = result[result.length - 2];
    const options =
      a !== undefined && a === b && keys.length > 1 ? keys.filter((k) => k !== a) : keys;
    const char = pickWeighted(rng, options, weight);
    // Nicht mit der Leertaste beginnen oder enden.
    if (char === ' ' && (result.length === 0 || result.length === count - 1) && keys.length > 1) {
      continue;
    }
    result.push(char);
  }
  return result;
}
