import type { Course, Lesson, World } from './types';

export interface LessonRef {
  lesson: Lesson;
  world: World;
  worldIndex: number;
}

/** Alle Lektionen in Kursreihenfolge. */
export function allLessons(course: Course): LessonRef[] {
  const result: LessonRef[] = [];
  course.worlds.forEach((world, worldIndex) => {
    for (const lesson of world.lessons) result.push({ lesson, world, worldIndex });
  });
  return result;
}

export function findLesson(course: Course, index: number): LessonRef | undefined {
  return allLessons(course).find((ref) => ref.lesson.index === index);
}

/**
 * Alle Tasten, die bis einschließlich dieser Lektion eingeführt wurden (kumulativ).
 * Die Leertaste gehört dazu, sobald sie eingeführt wurde.
 */
export function allowedKeys(course: Course, lessonIndex: number): Set<string> {
  const keys = new Set<string>();
  for (const { lesson } of allLessons(course)) {
    if (lesson.index > lessonIndex) break;
    for (const key of lesson.newKeys) keys.add(key);
  }
  return keys;
}

/** Ob in dieser Lektion schon großgeschrieben werden darf. */
export function shiftKnown(course: Course, lessonIndex: number): boolean {
  return lessonIndex >= course.shiftLessonIndex;
}

/** Prüft die Kursdatei auf Fehler, die später schwer zu finden wären. */
export function validateCourse(course: Course): string[] {
  const errors: string[] = [];
  const seen = new Set<number>();
  let previous = -1;
  for (const { lesson } of allLessons(course)) {
    if (seen.has(lesson.index)) errors.push(`Lektionsindex ${lesson.index} doppelt`);
    if (lesson.index <= previous) errors.push(`Lektionsindex ${lesson.index} nicht aufsteigend`);
    if (lesson.index > 31)
      errors.push(`Lektionsindex ${lesson.index} passt nicht in den Zaubercode`);
    if (!lesson.boss && lesson.newKeys.length === 0) errors.push(`${lesson.id} ohne neue Tasten`);
    if (!lesson.phases.includes('test')) errors.push(`${lesson.id} ohne Prüfung`);
    seen.add(lesson.index);
    previous = lesson.index;
  }
  return errors;
}
