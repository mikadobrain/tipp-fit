import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allLessons, allowedKeys, lessonRank, shiftKnown } from '../../src/domain/course/course';
import { ENTER } from '../../src/domain/course/types';
import { placeReturns } from '../../src/domain/generation/generators';
import { buildLessonPlan } from '../../src/domain/generation/lesson-plan';
import { isUnlocked, nextLessonIndex } from '../../src/domain/progress/progress';
import type { LessonResult, Progress } from '../../src/domain/progress/types';
import { sfc32 } from '../../src/domain/random/random';
import { emptyKeyStats, updateStats } from '../../src/domain/stats/stats';
import { builtinSegments, course, layout } from '../helpers';

const ENTER_LESSON = 28;
const order = allLessons(course).map((ref) => ref.lesson.index);

/** Enter steht nur zwischen zwei Zeichen, die keine Lücke sind. */
function returnsAreClean(text: string): boolean {
  if (text.startsWith(ENTER) || text.endsWith(ENTER)) return false;
  return !/\s\n|\n\s/.test(text);
}

function progressWith(starred: readonly number[]): Progress {
  const lessons: Record<number, LessonResult> = {};
  for (const index of starred) {
    lessons[index] = {
      lessonIndex: index,
      stars: 2,
      bestAccuracy: 1,
      bestCpm: 60,
      attempts: 1,
      lastPlayedAt: 0,
    };
  }
  return {
    id: 'p',
    schema: 1,
    updatedAt: 0,
    deviceId: 'd',
    profileId: 'x',
    courseId: course.id,
    courseVersion: course.version,
    lessons,
  };
}

describe('Enter im Kurs', () => {
  it('steht in Welt 3 vor der Prüfung, mit neuem Index am Ende', () => {
    expect(order.indexOf(ENTER_LESSON)).toBe(order.indexOf(13) + 1);
    expect(order.indexOf(ENTER_LESSON)).toBe(order.indexOf(14) - 1);
    expect(allowedKeys(course, 13).has(ENTER)).toBe(false);
    expect(allowedKeys(course, ENTER_LESSON).has(ENTER)).toBe(true);
    expect(allowedKeys(course, 14).has(ENTER)).toBe(true);
    expect(allowedKeys(course, 14).has('1')).toBe(false);
    expect(shiftKnown(course, ENTER_LESSON)).toBe(true);
    expect(lessonRank(course, 14)).toBe(lessonRank(course, ENTER_LESSON) + 1);
  });

  it('sperrt nichts, was ein Kind schon geschafft hat', () => {
    const upTo = (index: number) => order.slice(0, order.indexOf(index) + 1);
    // Kind ist schon in Welt 4: alles bis Lektion 15 hat Sterne, nur Enter fehlt.
    const ahead = progressWith(upTo(15).filter((i) => i !== ENTER_LESSON));
    expect(isUnlocked(course, ahead, ENTER_LESSON)).toBe(true);
    expect(isUnlocked(course, ahead, 14)).toBe(true);
    expect(isUnlocked(course, ahead, 16)).toBe(true);
    expect(nextLessonIndex(course, ahead)).toBe(ENTER_LESSON);
    // Kind in Welt 3: erst Enter, dann die Prüfung.
    const inWorld3 = progressWith(upTo(13));
    expect(isUnlocked(course, inWorld3, ENTER_LESSON)).toBe(true);
    expect(isUnlocked(course, inWorld3, 14)).toBe(false);
  });
});

describe('Enter in Übungstexten', () => {
  it('kommt in der Enter-Lektion in jeder Übung vor, nur an Wort- und Satzgrenzen', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const plan = buildLessonPlan(course, ENTER_LESSON, builtinSegments, sfc32(seed));
        for (const exercise of plan) {
          if (!exercise.text.includes(ENTER)) return false;
          if (!returnsAreClean(exercise.text)) return false;
        }
        const drill = plan.find((e) => e.phase === 'drill');
        return drill !== undefined && !drill.text.includes(' ');
      }),
      { numRuns: 100 },
    );
  });

  it('fehlt vor der Enter-Lektion und steht danach nur hinter einem Satzende', () => {
    fc.assert(
      fc.property(fc.constantFrom(...order), fc.integer(), (lessonIndex, seed) => {
        const plan = buildLessonPlan(course, lessonIndex, builtinSegments, sfc32(seed));
        const known = allowedKeys(course, lessonIndex).has(ENTER);
        for (const exercise of plan) {
          if (!exercise.text.includes(ENTER)) continue;
          if (!known || !returnsAreClean(exercise.text)) return false;
          if (lessonIndex === ENTER_LESSON) continue;
          for (const m of exercise.text.matchAll(/\n/g)) {
            if (!/[.!?:]["')]?$/.test(exercise.text.slice(0, m.index))) return false;
          }
        }
        return true;
      }),
      { numRuns: 300 },
    );
  });

  it('tauscht nur einzelne Leerzeichen zwischen Einheiten', () => {
    const rng = sfc32(1);
    expect(placeReturns('aa bb cc', { kind: 'all' }, rng)).toBe('aa\nbb\ncc');
    expect(placeReturns('Ja. Nein! Gut', { kind: 'sentences', share: 1 }, rng)).toBe(
      'Ja.\nNein!\nGut',
    );
    expect(placeReturns('Er rief: "Hallo." Dann', { kind: 'sentences', share: 1 }, rng)).toBe(
      'Er rief:\n"Hallo."\nDann',
    );
    const some = placeReturns('a b c d e f g h i', { kind: 'share', share: 0, min: 3 }, rng);
    expect([...some].filter((c) => c === ENTER)).toHaveLength(3);
  });
});

describe('Enter in der Statistik', () => {
  it('zählt als Taste, bildet aber keine Buchstabenpaare', () => {
    const target = 'ab\ncd';
    const strokes = [...target].map((c, i) => ({
      index: i,
      expected: c,
      typed: c,
      correct: true,
      latency: 300,
    }));
    const meta = { id: 's', schema: 1, updatedAt: 0, deviceId: 'd' };
    const stats = updateStats(emptyKeyStats(meta, 'x'), layout, target, strokes, 1);
    expect(stats.keys[ENTER]?.hits).toBe(1);
    expect(Object.keys(stats.pairs).some((p) => p.includes(ENTER))).toBe(false);
    expect(stats.pairs['cd']).toBeDefined();
  });
});
