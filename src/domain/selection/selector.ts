import type { SelectorWeights } from '../course/types';
import type { RandomSource } from '../random/random';
import type { SegmentSource, TextSegment } from '../text/segments';

/**
 * Didaktischer Selektor (Konzept, Abschnitt 5): wählt Wörter und Sätze, die zum Lernstand
 * und zum Übungsziel passen. Lektionen und Fit-Training nutzen ihn mit unterschiedlichen Zielen.
 */
export interface Candidate {
  text: string;
  difficulty: number;
  frequency: number;
  pairs: readonly string[];
  source: SegmentSource;
}

export interface SelectionRequest {
  candidates: readonly Candidate[];
  /** Ziel (Zeichen oder Paar, kleingeschrieben) -> gewünschte Anzahl Vorkommen in der Übung. */
  targets: ReadonlyMap<string, number>;
  /** 0..1, gewünschte Schwierigkeit. */
  preferredDifficulty: number;
  /** Anteil eigener Texte, 0..1. */
  ownShare: number;
  targetLength: number;
  weights: SelectorWeights;
  /** Zuletzt geübte Einheiten; wird ergänzt. */
  recent: string[];
  /** Nur Kandidaten mit so vielen Zielvorkommen (z.B. Sätze im Fit-Training). */
  minTargetHits?: number;
}

const RECENT_LIMIT = 20;
/** Unter dieser Bewertung springt bei eigenen Texten der eingebaute Korpus ein. */
const MIN_OWN_SCORE = 0.15;
/** Obergrenze der bewerteten Kandidaten je Ziehung, damit große Bücher schnell bleiben. */
const SAMPLE_LIMIT = 2500;

/** Zählt Vorkommen eines Ziels (Zeichen oder Paar) im Text. */
export function occurrences(text: string, target: string): number {
  const lower = text.toLowerCase();
  if (target.length === 1) {
    let n = 0;
    for (const c of lower) if (c === target) n++;
    return n;
  }
  let n = 0;
  for (let i = lower.indexOf(target); i >= 0; i = lower.indexOf(target, i + 1)) n++;
  return n;
}

function stem(text: string): string {
  return text.toLowerCase().slice(0, 4);
}

interface ScoreContext {
  remaining: Map<string, number>;
  desired: ReadonlyMap<string, number>;
  maxFrequency: number;
  recentStems: Set<string>;
}

export function scoreCandidate(
  c: Candidate,
  req: SelectionRequest,
  ctx: ScoreContext,
): { score: number; hits: number } {
  let weighted = 0;
  let hits = 0;
  for (const [target, desired] of ctx.desired) {
    const n = occurrences(c.text, target);
    if (n === 0) continue;
    hits += n;
    const need = (ctx.remaining.get(target) ?? 0) / Math.max(1, desired);
    weighted += n * need;
  }
  const letters = Math.max(1, c.text.replace(/\s/g, '').length);
  const target = ctx.desired.size === 0 ? 0 : Math.min(1, (weighted / letters) * 3);
  const fit = 1 - Math.min(1, Math.abs(c.difficulty - req.preferredDifficulty) / 0.5);
  const familiar = Math.log1p(c.frequency) / Math.log1p(Math.max(1, ctx.maxFrequency));
  const repeat = ctx.recentStems.has(stem(c.text)) ? 1 : 0;
  const w = req.weights;
  return {
    score: w.target * target + w.fit * fit + w.familiar * familiar - w.repeat * repeat,
    hits,
  };
}

function sample<T>(items: readonly T[], limit: number, rng: RandomSource): readonly T[] {
  if (items.length <= limit) return items;
  const result: T[] = [];
  const step = items.length / limit;
  const offset = rng.next() * step;
  for (let i = 0; i < limit; i++) result.push(items[Math.floor(offset + i * step)] as T);
  return result;
}

function softmaxPick<T>(
  items: readonly { item: T; score: number }[],
  temperature: number,
  rng: RandomSource,
): T {
  const max = Math.max(...items.map((i) => i.score));
  const t = Math.max(0.01, temperature);
  const weights = items.map((i) => Math.exp((i.score - max) / t));
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng.next() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i] as number;
    if (r < 0) return (items[i] as { item: T }).item;
  }
  return (items[items.length - 1] as { item: T }).item;
}

/** Wählt Einheiten, bis die Zielgröße erreicht ist. Liefert die Texte in Übungsreihenfolge. */
export function selectUnits(req: SelectionRequest, rng: RandomSource): string[] {
  const unique = new Map<string, Candidate>();
  for (const c of req.candidates) if (!unique.has(c.text)) unique.set(c.text, c);
  const all = [...unique.values()];
  if (all.length === 0) return [];

  const pools: Record<SegmentSource, Candidate[]> = {
    own: all.filter((c) => c.source === 'own'),
    builtin: all.filter((c) => c.source === 'builtin'),
  };
  const ctx: ScoreContext = {
    remaining: new Map(req.targets),
    desired: req.targets,
    maxFrequency: Math.max(1, ...all.map((c) => c.frequency)),
    recentStems: new Set(req.recent.map(stem)),
  };

  const chosen: string[] = [];
  let length = 0;
  let guard = 0;
  while (length < req.targetLength && guard++ < 400) {
    const preferOwn =
      pools.own.length > 0 && (pools.builtin.length === 0 || rng.next() < req.ownShare);
    const order: SegmentSource[] = preferOwn ? ['own', 'builtin'] : ['builtin', 'own'];

    let picked: Candidate | undefined;
    for (const source of order) {
      const pool = pools[source];
      if (pool.length === 0) continue;
      const fresh = pool.filter((c) => !req.recent.includes(c.text));
      const scored = sample(fresh.length > 0 ? fresh : pool, SAMPLE_LIMIT, rng)
        .map((c) => ({ item: c, ...scoreCandidate(c, req, ctx) }))
        .filter((s) => req.minTargetHits === undefined || s.hits >= req.minTargetHits);
      if (scored.length === 0) continue;
      const best = Math.max(...scored.map((s) => s.score));
      if (
        source === 'own' &&
        best < MIN_OWN_SCORE &&
        order[1] !== undefined &&
        pools.builtin.length > 0
      ) {
        continue;
      }
      picked = softmaxPick(scored, req.weights.temperature, rng);
      break;
    }
    if (!picked) break;

    chosen.push(picked.text);
    length += picked.text.length + (chosen.length > 1 ? 1 : 0);
    for (const [target] of ctx.desired) {
      const n = occurrences(picked.text, target);
      if (n > 0) ctx.remaining.set(target, Math.max(0, (ctx.remaining.get(target) ?? 0) - n));
    }
    req.recent.push(picked.text);
    ctx.recentStems.add(stem(picked.text));
    while (req.recent.length > RECENT_LIMIT) req.recent.shift();
  }
  return chosen;
}

/** Kandidaten einer Lektion: nur erreichbare Segmente, vor der Umschalttaste kleingeschrieben. */
export function eligibleCandidates(
  segments: readonly TextSegment[],
  kind: TextSegment['kind'],
  /** Rang der Lektion in der Kursreihenfolge (siehe `lessonRank`). */
  rank: number,
  withShift: boolean,
  lengthBand: { min: number; max: number },
): Candidate[] {
  const result: Candidate[] = [];
  for (const s of segments) {
    if (s.kind !== kind) continue;
    const reachable = withShift ? s.minLesson : s.minLessonLower;
    if (reachable > rank) continue;
    const text = withShift ? s.text : s.text.toLowerCase();
    const letters = kind === 'word' ? text.length : 0;
    if (kind === 'word' && (letters < lengthBand.min || letters > lengthBand.max)) continue;
    result.push({
      text,
      difficulty: s.difficulty,
      frequency: s.frequency,
      pairs: s.pairs,
      source: s.source,
    });
  }
  return result;
}
