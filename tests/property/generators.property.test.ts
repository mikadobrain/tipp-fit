import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { allLessons, allowedKeys, shiftKnown } from '../../src/domain/course/course';
import { crc8, decodeProgressCode, encodeProgressCode } from '../../src/domain/codec/progress-code';
import { CROCKFORD_ALPHABET } from '../../src/domain/codec/base32';
import { buildLessonPlan } from '../../src/domain/generation/lesson-plan';
import { mergeProgress } from '../../src/domain/progress/progress';
import type { LessonResult, Progress } from '../../src/domain/progress/types';
import { sfc32 } from '../../src/domain/random/random';
import type { Stars } from '../../src/domain/scoring/scoring';
import { builtinSegments, course } from '../helpers';

const lessonIndexes = allLessons(course).map((ref) => ref.lesson.index);

describe('Übungsgeneratoren', () => {
  it('erzeugen nur Zeichen, die bis zur Lektion gelernt wurden', () => {
    fc.assert(
      fc.property(fc.constantFrom(...lessonIndexes), fc.integer(), (lessonIndex, seed) => {
        const allowed = allowedKeys(course, lessonIndex);
        const plan = buildLessonPlan(course, lessonIndex, builtinSegments, sfc32(seed));
        for (const exercise of plan) {
          for (const c of exercise.text) {
            const ok =
              allowed.has(c) || (shiftKnown(course, lessonIndex) && allowed.has(c.toLowerCase()));
            if (!ok) return false;
          }
          if (
            exercise.text.length === 0 ||
            exercise.text.startsWith(' ') ||
            exercise.text.endsWith(' ')
          ) {
            return false;
          }
        }
        return plan[plan.length - 1]?.phase === 'test';
      }),
      { numRuns: 300 },
    );
  });

  it('sind mit gleichem Seed reproduzierbar und mit anderem verschieden', () => {
    const a = buildLessonPlan(course, 8, builtinSegments, sfc32(42));
    const b = buildLessonPlan(course, 8, builtinSegments, sfc32(42));
    const c = buildLessonPlan(course, 8, builtinSegments, sfc32(43));
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('lassen neue Tasten in Finger- und Mischübung oft genug vorkommen', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(0, 1, 2, 3, 4, 6, 7, 8, 9, 10),
        fc.integer(),
        (lessonIndex, seed) => {
          const plan = buildLessonPlan(course, lessonIndex, builtinSegments, sfc32(seed));
          const newKeys = allLessons(course)
            .find((r) => r.lesson.index === lessonIndex)!
            .lesson.newKeys.filter((k) => k !== ' ');
          for (const ex of plan.filter((e) => e.phase === 'drill' || e.phase === 'mix')) {
            for (const k of newKeys) {
              if ([...ex.text].filter((c) => c === k).length < 6) return false;
            }
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('Zaubercode (Eigenschaften)', () => {
  const starsArb = fc.array(fc.constantFrom<Stars>(0, 1, 2, 3), { minLength: 32, maxLength: 32 });

  it('übersteht jede Kombination verlustfrei', () => {
    fc.assert(
      fc.property(starsArb, fc.integer({ min: 0, max: 15 }), (stars, courseVersion) => {
        const decoded = decodeProgressCode(encodeProgressCode({ courseVersion, stars }));
        return (
          decoded.ok &&
          decoded.data.courseVersion === courseVersion &&
          decoded.data.stars.join() === stars.join()
        );
      }),
    );
  });

  it('erkennt jeden einzelnen falschen Buchstaben', () => {
    fc.assert(
      fc.property(starsArb, fc.nat(15), fc.nat(31), (stars, pos, replacement) => {
        const code = encodeProgressCode({ courseVersion: 1, stars });
        const wrong = CROCKFORD_ALPHABET[replacement] as string;
        fc.pre(code[pos] !== wrong);
        const tampered = code.slice(0, pos) + wrong + code.slice(pos + 1);
        return !decodeProgressCode(tampered).ok;
      }),
      { numRuns: 500 },
    );
  });

  it('CRC-8 ist stabil', () => {
    expect(crc8([0x31, 0x32, 0x33, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39])).toBe(0xf4);
  });
});

describe('Merge (Eigenschaften)', () => {
  const resultArb = (lessonIndex: number) =>
    fc.record({
      lessonIndex: fc.constant(lessonIndex),
      stars: fc.constantFrom<Stars>(0, 1, 2, 3),
      bestAccuracy: fc.double({ min: 0, max: 1, noNaN: true }),
      bestCpm: fc.nat(300),
      attempts: fc.nat(50),
      lastPlayedAt: fc.nat(1_000_000),
    });
  const lessonsArb = fc
    .subarray([0, 1, 2, 3, 4, 5])
    .chain((idx) => fc.tuple(...idx.map(resultArb)))
    .map((list: LessonResult[]) => Object.fromEntries(list.map((r) => [r.lessonIndex, r])));
  const progressArb = fc
    .record({ lessons: lessonsArb, updatedAt: fc.nat(1_000_000) })
    .map((p): Progress => ({
      ...p,
      id: 'p',
      schema: 1,
      deviceId: 'd',
      profileId: 'x',
      courseId: 'de-kids',
      courseVersion: 1,
    }));

  it('ist idempotent und reihenfolgeunabhängig', () => {
    fc.assert(
      fc.property(progressArb, progressArb, (a, b) => {
        const ab = mergeProgress(a, b);
        const ba = mergeProgress(b, a);
        expect(mergeProgress(ab, b)).toEqual(ab);
        expect(ab.lessons).toEqual(ba.lessons);
      }),
    );
  });
});
