import { allLessons, allowedKeys, findLesson, lessonRank, shiftKnown } from '../course/course';
import { ENTER, SHIFT_KEY, type Course, type LessonPhase } from '../course/types';
import type { RandomSource } from '../random/random';
import { eligibleCandidates } from '../selection/selector';
import type { TextSegment } from '../text/segments';
import { generate, type Exercise, type ExerciseContext } from './generators';

/** w(k) = 1 + alpha * n(k) + beta * s(k) (Konzept, Abschnitt 5). */
export function keyWeights(
  allowed: ReadonlySet<string>,
  newKeys: readonly string[],
  alpha: number,
  weakness: ReadonlyMap<string, number> = new Map(),
  beta = 1.5,
): Map<string, number> {
  const weights = new Map<string, number>();
  for (const key of allowed) {
    weights.set(key, 1 + (newKeys.includes(key) ? alpha : 0) + beta * (weakness.get(key) ?? 0));
  }
  return weights;
}

/** Wortlänge je Lernstand: am Anfang kurze Wörter, nach der Umschalttaste auch lange. */
export function wordLengthBand(course: Course, lessonIndex: number): { min: number; max: number } {
  return shiftKnown(course, lessonIndex) ? { min: 2, max: 12 } : { min: 2, max: 6 };
}

/** Gewünschte Schwierigkeit 0..1, wächst mit dem Kursfortschritt (Rang, nicht Index). */
export function preferredDifficulty(course: Course, lessonIndex: number): number {
  const max = Math.max(1, allLessons(course).length - 1);
  return 0.15 + 0.6 * Math.min(1, Math.max(0, lessonRank(course, lessonIndex)) / max);
}

export interface PlanOptions {
  /** Anteil eigener Texte 0..1. */
  ownShare: number;
  /** Schwäche je Taste oder Paar 0..1 aus der Statistik. */
  weakness?: ReadonlyMap<string, number>;
  /** Wird über die Sitzung geteilt, damit Wörter sich nicht wiederholen. */
  recent?: string[];
}

function targetLength(course: Course, phase: LessonPhase, boss: boolean): number {
  if (phase === 'intro') return 0;
  if (phase === 'test' && boss) return course.lengths.boss;
  return course.lengths[phase];
}

/** Übungskontext für einen Lernstand; Lektionen, Fit-Training und Aufwärmen nutzen ihn. */
export function lessonContext(
  course: Course,
  lessonIndex: number,
  segments: readonly TextSegment[],
  options: PlanOptions,
  newKeysOverride?: readonly string[],
): Omit<ExerciseContext, 'targetLength'> {
  const ref = findLesson(course, lessonIndex);
  const lessonKeys = newKeysOverride ?? ref?.lesson.newKeys ?? [];
  const known = allowedKeys(course, lessonIndex);
  // Umschalt- und Enter-Taste sind keine Zeichen im Text-Pool; Enter setzt `placeReturns` ein.
  const allowed = new Set([...known].filter((k) => k !== SHIFT_KEY && k !== ENTER));
  const shift = shiftKnown(course, lessonIndex);
  const newKeys = lessonKeys.filter((k) => k !== ' ' && k !== SHIFT_KEY && k !== ENTER);
  const rank = lessonRank(course, lessonIndex);
  const weakness = options.weakness ?? new Map<string, number>();

  const targets = new Map<string, number>();
  for (const key of newKeys) targets.set(key, 6);
  for (const [key, s] of weakness) {
    if (s <= 0.1 || targets.has(key)) continue;
    if ([...key].every((c) => allowed.has(c))) targets.set(key, Math.max(1, Math.round(4 * s)));
  }

  const band = wordLengthBand(course, lessonIndex);
  return {
    allowed,
    newKeys,
    newShift: lessonKeys.includes(SHIFT_KEY),
    shift,
    newEnter: lessonKeys.includes(ENTER),
    enter: known.has(ENTER),
    weights: keyWeights(allowed, newKeys, course.newKeyWeight, weakness),
    targets,
    words: eligibleCandidates(segments, 'word', rank, shift, band),
    sentences: shift ? eligibleCandidates(segments, 'sentence', rank, true, band) : [],
    selection: {
      weights: course.selector,
      preferredDifficulty: preferredDifficulty(course, lessonIndex),
      ownShare: options.ownShare,
      recent: options.recent ?? [],
    },
    minWords: course.minWords,
    minSentences: course.minSentences,
  };
}

/** Alle Übungen einer Lektion, zufällig, aber durch den Seed reproduzierbar. */
export function buildLessonPlan(
  course: Course,
  lessonIndex: number,
  segments: readonly TextSegment[],
  rng: RandomSource,
  options: PlanOptions = { ownShare: 0.7 },
): Exercise[] {
  const ref = findLesson(course, lessonIndex);
  if (!ref) throw new Error(`Lektion ${lessonIndex} gibt es nicht`);
  const base = lessonContext(course, lessonIndex, segments, options);

  const plan: Exercise[] = [];
  for (const phase of ref.lesson.phases) {
    const exercise = generate(
      phase,
      { ...base, targetLength: targetLength(course, phase, ref.lesson.boss === true) },
      rng,
    );
    // Ausweich-Übung nicht doppelt hintereinander, die Prüfung bleibt immer.
    const previous = plan[plan.length - 1];
    if (phase !== 'test' && exercise.phase !== phase && previous?.phase === exercise.phase)
      continue;
    plan.push(exercise);
  }
  return plan;
}
