import { allLessons, findLesson } from '../domain/course/course';
import type { Course } from '../domain/course/types';
import {
  decodeProgressCode,
  encodeProgressCode,
  CODE_SLOTS,
  type DecodeError,
} from '../domain/codec/progress-code';
import {
  createEngine,
  reduce,
  type EngineState,
  type KeyStroke,
  type StrokeRecord,
} from '../domain/engine/engine';
import { computeMetrics, weakestKey } from '../domain/engine/metrics';
import type { Exercise } from '../domain/generation/generators';
import { buildLessonPlan } from '../domain/generation/lesson-plan';
import type { KeyboardLayout } from '../domain/layout/types';
import { isUnlocked, mergeProgress, recordAttempt, starsOf } from '../domain/progress/progress';
import {
  PROFILE_SCHEMA,
  PROGRESS_SCHEMA,
  type Id,
  type LessonResult,
  type Profile,
  type Progress,
} from '../domain/progress/types';
import { makeUlid } from '../domain/progress/ulid';
import { sfc32 } from '../domain/random/random';
import { speedAnimal, starsFor, type SpeedAnimal, type Stars } from '../domain/scoring/scoring';
import type {
  Clock,
  Entropy,
  ProfileRepository,
  ProgressRepository,
  StoragePersistence,
} from '../ports';
import { createStore, type Store } from './store';

/** Erwachsene bekommen ein höheres Zieltempo (Konzept, Abschnitt 4). */
const ADULT_SPEED_FACTOR = 1.5;

export interface AppDeps {
  course: Course;
  layout: KeyboardLayout;
  words: readonly string[];
  profiles: ProfileRepository;
  progress: ProgressRepository;
  clock: Clock;
  entropy: Entropy;
  persistence: StoragePersistence;
  deviceId: string;
  /** Zaubercode aus dem Link (`#p=...`), falls vorhanden. */
  initialCode: string | null;
}

export type Screen = 'loading' | 'profiles' | 'map' | 'lesson' | 'result';

export interface LessonView {
  lessonIndex: number;
  worldName: string;
  /** Nummer der Lektion innerhalb ihrer Welt, ab 1. */
  lessonNumber: number;
  boss: boolean;
  newKeys: string[];
  exercises: Exercise[];
  phaseIndex: number;
  engine: EngineState;
  /** Phase fertig, wartet auf Leertaste oder Enter. */
  phaseDone: boolean;
  lastError: { index: number; typed: string } | null;
  capsLock: boolean;
  allStrokes: StrokeRecord[];
  seed: number;
}

export interface ResultView {
  lessonIndex: number;
  stars: Stars;
  previousStars: Stars;
  accuracy: number;
  cpm: number;
  targetCpm: number;
  animal: SpeedAnimal;
  weakestKey: string | null;
  nextLessonIndex: number | null;
}

export interface AppState {
  screen: Screen;
  profiles: Profile[];
  profile: Profile | null;
  progress: Progress | null;
  lesson: LessonView | null;
  result: ResultView | null;
  pendingCode: string | null;
  notice: string | null;
}

export type ImportTarget = { newProfile: { name: string; avatar: string } } | { profileId: Id };
export type ImportResult = { ok: true } | { ok: false; error: DecodeError };

export interface AppFacade {
  readonly store: Store<AppState>;
  readonly course: Course;
  readonly layout: KeyboardLayout;
  init(): Promise<void>;
  createProfile(name: string, avatar: string): Promise<void>;
  selectProfile(id: Id): Promise<void>;
  removeProfile(id: Id): Promise<void>;
  showProfiles(): void;
  startLesson(lessonIndex: number): void;
  stroke(stroke: KeyStroke): void;
  backspace(t: number): void;
  capsLock(active: boolean): void;
  nextPhase(): void;
  abortLesson(): void;
  retryLesson(): void;
  continueFromResult(): void;
  progressCode(): string | null;
  importCode(code: string, target: ImportTarget): Promise<ImportResult>;
  dismissPendingCode(): void;
  dismissNotice(): void;
}

export function createApp(deps: AppDeps): AppFacade {
  const { course } = deps;
  const store = createStore<AppState>({
    screen: 'loading',
    profiles: [],
    profile: null,
    progress: null,
    lesson: null,
    result: null,
    pendingCode: deps.initialCode,
    notice: null,
  });
  let persistenceRequested = false;

  const now = () => deps.clock.now();
  const newId = () => makeUlid(now(), () => deps.entropy.randomUint32());
  const meta = (schema: number) => ({
    id: newId(),
    schema,
    updatedAt: now(),
    deviceId: deps.deviceId,
  });

  const fail = (message: string) => (error: unknown) => {
    console.error(message, error);
    store.update((s) => ({ ...s, notice: message }));
  };

  function emptyProgress(profileId: Id): Progress {
    return {
      ...meta(PROGRESS_SCHEMA),
      profileId,
      courseId: course.id,
      courseVersion: course.version,
      lessons: {},
    };
  }

  async function loadProgress(profileId: Id): Promise<Progress> {
    return (await deps.progress.get(profileId)) ?? emptyProgress(profileId);
  }

  async function refreshProfiles(): Promise<Profile[]> {
    const profiles = (await deps.profiles.list()).filter((p) => p.deletedAt === undefined);
    store.update((s) => ({ ...s, profiles }));
    return profiles;
  }

  function lessonOrder(): number[] {
    return allLessons(course).map((ref) => ref.lesson.index);
  }

  function targetCpmFor(profile: Profile, lessonIndex: number): number {
    const world = findLesson(course, lessonIndex)?.world;
    const base = world?.targetCpm ?? 30;
    return profile.mode === 'adult' ? Math.round(base * ADULT_SPEED_FACTOR) : base;
  }

  function buildLessonView(lessonIndex: number, profile: Profile): LessonView | null {
    const ref = findLesson(course, lessonIndex);
    if (!ref) return null;
    const seed = deps.entropy.randomUint32();
    const exercises = buildLessonPlan(course, lessonIndex, deps.words, sfc32(seed));
    const first = exercises[0];
    if (!first) return null;
    return {
      lessonIndex,
      worldName: ref.world.name,
      lessonNumber: ref.world.lessons.indexOf(ref.lesson) + 1,
      boss: ref.lesson.boss === true,
      newKeys: ref.lesson.newKeys,
      exercises,
      phaseIndex: 0,
      engine: createEngine(first.text, profile.settings.errorMode),
      phaseDone: false,
      lastError: null,
      capsLock: false,
      allStrokes: [],
      seed,
    };
  }

  function finishLesson(lesson: LessonView, engine: EngineState) {
    const { profile, progress } = store.get();
    if (!profile || !progress) return;
    const metrics = computeMetrics(engine.strokes);
    const targetCpm = targetCpmFor(profile, lesson.lessonIndex);
    const stars = starsFor(metrics.accuracy, metrics.cpm, targetCpm, course.stars);
    const previousStars = starsOf(progress, lesson.lessonIndex);
    const updated = recordAttempt(
      progress,
      { lessonIndex: lesson.lessonIndex, stars, accuracy: metrics.accuracy, cpm: metrics.cpm },
      now(),
    );
    const order = lessonOrder();
    const following = order[order.indexOf(lesson.lessonIndex) + 1];
    const nextLessonIndex =
      following !== undefined && isUnlocked(course, updated, following) ? following : null;

    store.update((s) => ({
      ...s,
      screen: 'result',
      progress: updated,
      lesson: null,
      result: {
        lessonIndex: lesson.lessonIndex,
        stars,
        previousStars,
        accuracy: metrics.accuracy,
        cpm: metrics.cpm,
        targetCpm,
        animal: speedAnimal(metrics.cpm),
        weakestKey: weakestKey(computeMetrics(lesson.allStrokes)),
        nextLessonIndex,
      },
    }));

    deps.progress.save(updated).catch(fail('Fortschritt konnte nicht gespeichert werden.'));
    if (!persistenceRequested) {
      persistenceRequested = true;
      deps.persistence.requestPersistent().catch(() => undefined);
    }
  }

  async function activate(profile: Profile) {
    const progress = await loadProgress(profile.id);
    store.update((s) => ({ ...s, profile, progress, screen: 'map', lesson: null, result: null }));
  }

  const facade: AppFacade = {
    store,
    course,
    layout: deps.layout,

    async init() {
      try {
        await refreshProfiles();
      } catch (error) {
        fail('Gespeicherte Profile konnten nicht geladen werden.')(error);
      }
      store.update((s) => ({ ...s, screen: 'profiles' }));
    },

    async createProfile(name, avatar) {
      const profile: Profile = {
        ...meta(PROFILE_SCHEMA),
        name: name.trim() || 'Ich',
        avatar,
        mode: 'kid',
        layoutId: deps.layout.id,
        settings: { errorMode: 'block', sound: false },
      };
      await deps.profiles.save(profile);
      await deps.progress.save(emptyProgress(profile.id));
      await refreshProfiles();
      await activate(profile);
    },

    async selectProfile(id) {
      const profile = store.get().profiles.find((p) => p.id === id);
      if (profile) await activate(profile);
    },

    async removeProfile(id) {
      await deps.profiles.remove(id, now());
      await refreshProfiles();
      store.update((s) => (s.profile?.id === id ? { ...s, profile: null, progress: null } : s));
    },

    showProfiles() {
      store.update((s) => ({ ...s, screen: 'profiles', lesson: null, result: null }));
    },

    startLesson(lessonIndex) {
      const { profile, progress } = store.get();
      if (!profile || !progress || !isUnlocked(course, progress, lessonIndex)) return;
      const lesson = buildLessonView(lessonIndex, profile);
      if (lesson) store.update((s) => ({ ...s, screen: 'lesson', lesson, result: null }));
    },

    stroke(stroke) {
      const { lesson } = store.get();
      if (!lesson) return;
      if (lesson.phaseDone) {
        if (stroke.char === ' ' || stroke.char === '\n') facade.nextPhase();
        return;
      }
      if (stroke.char === '\n') return;

      const [engine, effects] = reduce(lesson.engine, { type: 'stroke', stroke });
      const error = effects.find((e) => e.type === 'error');
      const finished = effects.some((e) => e.type === 'finished');
      const record = engine.strokes[engine.strokes.length - 1];
      const next: LessonView = {
        ...lesson,
        engine,
        lastError:
          error && error.type === 'error' ? { index: error.index, typed: error.typed } : null,
        allStrokes: record ? [...lesson.allStrokes, record] : lesson.allStrokes,
      };

      const isLast = lesson.phaseIndex === lesson.exercises.length - 1;
      if (finished && isLast) {
        finishLesson(next, engine);
        return;
      }
      store.update((s) => ({ ...s, lesson: { ...next, phaseDone: finished } }));
    },

    backspace(t) {
      const { lesson } = store.get();
      if (!lesson || lesson.phaseDone) return;
      const [engine] = reduce(lesson.engine, { type: 'backspace', t });
      store.update((s) => ({ ...s, lesson: { ...lesson, engine } }));
    },

    capsLock(active) {
      store.update((s) => (s.lesson ? { ...s, lesson: { ...s.lesson, capsLock: active } } : s));
    },

    nextPhase() {
      const { lesson, profile } = store.get();
      if (!lesson || !profile) return;
      const phaseIndex = lesson.phaseIndex + 1;
      const exercise = lesson.exercises[phaseIndex];
      if (!exercise) return;
      store.update((s) => ({
        ...s,
        lesson: {
          ...lesson,
          phaseIndex,
          engine: createEngine(exercise.text, profile.settings.errorMode),
          phaseDone: false,
          lastError: null,
        },
      }));
    },

    abortLesson() {
      store.update((s) => ({ ...s, screen: 'map', lesson: null }));
    },

    retryLesson() {
      const { result } = store.get();
      if (result) facade.startLesson(result.lessonIndex);
    },

    continueFromResult() {
      const { result } = store.get();
      if (result?.nextLessonIndex !== null && result?.nextLessonIndex !== undefined) {
        facade.startLesson(result.nextLessonIndex);
      } else {
        store.update((s) => ({ ...s, screen: 'map', result: null }));
      }
    },

    progressCode() {
      const { progress } = store.get();
      if (!progress) return null;
      const stars: Stars[] = [];
      for (let i = 0; i < CODE_SLOTS; i++) stars.push(starsOf(progress, i));
      return encodeProgressCode({ courseVersion: course.version, stars });
    },

    async importCode(code, target) {
      const decoded = decodeProgressCode(code);
      if (!decoded.ok) return decoded;
      const lessons: Record<number, LessonResult> = {};
      decoded.data.stars.forEach((stars, lessonIndex) => {
        if (stars > 0) {
          lessons[lessonIndex] = {
            lessonIndex,
            stars,
            bestAccuracy: 0,
            bestCpm: 0,
            attempts: 0,
            lastPlayedAt: now(),
          };
        }
      });

      let profileId: Id;
      if ('newProfile' in target) {
        await facade.createProfile(target.newProfile.name, target.newProfile.avatar);
        const created = store.get().profile;
        if (!created) return { ok: false, error: 'version' };
        profileId = created.id;
      } else {
        profileId = target.profileId;
      }

      const merged = mergeProgress(await loadProgress(profileId), { lessons, updatedAt: now() });
      await deps.progress.save(merged);
      const profile = store.get().profiles.find((p) => p.id === profileId);
      store.update((s) => ({ ...s, pendingCode: null }));
      if (profile) await activate(profile);
      return { ok: true };
    },

    dismissPendingCode() {
      store.update((s) => ({ ...s, pendingCode: null }));
    },

    dismissNotice() {
      store.update((s) => ({ ...s, notice: null }));
    },
  };
  return facade;
}
