import type { Course } from '../course/types';
import type { StrokeRecord } from '../engine/engine';
import type { Exercise, ExerciseContext } from '../generation/generators';
import { mixText, placeReturns, returnModeFor, wordSentenceText } from '../generation/generators';
import { lessonContext } from '../generation/lesson-plan';
import type { KeyboardLayout } from '../layout/types';
import { pick, randomInt, type RandomSource } from '../random/random';
import { selectUnits } from '../selection/selector';
import { classifyError, weaknesses, type ErrorKind, type KeyStats } from '../stats/stats';
import type { TextSegment } from '../text/segments';

/** Fit-Training (Konzept, Abschnitt 5): gezieltes Üben der schwächsten Tasten und Paare. */
export interface TrainingTarget {
  kind: 'key' | 'pair';
  /** Kleingeschrieben: "k" oder "ie". */
  value: string;
  score: number;
}

/** So viele Anschläge braucht es, bevor das Fit-Training sinnvoll ist. */
export const MIN_STROKES_FOR_TRAINING = 300;
const MAX_KEYS = 3;
const MAX_PAIRS = 3;
/** Ab dieser Schwäche gilt eine Taste oder ein Paar als Baustelle. */
export const MIN_WEAKNESS_SCORE = 0.15;
/** Nach so vielen guten Trainings in Folge gilt ein Ziel als erledigt. */
export const DONE_STREAK = 3;

export function chooseTargets(stats: KeyStats, allowed: ReadonlySet<string>): TrainingTarget[] {
  const reachable = (t: string) =>
    [...t].every((c) => allowed.has(c) || allowed.has(c.toLowerCase()));
  const result: TrainingTarget[] = [];
  let keys = 0;
  let pairs = 0;
  for (const w of weaknesses(stats)) {
    const value = w.target.toLowerCase();
    if (w.score < MIN_WEAKNESS_SCORE || !reachable(value)) continue;
    if (result.some((t) => t.value === value)) continue;
    const streak = stats.targetStreaks[value] ?? 0;
    if (streak >= DONE_STREAK && w.score < 0.5) continue;
    if (w.kind === 'key' && keys < MAX_KEYS) {
      keys++;
      result.push({ kind: 'key', value, score: w.score });
    } else if (w.kind === 'pair' && pairs < MAX_PAIRS) {
      pairs++;
      result.push({ kind: 'pair', value, score: w.score });
    }
    if (keys >= MAX_KEYS && pairs >= MAX_PAIRS) break;
  }
  return result;
}

/** Häufigste Fehlerart einer Taste, aus ihren Verwechslungen. */
export function dominantError(stats: KeyStats, layout: KeyboardLayout, key: string): ErrorKind {
  const confusions = Object.entries(stats.keys[key]?.confusions ?? {}).sort((a, b) => b[1] - a[1]);
  const top = confusions[0]?.[0];
  return top === undefined ? 'other' : classifyError(layout, key, top, undefined, undefined);
}

/** Partner für Kontrastreihen: häufigste Verwechslung, sonst eine Taste der Grundstellung. */
function partnerFor(stats: KeyStats, key: string, allowed: ReadonlySet<string>): string {
  const confusions = Object.entries(stats.keys[key]?.confusions ?? {})
    .filter(([c]) => c.length === 1 && allowed.has(c) && /\p{L}/u.test(c) && c !== key)
    .sort((a, b) => b[1] - a[1]);
  const top = confusions[0]?.[0];
  if (top) return top;
  const home = ['f', 'j', 'd', 'k', 's', 'l', 'a'].filter((c) => allowed.has(c) && c !== key);
  return home[0] ?? key;
}

/** Fingerübung je Ziel: Taste im Kontrast zum Verwechslungspartner, Paar im Wechsel mit seiner Umkehrung. */
export function trainingDrill(
  targets: readonly TrainingTarget[],
  stats: KeyStats,
  allowed: ReadonlySet<string>,
  rng: RandomSource,
  length: number,
): string {
  const groups: string[] = [];
  let total = 0;
  let guard = 0;
  while (total < length && guard++ < 200) {
    const t = pick(rng, targets);
    let g: string;
    if (t.kind === 'pair') {
      const [a, b] = [...t.value] as [string, string];
      const reversed = b + a;
      g = pick(rng, [t.value, `${t.value}${a}`, reversed, `${a}${t.value}`, t.value + t.value]);
    } else {
      const p = partnerFor(stats, t.value, allowed);
      g = pick(rng, [
        `${t.value}${p}`,
        `${p}${t.value}`,
        `${t.value}${p}${t.value}`,
        t.value.repeat(randomInt(rng, 2, 3)),
      ]);
    }
    groups.push(g);
    total += g.length + 1;
  }
  return groups.join(' ');
}

export interface TrainingPlanInput {
  course: Course;
  /** Höchste freigeschaltete Lektion: bestimmt die erlaubten Zeichen. */
  lessonIndex: number;
  segments: readonly TextSegment[];
  stats: KeyStats;
  targets: readonly TrainingTarget[];
  ownShare: number;
}

function targetMap(targets: readonly TrainingTarget[], each: number): Map<string, number> {
  return new Map(targets.map((t) => [t.value, each]));
}

function selectFor(
  ctx: Omit<ExerciseContext, 'targetLength'>,
  kind: 'words' | 'sentences',
  length: number,
  targets: Map<string, number>,
  rng: RandomSource,
  minHits?: number,
): string {
  return selectUnits(
    {
      candidates: kind === 'words' ? ctx.words : ctx.sentences,
      targets,
      preferredDifficulty: ctx.selection.preferredDifficulty,
      ownShare: ctx.selection.ownShare,
      targetLength: length,
      weights: ctx.selection.weights,
      recent: ctx.selection.recent,
      ...(minHits !== undefined ? { minTargetHits: minHits } : {}),
    },
    rng,
  ).join(' ');
}

/**
 * Ablauf (Konzept, Abschnitt 5): Messlauf, gezielte Fingerübung, Wörter,
 * Sätze aus eigenen Texten, Abschlusslauf.
 */
export function buildTrainingPlan(input: TrainingPlanInput, rng: RandomSource): Exercise[] {
  const { course, lessonIndex, segments, stats, targets } = input;
  const weakness = new Map(targets.map((t) => [t.value, t.score]));
  const ctx = lessonContext(
    course,
    lessonIndex,
    segments,
    { ownShare: input.ownShare, weakness },
    [],
  );
  const measure = (phase: 'measure' | 'final'): Exercise => {
    const text = selectFor(ctx, 'words', 40, targetMap(targets, 3), rng);
    return {
      phase,
      text: text.length > 0 ? text : trainingDrill(targets, stats, ctx.allowed, rng, 40),
    };
  };

  const exercises: Exercise[] = [measure('measure')];
  exercises.push({ phase: 'drill', text: trainingDrill(targets, stats, ctx.allowed, rng, 40) });
  const words = selectFor(ctx, 'words', 50, targetMap(targets, 5), rng);
  if (words.length > 0) exercises.push({ phase: 'words', text: words });
  if (ctx.shift) {
    const sentences =
      ctx.sentences.length > 0
        ? selectFor(ctx, 'sentences', 70, targetMap(targets, 4), rng, 2)
        : '';
    const text =
      sentences.length > 0
        ? sentences
        : wordSentenceText({ ...ctx, targets: targetMap(targets, 5), targetLength: 60 }, rng);
    if (text.length > 0) {
      exercises.push({
        phase: 'sentences',
        text: placeReturns(text, returnModeFor('sentences', ctx), rng),
      });
    }
  }
  exercises.push(measure('final'));
  return exercises;
}

/** Freies Training ohne genug Daten: Wörter und Sätze auf dem aktuellen Stand. */
export function buildFreePlan(
  input: Omit<TrainingPlanInput, 'targets'>,
  rng: RandomSource,
): Exercise[] {
  const ctx = lessonContext(
    input.course,
    input.lessonIndex,
    input.segments,
    { ownShare: input.ownShare },
    [],
  );
  const none = new Map<string, number>();
  const words = selectFor(ctx, 'words', 60, none, rng);
  const sentences =
    ctx.shift && ctx.sentences.length > 0 ? selectFor(ctx, 'sentences', 80, none, rng) : '';
  const result: Exercise[] = [];
  result.push({
    phase: 'words',
    text: words.length > 0 ? words : mixText({ ...ctx, targetLength: 60 }, rng),
  });
  if (sentences.length > 0) {
    result.push({
      phase: 'sentences',
      text: placeReturns(sentences, returnModeFor('sentences', ctx), rng),
    });
  }
  return result;
}

/** Aufwärmen: eine kurze Runde mit fälligen und schwachen Tasten. */
export function buildWarmup(
  input: Omit<TrainingPlanInput, 'targets'> & { focus: readonly string[] },
  rng: RandomSource,
): Exercise[] {
  const ctx = lessonContext(
    input.course,
    input.lessonIndex,
    input.segments,
    { ownShare: input.ownShare },
    [],
  );
  const targets = new Map(
    input.focus.filter((f) => [...f].every((c) => ctx.allowed.has(c))).map((f) => [f, 3]),
  );
  const words = selectFor(ctx, 'words', 60, targets, rng);
  return [
    {
      phase: 'warmup',
      text: words.length > 0 ? words : mixText({ ...ctx, targetLength: 60 }, rng),
    },
  ];
}

/** Fehlerquote je Ziel in einer Übung. */
export function targetErrorRates(
  targets: readonly TrainingTarget[],
  text: string,
  strokes: readonly StrokeRecord[],
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const t of targets) {
    let attempts = 0;
    let misses = 0;
    for (const s of strokes) {
      const matches =
        t.kind === 'key'
          ? s.expected.toLowerCase() === t.value
          : s.index > 0 && `${text[s.index - 1] ?? ''}${s.expected}`.toLowerCase() === t.value;
      if (!matches) continue;
      attempts++;
      if (!s.correct) misses++;
    }
    if (attempts > 0) result[t.value] = misses / attempts;
  }
  return result;
}

/** Zählt gute Trainings je Ziel; ein schlechtes setzt auf 0 zurück. */
export function updateStreaks(
  stats: KeyStats,
  after: Record<string, number>,
  now: number,
): KeyStats {
  const streaks = { ...stats.targetStreaks };
  for (const [target, rate] of Object.entries(after)) {
    streaks[target] = rate <= 0.05 ? (streaks[target] ?? 0) + 1 : 0;
  }
  return { ...stats, targetStreaks: streaks, updatedAt: now };
}
