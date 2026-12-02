import type { Phase } from '../course/types';
import { pick, pickWeighted, randomInt, type RandomSource } from '../random/random';

export interface Exercise {
  phase: Phase;
  text: string;
}

export interface ExerciseContext {
  /** Kumulativ erlaubte Zeichen inklusive Leerzeichen. */
  allowed: ReadonlySet<string>;
  /** Neue Tasten der Lektion ohne Leerzeichen. */
  newKeys: readonly string[];
  /** Gewicht je Zeichen (Konzept, Abschnitt 5). */
  weights: ReadonlyMap<string, number>;
  /** Echte Wörter, bereits gefiltert und in passender Schreibweise. */
  words: readonly string[];
  minWords: number;
  targetLength: number;
}

export const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'ä', 'ö', 'ü']);
const HOME_KEYS = ['a', 's', 'd', 'f', 'j', 'k', 'l', 'ö'];
const RECENT_WORDS = 20;
/** Wie oft jede neue Taste in Finger- und Mischübung mindestens vorkommt. */
const MIN_NEW_KEY_HITS = 8;

function letters(ctx: ExerciseContext): string[] {
  return [...ctx.allowed].filter((c) => c !== ' ');
}

function weightOf(ctx: ExerciseContext, char: string): number {
  return ctx.weights.get(char) ?? 1;
}

/** Hängt Einheiten mit Leerzeichen an, bis die Zielgröße erreicht ist. */
function fill(targetLength: number, next: () => string): string {
  const parts: string[] = [];
  let length = 0;
  let guard = 0;
  while (length < targetLength && guard++ < 1000) {
    const part = next();
    parts.push(part);
    length += part.length + (parts.length > 1 ? 1 : 0);
  }
  return parts.join(' ');
}

/** Zieht ein Zeichen, aber nicht dreimal dasselbe hintereinander. */
function nextChar(
  rng: RandomSource,
  pool: readonly string[],
  prev: string,
  weight: (c: string) => number,
): string {
  for (let attempt = 0; attempt < 5; attempt++) {
    const c = pickWeighted(rng, pool, weight);
    if (!(prev.length >= 2 && prev.endsWith(c + c))) return c;
  }
  return pickWeighted(rng, pool, weight);
}

function group(
  rng: RandomSource,
  pool: readonly string[],
  min: number,
  max: number,
  weight: (c: string) => number,
): string {
  const size = randomInt(rng, min, max);
  let g = '';
  while (g.length < size) g += nextChar(rng, pool, g, weight);
  return g;
}

/** Stellt sicher, dass jede neue Taste oft genug vorkommt. */
function ensureNewKeys(
  text: string,
  ctx: ExerciseContext,
  rng: RandomSource,
  pool: readonly string[],
): string {
  const minHits = Math.min(MIN_NEW_KEY_HITS, Math.floor(ctx.targetLength / 4));
  let result = text;
  for (const key of ctx.newKeys) {
    let guard = 0;
    while ([...result].filter((c) => c === key).length < minHits && guard++ < 20) {
      const partner = pick(rng, pool);
      result += ` ${key}${partner}${key}`;
    }
  }
  return result;
}

export function introText(ctx: ExerciseContext): string {
  const keys = ctx.newKeys.length > 0 ? ctx.newKeys : letters(ctx).slice(0, 2);
  const blocks = keys.map((k) => k.repeat(3));
  return [...blocks, ...blocks].join(' ');
}

export function drillText(ctx: ExerciseContext, rng: RandomSource): string {
  const all = letters(ctx);
  const focus = ctx.newKeys.length > 0 ? [...ctx.newKeys] : all;
  const home = HOME_KEYS.filter((k) => ctx.allowed.has(k));
  const pool = [...new Set([...focus, ...home])];
  const weight = (c: string) => (focus.includes(c) ? 3 : 1);
  const text = fill(ctx.targetLength, () => group(rng, pool, 2, 5, weight));
  return ensureNewKeys(text, ctx, rng, pool);
}

export function mixText(ctx: ExerciseContext, rng: RandomSource): string {
  const pool = letters(ctx);
  const text = fill(ctx.targetLength, () => group(rng, pool, 3, 5, (c) => weightOf(ctx, c)));
  return ensureNewKeys(text, ctx, rng, pool);
}

export function canMakePseudoWords(ctx: ExerciseContext): boolean {
  const ls = letters(ctx);
  return ls.some((c) => VOWELS.has(c)) && ls.some((c) => !VOWELS.has(c));
}

/** Aussprechbare Kunstwörter aus Silbenmustern, z.B. "laki dafo". */
export function pseudoText(ctx: ExerciseContext, rng: RandomSource): string {
  const ls = letters(ctx);
  const vowels = ls.filter((c) => VOWELS.has(c));
  const consonants = ls.filter((c) => !VOWELS.has(c));
  const patterns = ['CV', 'CVC', 'CVCV', 'VCV', 'CVCVC'];
  const w = (c: string) => weightOf(ctx, c);
  return fill(ctx.targetLength, () => {
    const pattern = pick(rng, patterns);
    let word = '';
    for (const slot of pattern) word += pickWeighted(rng, slot === 'V' ? vowels : consonants, w);
    return word;
  });
}

export function canMakeWords(ctx: ExerciseContext): boolean {
  return new Set(ctx.words).size >= ctx.minWords;
}

/** Echte Wörter, gewichtet nach neuen und schwachen Tasten, ohne schnelle Wiederholung. */
export function wordText(ctx: ExerciseContext, rng: RandomSource): string {
  const words = [...new Set(ctx.words)];
  const score = (word: string) => {
    let sum = 0;
    for (const c of word) sum += weightOf(ctx, c.toLowerCase());
    return sum / word.length;
  };
  const recent: string[] = [];
  return fill(ctx.targetLength, () => {
    const fresh = words.filter((w) => !recent.includes(w));
    const word = pickWeighted(rng, fresh.length > 0 ? fresh : words, score);
    recent.push(word);
    if (recent.length > Math.min(RECENT_WORDS, words.length - 1)) recent.shift();
    return word;
  });
}

/**
 * Erzeugt den Text einer Phase. Fehlt Material, weicht der Generator aus:
 * Wörter → Kunstwörter → Mischübung (Konzept, Abschnitt 4).
 */
export function generate(phase: Phase, ctx: ExerciseContext, rng: RandomSource): Exercise {
  switch (phase) {
    case 'intro':
      return { phase, text: introText(ctx) };
    case 'drill':
      return { phase, text: drillText(ctx, rng) };
    case 'mix':
      return { phase, text: mixText(ctx, rng) };
    case 'pseudo':
      return canMakePseudoWords(ctx)
        ? { phase, text: pseudoText(ctx, rng) }
        : { phase: 'mix', text: mixText(ctx, rng) };
    case 'words':
      if (canMakeWords(ctx)) return { phase, text: wordText(ctx, rng) };
      return generate('pseudo', ctx, rng);
    case 'test': {
      const text = canMakeWords(ctx)
        ? wordText(ctx, rng)
        : canMakePseudoWords(ctx)
          ? pseudoText(ctx, rng)
          : mixText(ctx, rng);
      return { phase, text };
    }
  }
}
