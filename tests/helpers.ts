import courseJson from '../content/courses/de-kids.json';
import layoutJson from '../content/layouts/de-qwertz.json';
import corpusJson from '../content/corpus/words.de.json';
import sentencesJson from '../content/corpus/sentences.de.json';
import type { Course } from '../src/domain/course/types';
import type { KeyboardLayout } from '../src/domain/layout/types';
import type { KeyStroke } from '../src/domain/engine/engine';
import type { KeyValueStorage } from '../src/adapters/storage-local/local-repositories';
import {
  segmentSentenceList,
  segmentWordList,
  type TextSegment,
} from '../src/domain/text/segments';

export const course = courseJson as Course;
export const layout = layoutJson as KeyboardLayout;
export const words: readonly string[] = corpusJson.words;
export const sentences: readonly string[] = sentencesJson.sentences;
export const builtinSegments: TextSegment[] = [
  ...segmentWordList(words, courseJson as Course, layoutJson as KeyboardLayout, 'builtin-words'),
  ...segmentSentenceList(
    sentences,
    courseJson as Course,
    layoutJson as KeyboardLayout,
    'builtin-sentences',
  ),
];

export function stroke(char: string, t: number): KeyStroke {
  return { char, code: '', shiftSide: null, t };
}

/** In-Memory-Ersatz für localStorage. */
export function memoryStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}
