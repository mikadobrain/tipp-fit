import { describe, expect, it } from 'vitest';
import type { StrokeRecord } from '../../src/domain/engine/engine';
import { sfc32 } from '../../src/domain/random/random';
import {
  classifyError,
  emptyKeyStats,
  updateStats,
  weaknesses,
  type KeyStats,
} from '../../src/domain/stats/stats';
import {
  buildTrainingPlan,
  chooseTargets,
  targetErrorRates,
  updateStreaks,
} from '../../src/domain/training/training';
import { builtinSegments, course, layout } from '../helpers';

const meta = { id: 's', schema: 1, updatedAt: 0, deviceId: 'd' };

/** Tippt einen Text; an `errors` wird zuerst das angegebene falsche Zeichen getippt. */
function strokesFor(
  text: string,
  errors: Record<number, string> = {},
  latency = 200,
): StrokeRecord[] {
  const result: StrokeRecord[] = [];
  [...text].forEach((expected, index) => {
    const wrong = errors[index];
    if (wrong !== undefined)
      result.push({ index, expected, typed: wrong, correct: false, latency });
    result.push({ index, expected, typed: expected, correct: true, latency });
  });
  return result;
}

function statsFrom(text: string, errors: Record<number, string>, rounds = 1): KeyStats {
  let stats = emptyKeyStats(meta, 'p');
  for (let i = 0; i < rounds; i++)
    stats = updateStats(stats, layout, text, strokesFor(text, errors), i);
  return stats;
}

describe('Fehlerarten', () => {
  it('erkennt Dreher, Spiegelfehler, Nachbartaste und gleichen Finger', () => {
    expect(classifyError(layout, 'i', 'e', 'd', 'e')).toBe('swap');
    expect(classifyError(layout, 'd', 'k', undefined, undefined)).toBe('mirror');
    expect(classifyError(layout, 'd', 'f', undefined, undefined)).toBe('neighbor');
    expect(classifyError(layout, 't', 'q', 'r', undefined)).toBe('sameFinger');
  });
});

describe('Tasten- und Paarstatistik', () => {
  it('zählt Tasten, Paare und Verwechslungen', () => {
    const stats = statsFrom('da', { 0: 'k' });
    expect(stats.keys.d).toMatchObject({ hits: 1, misses: 1, confusions: { k: 1 } });
    expect(stats.pairs.da?.attempts).toBe(1);
    expect(stats.errorKinds.mirror).toBe(1);
  });

  it('meldet ein Paar nur, wenn es schlechter ist als seine Taste allein', () => {
    // "e" allein klappt, nach "i" (Paar "ie") gibt es Dreher
    const text = 'ie le se ie de fe ie ke je ie';
    const errors: Record<number, string> = {};
    [...text].forEach((c, i) => {
      if (c === 'e' && text[i - 1] === 'i') errors[i] = 'i';
    });
    const stats = statsFrom(text, errors, 3);
    const pairs = weaknesses(stats).filter((w) => w.kind === 'pair');
    expect(pairs[0]?.target).toBe('ie');
    expect(pairs.some((p) => p.target === 'le')).toBe(false);
  });
});

describe('Fit-Training', () => {
  const text = 'ie le se ie de fe ie ke je ie fass dk dk dk';
  const errors: Record<number, string> = {};
  [...text].forEach((c, i) => {
    if (c === 'e' && text[i - 1] === 'i') errors[i] = 'i';
    if (c === 'k' && text[i - 1] === 'd') errors[i] = 'd';
  });
  const stats = statsFrom(text, errors, 4);
  const allowed = new Set('asdfghjklöeinrutzwo '.split(''));

  it('wählt die schwächsten Ziele aus gelernten Zeichen', () => {
    const targets = chooseTargets(stats, allowed);
    expect(targets.map((t) => t.value)).toContain('ie');
    expect(targets.filter((t) => t.kind === 'key').length).toBeLessThanOrEqual(3);
    expect(chooseTargets(stats, new Set(['a', 's']))).toEqual([]);
  });

  it('baut Messlauf, Fingerübung, Wörter und Abschlusslauf nur aus erlaubten Zeichen', () => {
    const targets = chooseTargets(stats, allowed);
    const plan = buildTrainingPlan(
      { course, lessonIndex: 11, segments: builtinSegments, stats, targets, ownShare: 0 },
      sfc32(9),
    );
    expect(plan.map((e) => e.phase)).toEqual(['measure', 'drill', 'words', 'final']);
    for (const e of plan) {
      expect(
        [...e.text].every((c) => allowed.has(c)),
        e.text,
      ).toBe(true);
    }
    expect(plan[1]?.text).toMatch(/ie|ei/);
  });

  it('misst Fehlerquoten je Ziel und zählt gute Trainings', () => {
    const targets = [
      { kind: 'pair' as const, value: 'ie', score: 1 },
      { kind: 'key' as const, value: 'k', score: 1 },
    ];
    const rates = targetErrorRates(targets, 'die kiel', strokesFor('die kiel', { 2: 'i' }));
    expect(rates.ie).toBeCloseTo(1 / 3);
    expect(rates.k).toBe(0);
    const updated = updateStreaks(stats, rates, 1);
    expect(updated.targetStreaks.k).toBe(1);
    expect(updated.targetStreaks.ie).toBe(0);
  });
});
