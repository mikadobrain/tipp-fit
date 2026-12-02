import { allowedKeys, findLesson, shiftKnown } from '../course/course';
import type { Course, Phase } from '../course/types';
import type { RandomSource } from '../random/random';
import { generate, type Exercise, type ExerciseContext } from './generators';

/** w(k) = 1 + alpha * n(k); der Schwächeanteil kommt mit der Tastenstatistik (Phase 2). */
export function keyWeights(
  allowed: ReadonlySet<string>,
  newKeys: readonly string[],
  alpha: number,
): Map<string, number> {
  const weights = new Map<string, number>();
  for (const key of allowed) weights.set(key, 1 + (newKeys.includes(key) ? alpha : 0));
  return weights;
}

/** Wörter, die nur aus erlaubten Zeichen bestehen; vor der Umschalttaste kleingeschrieben. */
export function filterWords(
  words: readonly string[],
  allowed: ReadonlySet<string>,
  withShift: boolean,
): string[] {
  const result = new Set<string>();
  for (const raw of words) {
    const word = withShift ? raw : raw.toLowerCase();
    if ([...word].every((c) => allowed.has(c.toLowerCase()))) result.add(word);
  }
  return [...result];
}

function targetLength(course: Course, phase: Phase, boss: boolean): number {
  if (phase === 'intro') return 0;
  if (phase === 'test' && boss) return course.lengths.boss;
  return course.lengths[phase];
}

/** Alle Übungen einer Lektion, zufällig, aber durch den Seed reproduzierbar. */
export function buildLessonPlan(
  course: Course,
  lessonIndex: number,
  wordList: readonly string[],
  rng: RandomSource,
): Exercise[] {
  const ref = findLesson(course, lessonIndex);
  if (!ref) throw new Error(`Lektion ${lessonIndex} gibt es nicht`);
  const allowed = allowedKeys(course, lessonIndex);
  const newKeys = ref.lesson.newKeys.filter((k) => k !== ' ');
  const base: Omit<ExerciseContext, 'targetLength'> = {
    allowed,
    newKeys,
    weights: keyWeights(allowed, newKeys, course.newKeyWeight),
    words: filterWords(wordList, allowed, shiftKnown(course, lessonIndex)),
    minWords: course.minWords,
  };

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
