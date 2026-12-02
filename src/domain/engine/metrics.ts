import type { StrokeRecord } from './engine';

/** Längere Pausen zählen als Denkpause und werden gekappt. */
export const MAX_COUNTED_LATENCY_MS = 2000;

export interface KeyMetric {
  hits: number;
  misses: number;
  /** Mittlere Reaktionszeit der korrekten Anschläge in ms (ohne Denkpausen). */
  avgLatency: number;
  /** Was stattdessen getippt wurde. */
  confusions: Record<string, number>;
}

export interface Metrics {
  strokes: number;
  correct: number;
  /** 0..1 */
  accuracy: number;
  /** Anschläge pro Minute (korrekte Zeichen je aktiver Minute). */
  cpm: number;
  activeMs: number;
  perKey: Record<string, KeyMetric>;
}

export function computeMetrics(strokes: readonly StrokeRecord[]): Metrics {
  let correct = 0;
  let activeMs = 0;
  const acc: Record<
    string,
    { hits: number; misses: number; lat: number; latN: number; conf: Record<string, number> }
  > = {};

  for (const s of strokes) {
    const counted = Math.min(s.latency, MAX_COUNTED_LATENCY_MS);
    activeMs += counted;
    const k = (acc[s.expected] ??= { hits: 0, misses: 0, lat: 0, latN: 0, conf: {} });
    if (s.correct) {
      correct++;
      k.hits++;
      if (s.latency > 0) {
        k.lat += counted;
        k.latN++;
      }
    } else {
      k.misses++;
      k.conf[s.typed] = (k.conf[s.typed] ?? 0) + 1;
    }
  }

  const minutes = Math.max(activeMs, 1000) / 60000;
  const perKey: Record<string, KeyMetric> = {};
  for (const [key, v] of Object.entries(acc)) {
    perKey[key] = {
      hits: v.hits,
      misses: v.misses,
      avgLatency: v.latN > 0 ? v.lat / v.latN : 0,
      confusions: v.conf,
    };
  }

  return {
    strokes: strokes.length,
    correct,
    accuracy: strokes.length === 0 ? 1 : correct / strokes.length,
    cpm: strokes.length === 0 ? 0 : Math.round(correct / minutes),
    activeMs,
    perKey,
  };
}

/**
 * Schwächste Taste: höchste Fehlerquote bei mindestens 3 Versuchen,
 * bei Gleichstand die langsamere. Ohne Fehler gibt es keine schwächste Taste.
 */
export function weakestKey(metrics: Metrics): string | null {
  let best: { key: string; rate: number; lat: number } | null = null;
  for (const [key, m] of Object.entries(metrics.perKey)) {
    const attempts = m.hits + m.misses;
    if (attempts < 3 || m.misses === 0) continue;
    const rate = m.misses / attempts;
    if (best === null || rate > best.rate || (rate === best.rate && m.avgLatency > best.lat)) {
      best = { key, rate, lat: m.avgLatency };
    }
  }
  return best?.key ?? null;
}
