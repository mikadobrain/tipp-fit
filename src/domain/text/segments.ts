import type { Course } from '../course/types';
import { SHIFT_KEY } from '../course/types';
import { allLessons } from '../course/course';
import type { Finger, KeyboardLayout } from '../layout/types';
import { locateChar } from '../layout/types';
import { collapseWhitespace, modernizeSpelling, normalizeText, paragraphs } from './normalize';

export type SegmentKind = 'word' | 'sentence';
export type SegmentSource = 'builtin' | 'own';

/** Tippbare Einheit aus einem Text, mit allen Merkmalen für den didaktischen Selektor (Konzept, Abschnitt 5). */
export interface TextSegment {
  id: string;
  sourceId: string;
  source: SegmentSource;
  kind: SegmentKind;
  text: string;
  /** Position im Original, für den Modus "Buch abtippen". */
  order: number;
  /** Rang der frühesten Lektion (Kursreihenfolge), ab der alle Zeichen bekannt sind. */
  minLesson: number;
  /** Dasselbe, wenn der Text kleingeschrieben wird (nur Wörter). */
  minLessonLower: number;
  /** 0 = sehr leicht, 1 = sehr schwer. */
  difficulty: number;
  /** Enthaltene Buchstabenpaare, kleingeschrieben. */
  pairs: string[];
  /** Häufigkeit in der Quelle (Wörter) bzw. 1 (Sätze). */
  frequency: number;
}

/** Nicht tippbar: Zeichen, für die es (noch) keine Lektion gibt. */
export const UNREACHABLE = 9999;

/** Je Zeichen der Rang der Lektion, die es einführt (Kursreihenfolge, nicht Index). */
export interface CharIndex {
  lessonOf: ReadonlyMap<string, number>;
  shiftLesson: number;
  maxLesson: number;
}

export function buildCharIndex(course: Course): CharIndex {
  const lessonOf = new Map<string, number>();
  let shiftLesson = UNREACHABLE;
  const lessons = allLessons(course);
  lessons.forEach(({ lesson }, rank) => {
    if (lesson.index === course.shiftLessonIndex) shiftLesson = rank;
    for (const key of lesson.newKeys) {
      if (key !== SHIFT_KEY && !lessonOf.has(key)) lessonOf.set(key, rank);
    }
  });
  return { lessonOf, shiftLesson, maxLesson: Math.max(0, lessons.length - 1) };
}

/**
 * Bewertet ein gespeichertes Segment für den aktuellen Kurs neu. Eigene Texte liegen mit den
 * Werten ihres Importzeitpunkts in IndexedDB; ändert sich die Kursreihenfolge, stimmen sie nicht mehr.
 */
export function rerateSegment(
  segment: TextSegment,
  index: CharIndex,
  layout: KeyboardLayout,
): TextSegment {
  const minLesson = minLessonFor(index, segment.text);
  const minLessonLower =
    segment.kind === 'word' ? minLessonFor(index, segment.text.toLowerCase()) : minLesson;
  const difficulty = difficultyOf(segment.text, layout, index);
  return segment.minLesson === minLesson &&
    segment.minLessonLower === minLessonLower &&
    segment.difficulty === difficulty
    ? segment
    : { ...segment, minLesson, minLessonLower, difficulty };
}

function lessonOfChar(index: CharIndex, char: string): number {
  const direct = index.lessonOf.get(char);
  if (direct !== undefined) return direct;
  const lower = char.toLowerCase();
  if (lower !== char && lower.length === 1) {
    const base = index.lessonOf.get(lower);
    if (base !== undefined) return Math.max(base, index.shiftLesson);
  }
  return UNREACHABLE;
}

export function minLessonFor(index: CharIndex, text: string): number {
  let max = 0;
  for (const c of text) max = Math.max(max, lessonOfChar(index, c));
  return max;
}

export function pairsOf(text: string): string[] {
  const lower = text.toLowerCase();
  const result = new Set<string>();
  for (let i = 1; i < lower.length; i++) {
    const a = lower[i - 1] as string;
    const b = lower[i] as string;
    if (a !== ' ' && b !== ' ') result.add(a + b);
  }
  return [...result];
}

function fingerOf(layout: KeyboardLayout, char: string): Finger | undefined {
  return locateChar(layout, char)?.key.finger;
}

/**
 * Schwierigkeit 0..1 aus Länge, Lektionsstand der Zeichen, Anteil außerhalb der Grundreihe,
 * Gleich-Finger-Paaren sowie Großbuchstaben und Satzzeichen.
 */
export function difficultyOf(text: string, layout: KeyboardLayout, index: CharIndex): number {
  const chars = [...text].filter((c) => c !== ' ');
  if (chars.length === 0) return 0;
  let lessonSum = 0;
  let offHome = 0;
  let special = 0;
  let sameFinger = 0;
  let prevFinger: Finger | undefined;
  for (const c of chars) {
    const lesson = lessonOfChar(index, c);
    lessonSum += Math.min(lesson, index.maxLesson) / Math.max(1, index.maxLesson);
    const loc = locateChar(layout, c);
    if (!loc?.key.home) offHome++;
    if (c !== c.toLowerCase() || !/\p{L}/u.test(c)) special++;
    const finger = fingerOf(layout, c.toLowerCase()) ?? loc?.key.finger;
    if (finger && finger === prevFinger) sameFinger++;
    prevFinger = finger;
  }
  const n = chars.length;
  const length = Math.min(n, 12) / 12;
  const value =
    0.25 * length +
    0.25 * (lessonSum / n) +
    0.2 * (offHome / n) +
    0.2 * Math.min(1, (sameFinger / n) * 3) +
    0.1 * (special / n);
  return Math.round(value * 1000) / 1000;
}

const WORD_RE = /\p{L}+(?:-\p{L}+)*/gu;

/** Wörter eines Textes (Bindestrich-Wörter bleiben zusammen). */
export function wordsOf(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

/** Sätze eines Absatzes; nutzt `Intl.Segmenter`, sonst einen einfachen Regex. */
export function sentencesOf(paragraph: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Segmenter) {
    const seg = new Segmenter('de', { granularity: 'sentence' });
    return [...seg.segment(paragraph)].map((s) => s.segment.trim()).filter(Boolean);
  }
  return (paragraph.match(/[^.!?]+[.!?]+["']?/g) ?? []).map((s) => s.trim());
}

export interface SentenceRules {
  minLength: number;
  maxLength: number;
}

export const DEFAULT_SENTENCE_RULES: SentenceRules = { minLength: 12, maxLength: 110 };

/** Ein guter Übungssatz: großer Anfang, Satzzeichen am Ende, keine Ziffernsalat-Zeilen. */
export function isUsableSentence(sentence: string, rules = DEFAULT_SENTENCE_RULES): boolean {
  if (sentence.length < rules.minLength || sentence.length > rules.maxLength) return false;
  if (!/^["']?\p{Lu}/u.test(sentence)) return false;
  if (!/[.!?]["']?$/u.test(sentence)) return false;
  if (/\s{2,}|_|\*|\[|\]|\{|\}|#|@/.test(sentence)) return false;
  const quotes = (sentence.match(/"/g) ?? []).length;
  return quotes % 2 === 0;
}

export interface SegmentOptions {
  sourceId: string;
  source: SegmentSource;
  /** Zeichen außerhalb des Kurses dürfen vorkommen, solange dieser Anteil nicht überschritten wird. */
  idPrefix?: string;
  modernize?: boolean;
  blocklist?: ReadonlySet<string>;
}

/**
 * Zerlegt einen Rohtext in Wort- und Satzsegmente mit allen Merkmalen.
 * Segmente mit Zeichen, die der Kurs nie lehrt, werden verworfen.
 */
export function segmentText(
  raw: string,
  course: Course,
  layout: KeyboardLayout,
  options: SegmentOptions,
): TextSegment[] {
  const index = buildCharIndex(course);
  let text = normalizeText(raw);
  if (options.modernize !== false) text = modernizeSpelling(text);
  const blocked = (s: string) =>
    options.blocklist !== undefined &&
    wordsOf(s).some((w) => options.blocklist?.has(w.toLowerCase()) === true);

  const segments: TextSegment[] = [];
  const wordCounts = new Map<string, { count: number; first: number }>();
  let order = 0;
  const prefix = options.idPrefix ?? options.sourceId;

  for (const paragraph of paragraphs(text)) {
    for (const sentence of sentencesOf(paragraph)) {
      const s = collapseWhitespace(sentence);
      order++;
      for (const word of wordsOf(s)) {
        const entry = wordCounts.get(word);
        if (entry) entry.count++;
        else wordCounts.set(word, { count: 1, first: order });
      }
      if (!isUsableSentence(s) || blocked(s)) continue;
      const minLesson = minLessonFor(index, s);
      if (minLesson >= UNREACHABLE) continue;
      segments.push({
        id: `${prefix}:s${order}`,
        sourceId: options.sourceId,
        source: options.source,
        kind: 'sentence',
        text: s,
        order,
        minLesson,
        minLessonLower: minLesson,
        difficulty: difficultyOf(s, layout, index),
        pairs: pairsOf(s),
        frequency: 1,
      });
    }
  }

  for (const [word, { count, first }] of wordCounts) {
    if (word.length < 2 || word.length > 16) continue;
    if (options.blocklist?.has(word.toLowerCase())) continue;
    const minLesson = minLessonFor(index, word);
    if (minLesson >= UNREACHABLE) continue;
    segments.push({
      id: `${prefix}:w:${word}`,
      sourceId: options.sourceId,
      source: options.source,
      kind: 'word',
      text: word,
      order: first,
      minLesson,
      minLessonLower: minLessonFor(index, word.toLowerCase()),
      difficulty: difficultyOf(word, layout, index),
      pairs: pairsOf(word),
      frequency: count,
    });
  }
  return segments;
}

/** Wortliste (eingebauter Grundwortschatz) als Segmente; Reihenfolge der Liste = Häufigkeit. */
export function segmentWordList(
  words: readonly string[],
  course: Course,
  layout: KeyboardLayout,
  sourceId: string,
): TextSegment[] {
  const index = buildCharIndex(course);
  const seen = new Set<string>();
  const result: TextSegment[] = [];
  words.forEach((word, i) => {
    if (seen.has(word)) return;
    seen.add(word);
    const minLesson = minLessonFor(index, word);
    if (minLesson >= UNREACHABLE) return;
    result.push({
      id: `${sourceId}:w:${word}`,
      sourceId,
      source: 'builtin',
      kind: 'word',
      text: word,
      order: i,
      minLesson,
      minLessonLower: minLessonFor(index, word.toLowerCase()),
      difficulty: difficultyOf(word, layout, index),
      pairs: pairsOf(word),
      // Grundwortschatz: alle gelten als bekannt, frühere Einträge etwas mehr.
      frequency: Math.max(1, Math.round(20 - (i / words.length) * 15)),
    });
  });
  return result;
}

/** Satzliste (eingebauter Korpus) als Satzsegmente. */
export function segmentSentenceList(
  sentences: readonly string[],
  course: Course,
  layout: KeyboardLayout,
  sourceId: string,
): TextSegment[] {
  const index = buildCharIndex(course);
  const result: TextSegment[] = [];
  sentences.forEach((text, i) => {
    const minLesson = minLessonFor(index, text);
    if (minLesson >= UNREACHABLE) return;
    result.push({
      id: `${sourceId}:s${i}`,
      sourceId,
      source: 'builtin',
      kind: 'sentence',
      text,
      order: i,
      minLesson,
      minLessonLower: minLesson,
      difficulty: difficultyOf(text, layout, index),
      pairs: pairsOf(text),
      frequency: 1,
    });
  });
  return result;
}
