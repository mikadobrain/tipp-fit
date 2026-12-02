import { describe, expect, it } from 'vitest';
import { createEngine, reduce, type EngineState } from '../../src/domain/engine/engine';
import { computeMetrics, weakestKey } from '../../src/domain/engine/metrics';
import { stroke } from '../helpers';

function typeAll(state: EngineState, chars: string, start = 0, step = 500): EngineState {
  let s = state;
  [...chars].forEach((c, i) => {
    [s] = reduce(s, { type: 'stroke', stroke: stroke(c, start + i * step) });
  });
  return s;
}

describe('Tipp-Engine', () => {
  it('läuft im Blockmodus bei Fehlern nicht weiter', () => {
    let s = createEngine('fj');
    const [next, effects] = reduce(s, { type: 'stroke', stroke: stroke('k', 0) });
    s = next;
    expect(s.pos).toBe(0);
    expect(effects).toEqual([{ type: 'error', index: 0, expected: 'f', typed: 'k' }]);
    expect(s.errorPositions).toEqual([0]);
  });

  it('meldet das Ende nach dem letzten richtigen Zeichen', () => {
    let s = createEngine('fj');
    [s] = reduce(s, { type: 'stroke', stroke: stroke('f', 0) });
    const [done, effects] = reduce(s, { type: 'stroke', stroke: stroke('j', 400) });
    expect(done.status).toBe('done');
    expect(effects.map((e) => e.type)).toEqual(['correct', 'finished']);
  });

  it('ignoriert Eingaben nach dem Ende', () => {
    const done = typeAll(createEngine('f'), 'f');
    const [same, effects] = reduce(done, { type: 'stroke', stroke: stroke('x', 9999) });
    expect(same).toBe(done);
    expect(effects).toEqual([]);
  });

  it('läuft im Flussmodus weiter und erlaubt Backspace', () => {
    let s = createEngine('fj', 'flow');
    [s] = reduce(s, { type: 'stroke', stroke: stroke('k', 0) });
    expect(s.pos).toBe(1);
    [s] = reduce(s, { type: 'backspace', t: 100 });
    expect(s.pos).toBe(0);
  });

  it('ignoriert Backspace im Blockmodus', () => {
    let s = createEngine('fj');
    [s] = reduce(s, { type: 'stroke', stroke: stroke('f', 0) });
    const [same] = reduce(s, { type: 'backspace', t: 10 });
    expect(same.pos).toBe(1);
  });
});

describe('Metriken', () => {
  it('berechnet Genauigkeit und Tempo', () => {
    // 10 richtige Zeichen im Abstand von 500 ms => 9 Intervalle = 4,5 s
    let s = typeAll(createEngine('ffffffffff'), 'ffffffffff');
    const m = computeMetrics(s.strokes);
    expect(m.accuracy).toBe(1);
    expect(m.cpm).toBe(Math.round(10 / (4500 / 60000)));

    s = createEngine('fj');
    [s] = reduce(s, { type: 'stroke', stroke: stroke('k', 0) });
    s = typeAll(s, 'fj', 500);
    expect(computeMetrics(s.strokes).accuracy).toBeCloseTo(2 / 3);
  });

  it('kappt Denkpausen bei 2 Sekunden', () => {
    let s = createEngine('ff');
    [s] = reduce(s, { type: 'stroke', stroke: stroke('f', 0) });
    [s] = reduce(s, { type: 'stroke', stroke: stroke('f', 60_000) });
    expect(computeMetrics(s.strokes).activeMs).toBe(2000);
  });

  it('findet die schwächste Taste', () => {
    let s = createEngine('fffjjj');
    for (const c of 'fff') [s] = reduce(s, { type: 'stroke', stroke: stroke(c, 0) });
    [s] = reduce(s, { type: 'stroke', stroke: stroke('k', 0) });
    for (const c of 'jjj') [s] = reduce(s, { type: 'stroke', stroke: stroke(c, 0) });
    expect(weakestKey(computeMetrics(s.strokes))).toBe('j');
  });
});
