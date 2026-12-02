import { allLessons } from '../course/course';
import type { Course } from '../course/types';
import type { Stars } from '../scoring/scoring';
import type { LessonResult, Progress } from './types';

export interface AttemptResult {
  lessonIndex: number;
  stars: Stars;
  accuracy: number;
  cpm: number;
}

/** Speichert einen Versuch; Bestwerte bleiben erhalten. */
export function recordAttempt(progress: Progress, attempt: AttemptResult, now: number): Progress {
  const old = progress.lessons[attempt.lessonIndex];
  const next: LessonResult = {
    lessonIndex: attempt.lessonIndex,
    stars: Math.max(old?.stars ?? 0, attempt.stars) as Stars,
    bestAccuracy: Math.max(old?.bestAccuracy ?? 0, attempt.accuracy),
    bestCpm: Math.max(old?.bestCpm ?? 0, attempt.cpm),
    attempts: (old?.attempts ?? 0) + 1,
    lastPlayedAt: now,
  };
  return {
    ...progress,
    lessons: { ...progress.lessons, [attempt.lessonIndex]: next },
    updatedAt: now,
  };
}

export function starsOf(progress: Progress, lessonIndex: number): Stars {
  return progress.lessons[lessonIndex]?.stars ?? 0;
}

/** Erste Lektion ist immer offen, jede weitere ab 1 Stern in der vorigen. */
export function isUnlocked(course: Course, progress: Progress, lessonIndex: number): boolean {
  const order = allLessons(course).map((ref) => ref.lesson.index);
  const pos = order.indexOf(lessonIndex);
  if (pos <= 0) return pos === 0;
  return starsOf(progress, order[pos - 1] as number) >= 1;
}

/** Nächste spielbare Lektion ohne Stern, sonst die letzte offene. */
export function nextLessonIndex(course: Course, progress: Progress): number {
  const order = allLessons(course).map((ref) => ref.lesson.index);
  let lastOpen = order[0] ?? 0;
  for (const index of order) {
    if (!isUnlocked(course, progress, index)) break;
    lastOpen = index;
    if (starsOf(progress, index) === 0) return index;
  }
  return lastOpen;
}

/**
 * Führt zwei Fortschrittsstände zusammen. Idempotent und reihenfolgeunabhängig:
 * je Lektion gilt das Maximum, nichts wird aufsummiert (Konzept, Abschnitt 9).
 */
export function mergeProgress(
  base: Progress,
  other: Pick<Progress, 'lessons' | 'updatedAt'>,
): Progress {
  const lessons: Record<number, LessonResult> = { ...base.lessons };
  for (const [key, theirs] of Object.entries(other.lessons)) {
    const index = Number(key);
    const ours = lessons[index];
    lessons[index] = ours
      ? {
          lessonIndex: index,
          stars: Math.max(ours.stars, theirs.stars) as Stars,
          bestAccuracy: Math.max(ours.bestAccuracy, theirs.bestAccuracy),
          bestCpm: Math.max(ours.bestCpm, theirs.bestCpm),
          attempts: Math.max(ours.attempts, theirs.attempts),
          lastPlayedAt: Math.max(ours.lastPlayedAt, theirs.lastPlayedAt),
        }
      : { ...theirs, lessonIndex: index };
  }
  return { ...base, lessons, updatedAt: Math.max(base.updatedAt, other.updatedAt) };
}
