/** Gleichverteilte Zufallszahlen in [0, 1). Im Kern immer seedbar, nie `Math.random()`. */
export interface RandomSource {
  next(): number;
}

/**
 * sfc32: kleiner, schneller PRNG mit 128 Bit Zustand.
 * Derselbe Seed erzeugt immer dieselbe Folge.
 */
export function sfc32(seed: number): RandomSource {
  let a = seed | 0;
  let b = 0x9e3779b9 | 0;
  let c = 0x243f6a88 | 0;
  let d = (0xb7e15162 ^ seed) | 0;
  const step = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
  // Aufwärmen, damit ähnliche Seeds nicht ähnlich starten.
  for (let i = 0; i < 15; i++) step();
  return { next: step };
}

export function randomInt(rng: RandomSource, minInclusive: number, maxInclusive: number): number {
  return minInclusive + Math.floor(rng.next() * (maxInclusive - minInclusive + 1));
}

export function pick<T>(rng: RandomSource, items: readonly T[]): T {
  if (items.length === 0) throw new Error('pick: leere Liste');
  return items[Math.floor(rng.next() * items.length)] as T;
}

/** Gewichtete Ziehung; Gewichte müssen größer 0 sein. */
export function pickWeighted<T>(
  rng: RandomSource,
  items: readonly T[],
  weight: (item: T) => number,
): T {
  if (items.length === 0) throw new Error('pickWeighted: leere Liste');
  let total = 0;
  for (const item of items) total += weight(item);
  let r = rng.next() * total;
  for (const item of items) {
    r -= weight(item);
    if (r < 0) return item;
  }
  return items[items.length - 1] as T;
}
