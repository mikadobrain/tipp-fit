import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BitReader, BitWriter, fromBase64Url, toBase64Url } from '../../src/domain/codec/bits';
import {
  decodeFullState,
  encodeFullState,
  layoutCharset,
  MAX_PAIRS,
  type FullState,
} from '../../src/domain/codec/full-state';
import { emptyKeyStats, updateStats, weaknesses } from '../../src/domain/stats/stats';
import { buildLessonPlan } from '../../src/domain/generation/lesson-plan';
import { allLessons } from '../../src/domain/course/course';
import { sfc32 } from '../../src/domain/random/random';
import { publicPost } from '../../src/application/share';
import { makeTestApp, playLesson } from '../app-helpers';
import { builtinSegments, course, layout, memoryStorage } from '../helpers';

const charset = layoutCharset(layout);
const DAY = 86_400_000;

/** Statistik nach `lessons` Lektionen mit 6 % Fehlern, wie ein Kind sie hätte. */
function trainedStats(lessons: number) {
  const rng = sfc32(7);
  let stats = emptyKeyStats({ id: 's', schema: 1, updatedAt: 0, deviceId: 'd' }, 'p');
  for (const { lesson } of allLessons(course).slice(0, lessons)) {
    for (const ex of buildLessonPlan(course, lesson.index, builtinSegments, rng)) {
      const strokes = [...ex.text].map((c, i) => {
        const wrong = rng.next() < 0.06;
        return {
          index: i,
          expected: c,
          typed: wrong ? 'x' : c,
          correct: !wrong,
          latency: 150 + Math.floor(rng.next() * 900),
        };
      });
      stats = updateStats(stats, layout, ex.text, strokes, 1);
    }
  }
  return stats;
}

function sampleState(lessons = 29): FullState {
  const now = Date.UTC(2026, 11, 4, 12, 0, 0);
  const stats = trainedStats(lessons);
  return {
    exportedAt: now,
    courseVersion: 2,
    profile: {
      id: '01JQ8Z4X3V6Y7W8R9T0S1A2B3C',
      name: 'Mia-Sophie',
      avatar: '🦊',
      mode: 'kid',
      settings: { errorMode: 'block', sound: false, theme: 'ocean', scrollLine: false },
    },
    lessons: {
      0: {
        lessonIndex: 0,
        stars: 3,
        bestCpm: 72,
        bestAccuracy: 0.98,
        attempts: 4,
        lastPlayedAt: now - 3 * DAY,
        box: 2,
        dueAt: now + 5 * DAY,
      },
      28: {
        lessonIndex: 28,
        stars: 1,
        bestCpm: 51,
        bestAccuracy: 0.91,
        attempts: 1,
        lastPlayedAt: now,
      },
    },
    games: { race: { cpm: 85, best: 95, plays: 7, lastPlayedAt: now - DAY } },
    stats: {
      strokes: stats.strokes,
      keys: stats.keys,
      pairs: stats.pairs,
      errorKinds: stats.errorKinds,
      targetStreaks: { ie: 2, k: 1 },
    },
  };
}

describe('Bits und Base64', () => {
  it('schreibt und liest beliebige Bitfolgen verlustfrei', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.tuple(fc.integer({ min: 1, max: 32 }), fc.double({ min: 0, max: 1, noNaN: true })),
        ),
        (fields) => {
          const w = new BitWriter();
          const values = fields.map(([bits, f]) => Math.floor(f * (2 ** bits - 1)));
          fields.forEach(([bits], i) => w.write(values[i] as number, bits));
          const bytes = fromBase64Url(toBase64Url(w.bytes()));
          if (!bytes) return false;
          const r = new BitReader(bytes);
          return fields.every(([bits], i) => r.read(bits) === values[i]);
        },
      ),
    );
    expect(fromBase64Url('a+b')).toBeNull();
  });
});

describe('Ganzer Spielstand im Link', () => {
  it('passt mit der Statistik des ganzen Kurses in unter 1000 Zeichen', () => {
    const code = encodeFullState(sampleState(), charset);
    expect(code.length).toBeLessThan(1000);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('bringt Profil, Lektionen und Spiele zurück', () => {
    const state = sampleState(6);
    const decoded = decodeFullState(encodeFullState(state, charset), charset);
    if (!decoded.ok) throw new Error(decoded.error);
    const back = decoded.state;
    expect(back.exportedAt).toBe(state.exportedAt);
    expect(back.profile).toEqual(state.profile);
    expect(back.lessons[0]).toEqual({ ...state.lessons[0], attempts: 4, bestAccuracy: 0.976 });
    expect(back.lessons[28]).toMatchObject({
      stars: 1,
      bestCpm: 51,
      lastPlayedAt: state.exportedAt,
    });
    expect(back.lessons[1]).toBeUndefined();
    expect(back.games?.race).toEqual({
      cpm: 85,
      best: 95,
      plays: 7,
      lastPlayedAt: state.exportedAt - DAY,
    });
  });

  it('erhält die Statistik so genau, dass das Fit-Training dieselben Schwächen findet', () => {
    const state = sampleState();
    const decoded = decodeFullState(encodeFullState(state, charset), charset);
    if (!decoded.ok || !decoded.state.stats) throw new Error('kaputt');
    const before = weaknesses(state.stats as never)
      .slice(0, 8)
      .map((w) => w.target);
    const after = weaknesses(decoded.state.stats as never)
      .slice(0, 8)
      .map((w) => w.target);
    expect(after.filter((t) => before.includes(t)).length).toBeGreaterThanOrEqual(6);
    const { keys } = decoded.state.stats;
    expect(Object.keys(keys).sort()).toEqual(Object.keys(state.stats!.keys).sort());
    const e = state.stats!.keys['e']!;
    expect(keys['e']!.errorEma).toBeCloseTo(e.errorEma, 1);
    expect(Math.abs(keys['e']!.latencyEma - e.latencyEma) / e.latencyEma).toBeLessThan(0.05);
    expect(Object.keys(decoded.state.stats.pairs).length).toBeLessThanOrEqual(MAX_PAIRS);
    expect(decoded.state.stats.targetStreaks).toEqual({ ie: 2, k: 1 });
  });

  it('erkennt beschädigte, fremde und abgeschnittene Links', () => {
    const code = encodeFullState(sampleState(3), charset);
    const flipped = code.slice(0, 20) + (code[20] === 'A' ? 'B' : 'A') + code.slice(21);
    expect(decodeFullState(flipped, charset)).toEqual({ ok: false, error: 'checksum' });
    expect(decodeFullState(code.slice(0, -10), charset).ok).toBe(false);
    expect(decodeFullState('kein code!', charset)).toEqual({ ok: false, error: 'characters' });
    expect(decodeFullState(code, charset.slice(1))).toEqual({ ok: false, error: 'charset' });
  });
});

describe('Teilen in der App', () => {
  it('erzählt ohne Namen und ohne Spielstand', async () => {
    const app = makeTestApp();
    await app.init();
    await app.createProfile('Mia', '🦊');
    expect(app.publicPost()).toBe(
      'Ich lerne jetzt Zehn-Finger-Tippen mit tipp-fit! Probier es auch aus:',
    );
    app.startLesson(0);
    playLesson(app, 400);
    const post = app.publicPost()!;
    expect(post).toMatch(
      /^Ich lerne Zehn-Finger-Tippen mit tipp-fit! Schon \d+ Sterne? und 1 Lektion geschafft\./,
    );
    expect(post).toContain('Anschläge pro Minute');
    expect(post).not.toContain('Mia');
    expect(publicPost(course, app.store.get().progress!)).toBe(post);
  });

  it('nimmt den ganzen Spielstand per Link mit und führt beim zweiten Mal zusammen', async () => {
    const source = makeTestApp({ deviceId: 'laptop' });
    await source.init();
    await source.createProfile('Mia', '🐙', 'ocean');
    source.startLesson(0);
    playLesson(source, 300);
    const code = source.fullStateCode()!;
    const original = source.store.get();

    const target = makeTestApp({ deviceId: 'tablet', extra: { initialFullCode: code } });
    await target.init();
    expect(target.store.get().pendingFull?.summary).toMatchObject({
      name: 'Mia',
      avatar: '🐙',
      lessons: 1,
    });
    expect(await target.importFullState()).toEqual({ ok: true, merged: false });
    const after = target.store.get();
    expect(after.screen).toBe('map');
    expect(after.profile?.id).toBe(original.profile?.id);
    expect(after.profile?.settings.theme).toBe('ocean');
    expect(after.progress?.lessons[0]?.stars).toBe(original.progress?.lessons[0]?.stars);
    target.openStats();
    expect(target.store.get().stats?.keys.length).toBeGreaterThan(0);

    // Derselbe Link auf einem Gerät, das das Profil schon hat: zusammenführen, kein zweites Profil.
    const storage = memoryStorage();
    const first = makeTestApp({ storage, dbName: 'share-merge', extra: { initialFullCode: code } });
    await first.init();
    await first.importFullState();
    const second = makeTestApp({
      storage,
      dbName: 'share-merge',
      extra: { initialFullCode: code },
    });
    await second.init();
    expect(await second.importFullState()).toEqual({ ok: true, merged: true });
    expect(second.store.get().profiles).toHaveLength(1);
  });

  it('meldet einen kaputten Link vor dem Übernehmen', async () => {
    const app = makeTestApp({ extra: { initialFullCode: 'AAAA' } });
    await app.init();
    expect(app.store.get().pendingFull?.summary).toBeNull();
    expect(app.store.get().pendingFull?.error).not.toBeNull();
  });
});
