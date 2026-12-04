import { allLessons } from '../course/course';
import type { Course } from '../course/types';
import type { Stars } from '../scoring/scoring';
import type { LessonResult, Progress } from './types';
import { mergeGames } from '../games/records';

export interface AttemptResult {
  lessonIndex: number;
  stars: Stars;
  accuracy: number;
  cpm: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Wiederholungsabstände je Leitner-Fach in Tagen (Konzept, Abschnitt 5). */
export const REVIEW_DAYS = [1, 3, 7, 14, 30] as const;

/** Speichert einen Versuch; Bestwerte bleiben erhalten, der Wiederholungsplan rückt weiter. */
export function recordAttempt(progress: Progress, attempt: AttemptResult, now: number): Progress {
  const old = progress.lessons[attempt.lessonIndex];
  const box = attempt.stars >= 2 ? Math.min((old?.box ?? -1) + 1, REVIEW_DAYS.length - 1) : 0;
  const next: LessonResult = {
    lessonIndex: attempt.lessonIndex,
    stars: Math.max(old?.stars ?? 0, attempt.stars) as Stars,
    bestAccuracy: Math.max(old?.bestAccuracy ?? 0, attempt.accuracy),
    bestCpm: Math.max(old?.bestCpm ?? 0, attempt.cpm),
    attempts: (old?.attempts ?? 0) + 1,
    lastPlayedAt: now,
    box,
    dueAt: now + (REVIEW_DAYS[box] ?? 1) * DAY_MS,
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

/**
 * Erste Lektion ist immer offen, jede weitere ab 1 Stern in der vorigen. Eine Lektion mit Stern
 * bleibt offen, auch wenn davor später eine neue eingeschoben wird (z.B. Enter in Welt 3).
 */
export function isUnlocked(course: Course, progress: Progress, lessonIndex: number): boolean {
  const order = allLessons(course).map((ref) => ref.lesson.index);
  const pos = order.indexOf(lessonIndex);
  if (pos <= 0) return pos === 0;
  return starsOf(progress, lessonIndex) >= 1 || starsOf(progress, order[pos - 1] as number) >= 1;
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

/** Lektionen mit mindestens einem Stern, deren Wiederholung fällig ist, älteste zuerst. */
export function dueLessons(progress: Progress, now: number): number[] {
  return Object.values(progress.lessons)
    .filter((r) => r.stars >= 1 && r.dueAt !== undefined && r.dueAt <= now)
    .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0))
    .map((r) => r.lessonIndex);
}

/** Höchste freigeschaltete Lektion; bestimmt die erlaubten Zeichen für Fit-Training und Aufwärmen. */
export function highestUnlocked(course: Course, progress: Progress): number {
  let highest = 0;
  for (const { lesson } of allLessons(course)) {
    if (isUnlocked(course, progress, lesson.index)) highest = lesson.index;
  }
  return highest;
}

/** Höchste Lektion mit mindestens einem Stern, oder null, solange keine geschafft ist. */
export function highestCompleted(course: Course, progress: Progress): number | null {
  let highest: number | null = null;
  for (const { lesson } of allLessons(course)) {
    if (starsOf(progress, lesson.index) > 0) highest = lesson.index;
  }
  return highest;
}

function maxOptional<K extends string>(key: K, a?: number, b?: number): Partial<Record<K, number>> {
  if (a === undefined && b === undefined) return {};
  return { [key]: Math.max(a ?? 0, b ?? 0) } as Partial<Record<K, number>>;
}

/**
 * Führt zwei Fortschrittsstände zusammen. Idempotent und reihenfolgeunabhängig:
 * je Lektion gilt das Maximum, nichts wird aufsummiert (Konzept, Abschnitt 9).
 */
export function mergeProgress(
  base: Progress,
  other: Pick<Progress, 'lessons' | 'updatedAt'> & Partial<Pick<Progress, 'games'>>,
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
          ...maxOptional('box', ours.box, theirs.box),
          ...maxOptional('dueAt', ours.dueAt, theirs.dueAt),
        }
      : { ...theirs, lessonIndex: index };
  }
  const games = mergeGames(base.games, other.games);
  return {
    ...base,
    lessons,
    ...(games ? { games } : {}),
    updatedAt: Math.max(base.updatedAt, other.updatedAt),
  };
}
