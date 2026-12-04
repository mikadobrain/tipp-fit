import type { LessonPhase, Phase, SelectorWeights } from '../course/types';
import { pick, pickWeighted, randomInt, type RandomSource } from '../random/random';
import { selectUnits, type Candidate } from '../selection/selector';

export interface Exercise {
  phase: Phase;
  text: string;
}

export interface SelectionConfig {
  weights: SelectorWeights;
  preferredDifficulty: number;
  ownShare: number;
  /** Zuletzt geübte Einheiten; wird über alle Phasen einer Sitzung geteilt. */
  recent: string[];
}

export interface ExerciseContext {
  /** Kumulativ erlaubte Zeichen inklusive Leerzeichen (ohne den Platzhalter "Shift"). */
  allowed: ReadonlySet<string>;
  /** Neue Zeichen der Lektion ohne Leerzeichen. */
  newKeys: readonly string[];
  /** Die Umschalttaste ist in dieser Lektion neu. */
  newShift: boolean;
  /** Großbuchstaben sind bereits erlaubt. */
  shift: boolean;
  /** Die Enter-Taste ist in dieser Lektion neu. */
  newEnter: boolean;
  /** Enter ist bekannt; `placeReturns` setzt Zeilenumbrüche an Wort- und Satzgrenzen. */
  enter: boolean;
  /** Gewicht je Zeichen (Konzept, Abschnitt 5). */
  weights: ReadonlyMap<string, number>;
  /** Ziele für den Selektor: Zeichen oder Paar -> gewünschte Anzahl. */
  targets: ReadonlyMap<string, number>;
  words: readonly Candidate[];
  sentences: readonly Candidate[];
  selection: SelectionConfig;
  minWords: number;
  minSentences: number;
  targetLength: number;
}

export const VOWELS = new Set(['a', 'e', 'i', 'o', 'u', 'ä', 'ö', 'ü']);
const HOME_KEYS = ['a', 's', 'd', 'f', 'j', 'k', 'l', 'ö'];
/** Wie oft jede neue Taste in Finger- und Mischübung mindestens vorkommt. */
const MIN_NEW_KEY_HITS = 8;

const isLetter = (c: string) => /\p{L}/u.test(c);
const isDigit = (c: string) => /[0-9]/.test(c);

function letters(ctx: ExerciseContext): string[] {
  return [...ctx.allowed].filter((c) => c.length === 1 && isLetter(c));
}

function symbols(ctx: ExerciseContext): string[] {
  return [...ctx.allowed].filter((c) => c.length === 1 && c !== ' ' && !isLetter(c) && !isDigit(c));
}

function digits(ctx: ExerciseContext): string[] {
  return [...ctx.allowed].filter((c) => c.length === 1 && isDigit(c));
}

function weightOf(ctx: ExerciseContext, char: string): number {
  return ctx.weights.get(char) ?? 1;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** Hängt Einheiten mit Leerzeichen an, bis die Zielgröße erreicht ist. */
function fill(targetLength: number, next: () => string): string {
  const parts: string[] = [];
  let length = 0;
  let guard = 0;
  while (length < targetLength && guard++ < 1000) {
    const part = next();
    if (part.length === 0) continue;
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

/** Baut ein Satz- oder Sonderzeichen sinnvoll an eine Buchstabengruppe. */
function decorate(base: string, char: string): string {
  if (isDigit(char)) return char;
  if (char === '(' || char === ')') return `(${base})`;
  if (char === '"') return `"${base}"`;
  if ('-/&+=*'.includes(char)) return `${base}${char}${base.slice(0, 2)}`;
  if ('$%§#'.includes(char)) return `${base.length}${char}`;
  return `${base}${char}`;
}

/** Stellt sicher, dass jede neue Taste oft genug vorkommt. */
function ensureNewKeys(
  text: string,
  ctx: ExerciseContext,
  rng: RandomSource,
  pool: readonly string[],
): string {
  // Viele neue Zeichen auf einmal (z.B. Sonderzeichen) teilen sich die Übung.
  const perKey = Math.floor(ctx.targetLength / (2 * Math.max(1, ctx.newKeys.length)));
  const minHits = Math.max(2, Math.min(MIN_NEW_KEY_HITS, perKey));
  let result = text;
  for (const key of ctx.newKeys) {
    let guard = 0;
    while ([...result].filter((c) => c === key).length < minHits && guard++ < 20) {
      const base = `${pick(rng, pool)}${pick(rng, pool)}`;
      result += ' ' + (isLetter(key) ? `${key}${pick(rng, pool)}${key}` : decorate(base, key));
    }
  }
  return result;
}

export function introText(ctx: ExerciseContext): string {
  if (ctx.newShift) {
    const home = HOME_KEYS.filter((k) => ctx.allowed.has(k)).slice(0, 4);
    const blocks = home.map((k) => `${k.toUpperCase()}${k}${k}`);
    return [...blocks, ...blocks].join(' ');
  }
  const keys = ctx.newKeys.length > 0 ? ctx.newKeys : letters(ctx).slice(0, 2);
  const blocks = keys.map((k) => (isLetter(k) || isDigit(k) ? k.repeat(3) : decorate('fj', k)));
  return [...blocks, ...blocks].join(' ');
}

export function drillText(ctx: ExerciseContext, rng: RandomSource): string {
  const all = letters(ctx);
  const home = HOME_KEYS.filter((k) => ctx.allowed.has(k));
  const letterFocus = ctx.newKeys.filter(isLetter);
  const otherFocus = ctx.newKeys.filter((k) => !isLetter(k));
  const pool = [...new Set([...(letterFocus.length > 0 ? letterFocus : all), ...home])];
  const weight = (c: string) => (letterFocus.includes(c) ? 3 : 1);

  let text: string;
  if (ctx.newShift) {
    text = fill(ctx.targetLength, () => capitalize(group(rng, pool, 2, 4, weight)));
  } else if (otherFocus.length > 0 && otherFocus.every(isDigit)) {
    text = fill(ctx.targetLength, () => group(rng, otherFocus, 2, 4, () => 1));
  } else if (otherFocus.length > 0) {
    text = fill(ctx.targetLength, () =>
      decorate(group(rng, pool, 2, 4, weight), pick(rng, otherFocus)),
    );
  } else {
    text = fill(ctx.targetLength, () => group(rng, pool, 2, 5, weight));
  }
  return ensureNewKeys(text, ctx, rng, pool);
}

export function mixText(ctx: ExerciseContext, rng: RandomSource): string {
  const pool = letters(ctx);
  const extra = [...symbols(ctx), ...digits(ctx)];
  const text = fill(ctx.targetLength, () => {
    let g = group(rng, pool, 3, 5, (c) => weightOf(ctx, c));
    if (ctx.shift && rng.next() < 0.25) g = capitalize(g);
    if (extra.length > 0 && rng.next() < 0.25) {
      g = decorate(
        g,
        pickWeighted(rng, extra, (c) => weightOf(ctx, c)),
      );
    }
    return g;
  });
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
    return ctx.shift && rng.next() < 0.3 ? capitalize(word) : word;
  });
}

export function canMakeWords(ctx: ExerciseContext): boolean {
  return new Set(ctx.words.map((c) => c.text)).size >= ctx.minWords;
}

export function canMakeSentences(ctx: ExerciseContext): boolean {
  return new Set(ctx.sentences.map((c) => c.text)).size >= ctx.minSentences;
}

function select(
  ctx: ExerciseContext,
  candidates: readonly Candidate[],
  length: number,
  rng: RandomSource,
): string[] {
  return selectUnits(
    {
      candidates,
      targets: ctx.targets,
      preferredDifficulty: ctx.selection.preferredDifficulty,
      ownShare: ctx.selection.ownShare,
      targetLength: length,
      weights: ctx.selection.weights,
      recent: ctx.selection.recent,
    },
    rng,
  );
}

/** Echte Wörter über den didaktischen Selektor. */
export function wordText(ctx: ExerciseContext, rng: RandomSource): string {
  return select(ctx, ctx.words, ctx.targetLength, rng).join(' ');
}

/**
 * Ersatz-Sätze aus ausgewählten Wörtern, solange echte Sätze an fehlenden Zeichen scheitern:
 * großer Anfang, Satzzeichen nur, wenn schon gelernt.
 */
export function wordSentenceText(ctx: ExerciseContext, rng: RandomSource): string {
  const words = select(ctx, ctx.words, ctx.targetLength, rng);
  if (words.length === 0) return '';
  const end = ['.', '!', '?'].filter((c) => ctx.allowed.has(c));
  const comma = ctx.allowed.has(',');
  const nums = digits(ctx);
  const extras = ctx.newKeys.filter((k) => !isLetter(k) && !isDigit(k) && !'.,!?'.includes(k));
  const sentences: string[] = [];
  let i = 0;
  while (i < words.length) {
    const size = Math.min(words.length - i, randomInt(rng, 3, 6));
    const part = words.slice(i, i + size);
    i += size;
    if (ctx.shift) part[0] = capitalize(part[0] as string);
    if (nums.length > 0 && part.length > 1 && rng.next() < 0.4) {
      part.splice(1, 0, `${pick(rng, nums)}${rng.next() < 0.5 ? pick(rng, nums) : ''}`);
    }
    if (comma && part.length > 3 && rng.next() < 0.4) part[1] = `${part[1]},`;
    if (extras.length > 0 && part.length > 1 && rng.next() < 0.7) {
      const at = randomInt(rng, 1, part.length - 1);
      part[at] = decorate(part[at] as string, pick(rng, extras));
    }
    let sentence = part.join(' ');
    if (end.length > 0) sentence += pickWeighted(rng, end, (c) => (c === '.' ? 4 : 1));
    sentences.push(sentence);
  }
  return sentences.join(' ');
}

/**
 * Echte Sätze über den Selektor, sonst Ersatz-Sätze aus Wörtern. Kommen neue Zeichen
 * (Ziffern, Sonderzeichen) in echten Sätzen kaum vor, wird die Hälfte mit Wortsätzen ergänzt.
 */
export function sentenceText(ctx: ExerciseContext, rng: RandomSource): string {
  if (!canMakeSentences(ctx)) return wordSentenceText(ctx, rng);
  const uncovered = ctx.newKeys.some(
    (k) => ctx.sentences.filter((c) => c.text.includes(k)).length < 3,
  );
  if (!uncovered) return select(ctx, ctx.sentences, ctx.targetLength, rng).join(' ');
  const half = Math.ceil(ctx.targetLength / 2);
  const real = select(ctx, ctx.sentences, half, rng).join(' ');
  const built = wordSentenceText({ ...ctx, targetLength: half }, rng);
  return [real, built].filter(Boolean).join(' ');
}

/** Wo Enter in einen Text kommt. */
export type ReturnMode =
  | { kind: 'none' }
  /** Jede Wortgrenze. */
  | { kind: 'all' }
  /** Ein Anteil der Wortgrenzen, mindestens `min` Stück, soweit vorhanden. */
  | { kind: 'share'; share: number; min: number }
  /**
   * Nach Satzende (. ! ? :) mit dieser Wahrscheinlichkeit. Reicht das nicht für `min`, kommen
   * Lücken nach einem Komma dazu, dann andere Wortgrenzen.
   */
  | { kind: 'sentences'; share: number; min?: number };

/** Leerzeichen nach einem Satzende, auch hinter schließenden Anführungszeichen oder Klammern. */
const SENTENCE_GAP = /[.!?:]["')]? /g;
/** Enter in der Enter-Lektion: oft, aber nicht jede Lücke; in Sätzen jedes Satzende. */
const NEW_ENTER_SHARE = 0.5;
const NEW_ENTER_MIN = 6;
/** Nach der Enter-Lektion: ab und zu ein Absatz nach einem Satz. */
const KNOWN_ENTER_SHARE = 0.35;

/**
 * Ersetzt Leerzeichen zwischen zwei Einheiten durch Enter. Nie am Anfang oder Ende, nie in einem
 * Wort, nie Enter und Leerzeichen hintereinander: Die Generatoren trennen Einheiten mit genau einem
 * Leerzeichen, und nur dieses wird getauscht.
 */
export function placeReturns(text: string, mode: ReturnMode, rng: RandomSource): string {
  if (mode.kind === 'none') return text;
  const chars = [...text];
  const gaps: number[] = [];
  if (mode.kind === 'sentences') {
    for (const m of text.matchAll(SENTENCE_GAP)) gaps.push(m.index + m[0].length - 1);
  } else {
    chars.forEach((c, i) => {
      if (c === ' ' && i > 0 && i < chars.length - 1) gaps.push(i);
    });
  }
  const chosen = new Set<number>();
  if (mode.kind === 'all') gaps.forEach((g) => chosen.add(g));
  else for (const g of gaps) if (rng.next() < mode.share) chosen.add(g);
  const min = mode.kind === 'all' ? 0 : (mode.min ?? 0);
  if (chosen.size < min) {
    const spaces = chars.flatMap((c, i) => (c === ' ' && i > 0 && i < chars.length - 1 ? [i] : []));
    const afterComma = spaces.filter((i) => chars[i - 1] === ',');
    for (const pool of [gaps, afterComma, spaces]) {
      const rest = pool.filter((g) => !chosen.has(g));
      while (chosen.size < min && rest.length > 0) {
        const [g] = rest.splice(randomInt(rng, 0, rest.length - 1), 1);
        chosen.add(g as number);
      }
    }
  }
  for (const g of chosen) chars[g] = '\n';
  return chars.join('');
}

export function returnModeFor(
  phase: Phase,
  ctx: Pick<ExerciseContext, 'enter' | 'newEnter' | 'shift'>,
): ReturnMode {
  if (!ctx.enter) return { kind: 'none' };
  const sentenceLike = phase === 'sentences' || phase === 'test';
  if (ctx.newEnter) {
    if (phase === 'intro' || phase === 'drill') return { kind: 'all' };
    if (sentenceLike && ctx.shift) return { kind: 'sentences', share: 1, min: 2 };
    return { kind: 'share', share: NEW_ENTER_SHARE, min: NEW_ENTER_MIN };
  }
  return sentenceLike ? { kind: 'sentences', share: KNOWN_ENTER_SHARE } : { kind: 'none' };
}

/**
 * Erzeugt den Text einer Phase; ist Enter bekannt, kommt es an Wort- oder Satzgrenzen dazu.
 * Fehlt Material, weicht der Generator aus:
 * Sätze -> Wortsätze -> Wörter -> Kunstwörter -> Mischübung (Konzept, Abschnitt 4).
 */
export function generate(phase: LessonPhase, ctx: ExerciseContext, rng: RandomSource): Exercise {
  const exercise = generateText(phase, ctx, rng);
  if (!ctx.enter) return exercise;
  return {
    ...exercise,
    text: placeReturns(exercise.text, returnModeFor(exercise.phase, ctx), rng),
  };
}

function generateText(phase: LessonPhase, ctx: ExerciseContext, rng: RandomSource): Exercise {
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
      return canMakeWords(ctx)
        ? { phase, text: wordText(ctx, rng) }
        : generateText('pseudo', ctx, rng);
    case 'sentences': {
      if (!ctx.shift || (!canMakeSentences(ctx) && !canMakeWords(ctx))) {
        return generateText('words', ctx, rng);
      }
      return { phase, text: sentenceText(ctx, rng) };
    }
    case 'test': {
      const text =
        ctx.shift && (canMakeSentences(ctx) || canMakeWords(ctx))
          ? sentenceText(ctx, rng)
          : canMakeWords(ctx)
            ? wordText(ctx, rng)
            : canMakePseudoWords(ctx)
              ? pseudoText(ctx, rng)
              : mixText(ctx, rng);
      return { phase, text: text.length > 0 ? text : mixText(ctx, rng) };
    }
  }
}
