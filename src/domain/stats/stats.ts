import type { StrokeRecord } from '../engine/engine';
import { MAX_COUNTED_LATENCY_MS } from '../engine/metrics';
import type { Finger, KeyboardLayout } from '../layout/types';
import type { Id, Meta } from '../progress/types';

/** Statistik je Taste und je Buchstabenpaar (Konzept, Abschnitt 5 und 8). */
export interface KeyStat {
  hits: number;
  misses: number;
  /** Gleitende Fehlerquote 0..1. */
  errorEma: number;
  /** Gleitende Reaktionszeit in ms (nur korrekte Anschläge). */
  latencyEma: number;
  /** Getipptes Zeichen -> Anzahl. */
  confusions: Record<string, number>;
}

export interface PairStat {
  attempts: number;
  misses: number;
  errorEma: number;
  latencyEma: number;
}

export type ErrorKind = 'swap' | 'mirror' | 'neighbor' | 'sameFinger' | 'other';

export interface KeyStats extends Meta {
  profileId: Id;
  strokes: number;
  keys: Record<string, KeyStat>;
  /** Schlüssel = zwei Zeichen, kleingeschrieben, z.B. "ie". */
  pairs: Record<string, PairStat>;
  errorKinds: Record<ErrorKind, number>;
  /** Fit-Training: Ziel -> Anzahl guter Trainings in Folge. */
  targetStreaks: Record<string, number>;
}

export const KEY_STATS_SCHEMA = 1;
const KEY_ALPHA = 0.06;
const PAIR_ALPHA = 0.12;

export function emptyKeyStats(meta: Meta, profileId: Id): KeyStats {
  return {
    ...meta,
    schema: KEY_STATS_SCHEMA,
    profileId,
    strokes: 0,
    keys: {},
    pairs: {},
    errorKinds: { swap: 0, mirror: 0, neighbor: 0, sameFinger: 0, other: 0 },
    targetStreaks: {},
  };
}

interface KeyPos {
  row: number;
  col: number;
  finger?: Finger;
}

function positions(layout: KeyboardLayout): Map<string, KeyPos> {
  const map = new Map<string, KeyPos>();
  layout.rows.forEach((row, r) => {
    row.forEach((key, c) => {
      const pos = { row: r, col: c, finger: key.finger };
      for (const ch of [key.base, key.shift, key.altgr]) if (ch && !map.has(ch)) map.set(ch, pos);
    });
  });
  return map;
}

const positionCache = new WeakMap<KeyboardLayout, Map<string, KeyPos>>();
function posOf(layout: KeyboardLayout, char: string): KeyPos | undefined {
  let map = positionCache.get(layout);
  if (!map) {
    map = positions(layout);
    positionCache.set(layout, map);
  }
  return map.get(char) ?? map.get(char.toLowerCase());
}

function mirrored(a: Finger, b: Finger): boolean {
  return a !== b && a !== 'T' && a.slice(1) === b.slice(1);
}

/** Ordnet einen Fehler einer Art zu (Konzept, Abschnitt 5, Tabelle Fehlerarten). */
export function classifyError(
  layout: KeyboardLayout,
  expected: string,
  typed: string,
  previous: string | undefined,
  next: string | undefined,
): ErrorKind {
  if (next !== undefined && typed === next) return 'swap';
  const e = posOf(layout, expected);
  const t = posOf(layout, typed);
  if (e?.finger && t?.finger && mirrored(e.finger, t.finger) && e.row === t.row) return 'mirror';
  if (e && t && e.row === t.row && Math.abs(e.col - t.col) === 1) return 'neighbor';
  const p = previous !== undefined ? posOf(layout, previous) : undefined;
  if (p?.finger && e?.finger && p.finger === e.finger && previous !== expected) return 'sameFinger';
  return 'other';
}

const ema = (old: number, value: number, alpha: number, first: boolean) =>
  first ? value : old * (1 - alpha) + value * alpha;

/** Nimmt alle Anschläge einer Übung in die Statistik auf. */
export function updateStats(
  stats: KeyStats,
  layout: KeyboardLayout,
  target: string,
  strokes: readonly StrokeRecord[],
  now: number,
): KeyStats {
  const keys = { ...stats.keys };
  const pairs = { ...stats.pairs };
  const errorKinds = { ...stats.errorKinds };

  for (const s of strokes) {
    const expected = s.expected;
    const k: KeyStat = keys[expected]
      ? { ...keys[expected], confusions: { ...keys[expected].confusions } }
      : { hits: 0, misses: 0, errorEma: 0, latencyEma: 0, confusions: {} };
    const firstAttempt = k.hits + k.misses === 0;
    k.errorEma = ema(k.errorEma, s.correct ? 0 : 1, KEY_ALPHA, firstAttempt);
    if (s.correct) {
      k.hits++;
      if (s.latency > 0) {
        const lat = Math.min(s.latency, MAX_COUNTED_LATENCY_MS);
        k.latencyEma = ema(k.latencyEma, lat, KEY_ALPHA, k.latencyEma === 0);
      }
    } else {
      k.misses++;
      k.confusions[s.typed] = (k.confusions[s.typed] ?? 0) + 1;
      const kind = classifyError(
        layout,
        expected,
        s.typed,
        target[s.index - 1],
        target[s.index + 1],
      );
      errorKinds[kind]++;
    }
    keys[expected] = k;

    const prev = target[s.index - 1];
    // Paare nur innerhalb eines Wortes: Leerzeichen und Enter trennen.
    if (s.index > 0 && prev !== undefined && !/\s/.test(prev) && !/\s/.test(expected)) {
      const key = (prev + expected).toLowerCase();
      const p: PairStat = pairs[key]
        ? { ...pairs[key] }
        : { attempts: 0, misses: 0, errorEma: 0, latencyEma: 0 };
      p.errorEma = ema(p.errorEma, s.correct ? 0 : 1, PAIR_ALPHA, p.attempts === 0);
      p.attempts++;
      if (!s.correct) p.misses++;
      else if (s.latency > 0) {
        const lat = Math.min(s.latency, MAX_COUNTED_LATENCY_MS);
        p.latencyEma = ema(p.latencyEma, lat, PAIR_ALPHA, p.latencyEma === 0);
      }
      pairs[key] = p;
    }
  }
  return {
    ...stats,
    keys,
    pairs,
    errorKinds,
    strokes: stats.strokes + strokes.length,
    updatedAt: now,
  };
}

export interface Weakness {
  /** Taste (ein Zeichen) oder Paar (zwei Zeichen). */
  target: string;
  kind: 'key' | 'pair';
  /** 0..1 */
  score: number;
  errorRate: number;
}

const MIN_KEY_ATTEMPTS = 10;
const MIN_PAIR_ATTEMPTS = 5;

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] as number;
}

/**
 * Schwächen nach Konzept: Tasten aus Fehlerquote und relativer Reaktionszeit,
 * Paare nur, wenn sie deutlich schlechter sind als ihre zweite Taste allein.
 */
export function weaknesses(stats: KeyStats): Weakness[] {
  const result: Weakness[] = [];
  const keyEntries = Object.entries(stats.keys).filter(
    ([key, k]) => key !== ' ' && k.hits + k.misses >= MIN_KEY_ATTEMPTS,
  );
  const medLatency = median(keyEntries.map(([, k]) => k.latencyEma).filter((v) => v > 0));

  for (const [key, k] of keyEntries) {
    const err = Math.min(1, k.errorEma / 0.2);
    const slow =
      medLatency > 0 && k.latencyEma > 0
        ? Math.max(0, Math.min(1, k.latencyEma / medLatency - 1))
        : 0;
    result.push({ target: key, kind: 'key', score: 0.7 * err + 0.3 * slow, errorRate: k.errorEma });
  }

  for (const [pair, p] of Object.entries(stats.pairs)) {
    if (p.attempts < MIN_PAIR_ATTEMPTS) continue;
    const second = stats.keys[pair[1] as string] ?? stats.keys[(pair[1] as string).toUpperCase()];
    const baseErr = second?.errorEma ?? 0;
    const baseLat = second?.latencyEma ?? 0;
    const excessErr = Math.max(0, Math.min(1, (p.errorEma - baseErr) / 0.2));
    const excessLat =
      baseLat > 0 && p.latencyEma > 0 ? Math.max(0, Math.min(1, p.latencyEma / baseLat - 1)) : 0;
    const score = 0.7 * excessErr + 0.3 * excessLat;
    if (score > 0) result.push({ target: pair, kind: 'pair', score, errorRate: p.errorEma });
  }
  return result.sort((a, b) => b.score - a.score);
}

/** Schwäche als Karte für Gewichtung und Selektor. */
export function weaknessMap(stats: KeyStats | null): Map<string, number> {
  const map = new Map<string, number>();
  if (!stats) return map;
  for (const w of weaknesses(stats))
    map.set(w.target.toLowerCase(), Math.max(map.get(w.target) ?? 0, w.score));
  return map;
}
