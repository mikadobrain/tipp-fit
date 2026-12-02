import { describe, expect, it } from 'vitest';
import { normalizeCrockford } from '../../src/domain/codec/base32';
import {
  CODE_LENGTH,
  decodeProgressCode,
  encodeProgressCode,
  formatCode,
} from '../../src/domain/codec/progress-code';
import {
  isUnlocked,
  mergeProgress,
  nextLessonIndex,
  recordAttempt,
} from '../../src/domain/progress/progress';
import type { Progress } from '../../src/domain/progress/types';
import { makeUlid } from '../../src/domain/progress/ulid';
import type { Stars } from '../../src/domain/scoring/scoring';
import { course } from '../helpers';

function progress(lessons: Progress['lessons'] = {}): Progress {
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

describe('Zaubercode', () => {
  const stars: Stars[] = Array.from({ length: 32 }, (_, i) => (i % 4) as Stars);

  it('ist 16 Zeichen lang und kommt verlustfrei zurück', () => {
    const code = encodeProgressCode({ courseVersion: 1, stars });
    expect(code).toHaveLength(CODE_LENGTH);
    expect(decodeProgressCode(code)).toEqual({ ok: true, data: { courseVersion: 1, stars } });
  });

  it('akzeptiert Kleinbuchstaben, Bindestriche und verwechselbare Zeichen', () => {
    const code = encodeProgressCode({ courseVersion: 1, stars });
    const messy = formatCode(code).toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l');
    expect(decodeProgressCode(messy).ok).toBe(true);
    expect(normalizeCrockford('ab-cd o i l')).toBe('ABCD011');
  });

  it('erkennt falsche Länge und falsche Zeichen', () => {
    expect(decodeProgressCode('ABC')).toEqual({ ok: false, error: 'length' });
    expect(decodeProgressCode('UUUUUUUUUUUUUUUU')).toEqual({ ok: false, error: 'characters' });
  });
});

describe('Fortschritt', () => {
  it('behält Bestwerte und zählt Versuche', () => {
    let p = recordAttempt(progress(), { lessonIndex: 0, stars: 2, accuracy: 0.96, cpm: 40 }, 1);
    p = recordAttempt(p, { lessonIndex: 0, stars: 1, accuracy: 0.91, cpm: 50 }, 2);
    expect(p.lessons[0]).toMatchObject({ stars: 2, bestAccuracy: 0.96, bestCpm: 50, attempts: 2 });
  });

  it('schaltet ab einem Stern die nächste Lektion frei', () => {
    expect(isUnlocked(course, progress(), 0)).toBe(true);
    expect(isUnlocked(course, progress(), 1)).toBe(false);
    const p = recordAttempt(progress(), { lessonIndex: 0, stars: 1, accuracy: 0.9, cpm: 10 }, 1);
    expect(isUnlocked(course, p, 1)).toBe(true);
    expect(nextLessonIndex(course, p)).toBe(1);
  });

  it('führt Stände ohne Doppelzählung zusammen', () => {
    const a = recordAttempt(progress(), { lessonIndex: 0, stars: 1, accuracy: 0.9, cpm: 30 }, 1);
    const b = recordAttempt(progress(), { lessonIndex: 0, stars: 3, accuracy: 0.99, cpm: 20 }, 2);
    const merged = mergeProgress(a, b);
    expect(merged.lessons[0]).toMatchObject({
      stars: 3,
      bestAccuracy: 0.99,
      bestCpm: 30,
      attempts: 1,
    });
    expect(mergeProgress(merged, b)).toEqual(merged);
  });
});

describe('ULID', () => {
  it('hat 26 Zeichen und sortiert nach Zeit', () => {
    let n = 0;
    const rand = () => n++;
    const a = makeUlid(1_000, rand);
    const b = makeUlid(2_000, rand);
    expect(a).toHaveLength(26);
    expect(a < b).toBe(true);
  });
});
