/**
 * Öffentliche Schnittstelle der Anwendungsschicht.
 * Die UI importiert ausschließlich von hier (Schichtregel "ui-nur-application").
 */
export { createApp } from './app';
export { MAX_FILE_BYTES, MAX_TEXT_CHARS } from './library';
export type {
  AppDeps,
  AppFacade,
  AppState,
  BackupFile,
  BackupImportResult,
  FullImportResult,
  GameResultView,
  GameView,
  ImportResult,
  ImportTarget,
  LessonView,
  PendingFullView,
  ProgressCardView,
  ResultView,
  Screen,
  SessionMode,
  StatsView,
  TextImportResult,
  TrainingIntroView,
  TrainingResultView,
} from './app';
export type { TextSource } from '../domain/text/sources';
export type { ErrorKind, Weakness } from '../domain/stats/stats';
export type { TrainingTarget } from '../domain/training/training';
export type { Store } from './store';

export type { KeyInput, KeyInputHandlers } from '../ports';
export type { Course, Lesson, Phase, World } from '../domain/course/types';
export { PHASE_LABELS } from '../domain/course/types';
export { allLessons, allowedKeys } from '../domain/course/course';
export type { Finger, KeyDef, KeyboardLayout } from '../domain/layout/types';
export { FINGER_NAMES, FINGER_NAMES_DATIVE, locateChar } from '../domain/layout/types';
export type { KeyStroke } from '../domain/engine/engine';
export type { Profile, Progress, ThemeId } from '../domain/progress/types';
export {
  DEFAULT_THEME,
  THEMES,
  highlightOf,
  scrollLineOf,
  themeOf,
} from '../domain/progress/types';
export { LINE_WIDTH, lineAt, wrapLines, type LineRange } from '../domain/text/lines';
export {
  highestCompleted,
  isUnlocked,
  nextLessonIndex,
  starsOf,
} from '../domain/progress/progress';
export type { GameId, GameRecord } from '../domain/games/types';
export { GAME_IDS } from '../domain/games/types';
export { gameRecordOf, gameStartTempo } from '../domain/games/records';
export { GAME_RULES, nextAnimal, stepTempo } from '../domain/games/tempo';
export {
  applauseOf,
  GOOD_WINDOW,
  hitsToNextAnimal,
  isInWindow,
  travelOf,
  WINDOW_SHARE,
  type BeatFeedback,
  type BeatGame,
  type BeatTarget,
} from '../domain/games/beat';
export {
  animalAt,
  RACE_PROMOTE,
  RACE_ZONE,
  racePositions,
  type Pace,
  type RaceGame,
  type RaceSummary,
} from '../domain/games/race';
export { SPEED_ANIMALS, speedAnimal } from '../domain/scoring/scoring';
export type { Stars, SpeedAnimal } from '../domain/scoring/scoring';
export { formatCode } from '../domain/codec/progress-code';
