/**
 * Öffentliche Schnittstelle der Anwendungsschicht.
 * Die UI importiert ausschließlich von hier (Schichtregel "ui-nur-application").
 */
export { createApp } from './app';
export type {
  AppDeps,
  AppFacade,
  AppState,
  ImportResult,
  ImportTarget,
  LessonView,
  ResultView,
  Screen,
} from './app';
export type { Store } from './store';

export type { KeyInput, KeyInputHandlers } from '../ports';
export type { Course, Lesson, Phase, World } from '../domain/course/types';
export { PHASE_LABELS } from '../domain/course/types';
export { allLessons, allowedKeys } from '../domain/course/course';
export type { Finger, KeyDef, KeyboardLayout } from '../domain/layout/types';
export { FINGER_NAMES, FINGER_NAMES_DATIVE, locateChar } from '../domain/layout/types';
export type { KeyStroke } from '../domain/engine/engine';
export type { Profile, Progress } from '../domain/progress/types';
export { isUnlocked, nextLessonIndex, starsOf } from '../domain/progress/progress';
export type { Stars, SpeedAnimal } from '../domain/scoring/scoring';
export { formatCode } from '../domain/codec/progress-code';
