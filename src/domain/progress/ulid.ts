import { CROCKFORD_ALPHABET } from '../codec/base32';

/**
 * ULID nach Spezifikation: 48 Bit Zeit (10 Zeichen) + 80 Bit Zufall (16 Zeichen).
 * Die Zufallsquelle wird übergeben, damit der Kern ohne `crypto` testbar bleibt.
 */
export function makeUlid(now: number, randomUint32: () => number): string {
  let time = '';
  let t = Math.floor(now);
  for (let i = 0; i < 10; i++) {
    time = CROCKFORD_ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let rand = '';
  while (rand.length < 16) {
    let r = randomUint32() >>> 0;
    for (let i = 0; i < 6 && rand.length < 16; i++) {
      rand += CROCKFORD_ALPHABET[r & 31];
      r >>>= 5;
    }
  }
  return time + rand;
}
